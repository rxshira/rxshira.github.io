import { DistanceService, RouteInfo } from './matching';

/**
 * Keyless geo services for the carpool app.
 *
 * - Geocoding: OpenStreetMap Nominatim (https://nominatim.org).
 *   Usage policy: at most 1 request/second, results must be cached, no bulk
 *   geocoding. https://operations.osmfoundation.org/policies/nominatim/
 * - Routing: OSRM public demo server (https://router.project-osrm.org).
 *   Fair use only (we keep it to 1 request/second), car profile, no SLA.
 *
 * Neither service has live or historic traffic data. Durations are free-flow
 * estimates ("est. drive time"), so real rush-hour commutes will be longer.
 */

type LatLng = { lat: number; lng: number };

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OSRM_URL = 'https://router.project-osrm.org';
const REQUEST_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Serialises calls so that consecutive requests start at least `minIntervalMs` apart. */
const createThrottle = (minIntervalMs: number) => {
  let chain: Promise<unknown> = Promise.resolve();
  let lastStart = 0;
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const wait = lastStart + minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastStart = Date.now();
      return fn();
    });
    chain = run.catch(() => undefined);
    return run;
  };
};

const fetchJson = async (url: string): Promise<{ status: number; body: unknown }> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    let body: unknown = null;
    try { body = await resp.json(); } catch { /* non-JSON error page */ }
    return { status: resp.status, body };
  } finally {
    clearTimeout(timer);
  }
};

/** Decodes a precision-5 encoded polyline (the format used by OSRM and, historically, Google). */
export const decodePolyline = (encoded: string): [number, number][] => {
  const points: [number, number][] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis++) {
      let result = 0, shift = 0, byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lng += delta;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
};

// ---------------------------------------------------------------------------
// Geocoding (Nominatim)
// ---------------------------------------------------------------------------

export type GeocodeFailureReason = 'not_found' | 'rate_limited' | 'unavailable';

export class GeocodeError extends Error {
  constructor(public reason: GeocodeFailureReason, message: string) {
    super(message);
    this.name = 'GeocodeError';
  }
}

const GEOCODE_CACHE_KEY = 'carpool.geocode.v1';
const GEOCODE_CACHE_MAX = 200;
const geocodeMemoryCache = new Map<string, LatLng>();
const nominatimThrottle = createThrottle(1100);

const normalizeQuery = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');

const readPersistentCache = (): Record<string, LatLng> => {
  try {
    return JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY) || '{}');
  } catch {
    return {};
  }
};

const writePersistentCache = (key: string, value: LatLng) => {
  try {
    const cache = readPersistentCache();
    cache[key] = value;
    const keys = Object.keys(cache);
    for (const old of keys.slice(0, Math.max(0, keys.length - GEOCODE_CACHE_MAX))) delete cache[old];
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or unavailable (private mode); the in-memory cache still works.
  }
};

/** The subset of a Nominatim search hit that we read (coordinates are strings). */
interface NominatimHit {
  lat: string;
  lon: string;
}

const geocodeOne = async (query: string): Promise<LatLng | null> => {
  const key = normalizeQuery(query);
  if (!key) return null;

  const cached = geocodeMemoryCache.get(key) ?? readPersistentCache()[key];
  if (cached) {
    geocodeMemoryCache.set(key, cached);
    return cached;
  }

  const params = new URLSearchParams({ q: query.trim(), format: 'jsonv2', limit: '1', countrycodes: 'us' });
  let res: { status: number; body: unknown };
  try {
    res = await nominatimThrottle(() => fetchJson(`${NOMINATIM_URL}?${params}`));
  } catch {
    throw new GeocodeError('unavailable', 'The address lookup service could not be reached.');
  }
  if (res.status === 429) {
    throw new GeocodeError('rate_limited', 'The address lookup service is busy. Please try again in a minute.');
  }
  if (res.status !== 200 || !Array.isArray(res.body)) {
    throw new GeocodeError('unavailable', `The address lookup service returned an error (HTTP ${res.status}).`);
  }
  const hit = (res.body as NominatimHit[])[0];
  if (!hit) return null;

  const coords = { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon) };
  if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) return null;
  geocodeMemoryCache.set(key, coords);
  writePersistentCache(key, coords);
  return coords;
};

/**
 * Geocodes the first query that resolves (e.g. `[streetAddress, zipCode]`).
 * Throws a GeocodeError with a user-presentable message on failure.
 */
export const geocode = async (queries: string | (string | undefined | null)[]): Promise<LatLng> => {
  const list = (Array.isArray(queries) ? queries : [queries]).filter((q): q is string => !!q && !!q.trim());
  for (const q of list) {
    const coords = await geocodeOne(q);
    if (coords) return coords;
  }
  throw new GeocodeError('not_found', "We couldn't find that address. Check the street address and zip code.");
};

// ---------------------------------------------------------------------------
// Routing (OSRM)
// ---------------------------------------------------------------------------

export interface RouteLeg {
  distance: number; // meters
  duration: number; // seconds, free-flow estimate (no traffic)
}

export type RouteResult = RouteInfo & { legs: RouteLeg[] };

/** The subset of an OSRM route/trip response that we read. */
interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: string;
  legs?: RouteLeg[];
}

interface OsrmResponse {
  code?: string;
  routes?: OsrmRoute[];
  trips?: OsrmRoute[];
}

const osrmThrottle = createThrottle(1000);
const routeCache = new Map<string, Promise<RouteResult>>();

const fmt = (p: LatLng) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;

const requestRoute = async (origin: LatLng, destination: LatLng, waypoints: LatLng[]): Promise<RouteResult> => {
  const coords = [origin, ...waypoints, destination].map(fmt).join(';');
  // With 2+ pickups, use the trip service so the pickup order is optimised
  // (first point fixed as start, last as end), like Google's optimizeWaypoints.
  const url = waypoints.length >= 2
    ? `${OSRM_URL}/trip/v1/driving/${coords}?source=first&destination=last&roundtrip=false&geometries=polyline&overview=simplified`
    : `${OSRM_URL}/route/v1/driving/${coords}?geometries=polyline&overview=simplified`;

  const res = await osrmThrottle(() => fetchJson(url));
  const body = res.body as OsrmResponse | null;
  const route = body?.code === 'Ok' ? (body.routes ?? body.trips)?.[0] : null;
  if (!route) {
    throw new Error(`Route request failed: ${body?.code ?? `HTTP ${res.status}`}`);
  }
  return {
    distance: route.distance,
    duration: route.duration,
    polyline: route.geometry,
    legs: (route.legs ?? []).map(l => ({ distance: l.distance, duration: l.duration })),
  };
};

/** Driving routes via OSRM. Durations are free-flow estimates, not traffic-aware. */
export class OsrmDistanceService implements DistanceService {
  getRoute(origin: LatLng, destination: LatLng, waypoints: LatLng[] = []): Promise<RouteResult> {
    const key = [origin, ...waypoints, destination].map(fmt).join(';');
    let pending = routeCache.get(key);
    if (!pending) {
      pending = requestRoute(origin, destination, waypoints);
      routeCache.set(key, pending);
      pending.catch(() => routeCache.delete(key)); // don't cache failures
    }
    return pending;
  }
}

export const routingService = new OsrmDistanceService();

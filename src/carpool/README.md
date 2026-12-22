# IBM Intern Carpool Matcher - Integration Guide

This feature has been successfully integrated as an isolated module in `src/carpool`.

## Maps, Geocoding & Routing (no API key)

The carpool app uses free, keyless OpenStreetMap-based services. There is
nothing to configure: no API key, no `.env` entry, no GitHub secret.

| Feature | Service | Code |
| --- | --- | --- |
| Map display | [Leaflet](https://leafletjs.com) + [react-leaflet v4](https://react-leaflet.js.org) with OpenStreetMap tiles (`tile.openstreetmap.org`) | `components/MapView.tsx` (lazy wrapper) and `components/LeafletMap.tsx` |
| Address to coordinates | [Nominatim](https://nominatim.org) (`nominatim.openstreetmap.org`) | `lib/geoService.ts` `geocode()` |
| Routes, distances, drive times | [OSRM](https://project-osrm.org) public server (`router.project-osrm.org`) | `lib/geoService.ts` `routingService` |

### Limits and etiquette
- **Nominatim:** max 1 request/second, results must be cached, no bulk
  geocoding ([policy](https://operations.osmfoundation.org/policies/nominatim/)).
  `geoService.ts` throttles requests, caches results in memory and in
  `localStorage` (`carpool.geocode.v1`), and limits results to the US. If a
  lookup fails, `ProfileForm` tells the user and asks before saving with a
  fallback location.
- **OSRM demo server:** fair use only, no uptime guarantee. Requests are
  throttled to 1/second and identical routes are cached per session. Matching
  pre-filters candidates by straight-line distance to keep the request count low.
- **OSM tiles:** light usage only, attribution required (shown on the map). The
  dark look is a CSS filter over standard tiles. For heavy traffic, switch the
  `TileLayer` URL to a dedicated tile provider.

### No live traffic
None of these services have traffic data. Durations are free-flow
**estimated drive times**, so real rush-hour commutes will usually be longer.
Detour comparisons in `matching.ts` still work because they compare routes
against each other.

### Route polylines
Routes are requested with `geometries=polyline` (precision 5, the same encoding
Google used), so `route_polyline` values already stored in Firestore still
render. `decodePolyline()` in `geoService.ts` decodes them for Leaflet.

### Matching
`matching.ts` is service-agnostic: pass `routingService` from `geoService.ts`
(or `mockDistanceService` for offline testing) to `runMatchingAlgorithm`.

## Security & Isolation
- All carpool logic is in `src/carpool`.
- Routes are protected by `CarpoolGuard`.
- Existing site admin logic in `AuthContext` was preserved.
- Data is stored in new Firestore collections: `carpool_users` and `carpools`.

## Visual Vibe
The app inherits your site's:
- **Typography:** Space Grotesk / Megisha
- **Colors:** Pink (#ff006e) / Hot Pink / Dark Gray
- **Effects:** Neon text, glow wrappers, and Framer Motion transitions.

Enjoy the new feature!

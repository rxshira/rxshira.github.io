/**
 * Sample data and helpers for the carpool toy demo (CarpoolClosed).
 *
 * Everything here is made up: bird names, example.com emails, 555-01xx
 * phone numbers and approximate neighbourhood-level coordinates. Nothing is
 * fetched or sent; routes are drawn locally as a bent straight line.
 */

export type DemoStatus = 'pending' | 'approved' | 'rejected';

export interface DemoUser {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  address: string;
  zip_code: string;
  latitude: number;
  longitude: number;
  has_car: boolean;
  seats_available: number;
  car_description?: string;
  preferred_arrival_time: string;
  access_status: DemoStatus;
  rejection_reasons?: string[];
  created_order: number;
}

export interface DemoRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  type: 'pickup_request' | 'drive_offer';
  status: 'pending' | 'accepted' | 'rejected';
}

export interface DemoCarpool {
  id: string;
  driver_id: string;
  member_ids: string[];
  pickup_order: string[];
  estimated_duration: number; // minutes
  estimated_distance: number; // miles
  route_polyline: string;
}

export interface DemoLog {
  id: string;
  user_name: string;
  action: string;
  details: string;
  type: 'info' | 'warning' | 'success' | 'error';
  created_at: Date;
}

export interface DemoProfile {
  full_name: string;
  phone_number: string;
  address: string;
  zip_code: string;
  has_car: boolean;
  seats_available: number;
  car_description: string;
  offer_letter: boolean;
}

/** 555 Bailey Ave, as used by the real map (LeafletMap's IBM marker). */
const IBM_SVL = { lat: 37.2144, lng: -121.7825 };

export const ME_ID = 'demo_me';

/** The visitor's pre-filled profile. Downtown San Jose is the real app's fallback location. */
export const DEFAULT_PROFILE: DemoProfile = {
  full_name: 'American Robin',
  phone_number: '(555) 010-0100',
  address: '1 Example St, San Jose, CA',
  zip_code: '95113',
  has_car: false,
  seats_available: 2,
  car_description: '',
  offer_letter: false,
};
export const ME_COORDS = { lat: 37.3382, lng: -121.8863 };

const u = (
  id: string, full_name: string, zip_code: string, city: string, latitude: number, longitude: number,
  has_car: boolean, preferred_arrival_time: string, access_status: DemoStatus, created_order: number,
  car_description?: string,
): DemoUser => ({
  id, full_name, zip_code, latitude, longitude, has_car, preferred_arrival_time, access_status, created_order,
  email: `${full_name.split(' ').pop()?.toLowerCase()}@example.com`,
  phone_number: `(555) 010-0${(100 + created_order).toString().slice(-3)}`,
  address: `${city}, CA`,
  seats_available: has_car ? 3 : 0,
  car_description,
});

export const SAMPLE_USERS: DemoUser[] = [
  u('d_jay', 'Blue Jay', '95125', 'Willow Glen', 37.3030, -121.8990, true, '09:00', 'approved', 1, 'Blue hatchback'),
  u('d_heron', 'Grey Heron', '95008', 'Campbell', 37.2872, -121.9500, true, '09:00', 'approved', 2, 'Grey sedan'),
  u('d_egret', 'Snowy Egret', '95050', 'Santa Clara', 37.3541, -121.9552, true, '08:30', 'approved', 3, 'White SUV'),
  u('d_cardinal', 'Northern Cardinal', '95148', 'Evergreen', 37.3150, -121.7900, true, '09:00', 'approved', 4, 'Red compact'),
  u('r_owl', 'Barn Owl', '95120', 'Almaden', 37.2200, -121.8600, false, '09:00', 'approved', 5),
  u('r_finch', 'House Finch', '94086', 'Sunnyvale', 37.3688, -122.0363, false, '09:00', 'approved', 6),
  u('r_waxwing', 'Cedar Waxwing', '95035', 'Milpitas', 37.4323, -121.8996, false, '08:30', 'approved', 7),
  u('r_goose', 'Canada Goose', '95014', 'Cupertino', 37.3230, -122.0322, false, '09:00', 'approved', 8),
  u('p_kingfisher', 'Green Kingfisher', '95037', 'Morgan Hill', 37.1305, -121.6544, true, '09:00', 'pending', 9, 'Green wagon'),
  u('p_turkey', 'Wild Turkey', '95030', 'Los Gatos', 37.2358, -121.9624, false, '09:00', 'pending', 10),
  u('p_puffin', 'Atlantic Puffin', '94040', 'Mountain View', 37.3861, -122.0839, false, '08:30', 'pending', 11),
  { ...u('x_cuckoo', 'Common Cuckoo', '94538', 'Fremont', 37.5485, -121.9886, false, '09:00', 'rejected', 12), rejection_reasons: ['offer'] },
];

export const SAMPLE_REQUESTS: DemoRequest[] = [
  { id: 'req_seed_1', sender_id: 'r_owl', receiver_id: 'd_cardinal', type: 'pickup_request', status: 'pending' },
  { id: 'req_seed_2', sender_id: 'd_egret', receiver_id: 'r_waxwing', type: 'drive_offer', status: 'accepted' },
];

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

export const seedLogs = (): DemoLog[] => [
  { id: 'log_3', user_name: 'Barn Owl', action: 'request_sent', details: 'Sent request to Northern Cardinal.', type: 'info', created_at: minutesAgo(12) },
  { id: 'log_2', user_name: 'admin', action: 'user_rejected', details: 'Rejected intern: Common Cuckoo (cuckoo@example.com). Reasons: offer', type: 'warning', created_at: minutesAgo(48) },
  { id: 'log_1', user_name: 'admin', action: 'user_approved', details: 'Approved intern: Blue Jay (jay@example.com)', type: 'success', created_at: minutesAgo(95) },
];

export const REJECTION_OPTIONS = [
  { id: 'name', label: 'Missing Name' },
  { id: 'address', label: 'Missing Address' },
  { id: 'phone', label: 'Missing Phone #' },
  { id: 'offer', label: 'Missing Offer Letter' },
];

export const getInitials = (name: string) => name?.split(' ').map(n => n[0]).join('').toUpperCase() || '??';

// ---------------------------------------------------------------------------
// Local "routing": a gently bent line through the stops, encoded the same way
// OSRM's polylines are so the real LeafletMap can draw it unchanged.
// ---------------------------------------------------------------------------

type LatLng = { lat: number; lng: number };

const encodeValue = (value: number) => {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
};

/** Precision-5 polyline encoder (inverse of decodePolyline in LeafletMap). */
const encodePolyline = (points: [number, number][]) => {
  let lat = 0, lng = 0, out = '';
  for (const [a, b] of points) {
    const la = Math.round(a * 1e5), ln = Math.round(b * 1e5);
    out += encodeValue(la - lat) + encodeValue(ln - lng);
    lat = la; lng = ln;
  }
  return out;
};

const bentSegment = (from: LatLng, to: LatLng, bend: number): [number, number][] => {
  const steps = 16;
  const dLat = to.lat - from.lat, dLng = to.lng - from.lng;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const off = Math.sin(Math.PI * t) * bend; // perpendicular offset, zero at both ends
    pts.push([from.lat + dLat * t - dLng * off, from.lng + dLng * t + dLat * off]);
  }
  return pts;
};

const haversineMiles = (a: LatLng, b: LatLng) => {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Route through the given stops to IBM SVL, with rough miles/minutes (1.3x road factor, ~30 mph). */
export const buildRoute = (stops: LatLng[]) => {
  const all = [...stops, IBM_SVL];
  const points: [number, number][] = [];
  let miles = 0;
  for (let i = 0; i < all.length - 1; i++) {
    const seg = bentSegment(all[i], all[i + 1], i % 2 === 0 ? 0.08 : -0.08);
    points.push(...(i === 0 ? seg : seg.slice(1)));
    miles += haversineMiles(all[i], all[i + 1]) * 1.3;
  }
  return {
    polyline: encodePolyline(points),
    miles: Math.round(miles * 10) / 10,
    minutes: Math.max(5, Math.round((miles / 30) * 60)),
  };
};

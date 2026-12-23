import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  DemoCarpool, DemoLog, DemoProfile, DemoRequest, DemoStatus, DemoUser,
  DEFAULT_PROFILE, ME_COORDS, ME_ID, SAMPLE_REQUESTS, SAMPLE_USERS, buildRoute, seedLogs,
} from './data';

/** All toy state lives here, in memory. Nothing is persisted or sent anywhere. */

export type DemoStep = 'signin' | 'profile' | 'find' | 'request' | 'formed' | 'admin';

interface State {
  step: DemoStep;
  signedIn: boolean;
  profile: DemoProfile;
  myStatus: 'none' | DemoStatus;
  myRejectionReasons: string[];
  users: DemoUser[];
  requests: DemoRequest[];
  carpool: DemoCarpool | null;
  logs: DemoLog[];
  previewRoute: string | null;
}

type Action =
  | { type: 'goto'; step: DemoStep }
  | { type: 'signin'; mode: 'login' | 'signup' }
  | { type: 'signout' }
  | { type: 'submitProfile'; profile: DemoProfile }
  | { type: 'setStatus'; ids: string[]; status: DemoStatus; reasons?: string[] }
  | { type: 'sendRequest'; id: string; targetId: string }
  | { type: 'accept'; requestId: string }
  | { type: 'removeRequest'; requestId: string; by: 'me' | 'admin' }
  | { type: 'showRoute'; targetId: string }
  | { type: 'deleteUser'; id: string }
  | { type: 'addUser'; full_name: string; email: string }
  | { type: 'reset' };

const initialState = (): State => ({
  step: 'signin',
  signedIn: false,
  profile: { ...DEFAULT_PROFILE },
  myStatus: 'none',
  myRejectionReasons: [],
  users: SAMPLE_USERS.map(x => ({ ...x })),
  requests: SAMPLE_REQUESTS.map(x => ({ ...x })),
  carpool: null,
  logs: seedLogs(),
  previewRoute: null,
});

let logCounter = 0;
const log = (s: State, user_name: string, action: string, details: string, type: DemoLog['type']): DemoLog[] =>
  [{ id: `log_local_${++logCounter}`, user_name, action, details, type, created_at: new Date() }, ...s.logs];

export const meAsUser = (s: Pick<State, 'profile' | 'myStatus' | 'myRejectionReasons'>): DemoUser => ({
  id: ME_ID,
  full_name: s.profile.full_name || 'You',
  email: 'you@example.com',
  phone_number: s.profile.phone_number,
  address: s.profile.address,
  zip_code: s.profile.zip_code,
  latitude: ME_COORDS.lat,
  longitude: ME_COORDS.lng,
  has_car: s.profile.has_car,
  seats_available: s.profile.has_car ? s.profile.seats_available : 0,
  car_description: s.profile.car_description,
  preferred_arrival_time: '09:00',
  access_status: s.myStatus === 'none' ? 'pending' : s.myStatus,
  rejection_reasons: s.myRejectionReasons,
  created_order: 99,
});

const formCarpool = (s: State, otherId: string): DemoCarpool | null => {
  const other = s.users.find(x => x.id === otherId);
  if (!other) return null;
  const me = meAsUser(s);
  const driver = me.has_car ? me : other;
  const rider = me.has_car ? other : me;
  const route = buildRoute([
    { lat: driver.latitude, lng: driver.longitude },
    { lat: rider.latitude, lng: rider.longitude },
  ]);
  return {
    id: `pool_${driver.id}`,
    driver_id: driver.id,
    member_ids: [driver.id, rider.id],
    pickup_order: [rider.id],
    estimated_duration: route.minutes,
    estimated_distance: route.miles,
    route_polyline: route.polyline,
  };
};

/** Brings the toy to a state where the dashboard makes sense (signed in, approved). */
const ensureOnboarded = (s: State): State => {
  if (s.signedIn && s.myStatus === 'approved') return s;
  return {
    ...s,
    signedIn: true,
    myStatus: 'approved',
    myRejectionReasons: [],
    profile: { ...s.profile, offer_letter: true },
    logs: s.myStatus === 'approved' ? s.logs : log(s, 'admin', 'user_approved', `Approved intern: ${s.profile.full_name} (you@example.com)`, 'success'),
  };
};

/** The counterpart the toy uses when jumping straight to "Carpool formed": the closest opposite-role intern. */
const nearestCounterpart = (s: State) => {
  const me = meAsUser(s);
  return s.users
    .filter(x => x.access_status === 'approved' && x.has_car !== me.has_car && x.preferred_arrival_time === me.preferred_arrival_time)
    .sort((a, b) => Math.hypot(a.latitude - me.latitude, a.longitude - me.longitude) - Math.hypot(b.latitude - me.latitude, b.longitude - me.longitude))[0];
};

const reducer = (s: State, a: Action): State => {
  switch (a.type) {
    case 'goto': {
      if (a.step === 'signin' || a.step === 'admin') return { ...s, step: a.step };
      if (a.step === 'profile') return { ...s, step: 'profile', signedIn: true };
      let next = ensureOnboarded({ ...s, step: a.step });
      if (a.step === 'formed' && !next.carpool) {
        const other = nearestCounterpart(next);
        const pool = other ? formCarpool(next, other.id) : null;
        if (pool && other) {
          next = {
            ...next,
            carpool: pool,
            previewRoute: null,
            requests: [{ id: `req_auto_${other.id}`, sender_id: ME_ID, receiver_id: other.id, type: next.profile.has_car ? 'drive_offer' : 'pickup_request', status: 'accepted' }, ...next.requests],
            logs: log(next, other.full_name, 'carpool_formed', `Accepted request from ${next.profile.full_name}. Carpool formed.`, 'success'),
          };
        }
      }
      return next;
    }
    case 'signin': {
      const signedIn = { ...s, signedIn: true };
      return a.mode === 'signup' ? { ...signedIn, step: 'profile' } : { ...ensureOnboarded(signedIn), step: 'find' };
    }
    case 'signout':
      return { ...s, signedIn: false, step: 'signin' };
    case 'submitProfile':
      return {
        ...s,
        profile: a.profile,
        myStatus: 'pending',
        logs: log(s, a.profile.full_name, 'profile_submitted', 'User submitted profile for verification (Attempt #1).', 'info'),
      };
    case 'setStatus': {
      let next = s;
      for (const id of a.ids) {
        const target = id === ME_ID ? meAsUser(next) : next.users.find(x => x.id === id);
        if (!target) continue;
        if (id === ME_ID) next = { ...next, myStatus: a.status, myRejectionReasons: a.reasons ?? [] };
        else next = { ...next, users: next.users.map(x => x.id === id ? { ...x, access_status: a.status, rejection_reasons: a.reasons ?? [] } : x) };
        next = {
          ...next,
          logs: a.status === 'approved'
            ? log(next, 'admin', 'user_approved', `Approved intern: ${target.full_name} (${target.email})`, 'success')
            : log(next, 'admin', 'user_rejected', `Rejected intern: ${target.full_name} (${target.email}). Reasons: ${(a.reasons ?? []).join(', ')}`, 'warning'),
        };
      }
      return next;
    }
    case 'sendRequest': {
      const target = s.users.find(x => x.id === a.targetId);
      if (!target) return s;
      return {
        ...s,
        step: 'request',
        requests: [{ id: a.id, sender_id: ME_ID, receiver_id: a.targetId, type: s.profile.has_car ? 'drive_offer' : 'pickup_request', status: 'pending' }, ...s.requests],
        logs: log(s, s.profile.full_name, 'request_sent', `Sent request to ${target.full_name}.`, 'info'),
      };
    }
    case 'accept': {
      const req = s.requests.find(r => r.id === a.requestId);
      if (!req || req.status !== 'pending') return s;
      const pool = formCarpool(s, req.receiver_id);
      const receiver = s.users.find(x => x.id === req.receiver_id);
      return {
        ...s,
        step: 'formed',
        carpool: pool,
        previewRoute: null,
        requests: s.requests.map(r => r.id === a.requestId ? { ...r, status: 'accepted' } : r),
        logs: log(s, receiver?.full_name ?? 'Intern', 'carpool_formed', `Accepted request from ${s.profile.full_name}. Carpool formed.`, 'success'),
      };
    }
    case 'removeRequest': {
      const req = s.requests.find(r => r.id === a.requestId);
      if (!req) return s;
      return {
        ...s,
        requests: s.requests.filter(r => r.id !== a.requestId),
        logs: a.by === 'me'
          ? log(s, s.profile.full_name, 'request_cancelled', 'Cancelled a pending ride request.', 'warning')
          : log(s, 'admin', 'request_revoked', 'Revoked a ride request.', 'error'),
      };
    }
    case 'showRoute': {
      const target = s.users.find(x => x.id === a.targetId);
      if (!target) return s;
      return { ...s, previewRoute: buildRoute([{ lat: target.latitude, lng: target.longitude }]).polyline };
    }
    case 'deleteUser': {
      if (a.id === ME_ID) return s;
      const target = s.users.find(x => x.id === a.id);
      return {
        ...s,
        users: s.users.filter(x => x.id !== a.id),
        requests: s.requests.filter(r => r.sender_id !== a.id && r.receiver_id !== a.id),
        carpool: s.carpool?.member_ids.includes(a.id) ? null : s.carpool,
        logs: log(s, 'admin', 'user_wiped', `PERMANENT WIPE of user: ${target?.full_name} (${target?.email})`, 'error'),
      };
    }
    case 'addUser': {
      const id = `dummy_${s.users.length + 1}_${Math.round(Math.random() * 1e6)}`;
      const user: DemoUser = {
        id, full_name: a.full_name, email: a.email, phone_number: '(555) 010-0199', address: 'San Jose, CA', zip_code: '95112',
        latitude: 37.3382 + (Math.random() - 0.5) * 0.06, longitude: -121.8863 + (Math.random() - 0.5) * 0.06,
        has_car: false, seats_available: 0, preferred_arrival_time: '09:00', access_status: 'approved', created_order: 100 + s.users.length,
      };
      return { ...s, users: [user, ...s.users], logs: log(s, 'admin', 'dummy_created', `Manually created dummy intern: ${a.full_name}`, 'info') };
    }
    case 'reset':
      return initialState();
  }
};

/** How long the toy "other intern" takes to accept a request. */
const ACCEPT_DELAY_MS = 2500;

export const useCarpoolDemo = () => {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const timers = useRef(new Map<string, number>());

  const clearTimers = useCallback(() => {
    timers.current.forEach(t => window.clearTimeout(t));
    timers.current.clear();
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const actions = useMemo(() => ({
    goTo: (step: DemoStep) => dispatch({ type: 'goto', step }),
    signIn: (mode: 'login' | 'signup') => dispatch({ type: 'signin', mode }),
    signOut: () => dispatch({ type: 'signout' }),
    submitProfile: (profile: DemoProfile) => dispatch({ type: 'submitProfile', profile }),
    setStatus: (ids: string[], status: DemoStatus, reasons?: string[]) => dispatch({ type: 'setStatus', ids, status, reasons }),
    sendRequest: (targetId: string) => {
      const id = `req_local_${Date.now()}`;
      dispatch({ type: 'sendRequest', id, targetId });
      timers.current.set(id, window.setTimeout(() => {
        timers.current.delete(id);
        dispatch({ type: 'accept', requestId: id });
      }, ACCEPT_DELAY_MS));
    },
    removeRequest: (requestId: string, by: 'me' | 'admin') => {
      const t = timers.current.get(requestId);
      if (t) { window.clearTimeout(t); timers.current.delete(requestId); }
      dispatch({ type: 'removeRequest', requestId, by });
    },
    showRoute: (targetId: string) => dispatch({ type: 'showRoute', targetId }),
    deleteUser: (id: string) => dispatch({ type: 'deleteUser', id }),
    addUser: (full_name: string, email: string) => dispatch({ type: 'addUser', full_name, email }),
    reset: () => { clearTimers(); dispatch({ type: 'reset' }); },
  }), [clearTimers]);

  const me = useMemo(() => meAsUser(state), [state]);
  return { state, me, actions };
};

export type CarpoolDemo = ReturnType<typeof useCarpoolDemo>;

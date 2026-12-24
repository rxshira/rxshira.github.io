// Everything DataContext needs from Firestore, in one module it loads with import().
// That keeps the Firestore SDK (the bulk of the JavaScript) out of the entry chunk:
// the page paints first with cached/bundled content, then this chunk connects.
import type { DocumentData } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

export { db, isConfigValid } from './firebase';
export { doc, onSnapshot, runTransaction, disableNetwork, enableNetwork } from 'firebase/firestore';

// ---- one-shot read over plain HTTPS (no streaming) ---------------------------------
// The SDK's listener streams over a long-lived "Listen/channel" connection. Some networks
// (school/corporate proxies, captive portals, some VPNs) break or block that channel while
// ordinary HTTPS requests still work; this read uses Firestore's REST endpoint instead, so
// the page can still show the real content there, and a timed-out save can be checked.
// Same security rules apply (it is an unauthenticated read, like any visitor's).

type RestValue = {
  nullValue?: null; booleanValue?: boolean; integerValue?: string; doubleValue?: number;
  stringValue?: string; timestampValue?: string; referenceValue?: string; bytesValue?: string;
  geoPointValue?: { latitude: number; longitude: number };
  arrayValue?: { values?: RestValue[] }; mapValue?: { fields?: Record<string, RestValue> };
};

const decode = (v: RestValue): unknown => {
  if ('mapValue' in v) return decodeFields(v.mapValue?.fields);
  if ('arrayValue' in v) return (v.arrayValue?.values ?? []).map(decode);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('stringValue' in v) return v.stringValue;
  if ('nullValue' in v) return null;
  // Not used by site/content; kept readable rather than dropped.
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
};
const decodeFields = (fields: Record<string, RestValue> = {}): DocumentData =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

/**
 * Read a document (e.g. 'site/content') straight from the server over HTTPS. Resolves with
 * its data ({} if it doesn't exist); rejects on network/permission errors or after `timeoutMs`.
 */
export const fetchDocOnce = async (docPath: string, timeoutMs = 10000): Promise<DocumentData> => {
  const { projectId, apiKey } = firebaseConfig;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/${docPath}?key=${encodeURIComponent(apiKey)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (res.status === 404) return {};
    if (!res.ok) throw new Error(`Firestore REST read failed: HTTP ${res.status}`);
    const body = await res.json() as { fields?: Record<string, RestValue> };
    return decodeFields(body.fields);
  } finally {
    clearTimeout(timer);
  }
};

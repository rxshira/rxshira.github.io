// Runs before every build (npm run build). Reads the live site content (site/content) from
// Firestore over HTTPS, the same public read any visitor makes, and writes it to
// src/data/snapshot.json. The site paints that snapshot instantly, then switches to the
// live database. No content is written in the code: the snapshot always comes from the
// database, and it is not committed (see .gitignore).
//
// Uses VITE_FIREBASE_PROJECT_ID / VITE_FIREBASE_API_KEY from the environment (the deploy
// workflow sets them) or from .env. If they are missing or the read fails, it writes an
// empty snapshot and the site simply waits for the database.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/data/snapshot.json', import.meta.url));
// Inline images (data: URLs) above this size are left out to keep the page script small;
// they appear when the live content arrives. Photos stored as files are just URLs.
const MAX_INLINE_IMAGE = 4096;

const envFile = () => {
  try {
    return Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8')
      .split('\n').map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean)
      .map(([, k, v]) => [k, v.replace(/^['"]|['"]$/g, '')]));
  } catch {
    return {};
  }
};
const env = { ...envFile(), ...process.env };
const projectId = env.VITE_FIREBASE_PROJECT_ID;
const apiKey = env.VITE_FIREBASE_API_KEY;

const decode = (v) => {
  if ('mapValue' in v) return fields(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('stringValue' in v) return v.stringValue;
  if ('nullValue' in v) return null;
  return v.timestampValue ?? v.referenceValue ?? v.bytesValue ?? v.geoPointValue ?? null;
};
const fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));

const slim = (x) => {
  if (typeof x === 'string') return x.startsWith('data:') && x.length > MAX_INLINE_IMAGE ? '' : x;
  if (Array.isArray(x)) return x.map(slim);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, slim(v)]));
  return x;
};

const write = (data, note) => {
  writeFileSync(OUT, JSON.stringify(data) + '\n');
  console.log(`snapshot-content: ${note}`);
};

const valid = projectId && apiKey && !/placeholder|your[_-]/i.test(projectId + apiKey);
if (!valid) {
  write({}, 'no Firebase config, wrote an empty snapshot (the site will wait for the database)');
} else {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
      `/databases/(default)/documents/site/content?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = slim(fields((await res.json()).fields));
    write(data, `saved ${Object.keys(data).length} fields from the database`);
  } catch (e) {
    if (process.env.CI) {
      // A deploy should never silently ship without content: fail the build instead.
      console.error(`snapshot-content: couldn't read the database (${e.message})`);
      process.exit(1);
    }
    write({}, `couldn't read the database (${e.message}), wrote an empty snapshot`);
  }
}

// Pure helpers for the site/content document: identity, ordering, normalising what
// comes back from the database, and save errors. No React and no Firebase imports.

export type SaveErrorKind =
  | 'conflict'   // the item changed elsewhere since the editor opened it
  | 'missing'    // the item was deleted elsewhere
  | 'duplicate'  // an item with the same key already exists
  | 'auth'       // signed out / token expired / not the admin account
  | 'network'    // couldn't reach the database (or timed out)
  | 'too-large'  // the content document would exceed Firestore's 1 MiB limit
  | 'not-ready'  // live content hasn't loaded yet
  | 'local'      // Firebase isn't configured in this build
  | 'unknown';

export class SaveError extends Error {
  kind: SaveErrorKind;
  constructor(kind: SaveErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = 'SaveError';
  }
}

/** Firestore's hard limit for one document, and the point at which we refuse a save. */
export const DOC_LIMIT_BYTES = 1_048_576;
export const DOC_SAFE_BYTES = 1_000_000;

type Keyed = { id?: unknown; code?: unknown; title?: unknown };

/** Stable identity for any stored item: id, else course code, else title. */
export const keyOf = (x: unknown): string => {
  const k = x as Keyed | null | undefined;
  return String(k?.id ?? k?.code ?? k?.title ?? '');
};

/** Move the item identified by `itemKey` so it lands where `targetKey` currently is. */
export const moveByKey = <T,>(list: T[], itemKey: string, targetKey: string): T[] => {
  const from = list.findIndex(x => keyOf(x) === itemKey);
  const to = list.findIndex(x => keyOf(x) === targetKey);
  if (from === -1 || to === -1 || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

/** JSON with sorted object keys, so two equal objects compare equal. */
export const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter(k => obj[k] !== undefined)
      .sort()
      .map(k => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

export const sameContent = (a: unknown, b: unknown) => stableStringify(a) === stableStringify(b);

/** Approximate stored size of a document (UTF-8 JSON), close to Firestore's own count. */
export const approxDocBytes = (data: unknown): number =>
  new TextEncoder().encode(JSON.stringify(data ?? {})).length;

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 12)
    : Math.random().toString(36).slice(2, 11);

const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);

const str = (x: unknown): string => (typeof x === 'string' ? x : x == null ? '' : String(x));
const strList = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter(v => v != null && v !== '').map(str) : [];

/**
 * Make a stored list safe to render: drop non-objects, coerce the fields the UI
 * relies on, and fill defaults. Never written back on its own.
 */
export const normalizeList = <T,>(raw: unknown, fix: (item: Record<string, unknown>) => T): T[] =>
  Array.isArray(raw) ? raw.filter(isObject).map(fix) : [];

/** Drop items that share an id (guards against duplicates created by earlier bugs). */
export const dedupeByKey = <T,>(arr: T[]): T[] => {
  const seen = new Set<string>();
  return arr.filter(x => {
    const k = keyOf(x);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

export const fixProject = <T,>(p: Record<string, unknown>): T => ({
  ...p,
  id: str(p.id ?? p.title),
  title: str(p.title),
  subtitle: str(p.subtitle),
  timeline: str(p.timeline),
  description: str(p.description),
  techStack: strList(p.techStack),
  links: isObject(p.links) ? p.links : {},
  featured: !!p.featured,
} as T);

export const fixVolunteering = <T,>(v: Record<string, unknown>): T => ({
  ...v,
  id: str(v.id ?? v.title),
  title: str(v.title),
  organization: str(v.organization),
  timeline: str(v.timeline),
  description: str(v.description),
  achievements: strList(v.achievements),
} as T);

export const fixPlain = <T,>(x: Record<string, unknown>): T => x as T;

/** Turn any Firestore/network failure into a SaveError with a message for the admin. */
export const toSaveError = (e: unknown): SaveError => {
  if (e instanceof SaveError) return e;
  const err = e as { code?: string; message?: string } | undefined;
  const code = err?.code || '';
  const msg = err?.message || String(e);
  if (code === 'permission-denied' || code === 'unauthenticated') {
    return new SaveError('auth',
      "The database refused this save. Your sign-in may have expired, or this account isn't the site admin. Sign in again, then retry. Your edits are still here.");
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return new SaveError('network', "Couldn't reach the database. Check your connection and retry.");
  }
  if (code === 'aborted' || code === 'failed-precondition') {
    return new SaveError('network', 'Another save happened at the same moment. Retry.');
  }
  if (/maximum allowed size|exceeds the maximum|too large/i.test(msg) || code === 'resource-exhausted') {
    return new SaveError('too-large',
      'The site content is too big to save (Firestore allows 1 MiB per document). Remove or shrink some uploaded images, then retry.');
  }
  return new SaveError('unknown', `Save failed: ${msg}`);
};

export const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new SaveError('network',
      "The database didn't answer in time. It may or may not have saved: check whether the change shows up in the list before retrying.")), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, err => { clearTimeout(t); reject(err); });
  });

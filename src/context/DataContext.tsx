import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { Project } from '../data/projects';
import type { Course } from '../data/courses';
import type { Award } from '../data/awards';
import type { Volunteering } from '../data/volunteering';
import type { Teaching } from '../data/teaching';
import type { SiteSettings } from '../data/settings';
import type { DocumentData } from 'firebase/firestore';
import { groupCourses } from '../lib/entries';
import { hasFirebaseConfig as isConfigValid } from '../lib/firebaseConfig';
import {
  SaveError, keyOf, moveByKey, sameContent, approxDocBytes, DOC_SAFE_BYTES,
  normalizeList, dedupeByKey, fixProject, fixVolunteering, fixPlain, toSaveError,
} from '../lib/siteContent';

export type { Project, Course, Award, Volunteering, Teaching, SiteSettings };

// No content lives in the code. Before the database answers, the page shows the last
// content this browser received, else the snapshot of the database taken at build time
// (scripts/snapshot-content.mjs; absent in a build without database access).
const SNAPSHOT: DocumentData | null = (() => {
  const mods = import.meta.glob<{ default: DocumentData }>('../data/snapshot.json', { eager: true });
  const data = Object.values(mods)[0]?.default;
  return data && typeof data === 'object' && Object.keys(data).length ? data : null;
})();

export type ListKey = 'projects' | 'work' | 'research';
type StoredKey = ListKey | 'courses' | 'awards' | 'volunteering' | 'teaching' | 'settings';
export type ReorderableKey = Exclude<StoredKey, 'settings'>;

/**
 * - loading: waiting for the first answer from the database (bundled content is shown)
 * - live:    showing the real content; updates arrive in real time
 * - offline: the database didn't answer or refused; bundled (or last received)
 *            content is shown and the listener keeps retrying in the background
 * - local:   this build has no Firebase config
 */
export type SyncStatus = 'loading' | 'live' | 'offline' | 'local';

const FIRST_LOAD_TIMEOUT_MS = 8000;
const SAVE_TIMEOUT_MS = 25000;
const RESUBSCRIBE_DELAYS_MS = [5000, 15000, 60000];
const NUDGE_MIN_INTERVAL_MS = 10000;

interface DataContextType {
  projects: Project[];
  work: Project[];
  research: Project[];
  courses: Course[];
  awards: Award[];
  volunteering: Volunteering[];
  teaching: Teaching[];
  settings: SiteSettings;
  /** True until the first database answer or the load timeout. Content is always renderable. */
  loading: boolean;
  status: SyncStatus;
  /** Approximate size of site/content in bytes (null until loaded). */
  docBytes: number | null;

  // Every mutation re-reads the latest stored content in a transaction and changes
  // only what was asked. They reject with a SaveError (src/lib/siteContent) on failure.
  addItem: (list: ListKey, item: Project) => Promise<void>;
  /**
   * Pass `original` (the item as it was when editing started): it identifies the entry
   * (even if its title/id was edited) and detects concurrent edits. `force` skips the
   * concurrent-edit check ("overwrite").
   */
  updateItem: (list: ListKey, item: Project, original?: Project, force?: boolean) => Promise<void>;
  deleteItem: (list: ListKey, id: string) => Promise<void>;
  moveItem: (from: ListKey, to: ListKey, id: string) => Promise<void>;
  setStar: (list: ListKey, id: string, featured: boolean) => Promise<void>;
  /** Change only these fields of a course matched by its OLD code (so the code itself can be edited). */
  updateCourse: (oldCode: string, changes: Partial<Course>) => Promise<void>;
  /** Move a course one place up (-1) or down (1) within its semester. */
  moveCourse: (code: string, by: 1 | -1) => Promise<void>;
  addCourse: (course: Course) => Promise<void>;
  deleteCourse: (code: string) => Promise<void>;
  updateAward: (award: Award, original?: Award, force?: boolean) => Promise<void>;
  addAward: (award: Award) => Promise<void>;
  /** Awards are identified by id, or by title for older entries (see keyOf). */
  deleteAward: (key: string) => Promise<void>;
  updateVolunteering: (vol: Volunteering, original?: Volunteering, force?: boolean) => Promise<void>;
  addVolunteering: (vol: Volunteering) => Promise<void>;
  deleteVolunteering: (id: string) => Promise<void>;
  updateTeaching: (t: Teaching, original?: Teaching, force?: boolean) => Promise<void>;
  addTeaching: (t: Teaching) => Promise<void>;
  deleteTeaching: (id: string) => Promise<void>;
  /**
   * Field-level settings save: only `changes` are written, on top of the latest stored
   * settings. Pass `base` (settings when editing started) to detect concurrent edits.
   */
  updateSettings: (changes: Partial<SiteSettings>, base?: SiteSettings) => Promise<void>;
  reorderItem: (type: ReorderableKey, startIndex: number, endIndex: number) => Promise<void>;
  /** Reorder among the starred items of a list, leaving unstarred items where they are. */
  reorderFeatured: (list: ListKey, startIndex: number, endIndex: number) => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

// The Firestore SDK is loaded on demand (after the first paint), not bundled into the
// entry chunk: the page renders cached/bundled content meanwhile, exactly as it does
// while waiting for the database's first answer.
type FirestoreClient = typeof import('../lib/firestoreClient');
let firestoreClient: Promise<FirestoreClient> | null = null;
const loadFirestore = (): Promise<FirestoreClient> => {
  if (!firestoreClient) {
    firestoreClient = import('../lib/firestoreClient');
    firestoreClient.catch(() => { firestoreClient = null; }); // a failed chunk load can be retried
  }
  return firestoreClient;
};

const hexToRgb = (hex: string) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? `${parseInt(result[1], 16)} ${parseInt(result[2], 16)} ${parseInt(result[3], 16)}` : '255 0 110';
};

const fixSettings = (raw: unknown): SiteSettings => {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteSettings>;
  return {
    ...s,
    emails: Array.isArray(s.emails) ? s.emails.filter(e => typeof e === 'string') : [],
    aboutLinks: Array.isArray(s.aboutLinks) ? s.aboutLinks.filter(l => l && typeof l === 'object') : [],
    colorHistory: Array.isArray(s.colorHistory) ? s.colorHistory : [],
  } as SiteSettings;
};

// What a field holds when it has never been saved: matches what is displayed.
const fallback: Record<StoredKey, unknown> = {
  projects: [], work: [], research: [], courses: [], awards: [], volunteering: [], teaching: [], settings: {},
};

type Cur = <T = unknown>(k: StoredKey) => T;
type Changes = { [key: string]: unknown };

const fixFor = (k: ReorderableKey) =>
  k === 'volunteering' ? fixVolunteering
    : (k === 'projects' || k === 'work' || k === 'research') ? fixProject
      : fixPlain;

interface DerivedContent {
  projects: Project[]; work: Project[]; research: Project[]; courses: Course[];
  awards: Award[]; volunteering: Volunteering[]; teaching: Teaching[]; settings: SiteSettings;
}

/** Turn stored data (or null = nothing loaded yet) into what the page renders. */
const derive = (stored: DocumentData | null): DerivedContent => {
  const data = stored ?? SNAPSHOT ?? {};
  const list = <T,>(k: StoredKey, fix: (x: Record<string, unknown>) => T) =>
    data[k] !== undefined ? normalizeList<T>(data[k], fix) : [];
  return {
    projects: dedupeByKey(list<Project>('projects', fixProject)),
    work: dedupeByKey(list<Project>('work', fixProject)),
    research: dedupeByKey(list<Project>('research', fixProject)),
    courses: list<Course>('courses', fixPlain),
    awards: list<Award>('awards', fixPlain),
    volunteering: list<Volunteering>('volunteering', fixVolunteering),
    teaching: list<Teaching>('teaching', fixPlain),
    settings: fixSettings(data.settings),
  };
};

// Last content received from the server, kept per browser for the next first paint.
// Display only: it is never used as the base for a save.
const CACHE_KEY = 'site-content-cache-v1';
const readCache = (): DocumentData | null => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};
const writeCache = (json: string) => {
  try {
    localStorage.setItem(CACHE_KEY, json);
  } catch {
    // Storage full or disabled: the cache is optional.
  }
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // First paint uses the last content this browser received (if any), else the
  // bundled fallback, so the page is never blank and rarely shows stale samples.
  const [content, setContent] = useState<DerivedContent>(() => derive(readCache()));
  const { projects, work, research, courses, awards, volunteering, teaching, settings } = content;
  const [loading, setLoading] = useState(isConfigValid);
  const [status, setStatus] = useState<SyncStatus>(isConfigValid ? 'loading' : 'local');
  const [docBytes, setDocBytes] = useState<number | null>(null);

  // True only once real content has arrived from the server (listener or one-shot read).
  // Saving is blocked until then, so nobody edits on top of cached or built-in content.
  // (Saves themselves always re-read the server in a transaction; see `mutate`.)
  const loadedRef = useRef(false);

  useEffect(() => {
    if (!isConfigValid) {
      console.warn('DataContext: Firebase not configured. Showing built-in content.');
      return;
    }

    let unsub: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;
    let client: FirestoreClient | null = null;
    let connected = false;     // the listener's latest snapshot came from the server
    let serverSnaps = 0;       // server snapshots so far (orders one-shot reads against them)
    let lastJson: string | null = null;
    let lastNudge = 0;

    const markStatus = (s: SyncStatus) => {
      connected = s === 'live';
      setStatus(s);
      setLoading(false);
    };

    // Render `data` (skipping identical content, e.g. metadata-only snapshots) and,
    // when it is server content, remember it for the next visit's first paint.
    const show = (data: DocumentData, fromServer: boolean) => {
      const json = JSON.stringify(data);
      if (fromServer) loadedRef.current = true;
      if (json === lastJson) return;
      lastJson = json;
      setContent(derive(data));
      setDocBytes(approxDocBytes(data));
      if (fromServer) writeCache(json);
    };

    // One-shot HTTPS read for when the streaming listener can't connect (networks that
    // block or break Firestore's channel; see firestoreClient.fetchDocOnce). It shows the
    // real content but status stays 'offline': it won't update in real time.
    let readOnceTried = false;
    const readOnce = () => {
      if (disposed || connected || !navigator.onLine) return;
      readOnceTried = true;
      const seq = serverSnaps;
      loadFirestore()
        .then(fs => fs.fetchDocOnce('site/content'))
        .then((data) => {
          if (!disposed && !connected && seq === serverSnaps) show(data, true);
        })
        .catch(err => console.warn('Firestore one-shot read failed:', err));
    };

    // Never leave visitors waiting: after a few seconds stop "loading" and keep showing
    // cached/bundled content while the listener keeps trying.
    const loadTimer = setTimeout(() => {
      if (connected || loadedRef.current) return;
      console.warn('Firestore did not answer in time; showing cached/built-in content meanwhile.');
      markStatus('offline');
    }, FIRST_LOAD_TIMEOUT_MS);

    // A listener that errored (or an SDK chunk that failed to load) is dead; retry with backoff.
    const retry = () => {
      markStatus('offline');
      unsub = null;
      const delay = RESUBSCRIBE_DELAYS_MS[Math.min(attempt, RESUBSCRIBE_DELAYS_MS.length - 1)];
      attempt += 1;
      retryTimer = setTimeout(subscribe, delay);
    };

    const subscribe = () => {
      if (disposed) return;
      loadFirestore().then((fs) => {
        if (disposed) return;
        if (!fs.isConfigValid) {
          // The SDK failed to initialise (see lib/firebase): stay on the shown content.
          markStatus('offline');
          return;
        }
        client = fs;
        listen(fs);
      }, (err) => {
        console.error('Could not load the database client:', err);
        if (!disposed) retry();
      });
    };

    const listen = ({ db, doc, onSnapshot }: FirestoreClient) => {
      // includeMetadataChanges: also report when the SDK loses / regains the server
      // (fromCache flips) without the data changing, so `status` stays truthful.
      unsub = onSnapshot(doc(db, 'site', 'content'), { includeMetadataChanges: true }, (snap) => {
        attempt = 0;
        if (!snap.metadata.fromCache) {
          serverSnaps += 1;
          show(snap.exists() ? snap.data() : {}, true);
          markStatus('live');
          return;
        }
        // From the SDK's cache: it can't reach the server right now. Its (in-memory)
        // cache only ever holds earlier server data of this page; "no document" from an
        // empty cache says nothing about the real content, so keep what is on screen.
        if (snap.exists() && !loadedRef.current) show(snap.data(), false);
        markStatus('offline');
        // The SDK has given up on its first connection attempt(s) (it does so after a
        // failure, or ~10 s without an answer): fetch the real content once another way.
        if (!loadedRef.current && !readOnceTried) readOnce();
      }, (err) => {
        console.error('Firestore sync error:', err);
        retry();
      });
    };
    subscribe();

    // After sleep / a long hidden tab, the SDK may be waiting out a long reconnect backoff
    // (up to a minute). When the page is looked at again and we're not live, reconnect now.
    // (Browser "online" events are already handled by the SDK itself.)
    const nudge = () => {
      if (disposed || connected || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastNudge < NUDGE_MIN_INTERVAL_MS) return;
      lastNudge = now;
      const fs = client;
      if (fs) {
        fs.disableNetwork(fs.db).then(() => fs.enableNetwork(fs.db))
          .catch(err => console.warn('Firestore reconnect failed:', err));
      }
      if (!loadedRef.current) readOnce();
    };
    document.addEventListener('visibilitychange', nudge);

    return () => {
      disposed = true;
      clearTimeout(loadTimer);
      clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', nudge);
      unsub?.();
    };
  }, []);

  // Exposed for debugging/monitoring: <html data-sync="live|loading|offline|local">.
  useEffect(() => {
    document.documentElement.dataset.sync = status;
  }, [status]);

  useEffect(() => {
    if (settings.primaryColor && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(settings.primaryColor)) {
      document.documentElement.style.setProperty('--pink', settings.primaryColor);
      document.documentElement.style.setProperty('--pink-rgb', hexToRgb(settings.primaryColor));
    }
  }, [settings.primaryColor]);

  /**
   * Every save goes through here. It re-reads the LATEST content from the database
   * inside a transaction and applies only the requested change to it, so a stale tab
   * or another device can never overwrite items it doesn't know about. Only the
   * top-level fields returned by `change` are written (merge), never the whole doc.
   * The page updates itself from the database listener once the save commits.
   */
  const mutate = useCallback(async (change: (cur: Cur) => Changes): Promise<void> => {
    if (!isConfigValid) {
      throw new SaveError('local', 'This build has no database connection, so changes cannot be saved.');
    }
    if (!loadedRef.current) {
      throw new SaveError('not-ready', 'Live content has not loaded from the database yet. Wait a moment (or check your connection) and retry.');
    }
    let fs: FirestoreClient;
    try {
      fs = await loadFirestore();
    } catch (e) {
      console.error('Save failed:', e);
      throw new SaveError('network', "Couldn't load the database client. Check your connection and retry.");
    }
    const { db, doc, runTransaction } = fs;
    const ref = doc(db, 'site', 'content');
    // Timeout bookkeeping. A transaction can't be cancelled from outside, but each attempt
    // runs the function below first, so after a timeout every later attempt refuses to run
    // (the SDK may still be queuing or retrying it). Only a commit already sent can land.
    let abandoned = false;
    let committing: Changes | null = null; // what the current attempt sent to commit
    const tx = runTransaction(db, async (t) => {
      committing = null;
      if (abandoned) throw new SaveError('network', 'Save abandoned after its timeout.');
      const snap = await t.get(ref);
      if (abandoned) throw new SaveError('network', 'Save abandoned after its timeout.');
      const data: DocumentData = snap.exists() ? snap.data() : {};
      const cur: Cur = <T,>(k: StoredKey) => (data[k] !== undefined ? data[k] : fallback[k]) as T;
      const changes = change(cur);
      if (Object.keys(changes).length === 0) return;
      const size = approxDocBytes({ ...data, ...changes });
      if (size > DOC_SAFE_BYTES) {
        throw new SaveError('too-large',
          `This change would make the site content about ${Math.round(size / 1024)} KB, over Firestore's 1 MiB limit. Remove or shrink some uploaded images first.`);
      }
      t.set(ref, changes, { merge: true });
      committing = changes;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), SAVE_TIMEOUT_MS); });
    try {
      if (await Promise.race([tx.then(() => 'done' as const), timedOut]) === 'done') return;
    } catch (e) {
      console.error('Save failed:', e);
      throw toSaveError(e);
    } finally {
      clearTimeout(timer);
    }

    // Timed out: from here on the transaction can't start another attempt.
    abandoned = true;
    tx.then(() => console.warn('A save that timed out was committed late.'), () => {});
    const sent = committing as Changes | null;
    if (sent === null) {
      throw new SaveError('network', "The database didn't answer in time, so this was not saved. Check your connection and retry.");
    }
    // A commit is in flight and may or may not land. Look at what the server holds now,
    // over plain HTTPS (independent of the possibly stuck connection).
    let server: DocumentData | null = null;
    try {
      server = await fs.fetchDocOnce('site/content');
    } catch {
      // Unknown: fall through to the "may or may not" message.
    }
    if (server && Object.entries(sent).every(([k, v]) => sameContent(server[k], v))) {
      console.warn('Save confirmed on the server after its timeout.');
      return;
    }
    throw new SaveError('network', server
      ? "The database didn't confirm this save in time, and the change isn't on the server yet. It may still go through in a moment: check whether it shows up in the list before retrying."
      : "The database didn't answer in time. It may or may not have saved: check whether the change shows up in the list before retrying.");
  }, []);

  // ---- generic list helpers -------------------------------------------------------

  const addTo = useCallback(<T,>(k: ReorderableKey, item: T) =>
    mutate(cur => {
      const list = cur<T[]>(k) || [];
      if (list.some(x => keyOf(x) === keyOf(item))) {
        throw new SaveError('duplicate', `An entry with the same ${k === 'courses' ? 'course code' : 'name/id'} ("${keyOf(item)}") already exists.`);
      }
      return { [k]: [item, ...list] };
    }), [mutate]);

  const replaceIn = useCallback(<T,>(k: ReorderableKey, item: T, original?: T, force = false) =>
    mutate(cur => {
      const list = cur<T[]>(k) || [];
      const key = keyOf(original ?? item);
      const idx = list.findIndex(x => keyOf(x) === key);
      if (idx === -1) {
        throw new SaveError('missing', 'This entry no longer exists in the database (it was probably deleted in another tab or device). Use "Add" to recreate it.');
      }
      if (original && !force) {
        // Compare normalised forms so cosmetic differences (field order, defaults) don't count.
        const fix = fixFor(k);
        if (!sameContent(fix(list[idx] as Record<string, unknown>), fix(original as Record<string, unknown>))) {
          throw new SaveError('conflict', 'This entry was changed in another tab or device after you opened it.');
        }
      }
      const newKey = keyOf(item);
      if (newKey !== key && list.some((x, i) => i !== idx && keyOf(x) === newKey)) {
        throw new SaveError('duplicate', `Another entry already uses "${newKey}".`);
      }
      const next = [...list];
      next[idx] = item;
      return { [k]: next };
    }), [mutate]);

  const removeFrom = useCallback((k: ReorderableKey, key: string) =>
    mutate(cur => {
      const list = cur<unknown[]>(k) || [];
      const next = list.filter(x => keyOf(x) !== key);
      return next.length === list.length ? {} : { [k]: next };
    }), [mutate]);

  // ---- public API -----------------------------------------------------------------

  const addItem = useCallback((list: ListKey, item: Project) => addTo(list, item), [addTo]);
  const updateItem = useCallback((list: ListKey, item: Project, original?: Project, force?: boolean) =>
    replaceIn(list, item, original, force), [replaceIn]);
  const deleteItem = useCallback((list: ListKey, id: string) => removeFrom(list, id), [removeFrom]);

  const moveItem = useCallback(async (from: ListKey, to: ListKey, id: string) => {
    if (from === to) return;
    await mutate(cur => {
      const source = cur<Project[]>(from) || [];
      const found = source.find(p => keyOf(p) === id);
      if (!found) throw new SaveError('missing', 'This entry no longer exists in the database.');
      // Auto-unstar when moving to a new section (its star belonged to the old one).
      const item = { ...found, featured: false };
      const target = cur<Project[]>(to) || [];
      if (target.some(p => keyOf(p) === id)) {
        throw new SaveError('duplicate', `The other section already has an entry with the same name/id ("${id}"). Rename one of them first.`);
      }
      return {
        [from]: source.filter(p => keyOf(p) !== id),
        [to]: [item, ...target],
      };
    });
  }, [mutate]);

  const setStar = useCallback((list: ListKey, id: string, featured: boolean) =>
    mutate(cur => {
      const items = cur<Project[]>(list) || [];
      if (!items.some(p => keyOf(p) === id)) throw new SaveError('missing', 'This entry no longer exists in the database.');
      return { [list]: items.map(p => keyOf(p) === id ? { ...p, featured } : p) };
    }), [mutate]);

  // Merged into the course as stored now, so quick edits and edits in another tab add up.
  const updateCourse = useCallback((oldCode: string, changes: Partial<Course>) =>
    mutate(cur => {
      const list = cur<Course[]>('courses') || [];
      const idx = list.findIndex(c => keyOf(c) === oldCode);
      if (idx === -1) throw new SaveError('missing', 'This course no longer exists in the database (it was probably deleted or given a new code in another tab or device).');
      const next = [...list];
      next[idx] = { ...list[idx], ...changes };
      const code = keyOf(next[idx]);
      if (code !== oldCode && list.some((c, i) => i !== idx && keyOf(c) === code)) {
        throw new SaveError('duplicate', `Another course already uses "${code}".`);
      }
      return { courses: next };
    }), [mutate]);
  // Worked out from the list as stored now, so every one of several quick presses counts.
  const moveCourse = useCallback((code: string, by: 1 | -1) =>
    mutate(cur => {
      const list = cur<Course[]>('courses') || [];
      const own = groupCourses(list).find(g => g.courses.some(c => keyOf(c) === code))?.courses ?? [];
      const next = own[own.findIndex(c => keyOf(c) === code) + by];
      return next ? { courses: moveByKey(list, code, keyOf(next)) } : {};
    }), [mutate]);
  const addCourse = useCallback((c: Course) => addTo('courses', c), [addTo]);
  const deleteCourse = useCallback((code: string) => removeFrom('courses', code), [removeFrom]);

  const updateAward = useCallback((a: Award, original?: Award, force?: boolean) => replaceIn('awards', a, original, force), [replaceIn]);
  const addAward = useCallback((a: Award) => addTo('awards', a), [addTo]);
  const deleteAward = useCallback((key: string) => removeFrom('awards', key), [removeFrom]);

  const updateVolunteering = useCallback((v: Volunteering, original?: Volunteering, force?: boolean) => replaceIn('volunteering', v, original, force), [replaceIn]);
  const addVolunteering = useCallback((v: Volunteering) => addTo('volunteering', v), [addTo]);
  const deleteVolunteering = useCallback((id: string) => removeFrom('volunteering', id), [removeFrom]);

  const updateTeaching = useCallback((t: Teaching, original?: Teaching, force?: boolean) => replaceIn('teaching', t, original, force), [replaceIn]);
  const addTeaching = useCallback((t: Teaching) => addTo('teaching', t), [addTo]);
  const deleteTeaching = useCallback((id: string) => removeFrom('teaching', id), [removeFrom]);

  const updateSettings = useCallback((changes: Partial<SiteSettings>, base?: SiteSettings) =>
    mutate(cur => {
      const keys = Object.keys(changes) as (keyof SiteSettings)[];
      if (keys.length === 0) return {};
      const stored = fixSettings(cur('settings'));
      if (base) {
        const clashes = keys.filter(k =>
          !sameContent(stored[k], base[k]) && !sameContent(stored[k], changes[k]));
        if (clashes.length > 0) {
          throw new SaveError('conflict', `These settings were changed in another tab or device after you started editing: ${clashes.join(', ')}.`);
        }
      }
      // Rebuilt from the LATEST stored settings plus only the fields edited here.
      const raw = cur<Record<string, unknown> | undefined>('settings') || {};
      return { settings: { ...raw, ...changes } };
    }), [mutate]);

  const reorderItem = useCallback(async (type: ReorderableKey, startIndex: number, endIndex: number) => {
    const shown: Record<ReorderableKey, unknown[]> = { projects, work, research, courses, awards, volunteering, teaching };
    const list = shown[type];
    if (!list || !list[startIndex] || !list[endIndex]) return;
    const itemKey = keyOf(list[startIndex]);
    const targetKey = keyOf(list[endIndex]);
    await mutate(cur => ({ [type]: moveByKey(cur<unknown[]>(type) || [], itemKey, targetKey, startIndex < endIndex) }));
  }, [mutate, projects, work, research, courses, awards, volunteering, teaching]);

  const reorderFeatured = useCallback(async (list: ListKey, startIndex: number, endIndex: number) => {
    const shown = { projects, work, research }[list].filter(p => p.featured);
    if (!shown[startIndex] || !shown[endIndex]) return;
    const itemKey = keyOf(shown[startIndex]);
    const targetKey = keyOf(shown[endIndex]);
    await mutate(cur => {
      const latest = cur<Project[]>(list) || [];
      // Swap within the starred items' own slots, so unstarred items don't move.
      const slots = latest.map((p, i) => (p?.featured ? i : -1)).filter(i => i !== -1);
      const starred = moveByKey(slots.map(i => latest[i]), itemKey, targetKey, startIndex < endIndex);
      const next = [...latest];
      slots.forEach((slot, j) => { next[slot] = starred[j]; });
      return { [list]: next };
    });
  }, [mutate, projects, work, research]);

  const value = useMemo<DataContextType>(() => ({
    projects, work, research, courses, awards, volunteering, teaching, settings,
    loading, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    updateCourse, moveCourse, addCourse, deleteCourse,
    updateAward, addAward, deleteAward,
    updateVolunteering, addVolunteering, deleteVolunteering,
    updateTeaching, addTeaching, deleteTeaching,
    updateSettings, reorderItem, reorderFeatured,
  }), [projects, work, research, courses, awards, volunteering, teaching, settings,
    loading, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    updateCourse, moveCourse, addCourse, deleteCourse,
    updateAward, addAward, deleteAward,
    updateVolunteering, addVolunteering, deleteVolunteering,
    updateTeaching, addTeaching, deleteTeaching,
    updateSettings, reorderItem, reorderFeatured]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) throw new Error('useData must be used within a DataProvider');
  return context;
};

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { projects as sampleItems, Project } from '../data/projects';
import { courses as initialCourses, Course } from '../data/courses';
import { awards as initialAwards, Award } from '../data/awards';
import { volunteering as initialVolunteering, Volunteering } from '../data/volunteering';
import { teaching as initialTeaching, Teaching } from '../data/teaching';
import { settings as initialSettings, SiteSettings } from '../data/settings';
import type { DocumentData } from 'firebase/firestore';
import { hasFirebaseConfig as isConfigValid } from '../lib/firebaseConfig';
import {
  SaveError, keyOf, moveByKey, sameContent, approxDocBytes, DOC_SAFE_BYTES,
  normalizeList, dedupeByKey, fixProject, fixVolunteering, fixPlain, toSaveError, withTimeout,
} from '../lib/siteContent';

export type { Project, Course, Award, Volunteering, Teaching, SiteSettings };

// Sample data is pre-sorted so all three sections are visible before the database
// answers. A section hides itself automatically when it has no items.
const initialWork = sampleItems.filter(p => ['ligo'].includes(p.id));
const initialResearch = sampleItems.filter(p => ['avltrees', 'specml'].includes(p.id));
const initialProjects = sampleItems.filter(p => ['robograder', 'asteria1'].includes(p.id));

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
  /** Update a course matched by its OLD code (so the code itself can be edited). */
  updateCourse: (oldCode: string, course: Course) => Promise<void>;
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
    ...initialSettings,
    ...s,
    emails: Array.isArray(s.emails) ? s.emails.filter(e => typeof e === 'string') : initialSettings.emails,
    aboutLinks: Array.isArray(s.aboutLinks) ? s.aboutLinks.filter(l => l && typeof l === 'object') : [],
    colorHistory: Array.isArray(s.colorHistory) ? s.colorHistory : initialSettings.colorHistory,
  };
};

// What a field holds when it has never been saved: matches what is displayed.
const fallback: Record<StoredKey, unknown> = {
  projects: initialProjects, work: [], research: [], courses: initialCourses,
  awards: initialAwards, volunteering: initialVolunteering, teaching: initialTeaching,
  settings: initialSettings,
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
const derive = (data: DocumentData | null): DerivedContent => {
  if (!data) {
    return {
      projects: initialProjects, work: initialWork, research: initialResearch, courses: initialCourses,
      awards: initialAwards, volunteering: initialVolunteering, teaching: initialTeaching, settings: initialSettings,
    };
  }
  // Display-only fallbacks: nothing here is ever written back automatically.
  const list = <T,>(k: StoredKey, fix: (x: Record<string, unknown>) => T, fb: T[]) =>
    data[k] !== undefined ? normalizeList<T>(data[k], fix) : fb;
  return {
    projects: dedupeByKey(list<Project>('projects', fixProject, initialProjects)),
    // Work/Research come only from the DB once loaded: never fall back to sample data.
    work: dedupeByKey(list<Project>('work', fixProject, [])),
    research: dedupeByKey(list<Project>('research', fixProject, [])),
    courses: list<Course>('courses', fixPlain, initialCourses),
    awards: list<Award>('awards', fixPlain, initialAwards),
    volunteering: list<Volunteering>('volunteering', fixVolunteering, initialVolunteering),
    teaching: list<Teaching>('teaching', fixPlain, initialTeaching),
    settings: data.settings !== undefined ? fixSettings(data.settings) : initialSettings,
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
const writeCache = (data: DocumentData) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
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

  // True only once the real content has arrived from the server. Saving is blocked
  // until then, so cached or built-in content can never be written over real data.
  const loadedRef = useRef(false);

  const apply = useCallback((data: DocumentData, fromServer: boolean) => {
    setContent(derive(data));
    setDocBytes(approxDocBytes(data));
    if (fromServer) writeCache(data);
  }, []);

  useEffect(() => {
    if (!isConfigValid) {
      console.warn('DataContext: Firebase not configured. Showing built-in content.');
      return;
    }

    let unsub: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;

    // Never leave visitors waiting: after a few seconds stop "loading" and keep
    // showing the bundled content while the listener keeps trying.
    const loadTimer = setTimeout(() => {
      if (!loadedRef.current) {
        console.warn('Firestore did not answer in time; showing built-in content.');
        setStatus('offline');
        setLoading(false);
      }
    }, FIRST_LOAD_TIMEOUT_MS);

    // A listener that errored (or an SDK chunk that failed to load) is dead; retry with backoff.
    const retry = () => {
      setStatus('offline');
      setLoading(false);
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
          setStatus('offline');
          setLoading(false);
          return;
        }
        listen(fs);
      }, (err) => {
        console.error('Could not load the database client:', err);
        if (!disposed) retry();
      });
    };

    const listen = ({ db, doc, onSnapshot }: FirestoreClient) => {
      unsub = onSnapshot(doc(db, 'site', 'content'), (snap) => {
        attempt = 0;
        // An offline client reports "no document" from its empty cache. That says
        // nothing about the real content, so keep what is on screen.
        if (snap.metadata.fromCache && !snap.exists()) return;
        apply(snap.exists() ? snap.data() : {}, !snap.metadata.fromCache);
        if (!snap.metadata.fromCache) {
          loadedRef.current = true;
          setStatus('live');
        } else if (!loadedRef.current) {
          setStatus('offline');
        }
        setLoading(false);
      }, (err) => {
        console.error('Firestore sync error:', err);
        retry();
      });
    };
    subscribe();

    return () => {
      disposed = true;
      clearTimeout(loadTimer);
      clearTimeout(retryTimer);
      unsub?.();
    };
  }, [apply]);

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
    try {
      const { db, doc, runTransaction } = await loadFirestore();
      const ref = doc(db, 'site', 'content');
      await withTimeout(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const data: DocumentData = snap.exists() ? snap.data() : {};
        const cur: Cur = <T,>(k: StoredKey) => (data[k] !== undefined ? data[k] : fallback[k]) as T;
        const changes = change(cur);
        if (Object.keys(changes).length === 0) return;
        const size = approxDocBytes({ ...data, ...changes });
        if (size > DOC_SAFE_BYTES) {
          throw new SaveError('too-large',
            `This change would make the site content about ${Math.round(size / 1024)} KB, over Firestore's 1 MiB limit. Remove or shrink some uploaded images first.`);
        }
        tx.set(ref, changes, { merge: true });
      }), SAVE_TIMEOUT_MS);
    } catch (e) {
      console.error('Save failed:', e);
      throw toSaveError(e);
    }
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

  const replaceIn = useCallback(<T,>(k: ReorderableKey, item: T, original?: T, matchKey?: string, force = false) =>
    mutate(cur => {
      const list = cur<T[]>(k) || [];
      const key = matchKey ?? keyOf(original ?? item);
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
    replaceIn(list, item, original, undefined, force), [replaceIn]);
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

  const updateCourse = useCallback((oldCode: string, c: Course) => replaceIn('courses', c, undefined, oldCode), [replaceIn]);
  const addCourse = useCallback((c: Course) => addTo('courses', c), [addTo]);
  const deleteCourse = useCallback((code: string) => removeFrom('courses', code), [removeFrom]);

  const updateAward = useCallback((a: Award, original?: Award, force?: boolean) => replaceIn('awards', a, original, undefined, force), [replaceIn]);
  const addAward = useCallback((a: Award) => addTo('awards', a), [addTo]);
  const deleteAward = useCallback((key: string) => removeFrom('awards', key), [removeFrom]);

  const updateVolunteering = useCallback((v: Volunteering, original?: Volunteering, force?: boolean) => replaceIn('volunteering', v, original, undefined, force), [replaceIn]);
  const addVolunteering = useCallback((v: Volunteering) => addTo('volunteering', v), [addTo]);
  const deleteVolunteering = useCallback((id: string) => removeFrom('volunteering', id), [removeFrom]);

  const updateTeaching = useCallback((t: Teaching, original?: Teaching, force?: boolean) => replaceIn('teaching', t, original, undefined, force), [replaceIn]);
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
    await mutate(cur => ({ [type]: moveByKey(cur<unknown[]>(type) || [], itemKey, targetKey) }));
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
      const starred = moveByKey(slots.map(i => latest[i]), itemKey, targetKey);
      const next = [...latest];
      slots.forEach((slot, j) => { next[slot] = starred[j]; });
      return { [list]: next };
    });
  }, [mutate, projects, work, research]);

  const value = useMemo<DataContextType>(() => ({
    projects, work, research, courses, awards, volunteering, teaching, settings,
    loading, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    updateCourse, addCourse, deleteCourse,
    updateAward, addAward, deleteAward,
    updateVolunteering, addVolunteering, deleteVolunteering,
    updateTeaching, addTeaching, deleteTeaching,
    updateSettings, reorderItem, reorderFeatured,
  }), [projects, work, research, courses, awards, volunteering, teaching, settings,
    loading, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    updateCourse, addCourse, deleteCourse,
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

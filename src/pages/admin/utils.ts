// Non-component helpers for the admin (kept apart from the .tsx files so fast refresh works).
import { buildTopics, buildAboutLinks, type ContentLists, type Entry, type EntryDisplay, type Fact, type AboutLink } from '../../lib/entries';
import { keyOf, type SaveError } from '../../lib/siteContent';
import { safeHref } from '../../lib/safeUrl';
import type { SiteSettings } from '../../data/settings';

export type EntryList = keyof ContentLists;

export interface Draft<T> { item: T; original: T | null }
export interface Notice {
  kind: 'saving' | 'saved' | 'error';
  text: string;
  retry?: () => void;
  error?: SaveError;
}

export const MAX_FACTS = 4;

export const byteSize = (s?: string) => (s ? Math.round((s.length * 3) / 4 / 1024) : 0);

/** Check every user-entered URL before saving, so a typo doesn't become a dead link. */
export const badUrls = (pairs: [string, string | undefined][]) =>
  pairs.filter(([, v]) => v && v.trim() && !safeHref(v)).map(([k]) => k);

/**
 * Resize a chosen image client-side and hand back a compact JPEG data URL, so it fits
 * in the single Firestore content doc (shared 1 MiB limit for ALL content).
 */
export const resizeImage = (file: File, maxSize: number, quality: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file isn't an image the browser can open."));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Image resizing is not supported in this browser.'));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  });

/** Trimmed display fields with empty ones dropped; undefined when nothing is set. */
const cleanDisplay = (d: EntryDisplay | undefined): EntryDisplay | undefined => {
  if (!d) return undefined;
  const out: EntryDisplay = {};
  const short = d.short?.trim();
  const meta = d.meta?.trim();
  const linkLabel = d.linkLabel?.trim();
  const facts = (d.facts || [])
    .map((f) => ({ k: (f.k || '').trim(), v: (f.v || '').trim() }))
    .filter((f) => f.k || f.v)
    .slice(0, MAX_FACTS);
  if (short) out.short = short;
  if (meta) out.meta = meta;
  if (d.sky) out.sky = d.sky;
  if (Array.isArray(d.facts)) out.facts = facts;
  if (linkLabel) out.linkLabel = linkLabel;
  return Object.keys(out).length ? out : undefined;
};

/**
 * The item with its `display` cleaned, or removed entirely when empty. Firestore refuses
 * `undefined` values, so the key is deleted rather than set to undefined.
 */
export const withCleanDisplay = <T extends { display?: EntryDisplay }>(item: T): T => {
  const next = { ...item };
  const d = cleanDisplay(item.display);
  if (d) next.display = d;
  else delete next.display;
  return next;
};

const withoutDisplay = <T extends { display?: EntryDisplay }>(item: T): T => {
  const next = { ...item };
  delete next.display;
  return next;
};

export interface EntryPreview {
  /** How the entry shows with the edits so far. */
  live: Entry;
  /** How it would show with no display fields set: the values used for anything left blank. */
  fallback: Entry;
}

/**
 * Preview a draft as the public site would render it, using the same adapter the site
 * uses, with the draft in place of its saved version (or appended when new).
 */
export const previewEntry = <T extends { id?: string; title: string; display?: EntryDisplay }>(
  lists: ContentLists, list: EntryList, item: T, original: T | null,
): EntryPreview | null => {
  const sourceId = item.id || item.title;
  const find = (candidate: T) => {
    const arr = [...(lists[list] as unknown as T[])];
    const at = original ? arr.findIndex((x) => keyOf(x) === keyOf(original)) : -1;
    if (at >= 0) arr[at] = candidate; else arr.push(candidate);
    const entries = buildTopics({ ...lists, [list]: arr }).flatMap((t) => t.entries);
    return entries.find((e) => e.source.list === list && 'id' in e.source && e.source.id === sourceId);
  };
  const live = find(withCleanDisplay(item));
  const fallback = find(withoutDisplay(item));
  return live && fallback ? { live, fallback } : null;
};

type StoredLink = NonNullable<SiteSettings['aboutLinks']>[number];

/** The same, for one About-page link. */
export const previewAboutLink = (settings: SiteSettings, index: number, link: StoredLink): EntryPreview | null => {
  const find = (candidate: StoredLink) => {
    const links = [...(settings.aboutLinks || [])];
    links[index] = candidate;
    return buildAboutLinks({ ...settings, aboutLinks: links })
      .find((e) => e.source.list === 'aboutLinks' && e.source.index === index);
  };
  const bare: AboutLink = { label: link.label, url: link.url };
  const live = find(cleanAboutLink(link));
  const fallback = find(bare);
  return live && fallback ? { live, fallback } : null;
};

/** About link with blank optional fields removed (no undefined values for Firestore). */
export const cleanAboutLink = (l: StoredLink): StoredLink => {
  const out: StoredLink = { label: (l.label || '').trim(), url: (l.url || '').trim() };
  const meta = l.meta?.trim();
  const body = l.body?.trim();
  const linkLabel = l.linkLabel?.trim();
  if (meta) out.meta = meta;
  if (body) out.body = body;
  if (l.sky) out.sky = l.sky;
  if (linkLabel) out.linkLabel = linkLabel;
  return out;
};

export const emptyFact = (): Fact => ({ k: '', v: '' });

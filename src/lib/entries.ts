/**
 * Redesign ("constellations") data layer.
 *
 * The stored content (site/content in Firestore) keeps its existing shape. Each item may
 * carry an optional `display` object with the redesign-only fields (short title, hover
 * headline, constellation, facts, link label). Anything missing falls back to the text the
 * redesign was drawn with (src/data/redesign/entries.json), then to sensible defaults, so
 * the site looks right before anything is edited.
 *
 * Public pages render `Entry` objects from buildTopics()/buildAboutLinks(); the admin edits
 * `display` on the underlying item.
 */
import constellationsJson from '../data/redesign/constellations.json';
import type { Project } from '../data/projects';
import type { Award } from '../data/awards';
import type { Volunteering } from '../data/volunteering';
import type { Teaching } from '../data/teaching';
import type { SiteSettings } from '../data/settings';
import { safeHref, safeImageSrc, safeSpotifyEmbed } from './safeUrl';

export interface Fact { k: string; v: string }

/** A photo stored on a project (uploaded to Firebase Storage under site-photos/). */
export interface Photo {
  url: string;
  /** Storage path, so removing the photo can delete the file. */
  path?: string;
  alt?: string;
  w?: number;
  h?: number;
}

/** A photo ready to render: a sanitized src plus alt text. */
export interface EntryPhoto { src: string; alt: string; w?: number; h?: number }

/** Optional redesign fields stored on a content item, under `display`. */
export interface EntryDisplay {
  /** Short name shown in the topic lists (e.g. "SWE Intern, IBM"). Defaults to the title. */
  short?: string;
  /** One-line headline shown on hover. */
  meta?: string;
  /** Constellation preset name, a key of CONSTELLATIONS. */
  sky?: string;
  /** Up to ~4 label/value pairs shown large in the detail panel. */
  facts?: Fact[];
  /** Text of the link in the detail panel (e.g. "View on GitHub"). */
  linkLabel?: string;
}

export interface Constellation {
  name: string;
  /** [x, y] positions, 0..1. At most 12. */
  stars: [number, number][];
  /** Pairs of star indexes to connect. */
  lines: [number, number][];
}

export const CONSTELLATIONS = constellationsJson as unknown as Record<string, Constellation>;
export const SKY_NAMES = Object.keys(CONSTELLATIONS);

export const TOPICS = ['Experience', 'Research', 'Projects', 'Teaching', 'Honors', 'Leadership'] as const;
export type TopicName = typeof TOPICS[number];

/** Which stored list an entry came from, so the admin can find it again. */
export type EntrySource =
  | { list: 'work' | 'research' | 'projects'; id: string }
  | { list: 'teaching' | 'volunteering'; id: string }
  | { list: 'awards'; id: string }
  | { list: 'aboutLinks'; index: number };

/** What the public pages render. */
export interface Entry {
  /** Unique across the page; use it for selection and React keys. */
  key: string;
  topic: TopicName | 'Links';
  /** Short name in lists. */
  title: string;
  /** Hover headline. */
  meta: string;
  /** Full name, the detail panel heading. */
  full: string;
  /** Subheading in the detail panel (role, org, date). */
  org: string;
  body: string;
  /** Comma-separated. */
  tags: string;
  facts: Fact[];
  /** Photos shown under the facts, above the tags. */
  photos: EntryPhoto[];
  /** Link text; empty when there is no link. */
  link: string;
  /** Sanitized URL ('' when none). */
  url: string;
  /** Constellation name; always a key of CONSTELLATIONS. */
  sky: string;
  /** Starred in the admin: sorts first among a topic's top 3. */
  featured: boolean;
  /** Spotify embed URL for the About page player ('' when none). */
  player: string;
  source: EntrySource;
}

export interface Topic {
  name: TopicName;
  entries: Entry[];
  /** Up to 4 entries show all; with 5+, the first 3 (starred first) and "See more". */
  shown: Entry[];
  hasMore: boolean;
}

// ---------------------------------------------------------------- defaults
/**
 * Optional suggestions for an item's display fields, looked up by its full name. The public
 * site passes none: it shows only what is stored. The admin's one-time "save built-in
 * content" step passes the design file's suggestions so they can be written to the database.
 */
export interface DisplaySuggestion {
  title: string; meta: string; sky: string; facts: Fact[]; link: string;
}
export type SuggestFor = (full: string) => DisplaySuggestion | undefined;

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** A constellation for an item with none set: stable, and avoids ones already used. */
const pickSky = (seed: string, used: Set<string>) => {
  const free = SKY_NAMES.filter((n) => !used.has(n));
  const pool = free.length ? free : SKY_NAMES;
  return pool[hash(seed) % pool.length];
};

const linkLabelFor = (p: Project) =>
  p.links?.website ? 'Visit website' : p.links?.github ? 'View on GitHub' : p.links?.video ? 'Watch video' : '';

const statsFacts = (p: Project): Fact[] => p.stats ? [
  { k: 'Max altitude', v: `${p.stats.maxAltitude.ft} ft` },
  { k: 'Max velocity', v: `${p.stats.maxVelocity.mph} mph` },
  { k: 'Max G forces', v: `${p.stats.maxG} Gs` },
] : [];

type Draft = Omit<Entry, 'sky' | 'key'> & { sky?: string; seed: string };

const withDisplay = (base: Omit<Draft, 'title' | 'meta' | 'facts' | 'link'> & { defaultMeta: string; defaultFacts: Fact[]; defaultLink: string },
  display: EntryDisplay | undefined, suggest?: SuggestFor): Draft => {
  const d = suggest?.(base.full);
  const { defaultMeta, defaultFacts, defaultLink, ...rest } = base;
  const facts = display?.facts?.filter((f) => f && (f.k || f.v)) ?? [];
  return {
    ...rest,
    title: display?.short?.trim() || d?.title || base.full,
    meta: display?.meta?.trim() || d?.meta || defaultMeta,
    // A facts list saved from the admin wins, even an empty one (= show no facts).
    facts: Array.isArray(display?.facts) ? facts : (d?.facts?.length ? d.facts : defaultFacts),
    link: base.url ? (display?.linkLabel?.trim() || d?.link || defaultLink || 'Open link') : '',
    sky: display?.sky && CONSTELLATIONS[display.sky] ? display.sky : (d?.sky && CONSTELLATIONS[d.sky] ? d.sky : undefined),
  };
};

type WithDisplay<T> = T & { display?: EntryDisplay };

/**
 * A project's photos: its `photos` list once one has been saved from the admin (even an
 * empty one), else the older single `imagePath` image.
 */
export const projectPhotos = (p: Pick<Project, 'imagePath' | 'title'> & { photos?: Photo[] }): Photo[] => {
  if (Array.isArray(p.photos)) return p.photos;
  const legacy = p.imagePath?.trim();
  if (!legacy) return [];
  return [{ url: legacy }];
};

const toEntryPhotos = (photos: Photo[], full: string): EntryPhoto[] =>
  photos.flatMap((ph, i) => {
    const src = safeImageSrc(ph.url);
    if (!src) return [];
    const alt = ph.alt?.trim() || (photos.length > 1 ? `${full}, photo ${i + 1}` : full);
    return [{ src, alt, w: ph.w, h: ph.h }];
  });

const fromProject = (p: WithDisplay<Project>, topic: TopicName, list: 'work' | 'research' | 'projects', suggest?: SuggestFor): Draft => {
  const url = safeHref(p.links?.website || p.links?.github || p.links?.video || '') || '';
  return withDisplay({
    topic, full: p.title, org: p.subtitle || '', body: p.description || '',
    tags: (p.techStack || []).join(', '), url, featured: !!p.featured, player: '',
    photos: toEntryPhotos(projectPhotos(p), p.title),
    source: { list, id: p.id }, seed: `${list}:${p.id}`,
    defaultMeta: p.subtitle || p.timeline || '', defaultFacts: statsFacts(p), defaultLink: linkLabelFor(p),
  }, p.display, suggest);
};

const fromTeaching = (t: WithDisplay<Teaching>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Teaching', full: t.title, org: [t.role, t.organization].filter(Boolean).join(', '),
  body: [t.timeline, t.description].filter(Boolean).join('. '), tags: '', url: '', featured: false, player: '', photos: [],
  source: { list: 'teaching', id: t.id }, seed: `teaching:${t.id}`,
  defaultMeta: t.role || t.organization || '', defaultFacts: [], defaultLink: '',
}, t.display, suggest);

const fromAward = (a: WithDisplay<Award>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Honors', full: a.title, org: a.date || '', body: a.description || '', tags: '', url: '',
  featured: false, player: '', photos: [], source: { list: 'awards', id: a.id || a.title }, seed: `awards:${a.id || a.title}`,
  defaultMeta: a.date || '', defaultFacts: [], defaultLink: '',
}, a.display, suggest);

const fromVolunteering = (v: WithDisplay<Volunteering>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Leadership', full: v.title, org: v.organization || v.role || '',
  body: [v.timeline, v.description, ...(v.achievements || [])].filter(Boolean).join('. '),
  tags: '', url: safeHref(v.link || '') || '', featured: false, player: '', photos: [],
  source: { list: 'volunteering', id: v.id }, seed: `volunteering:${v.id}`,
  defaultMeta: v.organization || v.role || '', defaultFacts: [], defaultLink: 'Visit website',
}, v.display, suggest);

/** Give every draft a unique key and a constellation (set, designed, or picked). */
const finish = (drafts: Draft[]): Entry[] => {
  const used = new Set(drafts.map((d) => d.sky).filter(Boolean) as string[]);
  const keys = new Set<string>();
  return drafts.map(({ seed, ...d }) => {
    const sky = d.sky ?? pickSky(seed, used);
    used.add(sky);
    let key = seed;
    for (let i = 2; keys.has(key); i++) key = `${seed}~${i}`;
    keys.add(key);
    return { ...d, sky, key };
  });
};

export interface ContentLists {
  work: Project[]; research: Project[]; projects: Project[];
  teaching: Teaching[]; awards: Award[]; volunteering: Volunteering[];
}

/** The six homepage topics, in display order, from the stored content. */
export const buildTopics = (c: ContentLists, suggest?: SuggestFor): Topic[] => {
  const drafts: Draft[] = [
    ...c.work.map((p) => fromProject(p, 'Experience', 'work', suggest)),
    ...c.research.map((p) => fromProject(p, 'Research', 'research', suggest)),
    ...c.projects.map((p) => fromProject(p, 'Projects', 'projects', suggest)),
    ...c.teaching.map((t) => fromTeaching(t, suggest)),
    ...c.awards.map((a) => fromAward(a, suggest)),
    ...c.volunteering.map((v) => fromVolunteering(v, suggest)),
  ];
  const all = finish(drafts);
  return TOPICS.map((name) => {
    const entries = all.filter((e) => e.topic === name);
    const hasMore = entries.length > 4;
    const starredFirst = [...entries.filter((e) => e.featured), ...entries.filter((e) => !e.featured)];
    return { name, entries, hasMore, shown: hasMore ? starredFirst.slice(0, 3) : entries };
  });
};

/** One link on the About page, as stored in settings.aboutLinks. */
export interface AboutLink {
  label: string;
  url: string;
  meta?: string;
  body?: string;
  sky?: string;
  linkLabel?: string;
}

/** The About page's Links list: stored links, then the Spotify player if a playlist is set. */
export const buildAboutLinks = (s: SiteSettings): Entry[] => {
  const links = (s.aboutLinks || []) as AboutLink[];
  const drafts: Draft[] = links.map((l, index) => {
    const url = safeHref(l.url || '') || '';
    return {
      topic: 'Links', title: l.label, meta: l.meta || '', full: l.label, org: l.meta || '', body: l.body || '',
      tags: '', facts: [], link: url ? (l.linkLabel || `Open ${l.label}`) : '', url, featured: false, player: '', photos: [],
      sky: l.sky && CONSTELLATIONS[l.sky] ? l.sky : undefined, source: { list: 'aboutLinks', index }, seed: `link:${index}:${l.label}`,
    };
  });
  const player = safeSpotifyEmbed(s.spotifyLink || '') || '';
  if (player) {
    drafts.push({
      topic: 'Links', title: 'Spotify', meta: s.musicCaption || '', full: 'Spotify', org: s.musicCaption || '',
      body: '', tags: '', facts: [], link: '', url: '', featured: false, player, photos: [], sky: 'music',
      source: { list: 'aboutLinks', index: -1 }, seed: 'link:spotify',
    });
  }
  return finish(drafts);
};

/** The About text the site shows: the About text field, else the older `aboutMe` field. */
export const aboutTextOf = (s: SiteSettings): string =>
  s.aboutMarkdown?.trim() ? s.aboutMarkdown : ((s as { aboutMe?: string }).aboutMe || '');

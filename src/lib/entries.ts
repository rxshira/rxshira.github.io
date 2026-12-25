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
import type { Course } from '../data/courses';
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

/** A paper or other file on a project: a PDF uploaded under site-papers/, or a link. */
export interface Paper {
  /** Link text; "Read the paper" if empty. */
  label: string;
  url: string;
  /** Storage path of an uploaded one, so removing it can delete the file. */
  path?: string;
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
/** The homepage sky also has an arm for education. */
export type SectionName = TopicName | 'Education';

/** Which stored list an entry came from, so the admin can find it again. */
export type EntrySource =
  | { list: 'work' | 'research' | 'projects'; id: string }
  | { list: 'teaching' | 'volunteering'; id: string }
  | { list: 'awards'; id: string }
  | { list: 'aboutLinks'; index: number }
  | { list: 'courses'; group: string };

/** What the public pages render. */
export interface Entry {
  /** Unique across the page; use it for selection and React keys. */
  key: string;
  topic: SectionName | 'Links';
  /** Short name in lists. */
  title: string;
  /** Hover headline. */
  meta: string;
  /** Full name, the detail panel heading. */
  full: string;
  /** Subheading in the detail panel (role, organization). */
  org: string;
  /** When, as shown above the detail panel heading (formatted by formatDate); '' if none. */
  date: string;
  body: string;
  /** Comma-separated. */
  tags: string;
  facts: Fact[];
  /** Photos shown under the facts, above the tags. */
  photos: EntryPhoto[];
  /** Papers and files, with sanitized URLs. */
  papers?: Paper[];
  /** Link text; empty when there is no link. */
  link: string;
  /** Sanitized URL ('' when none). */
  url: string;
  /** Constellation name; always a key of CONSTELLATIONS. */
  sky: string;
  /** A shape of its own, drawn instead of `sky`: a semester, its stars coloured ("r,g,b") and sized by age. */
  cluster?: Constellation & { color: string; size: number };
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

/** Never handed out automatically: these came later, and a longer list would reshuffle everyone's picks. */
const BY_NAME_ONLY = new Set(['sigma', 'bell-curve', 'question', 'weave']);
const AUTO_SKIES = SKY_NAMES.filter((n) => !BY_NAME_ONLY.has(n));

/** What a subject looks like in the sky, most particular first. For items with no constellation chosen in the admin. */
const SUBJECTS: [RegExp, string][] = [
  [/\bplaid\b/, 'weave'], [/sparrow/, 'sparrow'], [/lovelace|punch.?card/, 'punch-card'], [/carpool|ride.?shar/, 'carpool'],
  [/cubesat|satellite/, 'cubesat'], [/interferomet|gravitational|\blaser/, 'interferometer'], [/spectr(al|um|omet)/, 'spectrum'],
  [/rocket/, 'rocket'], [/\bavl\b|search tree/, 'avl-tree'], [/orchestrat/, 'orchestrator'], [/neural|machine learning/, 'neural-net'],
  [/robo.*\bgrader|robot path|path planning/, 'robot-path'], [/robot/, 'robot'],
  [/functional programming|lambda/, 'lambda'], [/\btypes?\b|\bproofs?\b|\blogic(al)?\b/, 'turnstile'],
  [/scholarship/, 'star'], [/nominee|judging|finalist/, 'trophy'], [/nasa|\bspace\b|planet/, 'planet'], [/award|prize|medal/, 'trophy'],
  [/council|debate|speech|speaker/, 'speech'], [/outreach|civil eng/, 'bridge'], [/foundation|global|international/, 'globe'],
  [/music|\bsong/, 'music'], [/photo/, 'camera'], [/\bgame/, 'gamepad'], [/telescope|astronom/, 'telescope'], [/security|crypto/, 'lock'], [/database/, 'database'],
];
const skyFor = (text: string, used: Set<string>) =>
  SUBJECTS.find(([is, sky]) => !used.has(sky) && sky in CONSTELLATIONS && is.test(text.toLowerCase()))?.[1];

/** A constellation for an item with none set: stable, and avoids ones already used. */
const pickSky = (seed: string, used: Set<string>) => {
  const free = AUTO_SKIES.filter((n) => !used.has(n));
  const pool = free.length ? free : AUTO_SKIES;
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

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const month = (raw: string) => {
  const w = raw.replace(/\.$/, '');
  const i = MONTHS.indexOf(w.slice(0, 3).toLowerCase());
  return i >= 0 && /^[a-z]+\.?$/i.test(w) && (w.length <= 4 || /^(january|february|march|april|june|july|august|september|sept|october|november|december)$/i.test(w))
    ? MONTHS[i][0].toUpperCase() + MONTHS[i].slice(1) : null;
};
/** "May 2026", "Jan 2026", "Present", "2022": one end of a date range, tidied. */
const datePoint = (s: string) => s.trim().split(/\s+/).map((w) => month(w) ?? (/^present$/i.test(w) ? 'Present' : w)).join(' ');

/**
 * A stored timeline as shown on the site, in one style: "May 2026 - August 2026" becomes
 * "May – Aug 2026", "October 2023 to May 2024" becomes "Oct 2023 – May 2024"; several ranges are joined with " · ". Only the
 * display changes; text it doesn't recognise is shown as written.
 */
export const formatDate = (raw: string | undefined): string =>
  (raw || '').split(/\s*[,;]\s*/).filter(Boolean).map((part) => {
    const ends = part.split(/\s+(?:-|–|—|to|until)\s+|\s*[–—]\s*|(?<=\D|^\d{4})-(?=\D|\d{4}$)/i).map(datePoint).filter(Boolean);
    if (ends.length !== 2) return datePoint(part);
    const b = ends[1];
    let a = ends[0];
    const ma = a.match(/^([A-Z][a-z]{2}) (\d{4})$/), mb = b.match(/^([A-Z][a-z]{2}) (\d{4})$/);
    if (ma && mb && ma[2] === mb[2]) a = ma[1];
    return `${a} – ${b}`;
  }).join(' · ');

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
    topic, full: p.title, org: p.subtitle || '', date: formatDate(p.timeline), body: p.description || '',
    tags: (p.techStack || []).join(', '), url, featured: !!p.featured, player: '',
    photos: toEntryPhotos(projectPhotos(p), p.title),
    papers: (Array.isArray(p.papers) ? p.papers : []).flatMap((x) => { const to = safeHref(x?.url); return to ? [{ label: x.label?.trim() || 'Read the paper', url: to }] : []; }),
    source: { list, id: p.id }, seed: `${list}:${p.id}`,
    defaultMeta: p.subtitle || p.timeline || '', defaultFacts: statsFacts(p), defaultLink: linkLabelFor(p),
  }, p.display, suggest);
};

const fromTeaching = (t: WithDisplay<Teaching>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Teaching', full: t.title, org: [t.role, t.organization].filter(Boolean).join(', '),
  date: formatDate(t.timeline), body: t.description || '', tags: '', url: '', featured: false, player: '', photos: [],
  source: { list: 'teaching', id: t.id }, seed: `teaching:${t.id}`,
  defaultMeta: t.role || t.organization || '', defaultFacts: [], defaultLink: '',
}, t.display, suggest);

const fromAward = (a: WithDisplay<Award>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Honors', full: a.title, org: '', date: formatDate(a.date), body: a.description || '', tags: '', url: '',
  featured: false, player: '', photos: [], source: { list: 'awards', id: a.id || a.title }, seed: `awards:${a.id || a.title}`,
  defaultMeta: a.date || '', defaultFacts: [], defaultLink: '',
}, a.display, suggest);

const fromVolunteering = (v: WithDisplay<Volunteering>, suggest?: SuggestFor): Draft => withDisplay({
  topic: 'Leadership', full: v.title, org: v.organization || v.role || '',
  date: formatDate(v.timeline),
  body: [v.description, ...(v.achievements || []).map((a) => a.trim() && `- ${a.trim()}`)].filter(Boolean).join('\n'),
  tags: '', url: safeHref(v.link || '') || '', featured: false, player: '', photos: [],
  source: { list: 'volunteering', id: v.id }, seed: `volunteering:${v.id}`,
  defaultMeta: v.organization || v.role || '', defaultFacts: [], defaultLink: 'Visit website',
}, v.display, suggest);

/** Give every draft a unique key and a constellation (set, designed, or picked). */
const finish = (drafts: Draft[]): Entry[] => {
  const used = new Set(drafts.map((d) => d.sky).filter(Boolean) as string[]);
  // Chosen ones first, then whatever a title is about, then the rest of its text, then any.
  const skies = drafts.map((d) => d.sky);
  for (const text of [(d: Draft) => `${d.full} ${d.title}`, (d: Draft) => `${d.org} ${d.tags} ${d.body}`]) {
    drafts.forEach((d, i) => {
      const sky = skies[i] ?? skyFor(text(d), used);
      if (sky) { skies[i] = sky; used.add(sky); }
    });
  }
  const keys = new Set<string>();
  return drafts.map(({ seed, ...d }, i) => {
    const sky = skies[i] ?? pickSky(seed, used);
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

/** The constellation for a department, by name. */
const DEPARTMENT_SKIES: Record<string, string> = { 'computer science': 'code', robotics: 'robot-arm', physics: 'wave', mathematics: 'sigma', statistics: 'bell-curve', philosophy: 'question' };

/** When a semester was, as a number to sort by; null if it isn't one ("Fall 2026" is). */
export const termRank = (term?: string): number | null => {
  const m = /^\s*(winter|spring|summer|fall)\s+(\d{4})\s*$/i.exec(term ?? '');
  return m ? Number(m[2]) * 4 + ['winter', 'spring', 'summer', 'fall'].indexOf(m[1].toLowerCase()) : null;
};

/** A semester written one way, however it was typed: "FALL  2025" is "Fall 2025". */
export const termName = (term: string) => term.trim().replace(/\s+/g, ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase());

/** Colours of stars by age, as on an H-R diagram: young ones burn hot and blue, the oldest still shining are cool and red. */
const AGES = [[122, 160, 255], [178, 203, 255], [255, 244, 224], [255, 214, 130], [255, 160, 96], [255, 104, 84]];
export const ageColor = (k: number) => {
  const at = Math.min(1, Math.max(0, k)) * (AGES.length - 1), i = Math.min(AGES.length - 2, Math.floor(at));
  return AGES[i].map((v, j) => Math.round(v + (AGES[i + 1][j] - v) * (at - i))).join(',');
};

export interface CourseGroup {
  name: string; courses: Course[];
  /** For a semester: its star colour as "r,g,b", and its age from 0 (newest) to 1. */
  color?: string; age?: number;
}

/** Courses by semester, newest first. Until any course has a semester, by department instead, in stored order. */
export const groupCourses = (courses: Course[]): CourseGroup[] => {
  const byTerm = courses.some((c) => termRank(c.term) !== null);
  const groups = new Map<string, { rank: number; courses: Course[] }>();
  for (const c of courses) {
    const rank = byTerm ? termRank(c.term) : 0;
    const name = byTerm ? (rank === null ? 'Other courses' : termName(c.term ?? '')) : c.department?.trim() || 'Other courses';
    const g = groups.get(name) ?? { rank: rank ?? -1, courses: [] };
    g.courses.push(c);
    groups.set(name, g);
  }
  const all = [...groups].map(([name, g]) => ({ name, ...g }));
  if (!byTerm) return all.map(({ name, courses: list }) => ({ name, courses: list }));
  const terms = all.filter((g) => g.rank >= 0).length;
  return all.sort((a, b) => b.rank - a.rank).map((g, i) => {
    if (g.rank < 0) return { name: g.name, courses: g.courses };
    const age = i / Math.max(4, terms - 1);
    return { name: g.name, courses: g.courses, age, color: ageColor(age) };
  });
};

/** A semester's constellation: one star per course, strung along a wandering line. The same every time. */
const clusterOf = (name: string, n: number): Constellation => {
  let h = hash(name);
  const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return h / 4294967296; };
  let y = 0.2 + 0.6 * r();
  const stars = Array.from({ length: n }, (_, i): [number, number] => {
    const step = 0.16 + 0.36 * r(), up = r() < 0.5;
    y += (up ? y - step > 0.1 : y + step > 0.9) ? -step : step;
    return [n === 1 ? 0.5 : 0.06 + (0.88 * i) / (n - 1) + (r() - 0.5) * (0.4 / n), Math.min(0.92, Math.max(0.08, y))];
  });
  return { name, stars, lines: stars.slice(1).map((_, i): [number, number] => [i, i + 1]) };
};

/** Coursework for the sky: one entry (so one constellation) per semester, newest first. */
export const buildCourses = (courses: Course[], taken: string[]): Entry[] => {
  const used = new Set(taken);
  return groupCourses(courses).map((g) => {
    const wish = DEPARTMENT_SKIES[g.name.toLowerCase()];
    const sky = wish && wish in CONSTELLATIONS && !used.has(wish) ? wish : pickSky(g.name, used);
    used.add(sky);
    return {
      key: `education:${g.name}`, topic: 'Education', title: g.name, meta: '', full: g.name,
      org: `${g.courses.length} ${g.courses.length === 1 ? 'course' : 'courses'}`, date: '', body: '', tags: '', facts: [], photos: [],
      link: '', url: '', sky, featured: false, player: '', source: { list: 'courses', group: g.name },
      ...(g.color ? { cluster: { ...clusterOf(g.name, g.courses.length), color: g.color, size: 1.7 - 0.5 * (g.age ?? 0) } } : {}),
    };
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
      topic: 'Links', title: l.label, meta: l.meta || '', full: l.label, org: l.meta || '', date: '', body: l.body || '',
      tags: '', facts: [], link: url ? (l.linkLabel || `Open ${l.label}`) : '', url, featured: false, player: '', photos: [],
      sky: l.sky && CONSTELLATIONS[l.sky] ? l.sky : undefined, source: { list: 'aboutLinks', index }, seed: `link:${index}:${l.label}`,
    };
  });
  const player = safeSpotifyEmbed(s.spotifyLink || '') || '';
  if (player) {
    drafts.push({
      topic: 'Links', title: 'Spotify', meta: s.musicCaption || '', full: 'Spotify', org: s.musicCaption || '', date: '',
      body: '', tags: '', facts: [], link: '', url: '', featured: false, player, photos: [], sky: 'music',
      source: { list: 'aboutLinks', index: -1 }, seed: 'link:spotify',
    });
  }
  return finish(drafts);
};

/** The About text the site shows: the About text field, else the older `aboutMe` field. */
export const aboutTextOf = (s: SiteSettings): string =>
  s.aboutMarkdown?.trim() ? s.aboutMarkdown : ((s as { aboutMe?: string }).aboutMe || '');

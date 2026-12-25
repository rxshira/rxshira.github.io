// One-time "save built-in content to the database" step. The public site shows only what
// is stored; before this step, some of what it showed came from the code instead: the
// design file's headlines, facts and constellations, a few settings defaults, the old
// single project images, and the SPARROW project. This works out exactly what to write so
// the database holds all of it, editable in the admin. Nothing here is used once saved.
import designTopics from '../../data/redesign/entries.json';
import {
  buildTopics, projectPhotos, aboutTextOf,
  type ContentLists, type DisplaySuggestion, type EntryDisplay, type Photo, type SuggestFor,
} from '../../lib/entries';
import { sameContent } from '../../lib/siteContent';
import type { Project } from '../../data/projects';
import type { SiteSettings } from '../../data/settings';
import type { Course } from '../../data/courses';

type ListName = keyof ContentLists;

interface DesignEntry extends DisplaySuggestion {
  full: string; org: string; body: string; tags: string; url: string;
}
const DESIGN: (DesignEntry & { topic: string })[] = (designTopics as { topic: string; entries: DesignEntry[] }[])
  .flatMap((t) => t.entries.map((e) => ({ ...e, topic: t.topic })))
  .filter((e) => !e.title.startsWith('['));

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The design file's suggestion for a stored item, matched on its full name. */
const suggest: SuggestFor = (full) => {
  const t = norm(full);
  if (!t) return undefined;
  return DESIGN.find((d) => norm(d.full) === t)
    ?? DESIGN.find((d) => norm(d.body).startsWith(t))
    // a longer stored title, e.g. "Argus-3 Satellite — Flight Software"
    ?? DESIGN.find((d) => norm(d.full) && t.startsWith(norm(d.full) + ' '))
    ?? DESIGN.find((d) => norm(d.title) === t);
};

/** Old single images that have compressed copies in public/images. */
const LEGACY_IMAGES: Record<string, Photo> = {
  'rocketcollage.png': { url: 'rocketcollage.webp', w: 1600, h: 898 },
  'ligo.JPG': { url: 'ligo.webp', w: 1200, h: 1063 },
};

/** Settings the site used to fill in from code when they were missing. */
const SETTING_DEFAULTS: Partial<SiteSettings> = {
  name: 'Shira Rubin',
  tagline: 'Computer science at Carnegie Mellon. Programming languages, space, people.',
  github: 'https://github.com/rxshira',
  musicCaption: 'My playlist',
  heroImage: 'portrait.webp',
  aboutImage: 'birds.webp',
};

const SPARROW_FULL = 'SPARROW: Space Planning for Assembly and Repair with Reservations Over Wireless';

const DEGREE = { degree: 'B.S. in Computer Science', school: 'Carnegie Mellon University' };
/** When each course was taken. */
const TERMS: Record<string, string[]> = {
  'Fall 2024': ['15-112', '15-151', '16-161', '21-122'],
  'Spring 2025': ['15-122', '15-150', '33-114'],
  'Fall 2025': ['15-251', '15-312', '21-259'],
  'Spring 2026': ['15-210', '15-386', '16-865', '33-104'],
};
const NEW_COURSES: Course[] = [
  { code: '15-451', name: 'Algorithm Design and Analysis', department: 'Computer Science' },
  { code: '15-414', name: 'Bug Catching: Automated Program Verification', department: 'Computer Science' },
  { code: '16-891', name: 'Multi-Robot Planning and Coordination', department: 'Robotics', graduate: true },
  { code: '36-218', name: 'Probability Theory for Computer Scientists', department: 'Statistics' },
  { code: '80-150', name: 'Nature of Reason', department: 'Philosophy', humanities: true },
].map((c) => ({ ...c, term: 'Fall 2026' })).concat([
  { code: '18-213', name: 'Introduction to Computer Systems', department: 'Computer Science', term: 'Summer 2025' },
  { code: '76-270', name: 'Writing for the Professions', department: 'English', humanities: true, term: 'Spring 2026' },
  { code: '82-293', name: 'Russian Cinema: From the Bolshevik Revolution to Putin\'s Russia', department: 'Russian Studies', humanities: true, term: 'Fall 2025' },
  { code: '76-106', name: 'Writing about Literature, Art and Culture', department: 'English', humanities: true, term: 'Spring 2025' },
  { code: '76-107', name: 'Writing about Data', department: 'English', humanities: true, term: 'Spring 2025' },
]);

export interface EducationPlan { updates: { code: string; changes: Partial<Course> }[]; adds: Course[]; settings: Partial<SiteSettings>; count: number }

/** Semesters, the courses not stored yet, and the degree. The marker is saved last, with the degree, so an interrupted run is offered again. */
export const planEducation = (courses: Course[], settings: SiteSettings): EducationPlan => {
  if (settings.educationSaved) return { updates: [], adds: [], settings: {}, count: 0 };
  const updates = courses.flatMap((c) => {
    const code = c.code.trim(), known = NEW_COURSES.find((n) => n.code === code);
    const term = Object.keys(TERMS).find((t) => TERMS[t].includes(code)) ?? known?.term;
    const changes: Partial<Course> = {
      ...(term && !c.term?.trim() ? { term } : {}),
      ...(known?.humanities && c.humanities === undefined ? { humanities: true } : {}),
    };
    return Object.keys(changes).length ? [{ code: c.code, changes }] : [];
  });
  const adds = NEW_COURSES.filter((n) => !courses.some((c) => c.code.trim() === n.code));
  // Filled only when missing: whatever was typed by hand stays.
  const missing = Object.fromEntries(Object.entries(DEGREE).filter(([k]) => settings[k as keyof typeof DEGREE] === undefined));
  return { updates, adds, settings: { ...missing, educationSaved: true }, count: updates.length + adds.length + 1 };
};

export interface ItemChange<T = unknown> { list: ListName; original: T; item: T; label: string }
export interface BuiltInPlan {
  updates: ItemChange[];
  /** New entries to add (SPARROW). */
  adds: { list: ListName; item: Project; label: string }[];
  settings: Partial<SiteSettings>;
  /** How many writes the plan makes. */
  count: number;
}

/** What to write. Values already stored are never overwritten, only missing ones filled. */
export const planBuiltIns = (lists: ContentLists, settings: SiteSettings): BuiltInPlan => {
  // Done once: after that, whatever is stored (even a field cleared on purpose) is final.
  if (settings.builtInsSaved) return { updates: [], adds: [], settings: {}, count: 0 };
  const entries = buildTopics(lists, suggest).flatMap((t) => t.entries);
  const updates: ItemChange[] = [];
  for (const list of Object.keys(lists) as ListName[]) {
    for (const original of lists[list] as (Project & { display?: EntryDisplay })[]) {
      const id = (original as { id?: string }).id || original.title;
      const e = entries.find((x) => x.source.list === list && 'id' in x.source && x.source.id === id);
      if (!e) continue;
      const d = original.display || {};
      const display: EntryDisplay = {
        short: d.short ?? e.title,
        meta: d.meta ?? e.meta,
        sky: d.sky ?? e.sky,
        facts: d.facts ?? e.facts,
        ...(e.url || d.linkLabel ? { linkLabel: d.linkLabel ?? e.link } : {}),
      };
      const item: Record<string, unknown> = { ...original, display };
      if (list === 'work' || list === 'research' || list === 'projects') {
        if (!Array.isArray(original.photos)) {
          item.photos = projectPhotos(original).map((p) => LEGACY_IMAGES[p.url.replace(/^\/?images\//, '')] ?? p);
        }
      }
      if (!sameContent(item, original)) updates.push({ list, original, item, label: original.title });
    }
  }

  const adds: BuiltInPlan['adds'] = [];
  const hasSparrow = (['work', 'research', 'projects'] as const)
    .some((l) => lists[l].some((p) => /sparrow/i.test(p.title)));
  if (!hasSparrow && !settings.builtInsSaved) {
    const d = DESIGN.find((x) => x.title === 'SPARROW');
    if (d) {
      adds.push({
        list: 'projects', label: 'SPARROW',
        item: {
          id: 'sparrow', title: SPARROW_FULL, subtitle: d.org, timeline: 'Fall 2026', description: d.body,
          techStack: d.tags.split(',').map((s) => s.trim()).filter(Boolean), links: {}, featured: false,
          display: { short: d.title, meta: d.meta, sky: d.sky, facts: d.facts },
          photos: [],
        },
      });
    }
  }

  const changes: Partial<SiteSettings> = {};
  for (const [k, v] of Object.entries(SETTING_DEFAULTS) as [keyof SiteSettings, string][]) {
    if (!(settings[k] as string | undefined)?.toString().trim()) (changes as Record<string, unknown>)[k] = v;
  }
  const about = aboutTextOf(settings);
  if (about && !settings.aboutMarkdown?.trim()) {
    changes.aboutMarkdown = about;
    (changes as Record<string, unknown>).aboutMe = '';
  }
  if (!settings.builtInsSaved) changes.builtInsSaved = true;
  // Photos stored inline in the content document move to Storage files.
  const inlineImages = (['heroImage', 'aboutImage'] as const).filter((k) => settings[k]?.startsWith('data:')).length;

  return {
    updates, adds, settings: changes,
    count: updates.length + adds.length + inlineImages + (Object.keys(changes).length || inlineImages ? 1 : 0),
  };
};

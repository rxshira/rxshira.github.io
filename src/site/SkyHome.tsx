import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { buildCourses, buildTopics, type Entry, type SectionName } from '../lib/entries';
import { useCalm } from '../lib/motion';
import { CloseX, CourseGroups, Degree, EntryDetail, SiteHeader } from './common';
import StarChart from './StarChart';
import { isPlaceholder, reducedMotion } from './util';
import type { Away, Place, World } from './worlds/world';
import '../styles/site.css';

/**
 * The homepage: a sky you explore. Sections are places in it and entries are constellations.
 * Where you are lives in the address (/?at=projects&see=<entry>), so the back button, links
 * and reloads all work. The drawing itself is worlds/spiral.ts.
 *
 * It stays mounted under the Resume and About pages (`away`), so leaving and coming back are
 * camera moves rather than page loads. `from` is the page you were on when it first appears.
 */
const SkyHome = ({ away, from }: { away: Away | null; from: Away | null }) => {
  const { work, research, projects, teaching, awards, volunteering, courses } = useData();
  const topics = useMemo(
    () => {
      const all: { name: SectionName; entries: Entry[]; listed?: boolean; chart?: boolean }[] = buildTopics({ work, research, projects, teaching, awards, volunteering })
        .map((t) => ({ name: t.name, entries: t.entries.filter((e) => !isPlaceholder(e)) }));
      const semesters = buildCourses(courses, all.flatMap((t) => t.entries.map((e) => e.sky)));
      all.push({ name: 'Education', listed: true, chart: semesters.some((e) => e.cluster), entries: semesters });
      return all.filter((t) => t.entries.length > 0);
    },
    [work, research, projects, teaching, awards, volunteering, courses],
  );
  const calm = useCalm();
  const [query, setQuery] = useSearchParams();
  const navigate = useNavigate();
  const cur = away ? undefined : topics.flatMap((t) => (t.listed ? [] : t.entries)).find((e) => e.key === query.get('see'));
  const at = query.get('at') === 'courses' ? 'education' : query.get('at'); // its old address
  const topic = away ? undefined : topics.find((t) => (cur ? t.entries.includes(cur) : t.name.toLowerCase() === at));
  const place: Place = { topic: topic?.name ?? null, entry: cur?.key ?? null, away };

  // The star chart stays a moment after you leave it, to fade out.
  const charted = !!topic?.chart, [fading, setFading] = useState(false);
  useEffect(() => {
    if (charted) { setFading(true); return; }
    const t = setTimeout(() => setFading(false), 420);
    return () => clearTimeout(t);
  }, [charted]);

  const cv = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const live = useRef<World | null>(null);
  const [touched, setTouched] = useState(false);
  /** Has found the way back out of a section, so the hint for it can go. */
  const [returned, setReturned] = useState(false);
  const [lit, setLit] = useState('');
  const [failed, setFailed] = useState(false);

  const go = (name: SectionName | null, entry: string | null = null) => {
    if (name === place.topic && entry === place.entry) return;
    const next = new URLSearchParams();
    if (name) next.set('at', name.toLowerCase());
    if (entry) next.set('see', entry);
    setQuery(next);
  };
  const back = () => { if (place.entry) go(place.topic); else if (place.topic) { setReturned(true); go(null); } };
  const open = (key: string) => { const t = topics.find((x) => x.entries.some((e) => e.key === key)); if (t && !t.listed) go(t.name, key); };

  // The world is made once per visit; these keep its callbacks current.
  const now = useRef({ go, back, open, place, topics, navigate, from });
  now.current = { go, back, open, place, topics, navigate, from: now.current.from };

  // The world keeps the content it was built with, so rebuild it only if the content really changes.
  const content = useMemo(() => JSON.stringify(topics.map((t) => [t.name, t.chart, t.entries.map((e) => [e.key, e.sky, e.title, e.cluster])])), [topics]);
  const view = useRef<Record<string, number> | null>(null);
  useEffect(() => {
    let gone = false;
    const canvas = cv.current;
    if (!canvas || !now.current.topics.length) return;
    const fail = () => { if (!gone) setFailed(true); };
    import('./worlds/spiral').then(({ default: create }) => {
      if (gone) return;
      live.current = create(canvas, {
        topics: now.current.topics,
        start: now.current.place,
        from: now.current.from,
        resume: view.current,
        tag: (id) => tags.current.get(id) ?? null,
        covered: () => {
          const r = panel.current?.getBoundingClientRect();
          if (!r) return { right: 0, bottom: 0 };
          return r.width > window.innerWidth * 0.7 ? { right: 0, bottom: window.innerHeight - r.top } : { right: window.innerWidth - r.left, bottom: 0 };
        },
        onTopic: (name) => now.current.go(name),
        onEntry: (key) => now.current.open(key),
        onAbout: () => { void now.current.navigate('/about'); },
        onBack: () => now.current.back(),
        onTouch: () => setTouched(true),
        onFail: fail,
      });
      if (live.current) { now.current.from = null; setFailed(false); } else fail();
    }).catch(fail);
    return () => { gone = true; view.current = live.current?.view() ?? view.current; live.current?.destroy(); live.current = null; };
  }, [content, calm]);
  // The sky can't be drawn here (no WebGL, say): the Resume page has everything.
  useEffect(() => { if (failed && !away) void now.current.navigate('/resume', { replace: true }); }, [failed, away]);

  useLayoutEffect(() => { live.current?.go({ topic: place.topic, entry: place.entry, away }); }, [place.topic, place.entry, away]);
  useEffect(() => { live.current?.hover(lit); }, [lit]);
  // On a phone the section bar scrolls: keep the current one in view.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const b = bar.current, on = b?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (b && on) b.scrollTo({ left: on.offsetLeft - (b.clientWidth - on.offsetWidth) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [place.topic]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !now.current.place.away) now.current.back(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Opening an entry moves the keyboard to its panel; closing it goes back to the entry's name.
  // A listed section is a panel too, opened from the bar below.
  const shown = place.entry ?? (topic?.listed ? topic.name : null);
  const keys = useRef(false), was = useRef(shown);
  useEffect(() => {
    const key = () => { keys.current = true; }, point = () => { keys.current = false; };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', point, true);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', point, true); };
  }, []);
  useEffect(() => {
    const old = was.current;
    was.current = shown;
    if (!keys.current || old === shown || away) return;
    if (shown) document.querySelector<HTMLElement>('.star-chart:not(.bye) .x,.sky-panel .x')?.focus({ preventScroll: true });
    else if (old && !place.topic) [...bar.current?.querySelectorAll('button') ?? []].find((b) => b.textContent === old)?.focus({ preventScroll: true });
    else if (old) tags.current.get(`entry:${old}`)?.focus({ preventScroll: true });
  }, [shown, place.topic, away]);

  const tag = (id: string) => ({
    ref: (el: HTMLElement | null) => { if (el) tags.current.set(id, el); else tags.current.delete(id); },
    ...light(id),
  });
  const light = (id: string) => ({
    onPointerEnter: () => setLit(id), onPointerLeave: () => setLit(''), onFocus: () => setLit(id), onBlur: () => setLit(''),
  });
  const reach = (t: { name: SectionName; listed?: boolean }) => t.name === place.topic && !t.listed && !place.entry;
  const mouse = matchMedia('(hover: hover)').matches;
  // What to try next, until it has been done once.
  const hint = away ? '' : !place.topic
    ? !touched && (mouse ? 'Drag to look around. Click a section to fly there.' : 'Drag to look around. Tap a section to fly there.')
    : !returned && !topic?.listed && !cur && (mouse ? 'Click empty sky to go back to the whole galaxy.' : 'Tap empty sky to go back to the whole galaxy.');
  // It fades in only for someone who does nothing for a while, and goes once they do something.
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!hint) return;
    let t = 0;
    const wait = () => { clearTimeout(t); t = window.setTimeout(() => setIdle(true), 8000); };
    const act = () => { setIdle(false); wait(); };
    wait();
    // Moving the mouse puts it off, but doesn't take it away again while it is being read.
    window.addEventListener('pointermove', wait);
    for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.addEventListener(e, act, { passive: true });
    return () => {
      clearTimeout(t); setIdle(false);
      window.removeEventListener('pointermove', wait);
      for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.removeEventListener(e, act);
    };
  }, [hint]);

  return (
    <div className={`site pg-sky${away ? ` gone to-${away}` : ''}`} aria-hidden={!!away} {...(away ? { inert: '' } : {})}>
      <canvas ref={cv} aria-hidden="true" />
      <div className="sky-tags">
        {topics.map((t) => (
          <button key={t.name} type="button" className="sky-tag big" {...tag(`topic:${t.name}`)}
            tabIndex={-1} aria-hidden="true" onClick={() => go(t.name)}>{t.name}</button>
        ))}
        {/* Reachable by keyboard only while they do something and nothing covers them. */}
        {topics.map((t) => t.entries.map((e) => (
          <button key={e.key} type="button" className="sky-tag" {...tag(`entry:${e.key}`)}
            tabIndex={reach(t) ? 0 : -1} aria-hidden={!reach(t)} onClick={() => open(e.key)}>{e.title}</button>
        )))}
        <button type="button" className="sky-tag core" tabIndex={-1} aria-hidden="true" {...tag('about')} onClick={() => { void navigate('/about'); }}>About me</button>
      </div>
      <div className="sky-head"><SiteHeader current="sky" /></div>
      {cur && (
        <article ref={panel} key={cur.key} className="sky-panel arrive" aria-label={cur.full}>
          <div className="sky-x"><CloseX onClick={back} /></div>
          <EntryDetail cur={cur} tags newTab />
        </article>
      )}
      {(topic?.chart || fading) && <StarChart courses={courses} leaving={!topic?.chart} onClose={back} />}
      {topic?.listed && !topic.chart && (
        <article ref={panel} key={topic.name} className="sky-panel listed arrive" aria-label={topic.name}>
          <div className="sky-x"><CloseX onClick={back} /></div>
          <h2>{topic.name}</h2>
          <Degree />
          <div className="thin"><CourseGroups courses={courses} lit={topic.entries.find((e) => lit === `entry:${e.key}`)?.title} /></div>
        </article>
      )}
      <nav ref={bar} className="sky-bar" aria-label="Sections">
        <button type="button" aria-pressed={!place.topic} onClick={() => go(null)}>Whole sky</button>
        {topics.map((t) => (
          <button key={t.name} type="button" aria-pressed={t.name === place.topic} {...light(`topic:${t.name}`)} onClick={() => go(t.name)}>{t.name}</button>
        ))}
      </nav>
      {hint && <p key={hint} className={`sky-tip${idle ? ' on' : ''}`}>{hint}</p>}
    </div>
  );
};

export default SkyHome;

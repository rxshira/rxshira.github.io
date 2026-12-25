import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { buildTopics, type TopicName } from '../lib/entries';
import { CloseX, EntryDetail, SiteHeader } from './common';
import { isPlaceholder } from './util';
import { WORLDS } from './worlds';
import type { Place, World } from './worlds/world';
import '../styles/site.css';

/**
 * The homepage: a sky you explore. Sections are places in it and entries are constellations.
 * Where you are lives in the address (/?at=projects&see=<entry>), so the back button, links
 * and reloads all work. The drawing itself is a "world" (see worlds/world.ts).
 */
const SkyHome = () => {
  const { work, research, projects, teaching, awards, volunteering } = useData();
  const topics = useMemo(
    () => buildTopics({ work, research, projects, teaching, awards, volunteering })
      .map((t) => ({ name: t.name, entries: t.entries.filter((e) => !isPlaceholder(e)) })).filter((t) => t.entries.length > 0),
    [work, research, projects, teaching, awards, volunteering],
  );
  const [query, setQuery] = useSearchParams();
  const navigate = useNavigate();
  const world = query.get('world') ?? '';
  const kind = world in WORLDS ? world : Object.keys(WORLDS)[0];

  const cur = topics.flatMap((t) => t.entries).find((e) => e.key === query.get('see'));
  const topic = topics.find((t) => (cur ? t.entries.includes(cur) : t.name.toLowerCase() === query.get('at')));
  const place: Place = { topic: topic?.name ?? null, entry: cur?.key ?? null };

  const cv = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const live = useRef<World | null>(null);
  const [touched, setTouched] = useState(false);
  const [lit, setLit] = useState('');

  const go = (name: TopicName | null, entry: string | null = null) => {
    if (name === place.topic && entry === place.entry) return;
    const next = new URLSearchParams();
    if (world) next.set('world', world);
    if (name) next.set('at', name.toLowerCase());
    if (entry) next.set('see', entry);
    setQuery(next);
  };
  const back = () => { if (place.entry) go(place.topic); else if (place.topic) go(null); };
  const open = (key: string) => { const t = topics.find((x) => x.entries.some((e) => e.key === key)); if (t) go(t.name, key); };

  // The world is made once per visit; these keep its callbacks current.
  const now = useRef({ go, back, open, place, topics, navigate });
  now.current = { go, back, open, place, topics, navigate };

  // The world keeps the content it was built with, so rebuild it only if the content really changes.
  const content = useMemo(() => JSON.stringify(topics.map((t) => [t.name, t.entries.map((e) => [e.key, e.sky])])), [topics]);
  useEffect(() => {
    let gone = false;
    const canvas = cv.current;
    if (!canvas || !now.current.topics.length) return;
    WORLDS[kind].load().then(({ default: create }) => {
      if (gone) return;
      live.current = create(canvas, {
        topics: now.current.topics,
        start: now.current.place,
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
      });
      if (!live.current) void now.current.navigate('/resume', { replace: true });
    }).catch(() => { if (!gone) void now.current.navigate('/resume', { replace: true }); });
    return () => { gone = true; live.current?.destroy(); live.current = null; };
  }, [kind, content]);

  useLayoutEffect(() => { live.current?.go({ topic: place.topic, entry: place.entry }); }, [place.topic, place.entry]);
  useEffect(() => { live.current?.hover(lit); }, [lit]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') now.current.back(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const tag = (id: string) => ({
    ref: (el: HTMLElement | null) => { if (el) tags.current.set(id, el); else tags.current.delete(id); },
    ...light(id),
  });
  const light = (id: string) => ({
    onPointerEnter: () => setLit(id), onPointerLeave: () => setLit(''), onFocus: () => setLit(id), onBlur: () => setLit(''),
  });
  const mouse = matchMedia('(hover: hover)').matches;

  return (
    <div className="site pg-sky">
      <canvas key={kind} ref={cv} aria-hidden="true" />
      <div className="sky-tags">
        {topics.map((t) => (
          <button key={t.name} type="button" className="sky-tag big" {...tag(`topic:${t.name}`)}
            tabIndex={-1} aria-hidden="true" onClick={() => go(t.name)}>{t.name}</button>
        ))}
        {topics.map((t) => t.entries.map((e) => (
          <button key={e.key} type="button" className="sky-tag" {...tag(`entry:${e.key}`)}
            tabIndex={t.name === place.topic ? 0 : -1} aria-hidden={t.name !== place.topic} onClick={() => open(e.key)}>{e.title}</button>
        )))}
        <button type="button" className="sky-tag" tabIndex={-1} aria-hidden="true" {...tag('about')} onClick={() => { void navigate('/about'); }}>About me</button>
      </div>
      <div className="sky-head"><SiteHeader current="sky" /></div>
      {cur && (
        <article ref={panel} key={cur.key} className="sky-panel arrive" aria-label={cur.full}>
          <div className="sky-x"><CloseX onClick={back} /></div>
          <EntryDetail cur={cur} tags newTab />
        </article>
      )}
      <nav className="sky-bar" aria-label="Sections">
        <button type="button" aria-pressed={!place.topic} onClick={() => go(null)}>Whole sky</button>
        {topics.map((t) => (
          <button key={t.name} type="button" aria-pressed={t.name === place.topic} {...light(`topic:${t.name}`)} onClick={() => go(t.name)}>{t.name}</button>
        ))}
      </nav>
      {!touched && !place.topic && <p className="sky-tip">{mouse ? 'Drag to look around. Click a section to fly there.' : 'Drag to look around. Tap a section to fly there.'}</p>}
      {/* Only while choosing between versions. */}
      <div className="sky-pick">
        Version:{Object.entries(WORLDS).map(([id, v]) => (
          <button key={id} type="button" aria-pressed={id === kind} onClick={() => setQuery({ world: id })}>{v.name}</button>
        ))}
      </div>
    </div>
  );
};

export default SkyHome;

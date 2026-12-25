import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../context/DataContext';
import { buildTopics, type Entry, type Topic, type TopicName } from '../lib/entries';
import { CloseX, EntryButton, EntryDetail, SiteHeader, StarIcon } from './common';
import { S, entrySel, isPlaceholder, reducedMotion, useAim, usePointerMoved, useSky } from './util';
import '../styles/site.css';

const loadSky = () => import('./Stargazing');
const Stargazing = lazy(loadSky);

interface Ui {
  /** Selected entry key ('' = the default one). */
  sel: string;
  /** Its detail panel is open. */
  open: boolean;
  /** Topic whose "See more" list is open. */
  page: TopicName | null;
  q: string;
}

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
const matches = (x: Entry, q: string) => {
  const text = [x.title, x.full, x.meta, x.org, x.date, x.body, x.tags].join(' ').toLowerCase();
  return words(q).every((w) => text.includes(w));
};

/** Drop [bracketed] placeholders, keeping the "≤4 show all, 5+ show 3 and See more" rule. */
const clean = (t: Topic): Topic => {
  if (!t.entries.some(isPlaceholder)) return t;
  const entries = t.entries.filter((e) => !isPlaceholder(e));
  const hasMore = entries.length > 4;
  const starred = [...entries.filter((e) => e.featured), ...entries.filter((e) => !e.featured)];
  return { ...t, entries, hasMore, shown: hasMore ? starred.slice(0, 3) : entries };
};

/** The main page: six topic groups on the left, the constellation sky and panels on the right. */
const ResumePage = ({ initialPage = null }: { initialPage?: TopicName | null }) => {
  const { work, research, projects, teaching, awards, volunteering } = useData();
  const topics = useMemo(
    () => buildTopics({ work, research, projects, teaching, awards, volunteering }).map(clean).filter((t) => t.entries.length > 0),
    [work, research, projects, teaching, awards, volunteering],
  );
  const all = useMemo(() => topics.flatMap((t) => t.entries), [topics]);
  const fallback = useMemo(() => topics.flatMap((t) => t.shown).find((e) => e.featured) ?? all[0], [topics, all]);
  const pageOf = (name: TopicName | null) => topics.find((t) => t.name === name)?.entries ?? [];
  const inPage = (q: string, page: TopicName | null) => pageOf(page).filter((x) => matches(x, q));

  const [ui, setUi] = useState<Ui>(() => ({ sel: '', open: false, page: initialPage, q: '' }));
  // A deep link (/projects) opens straight on that list, its first entry selected.
  const page = ui.page && pageOf(ui.page).length ? ui.page : null;
  const cur = all.find((e) => e.key === ui.sel) ?? (page ? pageOf(page)[0] : undefined) ?? fallback;
  const sel = cur?.key ?? '';
  const open = ui.open && !!cur;
  const focus = open || !!page;

  /** The full-screen sky is open. */
  const [gazing, setGazing] = useState(false);

  const shell = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const aim = useAim(shell);
  const moved = usePointerMoved();
  const hover = () => matchMedia('(hover: hover)').matches;
  useSky(stage, cv, { sky: cur?.sky ?? 'star', focus }, {
    corner: () => Math.max(96, Math.min(150, window.innerHeight * 0.17)) - 18,
    flyOn: true,
  });

  // FLIP: groups glide from 3 across to 2 across (and back) when a panel opens or closes.
  const flip = useRef<DOMRect[] | null>(null);
  useLayoutEffect(() => {
    const was = flip.current;
    flip.current = null;
    const root = shell.current;
    if (!was || !root) return;
    const id = requestAnimationFrame(() => root.querySelectorAll('.group').forEach((g, i) => {
      const r = g.getBoundingClientRect(), dx = was[i] ? was[i].left - r.left : 0, dy = was[i] ? was[i].top - r.top : 0;
      if (dx || dy) g.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,.9,.3,1)' });
    }));
    return () => cancelAnimationFrame(id);
  });

  const show = (next: Partial<Ui>) => {
    const s = { sel, open, page, q: ui.q, ...next };
    if (s.sel === sel && s.open === open && s.page === page && s.q === ui.q) return;
    const root = shell.current;
    if (root && !!(s.open || s.page) !== focus && !reducedMotion()) {
      flip.current = [...root.querySelectorAll('.group')].map((g) => g.getBoundingClientRect());
    }
    setUi(s);
  };

  const close = () => {
    const from = cur;
    show({ open: false, page: null, q: '' });
    if (from) aim([entrySel(from.key), `[data-all="${from.topic}"]`]);
  };
  const toList = () => { show({ open: false }); aim(hover() ? '[data-find]' : '[data-close]'); };
  const leave = () => {
    const was = page;
    show({ open: false, page: null, q: '' });
    // A topic with 4 or fewer entries has no "See more" (deep links open it anyway).
    aim([`[data-all="${was}"]`, ...(cur ? [entrySel(cur.key)] : []), `[data-entry]`]);
  };
  const seeAll = (name: TopicName) => {
    if (page === name && !open) { leave(); return; }
    show({ sel: inPage('', name)[0]?.key ?? sel, open: false, page: name, q: '' });
    aim(hover() ? '[data-find]' : '[data-close]');
  };
  const search = (q: string) => {
    const hit = inPage(q, page)[0];
    show(hit && !open ? { q, sel: hit.key } : { q });
  };
  const keys = (e: { key: string }) => {
    if (e.key !== 'Escape') return;
    if (gazing) { setGazing(false); aim(['[data-gaze]']); return; }
    if (open && page) toList();
    else if (open) close();
    else if (page && ui.q) search('');
    else if (page) leave();
  };
  // On the document, not the shell: Safari doesn't focus a clicked button, so after a
  // mouse click the focus is often outside the shell and Esc would do nothing.
  const keysRef = useRef(keys);
  keysRef.current = keys;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => keysRef.current(e);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const wrap = (x: Entry, listed: boolean) => (
    <EntryButton key={x.key} entry={x}
      on={x.key === sel && (listed || open || !page)}
      open={open && x.key === sel}
      onPeek={(e) => { if (!open && (listed || !page) && moved(e)) show({ sel: x.key }); }}
      onExpand={() => {
        if (open && sel === x.key) { close(); return; }
        if (listed) aim('[data-back]');
        show(listed ? { sel: x.key, open: true } : { sel: x.key, open: true, page: null, q: '' });
      }} />
  );

  const hits = page ? inPage(ui.q, page) : [];
  const total = pageOf(page).length;
  const findLabel = page ? `Search ${page.toLowerCase()}` : 'Search';
  const tally = !ui.q.trim() ? `${total} in all` : hits.length ? `${hits.length} of ${total}` : 'Nothing matches that. Try a language, tool or topic.';
  const listLabel = `All ${(page || '').toLowerCase()}`;

  return (
    <div className="site pg-resume">
      <div ref={shell} className="shell" style={S.shell}>
        <SiteHeader current="resume" />
        <main className={'body-row bal' + (focus ? ' folded' : '')}>
          <div className="groups">
            {topics.map((g) => (
              <section className="group" key={g.name}>
                <h2>{g.name}</h2>
                {g.shown.map((x) => wrap(x, false))}
                {g.hasMore && (
                  <button type="button" className="entry seeall" data-all={g.name} aria-label={`See more, ${g.name}`}
                    onClick={() => seeAll(g.name)} aria-expanded={page === g.name && !open}
                    style={{ display: 'flex', alignItems: 'flex-start', width: '100%', appearance: 'none', background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                    <StarIcon /><span className="t" style={{ fontWeight: 500, lineHeight: 1.2, letterSpacing: '-0.02em' }}>See more</span>
                  </button>
                )}
              </section>
            ))}
          </div>
          <div ref={stage} className={focus ? 'sky open' : 'sky'} style={S.stage}>
            <canvas ref={cv} aria-hidden="true" style={S.canvas} />
            {!focus && all.length > 0 && (
              <button type="button" className="gaze-open" data-gaze="1" onPointerEnter={() => { void loadSky(); }} onFocus={() => { void loadSky(); }} onClick={() => setGazing(true)}>
                See the whole sky
              </button>
            )}
            {page && !open && (
              <section className="detail every arrive" aria-label={findLabel} style={{ position: 'absolute', inset: 0, boxSizing: 'border-box' }}>
                <div style={S.topBar}><CloseX dataClose onClick={leave} /></div>
                <div className="bar">
                  <h2 style={S.h2big}>{listLabel}</h2>
                  <div className="find">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#AEB0B8" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5" /><path d="M12 12l4.5 4.5" /></svg>
                    <input type="text" data-find="1" value={ui.q} onChange={(e) => search(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { aim('[data-back]'); show({ sel: hits[0].key, open: true }); } }}
                      aria-label={findLabel} placeholder={findLabel} autoComplete="off" />
                  </div>
                </div>
                <p className="tally" aria-live="polite" style={{ margin: 0, minHeight: 21, fontSize: 15, color: '#AEB0B8' }}>{tally}</p>
                <div className="rows thin">{hits.map((x) => wrap(x, true))}</div>
              </section>
            )}
            {open && cur && (
              <article className="detail arrive" aria-label={cur.full} style={S.detail}>
                <div style={S.topBar}>
                  {page && (
                    <button type="button" data-back="1" onClick={toList}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, margin: '-4px 20px 0 0', appearance: 'none', background: 'none', border: 0, padding: 0, font: 'inherit', fontSize: 17, color: '#C3C5CD', cursor: 'pointer' }}>
                      <svg width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 7H2M7.5 1.5L2 7l5.5 5.5" /></svg>
                      {listLabel}
                    </button>
                  )}
                  <CloseX onClick={close} />
                </div>
                <EntryDetail cur={cur} tags newTab />
              </article>
            )}
          </div>
        </main>
      </div>
      {gazing && (
        <Suspense fallback={null}>
          <Stargazing topics={topics} from={sel}
            onClose={() => { setGazing(false); aim(['[data-gaze]']); }}
            onOpen={(e) => { setGazing(false); show({ sel: e.key, open: true, page: null, q: '' }); aim([entrySel(e.key), '[data-entry]']); }} />
        </Suspense>
      )}
    </div>
  );
};

export default ResumePage;

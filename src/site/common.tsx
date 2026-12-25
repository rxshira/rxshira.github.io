import type { CSSProperties, FocusEvent, PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../context/DataContext';
import type { Course } from '../data/courses';
import { setCalm, useCalm, useDeviceCalm } from '../lib/motion';
import { groupCourses, type Entry } from '../lib/entries';
import { safeHref, safeImageSrc, safeMailto } from '../lib/safeUrl';
import { S } from './util';

export const StarIcon = () => (
  <svg className="star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 0L13.5 12L12 24L10.5 12ZM0 12L12 10.5L24 12L12 13.5Z" />
    <circle cx="12" cy="12" r="2.5" />
  </svg>
);

interface EntryButtonProps {
  entry: Entry;
  on: boolean;
  open: boolean;
  onPeek: (e: RPointerEvent | FocusEvent) => void;
  onExpand: () => void;
}

/** A star-marked row: hover/focus peeks at its constellation, click opens its detail. */
export const EntryButton = ({ entry, on, open, onPeek, onExpand }: EntryButtonProps) => (
  <button type="button" className={on ? 'entry on' : 'entry'} data-entry={entry.key} onPointerMove={onPeek} onFocus={onPeek}
    onClick={onExpand} aria-expanded={open} style={S.entry}>
    <StarIcon />
    <span style={{ minWidth: 0 }}>
      <span className="t" style={S.t}>{entry.title}</span>
      {entry.meta && <span className="m" style={S.m}>{entry.meta}</span>}
    </span>
  </button>
);

/** Close button: the star, turned into an x. */
export const CloseX = ({ onClick, dataClose }: { onClick: () => void; dataClose?: boolean }) => (
  <button type="button" className="x" data-close={dataClose ? '1' : undefined} onClick={onClick} aria-label="Close" style={S.x}>
    <StarIcon />
  </button>
);

/** Turns every animation on the site off, or back on. Hidden if the device already asks for less motion. */
const MotionButton = () => {
  const calm = useCalm(), device = useDeviceCalm();
  if (device) return null;
  return (
    <button type="button" className="motion" onClick={() => setCalm(!calm)}>
      <StarIcon />{calm ? 'Bring back animations' : 'Remove animations'}
    </button>
  );
};

/** Portrait, name and tagline (not on About) plus the page/contact nav, shared by every page. */
export const SiteHeader = ({ current }: { current: 'sky' | 'resume' | 'about' }) => {
  const { settings } = useData();
  const name = settings.name?.trim() || '';
  const tagline = settings.tagline?.trim() || '';
  const portrait = safeImageSrc(settings.heroImage);
  const email = safeMailto(settings.emails?.[0]);
  const linkedin = safeHref(settings.linkedin);
  const github = safeHref(settings.github);
  const x = safeHref(settings.xcom);
  const navA: CSSProperties = { padding: '9px 0' };
  return (
    <header className="top" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: current === 'about' ? 'flex-end' : 'space-between', gap: '4px 24px' }}>
      {current !== 'about' && <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Link className="face" to="/about" aria-label="About me" style={{ flex: '0 0 auto', display: 'block', lineHeight: 0, borderRadius: '50%' }}>
          {portrait && <img src={portrait} alt={name} width={60} height={60} style={{ width: 'var(--face)', height: 'var(--face)', borderRadius: '50%', objectFit: 'cover' }} />}
        </Link>
        <div>
          {name && <h1 style={{ margin: 0, fontSize: 'clamp(26px, 3.9vh, 34px)', fontWeight: 500, lineHeight: 1.05, letterSpacing: '-0.035em' }}>{name}</h1>}
          {tagline && <p style={{ margin: '6px 0 0', fontSize: 16, lineHeight: 1.35, color: '#C3C5CD' }}>{tagline}</p>}
        </div>
      </div>}
      <nav aria-label="Pages and contact" style={{ marginLeft: 'auto', display: 'flex', flexWrap: 'wrap', gap: '0 18px', fontSize: 17 }}>
        <Link to="/" aria-current={current === 'sky' ? 'page' : undefined} style={navA}>Sky</Link>
        <Link to="/resume" aria-current={current === 'resume' ? 'page' : undefined} style={navA}>Resume</Link>
        <Link to="/about" aria-current={current === 'about' ? 'page' : undefined} style={navA}>About me</Link>
        {email && <a href={email} style={navA}>Email</a>}
        {linkedin && <a href={linkedin} style={navA}>LinkedIn</a>}
        {github && <a href={github} style={navA}>GitHub</a>}
        {x && <a href={x} style={navA}>X</a>}
      </nav>
      <MotionButton />
    </header>
  );
};

/** Every course at once, by semester: in the sky's Education arm and on the Resume page. */
export const CourseGroups = ({ courses, lit }: { courses: Course[]; lit?: string }) => (
  <div className="course-groups">
    {groupCourses(courses).map(({ name, courses: list, color }) => (
      <section key={name} className={`${list.length > 6 ? 'big' : ''}${lit === name ? ' lit' : ''}`} data-group={name}>
        <h3>{color && <i className="age" style={{ '--star': color } as CSSProperties} aria-hidden="true" />}{name}</h3>
        <ul>
          {list.map((c, i) => (
            <li key={`${i}:${c.code}`}><span>{c.code}</span><span>{c.name}{c.graduate && <i> · grad</i>}</span></li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

/** A description as typed in the admin: a line that starts with "-", "*" or "•" is a bullet point, the rest are paragraphs. */
const Body = ({ text }: { text: string }) => {
  const blocks: { bullets: boolean; lines: string[] }[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const point = /^[-*•–]\s+(.+)$/.exec(line), last = blocks[blocks.length - 1];
    if (point && last?.bullets) last.lines.push(point[1]);
    else blocks.push({ bullets: !!point, lines: [point ? point[1] : line] });
  }
  return (
    <div className="body" style={{ margin: '14px 0 0', fontSize: 16, lineHeight: 1.48 }}>
      {blocks.map((b, i) => (b.bullets ? <ul key={i}>{b.lines.map((l, j) => <li key={j}>{l}</li>)}</ul> : <p key={i}>{b.lines[0]}</p>))}
    </div>
  );
};

/** The opened entry: heading, org, body, facts, photos, tags, link, and (About) the Spotify player. */
export const EntryDetail = ({ cur, tags, newTab }: { cur: Entry; tags: boolean; newTab: boolean }) => (
  <div className="thin" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowWrap: 'anywhere' }}>
    {cur.date && <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.3, color: '#8E919A', letterSpacing: '0.02em', fontVariantNumeric: 'tabular-nums' }}>{cur.date}</p>}
    <h2 style={{ ...S.h2big, textWrap: 'balance' } as CSSProperties}>{cur.full}</h2>
    {cur.org && <p style={{ margin: '6px 0 0', fontSize: 17, color: '#AEB0B8' }}>{cur.org}</p>}
    {cur.body && <Body text={cur.body} />}
    {cur.facts.length > 0 && (
      <dl style={{ margin: '16px 0 0', display: 'flex', flexWrap: 'wrap', gap: '10px 32px' }}>
        {cur.facts.map((f, i) => (
          <div key={i}>
            <dt style={{ color: '#AEB0B8', fontSize: 16 }}>{f.k}</dt>
            <dd style={{ margin: 0, fontSize: 23, fontWeight: 500, letterSpacing: '-0.01em' }}>{f.v}</dd>
          </div>
        ))}
      </dl>
    )}
    {cur.photos.length > 0 && (
      <div style={{ margin: '18px 0 0', display: 'grid', gap: 10 }}>
        {cur.photos.map((ph, i) => (
          <a key={`${i}:${ph.src}`} href={ph.src} target="_blank" rel="noopener noreferrer" style={{ display: 'block', lineHeight: 0 }}
            aria-label={`${ph.alt} (opens full size)`}>
            <img src={ph.src} alt={ph.alt} width={ph.w} height={ph.h} loading="lazy" decoding="async"
              style={{ display: 'block', maxWidth: '100%', width: 'auto', height: 'auto', maxHeight: '60vh', borderRadius: 6, background: '#14161C' }} />
          </a>
        ))}
      </div>
    )}
    {cur.player && (
      <iframe className="player" src={cur.player} title={`${cur.full} player`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style={{ marginTop: cur.body || cur.facts.length ? 16 : 14 }} />
    )}
    {tags && cur.tags && <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.4, color: '#AEB0B8' }}>{cur.tags}</p>}
    {(cur.url || !!cur.papers?.length) && (
      <p style={{ margin: '6px 0 0', fontSize: 17, display: 'flex', flexWrap: 'wrap', gap: '0 24px' }}>
        {cur.papers?.map((p, i) => <a key={`${i}:${p.url}`} href={p.url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', padding: '8px 0' }}>{p.label}</a>)}
        {cur.url && <a href={cur.url} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined} style={{ display: 'inline-block', padding: '8px 0' }}>{cur.link}</a>}
      </p>
    )}
  </div>
);

/** The degree and where, under the Education heading. Nothing until they are filled in in the admin. */
export const Degree = () => {
  const { settings } = useData();
  const degree = settings.degree?.trim(), school = settings.school?.trim();
  return degree || school ? <p className="degree">{degree && <b>{degree}</b>}{school && <span>{school}</span>}</p> : null;
};

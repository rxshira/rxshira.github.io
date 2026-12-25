import { useMemo, type ReactNode } from 'react';
import { CONSTELLATIONS, SKY_NAMES, type Entry } from '../../lib/entries';
import { StarIcon } from './ui';

// Star sizes the site's canvas uses, by star index.
const SIZES = [4.6, 3.2, 3.8, 2.8, 3.4, 4.2, 2.8, 3.6, 3, 3.4, 2.8, 3];
// The site lays a constellation out 1.12 wide to 1 tall.
const W = 112;
const H = 100;

/** A constellation preset drawn as dots and lines, like the site's sky (static). */
export const SkyThumb = ({ name, className = 'w-full', dim = false, scale = 0.62 }: {
  name: string; className?: string; dim?: boolean; scale?: number;
}) => {
  const c = CONSTELLATIONS[name];
  if (!c) return null;
  const pts = c.stars.map(([x, y]) => [x * W, y * H] as const);
  return (
    <svg viewBox={`-9 -9 ${W + 18} ${H + 18}`} className={className} aria-hidden="true"
      style={{ opacity: dim ? 0.45 : 1 }}>
      <g stroke="#F1F1EE" strokeOpacity={0.7} strokeWidth={1.25} vectorEffect="non-scaling-stroke" strokeLinecap="round">
        {c.lines.map(([a, b], i) => {
          const A = pts[a];
          const B = pts[b];
          if (!A || !B) return null;
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (!L) return null;
          // Leave a little gap around each star, as the site does.
          const g = Math.min(6, L * 0.2);
          const ux = (B[0] - A[0]) / L;
          const uy = (B[1] - A[1]) / L;
          return <line key={i} x1={A[0] + ux * g} y1={A[1] + uy * g} x2={B[0] - ux * g} y2={B[1] - uy * g} vectorEffect="non-scaling-stroke" />;
        })}
      </g>
      <g fill="#F1F1EE">
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={(SIZES[i] ?? 3) * scale} />)}
      </g>
    </svg>
  );
};

const Tile = ({ selected, onClick, label, sub, children }: {
  selected: boolean; onClick: () => void; label: string; sub?: string; children: ReactNode;
}) => (
  <button type="button" onClick={onClick} aria-pressed={selected} title={sub ? `${label}: ${sub}` : label}
    className={`group flex flex-col items-center gap-1 rounded-lg border p-1.5 pb-2 text-center transition-colors
      ${selected ? 'border-ink bg-panel ring-1 ring-ink' : 'border-line hover:border-edge'}`}>
    <span className="block w-full aspect-[128/118]">{children}</span>
    <span className={`block w-full truncate text-[13px] leading-tight ${selected ? 'text-ink' : 'text-muted group-hover:text-soft'}`}>{label}</span>
    {sub && <span className="block w-full truncate text-[12px] leading-tight text-dim">{sub}</span>}
  </button>
);

/**
 * Grid of all constellation presets plus "Automatic". `value` is the stored preset name
 * ('' / undefined = automatic); `auto` is what automatic currently resolves to.
 */
export const SkyPicker = ({ value, auto, onChange }: { value?: string; auto: string; onChange: (name: string) => void }) => {
  const current = value && CONSTELLATIONS[value] ? value : '';
  const names = useMemo(() => [...SKY_NAMES].sort((a, b) => CONSTELLATIONS[a].name.localeCompare(CONSTELLATIONS[b].name)), []);
  return (
    <div role="group" aria-label="Constellation"
      className="max-h-[22rem] overflow-y-auto overscroll-contain rounded-lg border border-line p-2
        grid grid-cols-3 min-[420px]:grid-cols-4 sm:grid-cols-5 xl:grid-cols-6 gap-2 [scrollbar-width:thin]">
      <Tile selected={!current} onClick={() => onChange('')} label="Automatic" sub={CONSTELLATIONS[auto]?.name}>
        <SkyThumb name={auto} dim />
      </Tile>
      {names.map((n) => (
        <Tile key={n} selected={current === n} onClick={() => onChange(n)} label={CONSTELLATIONS[n].name}>
          <SkyThumb name={n} />
        </Tile>
      ))}
    </div>
  );
};

/** The entry as the site shows it: list row with headline, its constellation, and the detail panel. */
export const PreviewCard = ({ entry }: { entry: Entry }) => (
  <figure className="rounded-lg border border-line bg-night p-4 space-y-4" aria-label="Preview">
    <figcaption className="text-[13px] text-muted">Preview, as on the site</figcaption>
    <div className="flex items-start gap-3 text-white">
      <StarIcon className="w-[17px] h-[17px] mt-[3px] shrink-0 text-ink" />
      <span className="min-w-0">
        <span className="block text-[19px] font-medium leading-tight tracking-[-0.02em]">{entry.title || 'Untitled'}</span>
        {entry.meta && <span className="block text-[14.5px] leading-snug text-soft">{entry.meta}</span>}
      </span>
    </div>
    <SkyThumb name={entry.sky} className="w-full max-w-[260px] mx-auto block" scale={0.75} />
    <div className="border-t border-line pt-3">
      {entry.date && <p className="mb-1 text-[13px] tracking-[0.02em] text-muted tabular-nums">{entry.date}</p>}
      <p className="text-[21px] font-medium leading-tight tracking-[-0.03em] text-ink">{entry.full || 'Untitled'}</p>
      {entry.org && <p className="mt-1 text-[15px] text-muted">{entry.org}</p>}
      {entry.body && <p className="mt-2 text-[14px] leading-relaxed text-ink line-clamp-4">{entry.body}</p>}
      {entry.facts.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {entry.facts.map((f, i) => (
            <div key={i}>
              <dt className="text-[13px] text-muted">{f.k}</dt>
              <dd className="text-[18px] font-medium tracking-[-0.01em] text-ink">{f.v}</dd>
            </div>
          ))}
        </dl>
      )}
      {entry.photos.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {entry.photos.map((ph, i) => (
            <img key={`${i}:${ph.src}`} src={ph.src} alt={ph.alt} className="aspect-square w-full rounded object-cover bg-panel" />
          ))}
        </div>
      )}
      {entry.tags && <p className="mt-2 text-[13px] text-muted">{entry.tags}</p>}
      {entry.link && <p className="mt-2 text-[15px] text-ink underline decoration-edge underline-offset-[0.2em]">{entry.link}</p>}
    </div>
  </figure>
);

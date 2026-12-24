import { useEffect, useLayoutEffect, useRef, type CSSProperties, type FocusEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { createSky, type Sky, type SkyOptions, type SkyState } from './sky';

// Inline styles copied from the design markup. They stay inline (not in site.css) on
// purpose: several of the design's class rules use !important to override exactly these.
export const S = {
  shell: { boxSizing: 'border-box', background: '#0C0D11', color: '#F1F1EE', fontFamily: "'Schibsted Grotesk', sans-serif", fontSize: 17, lineHeight: 1.4 },
  entry: { display: 'flex', alignItems: 'flex-start', gap: 14, width: '100%', appearance: 'none', background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', color: '#F1F1EE', cursor: 'pointer' },
  t: { display: 'block', fontWeight: 500, lineHeight: 1.2, letterSpacing: '-0.02em', overflowWrap: 'anywhere' },
  m: { display: 'block', fontSize: 15, lineHeight: 1.3, color: '#C3C5CD', overflow: 'hidden', textOverflow: 'ellipsis' },
  topBar: { flex: '0 0 var(--top)', display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-start' },
  x: { appearance: 'none', background: 'none', border: 0, width: 52, height: 52, margin: '-8px -8px 0 0', padding: 0, cursor: 'pointer', display: 'grid', placeItems: 'center' },
  stage: { position: 'relative', minWidth: 0 },
  canvas: { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' },
  detail: { position: 'absolute', inset: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column' },
  h2big: { margin: 0, fontSize: 'clamp(26px, 3.9vh, 34px)', fontWeight: 500, lineHeight: 1.1, letterSpacing: '-0.03em' },
} satisfies Record<string, CSSProperties>;

/** Never show the design's [bracketed] placeholder entries. */
export const isPlaceholder = (e: { title: string }) => e.title.trim().startsWith('[');

/** Selector for an entry's button(s); keys can hold any character. */
export const entrySel = (key: string) => `[data-entry="${CSS.escape(key)}"]`;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True when the pointer really moved (not the page moving under a still pointer). */
export const usePointerMoved = () => {
  const at = useRef<[number, number] | null>(null);
  return (e: RPointerEvent | FocusEvent) => {
    if (!('clientX' in e)) return true;
    const still = at.current && at.current[0] === e.clientX && at.current[1] === e.clientY;
    at.current = [e.clientX, e.clientY];
    return !still;
  };
};

/** Mount the canvas sky on a stage and keep it in step with `state`. */
export const useSky = (stage: RefObject<HTMLDivElement>, cv: RefObject<HTMLCanvasElement>, state: SkyState, opt: SkyOptions) => {
  const sky = useRef<Sky | null>(null);
  const first = useRef(state);
  const options = useRef(opt);
  useEffect(() => {
    if (!stage.current || !cv.current) return;
    const s = createSky(stage.current, cv.current, first.current, options.current);
    sky.current = s;
    return () => { s.destroy(); sky.current = null; };
  }, [stage, cv]);
  // Layout effect: starts the morph in the same frame as the DOM change, so the
  // ResizeObserver sees the animation running when the stage moves (fly-on).
  useLayoutEffect(() => {
    first.current = state;
    sky.current?.go(state);
  }, [state.sky, state.focus]); // eslint-disable-line react-hooks/exhaustive-deps
};

/** Hand keyboard focus to `what` once it exists (what was clicked may disappear). */
export const useAim = (root: RefObject<HTMLElement>) => {
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const aim = (what: string | string[], tries = 12) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const list = Array.isArray(what) ? what : [what];
      const to = list.map((w) => root.current?.querySelector<HTMLElement>(w)).find(Boolean);
      if (to) to.focus({ preventScroll: true });
      else if (tries) aim(what, tries - 1);
    }, 50);
  };
  return aim;
};


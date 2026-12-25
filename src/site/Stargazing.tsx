import { useEffect, useRef, useState } from 'react';
import type { Entry } from '../lib/entries';
import { CloseX } from './common';
import { createStargaze, type Stargaze } from './stargaze';

interface Props {
  topics: { name: string; entries: Entry[] }[];
  /** Entry whose constellation the view starts from. */
  from: string;
  onOpen: (e: Entry) => void;
  onClose: () => void;
}

/** Full-screen night sky holding every entry. Loaded the first time someone opens it. */
const Stargazing = ({ topics, from, onOpen, onClose }: Props) => {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const gaze = useRef<Stargaze | null>(null);
  const all = topics.flatMap((t) => t.entries);

  const [touched, setTouched] = useState(false);
  const mouse = matchMedia('(hover: hover)').matches;

  const pick = (key: string) => {
    const e = all.find((x) => x.key === key);
    if (e) gaze.current?.enter(key, () => onOpen(e));
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const begin = useRef({ topics, from });

  useEffect(() => {
    const canvas = cv.current;
    if (!canvas) return;
    const g = createStargaze(canvas, { ...begin.current, label: (k) => labels.current.get(k) ?? null, onPick: (k) => pickRef.current(k), onTouch: () => setTouched(true) });
    gaze.current = g;
    box.current?.focus();
    const root = document.documentElement, was = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { g.destroy(); gaze.current = null; root.style.overflow = was; };
  }, []);

  // Keep Tab inside the sky while it covers the page.
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return;
    const stops = [...box.current.querySelectorAll('button')], at = document.activeElement;
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (at === edge || (e.shiftKey && at === box.current)) { e.preventDefault(); (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
  };

  return (
    <div ref={box} className="gaze" role="dialog" aria-modal="true" aria-label="The whole sky" tabIndex={-1} onKeyDown={trap}>
      <canvas ref={cv} aria-hidden="true" />
      <div className="gaze-x"><CloseX onClick={onClose} /></div>
      <p className="gaze-tip" style={{ opacity: touched ? 0 : 1 }}>Drag to look around, {mouse ? 'scroll' : 'pinch'} to zoom. Pick a constellation to open it.</p>
      {topics.map((t) => t.entries.map((e) => (
        <button key={e.key} type="button" className="gaze-label" aria-label={`${e.title}, ${t.name}`}
          ref={(el) => { if (el) labels.current.set(e.key, el); else labels.current.delete(e.key); }}
          onFocus={(v) => { if (v.currentTarget.matches(':focus-visible')) gaze.current?.face(e.key); }}
          onClick={() => pick(e.key)}>
          {e.title}
        </button>
      )))}
    </div>
  );
};

export default Stargazing;

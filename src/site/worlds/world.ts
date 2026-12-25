import type { Entry, TopicName } from '../../lib/entries';

/**
 * A "world" is one way of drawing the sky that is the homepage. SkyHome owns everything
 * else (header, names, detail panel, the address bar), so worlds can be swapped freely.
 */
export interface Place {
  /** null = the whole sky. */
  topic: TopicName | null;
  /** Key of the open entry; its topic is always set too. */
  entry: string | null;
}

export interface WorldTopic { name: TopicName; entries: Entry[] }

export interface WorldOptions {
  topics: WorldTopic[];
  start: Place;
  /** The DOM name tag for `topic:<name>`, `entry:<key>` or `about`. The world moves it (see placeTags). */
  tag: (id: string) => HTMLElement | null;
  /** Part of the window hidden by the open detail panel, in px. Keep the open constellation clear of it. */
  covered: () => { right: number; bottom: number };
  onTopic: (name: TopicName) => void;
  onEntry: (key: string) => void;
  onAbout: () => void;
  /** Zoomed or clicked out of a topic. */
  onBack: () => void;
  /** First drag, zoom or tap: the hint can go. */
  onTouch: () => void;
}

export interface World {
  /** Travel there. Called for clicks, the section bar, Esc and the back button alike. */
  go: (to: Place) => void;
  /** Light up a tag's object from outside (keyboard focus, section bar hover); '' for none. */
  hover: (id: string) => void;
  destroy: () => void;
}

/** null when this browser can't draw it; SkyHome then sends people to the Resume page. */
export type CreateWorld = (cv: HTMLCanvasElement, opt: WorldOptions) => World | null;

export const TAU = Math.PI * 2;
export const RAD = Math.PI / 180;
export const INK = '#F1F1EE';
/** Dot sizes of a constellation's stars, as on the Resume page. */
export const SIZE = [4.6, 3.2, 3.8, 2.8, 3.4, 4.2, 2.8, 3.6, 3, 3.4, 2.8, 3];
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => { const c = clamp(k); return c * c * (3 - 2 * c); };
export const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export interface Tag {
  id: string;
  /** Center x and top y, in px. */
  x: number;
  y: number;
  /** Lower wins when two tags would overlap; below 0 always shows. */
  rank: number;
}

/** Moves the name tags. Tags left out are hidden; ones that would overlap or leave the window are too. */
export const createTags = (ids: string[], find: (id: string) => HTMLElement | null) => {
  const size = new Map<string, [number, number]>();
  return (tags: Tag[], hot: string, w: number, h: number) => {
    const kept: number[][] = [], shown = new Set<string>();
    for (const g of [...tags].sort((a, b) => a.rank - b.rank)) {
      const el = find(g.id);
      if (!el) continue;
      const [tw, th] = size.get(g.id) ?? [el.offsetWidth, el.offsetHeight];
      if (tw) size.set(g.id, [tw, th]);
      const x = clamp(g.x - tw / 2, 6, Math.max(6, w - tw - 6));
      if (Math.abs(x - (g.x - tw / 2)) > tw * 0.6 || g.y < 0 || g.y + th > h) continue;
      if (g.rank >= 0 && kept.some((k) => x < k[1] && x + tw > k[0] && g.y < k[3] && g.y + th > k[2])) continue;
      kept.push([x, x + tw, g.y, g.y + th]);
      shown.add(g.id);
      el.style.transform = `translate(${x.toFixed(1)}px, ${g.y.toFixed(1)}px)`;
    }
    for (const id of ids) {
      const el = find(id);
      if (!el) continue;
      const on = shown.has(id);
      el.style.opacity = on ? '1' : '0';
      el.style.pointerEvents = on ? 'auto' : 'none';
      el.classList.toggle('hot', id === hot);
    }
  };
};

/** A soft round glow to stamp with drawImage. `core` gives it a bright middle, for stars. */
export const sprite = (rgb: string, core = false) => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`);
    if (core) g.addColorStop(0.18, `rgba(${rgb},.32)`);
    g.addColorStop(core ? 0.5 : 0.45, `rgba(${rgb},${core ? 0.07 : 0.38})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return c;
};

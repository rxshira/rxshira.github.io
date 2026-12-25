import { reducedMotion } from '../lib/motion';
import { CONSTELLATIONS } from '../lib/entries';

/** What the sky shows: a constellation, and whether a panel covers the stage (stars shrink to a corner). */
export interface SkyState {
  sky: string;
  focus: boolean;
}

export interface SkyOptions {
  /** Height of the corner the constellation shrinks into while a panel is open, from the window height. */
  corner: () => number;
  /** Keep stars flying on when the stage moves mid-animation (the Resume page fold). */
  flyOn: boolean;
}

export interface Sky {
  go: (s: SkyState) => void;
  destroy: () => void;
}

const DUST = 70;
const SIZE = [4.6, 3.2, 3.8, 2.8, 3.4, 4.2, 2.8, 3.6, 3, 3.4, 2.8, 3];
const INK = '#F1F1EE';

const lookup = (name: string) => CONSTELLATIONS[name] ?? CONSTELLATIONS.star ?? { name, stars: [], lines: [] };

/**
 * The canvas "sky": 12 stars that morph between constellations, a haze of dust that fades
 * while a panel is open, and lines drawn in after each morph. Ported from the design's
 * Component.componentDidMount.
 */
export const createSky = (box: HTMLElement, cv: HTMLCanvasElement, initial: SkyState, opt: SkyOptions): Sky => {
  const ctx = cv.getContext('2d');
  if (!ctx) return { go: () => undefined, destroy: () => undefined };
  const mq = { get matches() { return reducedMotion(); } };
  let seed = 71;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const home: number[][] = [];
  const dust: number[][] = [];
  for (let i = 0; i < 12; i++) home.push([r(), r()]);
  for (let i = 0; i < DUST; i++) dust.push([r(), r(), 0.6 + 1.1 * r() * r()]);

  let w = 0, h = 0, st = initial, t0 = 0, morph = false, haze = 0.4, haze0 = 0.4, raf = 0;
  let pos: number[][] = [];
  let from: number[][] = [];

  // the part of the stage that belongs to the sky: [x, y, width, height]
  const area = () => {
    if (!st.focus) return [0, 0, w, h];
    const pad = w >= window.innerWidth - 2 ? 20 : 0, t = opt.corner();
    return [pad, pad, t * 1.25, t];
  };
  const goal = () => {
    const P = lookup(st.sky).stars, [x, y, aw, ah] = area();
    const S = Math.min(ah * (st.focus ? 0.96 : 0.84), aw * 0.94 / 1.12), W = Math.min(aw * 0.96, S * 1.12);
    return home.map((q, i) => (P[i]
      ? [x + (aw - W) / 2 + P[i][0] * W, y + (ah - S) / 2 + P[i][1] * S, 1]
      : [x + q[0] * aw, y + q[1] * ah, st.focus ? 0 : 0.3]));
  };
  const draw = (edge: number) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = ctx.strokeStyle = INK;
    for (const d of dust) { ctx.globalAlpha = haze; ctx.beginPath(); ctx.arc(d[0] * w, d[1] * h, d[2], 0, 6.283); ctx.fill(); }
    ctx.lineWidth = 1.25; ctx.globalAlpha = 0.7;
    for (const [a, b] of lookup(st.sky).lines) {
      const A = pos[a], B = pos[b];
      if (!A || !B) continue;
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), g = Math.min(10, L * 0.2);
      if (!L || edge <= 0) continue;
      const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, end = g + (L - 2 * g) * edge;
      ctx.beginPath(); ctx.moveTo(A[0] + ux * g, A[1] + uy * g); ctx.lineTo(A[0] + ux * end, A[1] + uy * end); ctx.stroke();
    }
    pos.forEach((p, i) => { ctx.globalAlpha = p[2]; ctx.beginPath(); ctx.arc(p[0], p[1], p[2] < 0.6 ? 1.5 : SIZE[i], 0, 6.283); ctx.fill(); });
    ctx.globalAlpha = 1;
  };
  const settle = () => { pos = goal(); haze = st.focus ? 0 : 0.4; draw(1); };
  const step = (t: number) => {
    const k = Math.min((t - t0) / 520, 1), e = 1 - Math.pow(1 - k, 3), to = goal();
    pos = to.map((q, i) => q.map((v, j) => from[i][j] + (v - from[i][j]) * e));
    haze = haze0 + ((st.focus ? 0 : 0.4) - haze0) * e;
    draw(morph ? Math.min(Math.max((t - t0 - 260) / 360, 0), 1) : 1);
    if (t - t0 < 640) raf = requestAnimationFrame(step);
  };
  const go = (s: SkyState) => {
    if (s.sky === st.sky && s.focus === st.focus) return;
    morph = s.sky !== st.sky; st = s;
    cancelAnimationFrame(raf);
    if (mq.matches || !w || !pos.length) { settle(); return; }
    from = pos.map((p) => p.slice()); haze0 = haze; t0 = performance.now();
    raf = requestAnimationFrame(step);
  };

  let left = 0;
  const ro = new ResizeObserver(() => {
    const q = Math.min(window.devicePixelRatio || 1, 2);
    const moving = opt.flyOn && pos.length && from.length && !mq.matches && performance.now() - t0 < 640;
    const at = box.getBoundingClientRect().left, dx = left - at;
    left = at; w = box.clientWidth; h = box.clientHeight;
    cv.width = w * q; cv.height = h * q;
    ctx.setTransform(q, 0, 0, q, 0, 0);
    if (!moving) { cancelAnimationFrame(raf); settle(); return; }
    // the panel just moved: keep every star where it was on screen and let it fly on from there
    from = from.map((p) => [p[0] + dx, p[1], p[2]]); pos = pos.map((p) => [p[0] + dx, p[1], p[2]]);
    draw(morph ? 0 : 1);
  });
  ro.observe(box);

  return { go, destroy: () => { cancelAnimationFrame(raf); ro.disconnect(); } };
};

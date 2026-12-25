import { CONSTELLATIONS, type Entry } from '../lib/entries';
import { reducedMotion } from './util';

/**
 * Stargazing: you stand on a hillside and every entry is a constellation on the dome above.
 * Each topic has its own stretch of horizon, the way a star map has compass points.
 *
 * Directions are unit vectors (y is up). The view is a stereographic projection, the one
 * planetariums use: shapes keep their form near the edges and the horizon bends into a bowl.
 */
type Vec = [number, number, number];

interface Figure {
  entry: Entry;
  az: number;
  alt: number;
  at: Vec;
  stars: Vec[];
  lines: number[][];
}

export interface Stargaze {
  /** Turn to an entry (keyboard focus). */
  face: (key: string) => void;
  /** Fly to an entry, then call back. */
  enter: (key: string, done: () => void) => void;
  destroy: () => void;
}

interface Options {
  topics: { name: string; entries: Entry[] }[];
  /** Entry to start from. */
  from: string;
  /** Label for an entry, moved along with its constellation. */
  label: (key: string) => HTMLElement | null;
  onPick: (key: string) => void;
  /** The visitor started looking around. */
  onTouch: () => void;
}

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const INK = '#F1F1EE', GROUND = '#040507';
const SIZE = [4.6, 3.2, 3.8, 2.8, 3.4, 4.2, 2.8, 3.6, 3, 3.4, 2.8, 3];
const ROWS = [21, 41, 62];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => { const c = clamp(k); return c * c * (3 - 2 * c); };
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dir = (az: number, alt: number): Vec => [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)];
/** The shortest way round from a to b. */
const turn = (a: number, b: number) => ((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
const hill = (az: number) => RAD * (4.6 + 1.7 * Math.sin(az * 2 + 1) + 0.9 * Math.sin(az * 5 + 2) + 0.35 * Math.sin(az * 13));

const sprite = (rgb: string, core = false) => {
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

export const createStargaze = (cv: HTMLCanvasElement, opt: Options): Stargaze => {
  const c = cv.getContext('2d');
  const mist = document.createElement('canvas'), m = mist.getContext('2d');
  if (!c || !m) return { face: () => undefined, enter: (_, done) => done(), destroy: () => undefined };
  const still = reducedMotion();
  const r = random(2026);

  /* ---- the sky */
  const total = opt.topics.reduce((n, t) => n + t.entries.length, 0) || 1;
  const step = TAU / total, reach = 0.27 * Math.min(1, Math.sqrt(18 / total));
  const figs: Figure[] = [];
  const signs: { name: string; az: number }[] = [];
  for (const t of opt.topics) {
    signs.push({ name: t.name, az: (figs.length + t.entries.length / 2) * step });
    for (const entry of t.entries) {
      const i = figs.length, az = (i + 0.5) * step, alt = ROWS[(i * 2) % 3] * RAD, at = dir(az, alt);
      const right: Vec = [Math.cos(az), 0, -Math.sin(az)], up: Vec = [-Math.sin(az) * Math.sin(alt), Math.cos(alt), -Math.cos(az) * Math.sin(alt)];
      const shape = CONSTELLATIONS[entry.sky] ?? CONSTELLATIONS.star ?? { name: '', stars: [], lines: [] };
      const stars = shape.stars.map(([x, y]) => {
        const a = (x - 0.5) * 1.12 * reach, b = (0.5 - y) * reach, far = 1 + r() * 1.4;
        const p = at.map((v, j) => v + right[j] * a + up[j] * b), l = Math.hypot(...p);
        return p.map((v) => (v / l) * far) as Vec;
      });
      figs.push({ entry, az, alt, at, stars, lines: shape.lines });
    }
  }
  const find = (key: string) => figs.find((f) => f.entry.key === key);
  const first = find(opt.from) ?? figs[0];
  const start = first?.az ?? 0;

  // The Milky Way: a tilted great circle that climbs past the first view.
  const lean = 38 * RAD, a0 = start + 0.5;
  const along: Vec = [Math.cos(a0), 0, -Math.sin(a0)];
  const over: Vec = [Math.sin(a0) * Math.cos(lean), Math.sin(lean), Math.cos(a0) * Math.cos(lean)];
  const pole: Vec = [along[1] * over[2] - along[2] * over[1], along[2] * over[0] - along[0] * over[2], along[0] * over[1] - along[1] * over[0]];
  const band = (spread: number): Vec => {
    const q = r() * TAU, off = (r() + r() + r() - 1.5) * spread, ca = Math.cos(q), sa = Math.sin(q);
    const p = along.map((v, j) => v * ca + over[j] * sa + pole[j] * off), l = Math.hypot(...p);
    return p.map((v) => v / l) as Vec;
  };
  const tints = [sprite('255,77,148'), sprite('130,150,215'), sprite('176,120,220')];
  const clouds = Array.from({ length: 520 }, () => ({ p: band(0.3), s: 0.07 + r() ** 2 * 0.24, a: 0.025 + r() * 0.05, t: tints[r() < 0.36 ? 0 : r() < 0.6 ? 1 : 2] }));
  const glow = Array.from({ length: 44 }, (_, i) => ({ p: dir((i / 44) * TAU, 2 * RAD), s: 0.34, a: 0.1, t: tints[i % 3 ? 1 : 0] }));
  const specks = Array.from({ length: 5200 }, (_, i) => {
    const p = i % 5 > 1 ? band(0.34) : dir(r() * TAU, Math.asin(r()));
    const big = r() ** 7, far = 1 + r() * 2.5;
    return { p: p.map((v) => v * far) as Vec, s: 0.5 + 1.4 * big, a: 0.3 + 0.6 * r(), w: 0.6 + r() * 2.2, o: r() * TAU, c: r() < 0.1 ? '#FFC2DA' : r() < 0.2 ? '#C9D4FF' : INK, big: big > 0.55 };
  }).filter((s) => s.p[1] > 0);
  const halo = sprite('241,241,238', true);
  const pines = Array.from({ length: 120 }, () => ({ az: r() * TAU, h: (1.1 + r() * 2.1) * RAD })).filter((p) => Math.sin(p.az * 3 + 0.6) > -0.25 && Math.abs(turn(start + 0.42, p.az)) > 0.16);

  /* ---- the view */
  let w = 0, h = 0, q = 1;
  const cam = { yaw: start, pitch: first?.alt ?? 0.5, zoom: 2.2 };
  /** Standing back: the horizon sits near the bottom of the window, whatever its shape. */
  const rest = () => ({ yaw: start, zoom: 0.8, pitch: 2 * Math.atan((0.36 * h) / (2 * 0.8 * lens() / cam.zoom)) + 4 * RAD });
  interface Move { from: typeof cam; to: typeof cam; t: number; dur: number; done?: () => void }
  let move: Move | null = null;
  let vy = 0, vp = 0, idle = 0, hot = '', leaving = false;
  let px = 0, py = 0, ex = 0, ey = 0;
  const lens = () => Math.max(w, h * 0.95) * 0.54 * cam.zoom;
  const lowest = 14 * RAD, highest = 86 * RAD;
  const go = (to: Partial<typeof cam>, dur: number, done?: () => void) => {
    vy = vp = 0;
    const goal = { ...cam, ...to };
    goal.yaw = cam.yaw + turn(cam.yaw, goal.yaw);
    if (still) { Object.assign(cam, goal); move = null; draw(0, 0); done?.(); return; }
    move = { from: { ...cam }, to: goal, t: performance.now() / 1000, dur, done };
  };

  let sY = 0, cY = 1, sP = 0, cP = 1, f = 1;
  /** Screen position of a direction, or null when it is behind you. */
  const project = (p: Vec, parallax = false): [number, number] | null => {
    let [x, y, z] = p;
    if (parallax) { x -= ex * cY; y -= ey; z += ex * sY; }
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    const x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cP - z1 * sP, z2 = z1 * cP + y * sP;
    if (z2 < -0.55) return null;
    const k = (2 * f) / (1 + z2);
    return [w / 2 + x1 * k, h / 2 - y2 * k];
  };
  const horizon = (az: number, alt: number): [number, number] => {
    const [x, y, z] = dir(az, alt), x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cP - z1 * sP;
    const k = (2 * f) / Math.max(0.002, 1 + z1 * cP + y * sP);
    return [w / 2 + x1 * k, h / 2 - y2 * k];
  };
  const seen = (p: [number, number], pad: number) => p[0] > -pad && p[0] < w + pad && p[1] > -pad && p[1] < h + pad;

  let streak: { a: Vec; b: Vec; t: number } | null = null, nextStreak = 3;

  const ground = () => {
    c.fillStyle = GROUND;
    c.beginPath();
    c.rect(-10, -10, w + 20, h + 20);
    for (let i = 0; i < 360; i++) { const p = horizon(cam.yaw + i * RAD, hill(cam.yaw + i * RAD)); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
    c.closePath();
    c.fill('evenodd');
    for (const t of pines) {
      const base = hill(t.az) - 0.3 * RAD, foot = project(dir(t.az, base));
      if (!foot || !seen(foot, 120)) continue;
      const top = horizon(t.az, base + t.h), dx = top[0] - foot[0], dy = top[1] - foot[1];
      c.beginPath();
      c.moveTo(top[0], top[1]);
      for (const side of [1, -1]) for (let i = 0; i < 4; i++) {
        const n = side > 0 ? i : 3 - i, k = 1 - (n + 1) / 4.2, wide = (0.1 + n * 0.055) * side;
        const out = [foot[0] + dx * k - dy * wide, foot[1] + dy * k + dx * wide], inn = [foot[0] + dx * k - dy * wide * 0.45, foot[1] + dy * k + dx * wide * 0.45];
        for (const p of side > 0 ? [out, inn] : [inn, out]) c.lineTo(p[0], p[1]);
      }
      c.closePath();
      c.fill();
    }
    // Someone with a telescope, on the hill in front of you.
    const az = start + 0.42, foot = project(dir(az, hill(az) - 0.25 * RAD));
    if (foot && seen(foot, 200)) {
      const u = f * 0.017;
      c.save();
      c.translate(foot[0], foot[1]);
      c.rotate(Math.atan2(sP * (foot[0] - w / 2), 2 * f) * -1);
      c.strokeStyle = GROUND;
      c.lineCap = 'round';
      const line = (width: number, ...p: number[]) => { c.lineWidth = u * width; c.beginPath(); c.moveTo(p[0] * u, -p[1] * u); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * u, -p[i + 1] * u); c.stroke(); };
      line(0.16, 1.1, 0, 1.75, 1.9, 2.4, 0); line(0.16, 1.75, 1.9, 1.75, 0);
      line(0.5, 1.15, 1.6, 2.9, 2.95);
      line(0.34, -0.25, 0, 0, 1.3); line(0.34, 0.32, 0, 0.05, 1.3);
      line(0.72, 0.02, 1.35, 0.12, 2.15); line(0.26, 0.15, 2.2, 0.95, 1.65);
      c.beginPath(); c.arc(0.3 * u, -2.92 * u, 0.42 * u, 0, TAU); c.fill();
      c.restore();
    }
    c.font = "500 16px 'Schibsted Grotesk', sans-serif";
    c.textAlign = 'center';
    c.fillStyle = '#AEB0B8';
    c.globalAlpha = clamp(1.7 - cam.zoom);
    for (const s of signs) { const p = project(dir(s.az, 0.6 * RAD)); if (p && seen(p, 60)) c.fillText(s.name, p[0], p[1]); }
    c.globalAlpha = 1;
  };

  const wides = new Map<HTMLElement, number>();
  const draw = (t: number, dt: number) => {
    if (!w) return;
    if (move) {
      const k = smooth((t - move.t) / move.dur);
      for (const n of ['yaw', 'pitch', 'zoom'] as const) cam[n] = mix(move.from[n], move.to[n], k);
      if (k >= 1) { const { done } = move; move = null; done?.(); }
    } else if (!still && !drag) {
      cam.yaw += vy * dt; cam.pitch += vp * dt;
      vy *= Math.exp(-dt * 3); vp *= Math.exp(-dt * 3);
      idle += dt;
      if (!hot) cam.yaw += 0.012 * smooth((idle - 1) / 3) * dt; // the sky never quite stops turning
    }
    cam.pitch = clamp(cam.pitch, lowest, highest);
    const near = 1 - Math.exp(-dt * 4);
    ex += (px * 0.09 - ex) * near; ey += (-py * 0.06 - ey) * near;
    sY = Math.sin(cam.yaw); cY = Math.cos(cam.yaw); sP = Math.sin(cam.pitch); cP = Math.cos(cam.pitch); f = lens();

    // Haze is soft, so it is drawn small and stretched.
    m.setTransform(mist.width / w, 0, 0, mist.height / h, 0, 0);
    m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1;
    const deep = m.createLinearGradient(0, 0, 0, h); deep.addColorStop(0, '#08090D'); deep.addColorStop(1, '#10111A');
    m.fillStyle = deep; m.fillRect(0, 0, w, h);
    m.globalCompositeOperation = 'lighter';
    for (const s of [...clouds, ...glow]) { const p = project(s.p), R = s.s * f; if (!p || !seen(p, R)) continue; m.globalAlpha = s.a; m.drawImage(s.t, p[0] - R, p[1] - R, 2 * R, 2 * R); }

    c.setTransform(q, 0, 0, q, 0, 0);
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = true;
    c.drawImage(mist, 0, 0, w, h);
    const grow = Math.min(1.5, 0.75 + cam.zoom * 0.25);
    for (const s of specks) {
      const p = project(s.p, true);
      if (!p || !seen(p, 4)) continue;
      const a = s.a * (still ? 1 : 0.78 + 0.22 * Math.sin(t * s.w + s.o)), R = s.s * grow;
      c.globalAlpha = a;
      if (s.big) c.drawImage(halo, p[0] - R * 6, p[1] - R * 6, R * 12, R * 12);
      c.fillStyle = s.c;
      if (R < 0.9) c.fillRect(p[0] - R, p[1] - R, R * 2, R * 2); else { c.beginPath(); c.arc(p[0], p[1], R, 0, TAU); c.fill(); }
    }

    if (!still) {
      nextStreak -= dt;
      if (nextStreak < 0) { const az = cam.yaw + (Math.random() - 0.5) * 1.4, alt = cam.pitch + 0.1 + Math.random() * 0.35; streak = { a: dir(az, alt), b: dir(az + (Math.random() < 0.5 ? -0.5 : 0.5), alt - 0.28), t }; nextStreak = 5 + Math.random() * 6; }
      if (streak) {
        const k = (t - streak.t) / 0.9, A = project(streak.a), B = project(streak.b);
        if (k >= 1.25 || !A || !B) streak = null;
        else {
          const on = clamp(k), off = clamp(k - 0.25), x0 = mix(A[0], B[0], off), y0 = mix(A[1], B[1], off), x1 = mix(A[0], B[0], on), y1 = mix(A[1], B[1], on);
          const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(255,0,110,0)'); g.addColorStop(1, '#FFFFFF');
          c.globalAlpha = clamp((1.25 - k) * 4); c.strokeStyle = g; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        }
      }
    }

    c.strokeStyle = c.fillStyle = INK;
    const tags: { el: HTMLElement; x: number; y: number; d: number }[] = [];
    for (const g of figs) {
      const lit = g.entry.key === hot, P = g.stars.map((s) => project(s, true)), el = opt.label(g.entry.key);
      c.lineWidth = lit ? 1.75 : 1.25;
      c.globalAlpha = lit ? 0.95 : 0.5;
      c.beginPath();
      for (const [a, b] of g.lines) {
        const A = P[a], B = P[b];
        if (!A || !B) continue;
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]), gap = Math.min(8, L * 0.2) / (L || 1);
        c.moveTo(mix(A[0], B[0], gap), mix(A[1], B[1], gap)); c.lineTo(mix(B[0], A[0], gap), mix(B[1], A[1], gap));
      }
      c.stroke();
      let low = -1e9;
      P.forEach((p, i) => {
        if (!p) return;
        low = Math.max(low, p[1]);
        const R = SIZE[i % SIZE.length] * 0.62 * grow, H = R * (lit ? 9 : 6.5);
        c.globalAlpha = lit ? 1 : 0.8; c.drawImage(halo, p[0] - H, p[1] - H, 2 * H, 2 * H);
        c.globalAlpha = 1; c.beginPath(); c.arc(p[0], p[1], R, 0, TAU); c.fill();
      });
      if (el) {
        const p = project(g.at);
        el.classList.toggle('hot', lit);
        if (p && low > -1e9 && seen(p, 60) && !leaving) tags.push({ el, x: p[0], y: low + 8, d: lit ? -1 : Math.hypot(p[0] - w / 2, p[1] - h / 2) });
        else { el.style.opacity = '0'; el.style.pointerEvents = 'none'; }
      }
    }
    // Names never overlap: the one nearest the middle wins.
    const kept: number[][] = [];
    for (const g of tags.sort((a, b) => a.d - b.d)) {
      const wide = wides.get(g.el) ?? g.el.offsetWidth, x = g.x - wide / 2, free = !kept.some((k) => x < k[1] && x + wide > k[0] && Math.abs(g.y - k[2]) < 28);
      wides.set(g.el, wide);
      if (free) kept.push([x, x + wide, g.y]);
      g.el.style.opacity = free ? '1' : '0';
      g.el.style.pointerEvents = free ? 'auto' : 'none';
      g.el.style.transform = `translate(${x.toFixed(1)}px, ${g.y.toFixed(1)}px)`;
    }
    ground();
  };

  /* ---- hands */
  const fingers = new Map<number, [number, number]>();
  let drag = false, went = 0, last = 0;
  const nearest = (x: number, y: number) => {
    let best = '', d = reach * f * 0.62;
    for (const g of figs) { const p = project(g.at); if (!p) continue; const e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = g.entry.key; } }
    return best;
  };
  const redraw = () => { if (still) draw(0, 1); };
  const zoom = (by: number) => { if (!move) { cam.zoom = clamp(cam.zoom * by, 0.6, 2.6); idle = 0; redraw(); } };
  const down = (e: PointerEvent) => { if (leaving) return; if (move) move = null; cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = true; opt.onTouch(); went = fingers.size > 1 ? 99 : 0; vy = vp = 0; last = e.timeStamp; };
  const moveTo = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { px = e.clientX / w - 0.5; py = e.clientY / h - 0.5; }
    idle = 0;
    const was = fingers.get(e.pointerId);
    if (!was) { hot = nearest(e.clientX, e.clientY); cv.style.cursor = hot ? 'pointer' : 'grab'; redraw(); return; }
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (other) { zoom(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / (Math.hypot(was[0] - other[0], was[1] - other[1]) || 1)); return; }
    const dx = e.clientX - was[0], dy = e.clientY - was[1], sec = Math.max(0.004, (e.timeStamp - last) / 1000);
    last = e.timeStamp; went += Math.hypot(dx, dy);
    if (went > 5) { hot = ''; cv.style.cursor = 'grabbing'; }
    // The sky follows your hand; near the top the same drag turns you further.
    const a = -dx / (2 * f) / Math.max(0.35, Math.cos(cam.pitch)) * 2, b = dy / f;
    cam.yaw += a; cam.pitch = clamp(cam.pitch + b, lowest, highest);
    vy = mix(vy, clamp(a / sec, -3, 3), 0.4); vp = mix(vp, clamp(b / sec, -2, 2), 0.4);
    redraw();
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    drag = fingers.size > 0;
    if (drag) return;
    if (e.timeStamp - last > 80) vy = vp = 0;
    cv.style.cursor = 'grab';
    if (went <= 5 && e.type === 'pointerup') { const key = nearest(e.clientX, e.clientY); if (key) opt.onPick(key); }
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0016)); };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] }[e.key];
    if (!by || leaving) return;
    e.preventDefault(); idle = 0;
    const base = move ? move.to : cam;
    go({ yaw: base.yaw + by[0], pitch: clamp(base.pitch + by[1], lowest, highest) }, 0.35);
  };
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', moveTo);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', key);

  let raf = 0, prev = 0;
  const frame = (ms: number) => { const t = ms / 1000; draw(t, clamp(t - prev, 0, 0.05)); prev = t; raf = requestAnimationFrame(frame); };
  let begun = false;
  const ro = new ResizeObserver(() => {
    w = cv.clientWidth; h = cv.clientHeight; q = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * q; cv.height = h * q; mist.width = Math.max(1, Math.ceil(w / 4)); mist.height = Math.max(1, Math.ceil(h / 4));
    if (!begun && w) { begun = true; if (still) Object.assign(cam, rest()); else go(rest(), 2.2); }
    redraw();
  });
  ro.observe(cv);
  if (!still) raf = requestAnimationFrame(frame);

  return {
    face: (k) => { const g = find(k); if (!g || leaving) return; hot = k; idle = 0; go({ yaw: g.az, pitch: clamp(g.alt - 6 * RAD, lowest, highest) }, 0.7); },
    enter: (k, done) => { const g = find(k); if (leaving) return; if (!g) { done(); return; } hot = k; leaving = true; go({ yaw: g.az, pitch: g.alt, zoom: 2.4 }, 0.75, done); },
    destroy: () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', key); cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', moveTo); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel); },
  };
};

import { CONSTELLATIONS, type TopicName } from '../../lib/entries';
import { reducedMotion } from '../util';
import { INK, RAD, SIZE, TAU, clamp, createTags, mix, random, smooth, sprite, type CreateWorld, type Place, type Tag } from './world';

/**
 * Hillside: you stand under the night sky. The Milky Way arches overhead, each section is a
 * glowing stretch of it, and that section's entries are the constellations gathered there.
 *
 * Directions are unit vectors (y is up). The view is a stereographic projection, the one
 * planetariums use: shapes keep their form near the edges and the horizon bends into a bowl.
 */
type Vec = [number, number, number];

interface Figure { key: string; region: Region; at: Vec; size: number; stars: Vec[]; lines: number[][]; lit: number }
interface Region { name: TopicName; at: Vec; az: number; alt: number; wide: number; tall: number; figs: Figure[]; lit: number }

const GROUND = '#040507';
/** Which way the hill faces. Everything is laid out around it. */
const FRONT = 0;
const dir = (az: number, alt: number): Vec => [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)];
const unit = (p: Vec): Vec => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
/** a, moved sideways and up along the dome. */
const beside = (az: number, alt: number, x: number, y: number): Vec => {
  const a = dir(az, alt), s = Math.sin(az), k = Math.cos(az), u = Math.sin(alt), v = Math.cos(alt);
  return unit([a[0] + k * x - s * u * y, a[1] + v * y, a[2] - s * x - k * u * y]);
};
const angles = (p: Vec) => ({ az: Math.atan2(p[0], p[2]), alt: Math.asin(clamp(p[1], -1, 1)) });
/** The shortest way round from a to b. */
const turn = (a: number, b: number) => ((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
const hill = (az: number) => RAD * (4.6 + 1.7 * Math.sin(az * 2 + 1) + 0.9 * Math.sin(az * 5 + 2) + 0.35 * Math.sin(az * 13));
const LOWEST = 12 * RAD, HIGHEST = 86 * RAD;

const create: CreateWorld = (cv, opt) => {
  const c = cv.getContext('2d');
  const mist = document.createElement('canvas'), m = mist.getContext('2d');
  if (!c || !m) return null;
  const still = reducedMotion();
  const pink = sprite('255,77,148'), blue = sprite('130,150,215'), violet = sprite('176,120,220'), halo = sprite('241,241,238', true);
  const tints = [pink, blue, violet];

  /* ---- layout: depends only on whether the window is wide or tall */
  let regions: Region[] = [], figs: Figure[] = [];
  let clouds: { p: Vec; s: number; a: number; t: HTMLCanvasElement; r: Region | null }[] = [];
  let specks: { p: Vec; s: number; a: number; w: number; o: number; c: string; big: boolean }[] = [];
  let someone = 0;

  const build = (tall: boolean) => {
    const r = random(2026), n = opt.topics.length;
    const lean = (tall ? 74 : 42) * RAD;
    regions = opt.topics.map((t, i) => {
      let az = FRONT, alt = 40 * RAD;
      if (tall) {
        const rows = Math.ceil(n / 2), row = Math.floor(i / 2);
        alt = (rows > 1 ? mix(61, 23, row / (rows - 1)) : 42) * RAD;
        az += ((i % 2 ? 1 : -1) * (n - 1 === i && n % 2 ? 0 : 14.5) * RAD) / Math.cos(alt);
      } else {
        az += (n > 1 ? mix(-53, 53, i / (n - 1)) : 0) * RAD;
        alt = Math.atan(Math.tan(lean) * Math.cos(az)) + (i % 2 ? 9.5 : -8) * RAD;
      }
      const count = t.entries.length, cols = tall ? Math.min(2, count) : Math.min(count, Math.max(2, Math.ceil(Math.sqrt(count * 1.4)))), rows = Math.ceil(count / cols);
      const cell = Math.min(tall ? 11 : 8.6, (tall ? 22 : 21) / cols, 19 / rows) * RAD;
      const g: Region = { name: t.name, at: dir(az, alt), az, alt, wide: cols * cell, tall: rows * cell, figs: [], lit: 0 };
      g.figs = t.entries.map((e, j) => {
        const row = Math.floor(j / cols), inRow = Math.min(cols, count - row * cols), col = j - row * cols;
        const x = (col - (inRow - 1) / 2) * cell, y = ((rows - 1) / 2 - row) * cell, size = cell * 0.62, spot = beside(az, alt, x, y + size * 0.12);
        const { az: fa, alt: fb } = angles(spot);
        const shape = CONSTELLATIONS[e.sky] ?? CONSTELLATIONS.star ?? { name: '', stars: [], lines: [] };
        const stars = shape.stars.map(([sx, sy]) => { const far = 1 + r() * 1.3; return beside(fa, fb, (sx - 0.5) * 1.12 * size, (0.5 - sy) * size).map((v) => v * far) as Vec; });
        return { key: e.key, region: g, at: spot, size, stars, lines: shape.lines, lit: 0 };
      });
      return g;
    });
    figs = regions.flatMap((g) => g.figs);
    someone = FRONT + (tall ? 13 : 22) * RAD;

    // The Milky Way: a great circle leaning over the hill, thicker and brighter at each section.
    const across: Vec = [Math.cos(FRONT), 0, -Math.sin(FRONT)], over = dir(FRONT, lean);
    const [e1, e2] = tall ? [dir(FRONT, 0), dir(FRONT, 90 * RAD)] : [across, over];
    const pole = unit([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    const band = (spread: number): Vec => {
      const q = r() * TAU, off = (r() + r() + r() - 1.5) * spread, a = Math.cos(q), b = Math.sin(q);
      return unit([0, 1, 2].map((j) => e1[j] * a + e2[j] * b + pole[j] * off) as Vec);
    };
    const inside = (g: Region, k: number) => { const q = r() * TAU, d = Math.sqrt(-2 * Math.log(1 - r() * 0.92)) * k; return beside(g.az, g.alt, Math.cos(q) * d * g.wide * 0.32, Math.sin(q) * d * g.tall * 0.42); };
    clouds = Array.from({ length: 430 }, () => ({ p: band(0.3), s: 0.07 + r() ** 2 * 0.22, a: 0.022 + r() * 0.04, t: tints[r() < 0.34 ? 0 : r() < 0.6 ? 1 : 2], r: null as Region | null }));
    regions.forEach((g, i) => {
      for (let j = 0; j < 34; j++) clouds.push({ p: inside(g, 1), s: 0.05 + r() * 0.1, a: 0.035 + r() * 0.05, t: r() < 0.65 ? tints[i % 3] : tints[(i + 1) % 3], r: g });
    });
    for (let i = 0; i < 48; i++) clouds.push({ p: dir((i / 48) * TAU, 2 * RAD), s: 0.32, a: 0.09, t: i % 3 ? blue : pink, r: null });
    specks = Array.from({ length: 5600 }, (_, i) => {
      const p = i % 5 > 2 ? band(0.34) : i % 5 === 2 ? inside(regions[i % regions.length], 1.3) : dir(r() * TAU, Math.asin(r()));
      const big = r() ** 7, far = 1 + r() * 2.5, tone = r();
      return { p: p.map((v) => v * far) as Vec, s: 0.5 + 1.4 * big, a: 0.3 + 0.6 * r(), w: 0.6 + r() * 2.2, o: r() * TAU, c: tone < 0.1 ? '#FFC2DA' : tone < 0.22 ? '#C9D4FF' : INK, big: big > 0.55 };
    }).filter((s) => s.p[1] > 0);
  };
  const plant = random(91);
  const pines = Array.from({ length: 130 }, () => ({ az: plant() * TAU, h: (1.1 + plant() * 2.1) * RAD }))
    .filter((p) => Math.sin(p.az * 3 + 0.6) > -0.3 && [13, 22].every((a) => Math.abs(turn(FRONT + a * RAD, p.az)) > 0.1));

  /* ---- where you are looking */
  let w = 0, h = 0, q = 1, tall = false, ready = false;
  let place: Place = opt.start;
  /** x, y shift the middle of the view; dx..dz is how far you have flown into the stars. */
  const cam = { yaw: FRONT, pitch: 0.6, zoom: 1, x: 0, y: 0, dx: 0, dy: 0, dz: 0 };
  type Cam = typeof cam;
  const AXES = Object.keys(cam) as (keyof Cam)[];
  let move: { from: Cam; to: Cam; t: number; dur: number } | null = null;
  let vy = 0, vp = 0, idle = 0, hot = '', px = 0, py = 0, ex = 0, ey = 0;
  const lens = () => Math.max(w, h * 0.95) * 0.54;
  const HOME = 0.8;
  const find = (key: string | null) => figs.find((f) => f.key === key);

  /** The camera for a place. */
  const view = (p: Place): Cam => {
    const f = find(p.entry), g = f?.region ?? regions.find((x) => x.name === p.topic);
    if (f) {
      const { right, bottom } = opt.covered(), cut = bottom || 60, top = 96, aw = w - right, ah = h - cut - top;
      const zoom = (Math.min(aw * 0.62, ah * 0.66) / (f.size * 1.12)) / lens(), [dx, dy, dz] = f.at, a = angles(f.at);
      return { yaw: a.az, pitch: a.alt, zoom, x: -right / 2, y: top + ah / 2 - h / 2, dx: dx * 0.62, dy: dy * 0.62, dz: dz * 0.62 };
    }
    if (g) {
      const zoom = Math.min((w * (tall ? 0.94 : 0.74)) / g.wide, (h * 0.68) / g.tall) / lens();
      return { yaw: g.az, pitch: g.alt, zoom, x: 0, y: h * 0.02, dx: g.at[0] * 0.45, dy: g.at[1] * 0.45, dz: g.at[2] * 0.45 };
    }
    // Standing back: the horizon sits near the bottom of the window, whatever its shape.
    return { yaw: FRONT, pitch: 2 * Math.atan((0.36 * h) / (2 * HOME * lens())) + 4 * RAD, zoom: HOME, x: 0, y: 0, dx: 0, dy: 0, dz: 0 };
  };
  const travel = (to: Cam, dur: number) => {
    vy = vp = 0;
    const goal = { ...to, yaw: cam.yaw + turn(cam.yaw, to.yaw) };
    if (still || !w) { Object.assign(cam, goal); move = null; draw(0, 0); return; }
    move = { from: { ...cam }, to: goal, t: performance.now() / 1000, dur };
  };

  let sY = 0, cY = 1, sP = 0, cP = 1, f = 1, mx = 0, my = 0;
  /** Screen position of a direction, or null when it is behind you. `near` things shift as you move. */
  const project = (p: Vec, near = 0): [number, number] | null => {
    let [x, y, z] = p;
    if (near) { x -= ex * cY; y -= ey; z += ex * sY; }
    if (near > 1) { x -= cam.dx; y -= cam.dy; z -= cam.dz; }
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    const x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cP - z1 * sP, z2 = z1 * cP + y * sP;
    if (z2 < -0.55) return null;
    const k = (2 * f) / (1 + z2);
    return [mx + x1 * k, my - y2 * k];
  };
  const horizon = (az: number, alt: number): [number, number] => {
    const [x, y, z] = dir(az, alt), x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cP - z1 * sP;
    const k = (2 * f) / Math.max(0.002, 1 + z1 * cP + y * sP);
    return [mx + x1 * k, my - y2 * k];
  };
  const seen = (p: [number, number], pad: number) => p[0] > -pad && p[0] < w + pad && p[1] > -pad && p[1] < h + pad;

  const ground = () => {
    c.globalAlpha = 1;
    c.fillStyle = c.strokeStyle = GROUND;
    c.beginPath();
    c.rect(-10, -10, w + 20, h + 20);
    for (let i = 0; i < 360; i++) { const a = cam.yaw + i * RAD, p = horizon(a, hill(a)); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
    c.closePath();
    c.fill('evenodd');
    for (const t of pines) {
      const base = hill(t.az) - 0.3 * RAD, foot = project(dir(t.az, base));
      if (!foot || !seen(foot, 160)) continue;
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
    // Shira, at the telescope.
    const base = hill(someone) - 0.25 * RAD, foot = project(dir(someone, base));
    if (!foot || !seen(foot, 240)) return;
    const head = horizon(someone, base + 4 * RAD), u = f * 0.0205;
    c.save();
    c.translate(foot[0], foot[1]);
    c.rotate(Math.atan2(head[0] - foot[0], foot[1] - head[1]));
    c.lineCap = 'round';
    const line = (width: number, ...p: number[]) => { c.lineWidth = u * width; c.beginPath(); c.moveTo(p[0] * u, -p[1] * u); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * u, -p[i + 1] * u); c.stroke(); };
    line(0.16, 1.1, 0, 1.75, 1.9, 2.4, 0); line(0.16, 1.75, 1.9, 1.75, 0);
    line(0.5, 1.15, 1.6, 2.9, 2.95);
    line(0.34, -0.25, 0, 0, 1.3); line(0.34, 0.32, 0, 0.05, 1.3);
    line(0.72, 0.02, 1.35, 0.12, 2.15); line(0.26, 0.15, 2.2, 0.95, 1.65);
    line(0.62, 0.12, 2.9, -0.16, 2.3); // long hair
    c.beginPath(); c.arc(0.3 * u, -2.92 * u, 0.42 * u, 0, TAU); c.fill();
    c.restore();
  };

  let streak: { a: Vec; b: Vec; t: number } | null = null, nextStreak = 4;
  const meteor = (t: number, dt: number) => {
    nextStreak -= dt;
    if (nextStreak < 0) {
      const az = cam.yaw + (Math.random() - 0.5) * 1.4 / cam.zoom, alt = cam.pitch + (0.1 + Math.random() * 0.35) / cam.zoom, far = 0.5 / cam.zoom;
      streak = { a: dir(az, alt), b: dir(az + (Math.random() < 0.5 ? -far : far), alt - far * 0.56), t };
      nextStreak = 5 + Math.random() * 6;
    }
    if (!streak) return;
    const k = (t - streak.t) / 0.9, A = project(streak.a), B = project(streak.b);
    if (k >= 1.25 || !A || !B) { streak = null; return; }
    const on = clamp(k), off = clamp(k - 0.25), x0 = mix(A[0], B[0], off), y0 = mix(A[1], B[1], off), x1 = mix(A[0], B[0], on), y1 = mix(A[1], B[1], on);
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(255,0,110,0)'); g.addColorStop(1, '#FFFFFF');
    c.globalAlpha = clamp((1.25 - k) * 4); c.strokeStyle = g; c.lineWidth = 2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  };

  const setTags = createTags([...opt.topics.flatMap((t) => [`topic:${t.name}`, ...t.entries.map((e) => `entry:${e.key}`)]), 'about'], opt.tag);

  const draw = (t: number, dt: number) => {
    if (!w || !regions.length) return;
    if (move) {
      const k = smooth((t - move.t) / move.dur);
      for (const n of AXES) cam[n] = n === 'zoom' ? Math.exp(mix(Math.log(move.from.zoom), Math.log(move.to.zoom), k)) : mix(move.from[n], move.to[n], k);
      if (k >= 1) move = null;
    } else if (!still && !drag) {
      cam.yaw += vy * dt; cam.pitch += vp * dt;
      vy *= Math.exp(-dt * 3); vp *= Math.exp(-dt * 3);
      idle += dt;
      // Left alone, the view breathes from side to side.
      cam.yaw += Math.cos(idle * 0.16) * 0.0045 * smooth(idle / 3) * dt / cam.zoom;
    }
    cam.pitch = clamp(cam.pitch, LOWEST, HIGHEST);
    const ease = still ? 1 : 1 - Math.exp(-dt * 5);
    ex += (px * 0.1 / cam.zoom - ex) * ease; ey += (-py * 0.07 / cam.zoom - ey) * ease;
    sY = Math.sin(cam.yaw); cY = Math.cos(cam.yaw); sP = Math.sin(cam.pitch); cP = Math.cos(cam.pitch);
    f = lens() * cam.zoom; mx = w / 2 + cam.x; my = h / 2 + cam.y;
    const hotFig = hot.startsWith('entry:') ? find(hot.slice(6)) : undefined;
    for (const g of regions) {
      const want = place.topic ? (g.name === place.topic ? 0.55 : -0.45) : hot === `topic:${g.name}` || hotFig?.region === g ? 1 : 0;
      g.lit += (want - g.lit) * ease;
      for (const s of g.figs) {
        const on = place.entry ? (s.key === place.entry ? 1 : 0.04) : place.topic ? (g.name !== place.topic ? 0.1 : s === hotFig ? 1 : 0.68) : 0.42 + 0.4 * Math.max(0, g.lit);
        s.lit += (on - s.lit) * ease;
      }
    }

    // Haze is soft, so it is drawn small and stretched.
    m.setTransform(mist.width / w, 0, 0, mist.height / h, 0, 0);
    m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1;
    const deep = m.createLinearGradient(0, 0, 0, h);
    deep.addColorStop(0, '#08090D'); deep.addColorStop(1, '#10111A');
    m.fillStyle = deep; m.fillRect(0, 0, w, h);
    m.globalCompositeOperation = 'lighter';
    const thin = Math.max(1, cam.zoom / HOME) ** -0.72; // up close the haze spreads out rather than fogging over
    for (const s of clouds) {
      const p = project(s.p), R = s.s * f;
      if (!p || !seen(p, R)) continue;
      m.globalAlpha = clamp(s.a * (s.r ? 1 + 1.1 * s.r.lit : 1) * thin);
      m.drawImage(s.t, p[0] - R, p[1] - R, 2 * R, 2 * R);
    }

    c.setTransform(q, 0, 0, q, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(mist, 0, 0, w, h);
    const grow = Math.min(1.5, 0.8 + cam.zoom * 0.2);
    for (const s of specks) {
      const p = project(s.p, 2);
      if (!p || !seen(p, 4)) continue;
      const R = s.s * grow;
      c.globalAlpha = s.a * (still ? 1 : 0.78 + 0.22 * Math.sin(t * s.w + s.o));
      if (s.big) c.drawImage(halo, p[0] - R * 6, p[1] - R * 6, R * 12, R * 12);
      c.fillStyle = s.c;
      if (R < 0.9) c.fillRect(p[0] - R, p[1] - R, R * 2, R * 2); else { c.beginPath(); c.arc(p[0], p[1], R, 0, TAU); c.fill(); }
    }
    if (!still) meteor(t, dt);

    const tags: Tag[] = [], centre = (p: [number, number]) => Math.hypot(p[0] - mx, p[1] - my);
    c.strokeStyle = c.fillStyle = INK;
    c.lineCap = 'butt';
    for (const g of regions) {
      let low = -1e9;
      for (const s of g.figs) {
        const at = project(s.at), px1 = s.size * f;
        if (!at || !seen(at, px1)) continue;
        const P = s.stars.map((v) => project(v, 1)), dots = clamp(px1 / 260, 0.36, 1.05), glow = 5 + 4 * s.lit;
        c.lineWidth = clamp(px1 / 150, 0.8, 1.4);
        c.globalAlpha = s.lit * 0.8;
        c.beginPath();
        for (const [a, b] of s.lines) {
          const A = P[a], B = P[b];
          if (!A || !B) continue;
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, gap = Math.min(9 * dots, L * 0.2) / L;
          c.moveTo(mix(A[0], B[0], gap), mix(A[1], B[1], gap)); c.lineTo(mix(B[0], A[0], gap), mix(B[1], A[1], gap));
        }
        c.stroke();
        let foot = -1e9;
        P.forEach((p, i) => {
          if (!p) return;
          foot = Math.max(foot, p[1]);
          const R = SIZE[i % SIZE.length] * dots, H = R * glow;
          c.globalAlpha = s.lit * 0.9; c.drawImage(halo, p[0] - H, p[1] - H, 2 * H, 2 * H);
          c.globalAlpha = clamp(s.lit * 1.6); c.beginPath(); c.arc(p[0], p[1], R, 0, TAU); c.fill();
        });
        low = Math.max(low, foot);
        if (g.name === place.topic && !place.entry) tags.push({ id: `entry:${s.key}`, x: at[0], y: foot + 10, rank: s === hotFig ? -1 : centre(at) });
      }
      const mid = project(g.at);
      if (!place.topic && mid && low > -1e9) tags.push({ id: `topic:${g.name}`, x: mid[0], y: low + 6, rank: hot === `topic:${g.name}` ? -1 : centre(mid) });
    }
    ground();
    const me = project(dir(someone, hill(someone) - 1.2 * RAD));
    if (me && !place.topic) tags.push({ id: 'about', x: me[0] + f * 0.012, y: me[1], rank: -1 });
    setTags(tags, hot, w, h);
  };

  /* ---- hands */
  const fingers = new Map<number, [number, number]>();
  let drag = false, went = 0, last = 0;
  /** What is under the pointer, as a tag id. */
  const under = (x: number, y: number) => {
    if (!place.topic) {
      const me = project(dir(someone, hill(someone) + 1.6 * RAD));
      if (me && Math.hypot(me[0] + f * 0.02 - x, me[1] - y) < f * 0.05) return 'about';
      let best = '', near = 1;
      for (const g of regions) { const p = project(g.at); if (!p) continue; const d = Math.hypot((p[0] - x) / (g.wide * f * 0.56), (p[1] - y) / (g.tall * f * 0.62)); if (d < near) { near = d; best = `topic:${g.name}`; } }
      return best;
    }
    let best = '', near = 1;
    for (const s of figs) { if (s.region.name !== place.topic) continue; const p = project(s.at); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - y) / (s.size * f * 0.72); if (d < near) { near = d; best = `entry:${s.key}`; } }
    return best;
  };
  const redraw = () => { if (still) draw(0, 0); };
  const zoom = (by: number, x = w / 2, y = h / 2) => {
    opt.onTouch(); idle = 0;
    if (move) return;
    const fit = view(place).zoom;
    cam.zoom = clamp(cam.zoom * by, 0.62, Math.max(3, fit * 1.8));
    if (place.topic && cam.zoom < fit * 0.62) opt.onBack();
    // Zooming in on a section goes there.
    const id = !place.topic && by > 1 && cam.zoom > 1.25 ? under(x, y) : '';
    if (id.startsWith('topic:')) opt.onTopic(id.slice(6) as TopicName);
    redraw();
  };
  const down = (e: PointerEvent) => {
    move = null; cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    drag = true; went = fingers.size > 1 ? 99 : 0; vy = vp = 0; last = e.timeStamp;
  };
  const drift = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { px = e.clientX / w - 0.5; py = e.clientY / h - 0.5; }
    const was = fingers.get(e.pointerId);
    if (!was) { hot = under(e.clientX, e.clientY); cv.style.cursor = hot ? 'pointer' : 'grab'; redraw(); return; }
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (other) { zoom(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / (Math.hypot(was[0] - other[0], was[1] - other[1]) || 1), (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2); return; }
    const dx = e.clientX - was[0], dy = e.clientY - was[1], sec = Math.max(0.004, (e.timeStamp - last) / 1000);
    last = e.timeStamp; went += Math.hypot(dx, dy); idle = 0;
    if (went > 5) { hot = ''; cv.style.cursor = 'grabbing'; opt.onTouch(); }
    // The sky follows your hand; near the top the same drag turns you further.
    const a = -dx / f / Math.max(0.35, Math.cos(cam.pitch)), b = dy / f;
    cam.yaw += a; cam.pitch = clamp(cam.pitch + b, LOWEST, HIGHEST);
    vy = mix(vy, clamp(a / sec, -3, 3), 0.4); vp = mix(vp, clamp(b / sec, -2, 2), 0.4);
    redraw();
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    drag = fingers.size > 0;
    if (drag) return;
    if (e.timeStamp - last > 80) vy = vp = 0;
    cv.style.cursor = 'grab';
    if (went > 5 || e.type !== 'pointerup') return;
    const id = under(e.clientX, e.clientY), at = id.indexOf(':');
    if (id === 'about') opt.onAbout();
    else if (id.startsWith('topic:')) opt.onTopic(id.slice(at + 1) as TopicName);
    else if (id) opt.onEntry(id.slice(at + 1));
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0016), e.clientX, e.clientY); };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.24, 0], ArrowRight: [0.24, 0], ArrowUp: [0, 0.18], ArrowDown: [0, -0.18] }[e.key];
    if (!by || (e.target instanceof HTMLElement && e.target.closest('.sky-panel, input, iframe'))) return;
    e.preventDefault(); idle = 0; opt.onTouch();
    const base = move ? move.to : cam;
    travel({ ...base, yaw: base.yaw + by[0] / cam.zoom, pitch: clamp(base.pitch + by[1] / cam.zoom, LOWEST, HIGHEST) }, 0.35);
  };
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', drift);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', key);

  let raf = 0, prev = 0;
  const frame = (ms: number) => { const t = ms / 1000; draw(t, clamp(t - prev, 0, 0.05)); prev = t; raf = requestAnimationFrame(frame); };
  const ro = new ResizeObserver(() => {
    w = cv.clientWidth; h = cv.clientHeight;
    if (!w || !h) return;
    q = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * q; cv.height = h * q; mist.width = Math.ceil(w / 4); mist.height = Math.ceil(h / 4);
    const was = tall;
    tall = w < h * 0.9;
    if (!ready || was !== tall) build(tall);
    if (!ready && !place.topic && !still) {
      // Arrive looking up into the Milky Way, then lower your eyes to the hill.
      Object.assign(cam, view(place), { zoom: 1.5, pitch: 58 * RAD });
      travel(view(place), 2.6);
    } else { move = null; Object.assign(cam, view(place)); }
    ready = true;
    draw(performance.now() / 1000, 0);
  });
  ro.observe(cv);
  if (!still) raf = requestAnimationFrame(frame);

  return {
    go: (to) => { const near = to.topic === place.topic; place = to; hot = ''; idle = 0; if (ready) travel(view(to), near ? 1.1 : 1.7); },
    hover: (id) => { hot = id; redraw(); },
    destroy: () => {
      cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', key);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', drift); cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel);
    },
  };
};

export default create;

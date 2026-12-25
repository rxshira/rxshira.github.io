import { TAU, random } from './world';

/**
 * Procedural galaxies for the deep field: points in a unit disc (y is the thin axis).
 * Each point is x, y, z, size, r, g, b, light, kind (0 star, 1 haze, 2 dark dust), phase.
 */
export const STRIDE = 10;
export interface Shape { data: Float32Array; count: number; /** How much of the disc's height is visibly bright. */ girth: number; tilt: number; roll: number; size: number; spin: number }

type RGB = readonly [number, number, number];
const PINK: RGB = [1, 0.3, 0.58], BLUE: RGB = [0.45, 0.58, 1], VIOLET: RGB = [0.66, 0.42, 0.95], WARM: RGB = [1, 0.8, 0.86], INK: RGB = [0.95, 0.95, 0.93];

export const makeGalaxy = (i: number): Shape => {
  const r = random(911 + i * 7717);
  for (let k = 0; k < 5; k++) r();
  const g = () => (r() + r() + r() + r() - 2) * 0.866;
  const out: number[] = [];
  const put = (x: number, y: number, z: number, size: number, c: RGB, light: number, kind = 0) => { out.push(x, y, z, size, c[0], c[1], c[2], light, kind, r() * TAU); };
  const pick = (a: RGB, b: RGB, k: number) => (r() < k ? a : b);
  const star = () => 0.007 + 0.014 * r() ** 6;

  const bulge = (n: number, rad: number, flat: number, c: RGB) => {
    for (let k = 0; k < 9; k++) put(g() * rad * 0.2, g() * rad * 0.1, g() * rad * 0.2, rad * (1 + r() * 2.2), c, 0.075, 1);
    for (let k = 0; k < n; k++) {
      const d = rad * r() ** 2.1 * 1.5, a = r() * TAU, u = r() * 2 - 1, s = Math.sqrt(1 - u * u);
      put(d * s * Math.cos(a), d * u * flat, d * s * Math.sin(a), star(), pick(INK, c, 0.4), 0.5);
    }
  };
  /** Log-spiral arms from r0 outward; `wind` is how far they turn. */
  const arms = (count: number, n: number, r0: number, wind: number, wide: number, inner: RGB, outer: RGB, knots: number, from = 0) => {
    const at = (t: number, arm: number, off: number) => {
      const d = r0 * (1 / r0) ** t, a = from + (arm / count) * TAU + wind * t;
      return [d, a + off / Math.max(d, 0.15)];
    };
    const lump = r() * TAU;
    for (let k = 0; k < n; k++) {
      const arm = Math.floor(r() * count), t = r() ** 0.75;
      // Knotted rather than smooth, with spurs trailing off the back of each arm.
      if (r() > 0.62 + 0.38 * Math.sin(t * 31 + arm * 2.4 + lump) * Math.sin(t * 13 + lump)) continue;
      const loose = r(), w = wide * (0.45 + 0.8 * t) * (loose < 0.4 ? 2.5 : 1);
      const [d, a] = at(t, arm, g() * w - (loose < 0.4 ? wide * 0.9 * r() : 0)), q = d + g() * w * 0.6;
      put(q * Math.cos(a), g() * 0.03, q * Math.sin(a), star(), r() < 0.45 ? INK : pick(outer, inner, t), (loose < 0.4 ? 0.34 : 0.6) * (1.1 - 0.5 * t));
    }
    for (let k = 0; k < n / 15; k++) {
      const arm = Math.floor(r() * count), t = r(), [d, a] = at(t, arm, g() * wide * 0.9);
      put(d * Math.cos(a), 0, d * Math.sin(a), 0.12 + 0.2 * r(), pick(outer, inner, t), 0.03 * (1.15 - 0.6 * t), 1);
    }
    for (let k = 0; k < knots; k++) {
      const arm = Math.floor(r() * count), t = 0.2 + r() * 0.75, [d, a] = at(t, arm, g() * wide * 0.7), x = d * Math.cos(a), z = d * Math.sin(a);
      put(x, 0, z, 0.045 + 0.06 * r(), PINK, 0.24, 1); put(x, 0, z, 0.018, WARM, 0.8);
    }
    // The disc the arms sit in, brighter toward the middle.
    for (let k = 0; k < n * 0.55; k++) { const d = Math.min(1.05, -Math.log(1 - r() * 0.95) * 0.34), a = r() * TAU; put(d * Math.cos(a), g() * 0.045, d * Math.sin(a), star() * 0.8, pick(inner, INK, 0.45), 0.34); }
    for (let k = 0; k < 60; k++) { const d = r() * 0.75, a = r() * TAU; put(d * Math.cos(a), 0, d * Math.sin(a), 0.32 + 0.2 * r(), pick(inner, outer, 0.7 - d * 0.5), 0.02 * (1.1 - d), 1); }
  };

  const kind = i < 6 ? i : 6;
  let tilt = 0.9, roll = 0.4, size = 1, spin = 1, girth = 0.95;
  if (kind === 0) { // grand spiral
    arms(2, 9000, 0.1, 5.6, 0.085, VIOLET, BLUE, 40); arms(2, 2600, 0.2, 4.2, 0.08, BLUE, VIOLET, 12, 1.5); bulge(1300, 0.17, 0.7, WARM);
    tilt = 0.86; roll = -0.42; size = 1.22;
  } else if (kind === 1) { // ring around a round core
    for (let k = 0; k < 6200; k++) { const a = r() * TAU, d = 0.78 + g() * (r() < 0.35 ? 0.2 : 0.075) + 0.025 * Math.sin(3 * a); put(d * Math.cos(a), g() * 0.03, d * Math.sin(a), star(), r() < 0.45 ? INK : pick(BLUE, VIOLET, 0.75), 0.55 * (0.7 + 0.3 * Math.sin(a * 7 + 3 * Math.sin(a * 3)))); }
    for (let k = 0; k < 420; k++) { const a = r() * TAU, d = 0.8 + g() * 0.05; put(d * Math.cos(a), 0, d * Math.sin(a), 0.14 + 0.16 * r(), pick(BLUE, VIOLET, 0.7), 0.03, 1); }
    for (let k = 0; k < 26; k++) { const a = r() * TAU, d = 0.8 + g() * 0.05; put(d * Math.cos(a), 0, d * Math.sin(a), 0.07, PINK, 0.22, 1); }
    for (let k = 0; k < 500; k++) { const a = r() * TAU, d = r() * 0.7; put(d * Math.cos(a), g() * 0.03, d * Math.sin(a), star(), INK, 0.2); }
    bulge(1900, 0.24, 0.9, WARM);
    tilt = 1.02; roll = 0.5; size = 0.8;
  } else if (kind === 2) { // barred spiral
    for (let k = 0; k < 2300; k++) { const x = (r() * 2 - 1) * 0.36; put(x, g() * 0.03, g() * 0.05 * (1.3 - Math.abs(x)), star(), pick(WARM, INK, 0.6), 0.55); }
    for (let k = 0; k < 60; k++) put((r() * 2 - 1) * 0.3, 0, g() * 0.02, 0.13 + 0.06 * r(), WARM, 0.055, 1);
    arms(2, 8600, 0.36, 3.5, 0.1, PINK, VIOLET, 34); arms(2, 2200, 0.4, 2.4, 0.1, VIOLET, BLUE, 8, 0.9); bulge(800, 0.12, 0.8, WARM);
    tilt = 0.72; roll = 0.28; size = 1.18;
  } else if (kind === 3) { // edge-on, with a dust lane across the middle
    for (let k = 0; k < 6400; k++) { const d = r() ** 0.75, a = r() * TAU; put(d * Math.cos(a), g() * 0.035 * (1.25 - d), d * Math.sin(a), star(), r() < 0.3 ? INK : pick(BLUE, WARM, d), 0.5); }
    for (let k = 0; k < 330; k++) { const d = r() ** 0.8, a = r() * TAU; put(d * Math.cos(a), g() * 0.015, d * Math.sin(a), 0.1 + 0.08 * r(), pick(BLUE, PINK, 0.35 + 0.5 * d), 0.05, 1); }
    bulge(2300, 0.27, 0.72, WARM);
    for (let k = 0; k < 520; k++) { const a = r() * TAU, d = 0.62 + 0.3 * r(); put(d * Math.cos(a), g() * 0.006, d * Math.sin(a), 0.04 + 0.035 * r(), PINK, 0.3, 2); }
    tilt = 1.44; roll = -0.3; size = 1.12;
  } else if (kind === 4) { // elliptical, with a swarm of globular clusters
    for (let k = 0; k < 7600; k++) { const d = r() ** 1.9, a = r() * TAU, u = r() * 2 - 1, s = Math.sqrt(1 - u * u); put(d * s * Math.cos(a), d * u * 0.72, d * s * Math.sin(a), star(), r() < 0.45 ? INK : pick(WARM, PINK, 0.7), 0.55 * (1.1 - d * 0.6)); }
    for (let k = 0; k < 34; k++) put(g() * 0.12, g() * 0.08, g() * 0.12, 0.3 + 0.9 * r(), pick(WARM, PINK, 0.6), 0.034, 1);
    for (let k = 0; k < 40; k++) { const d = 0.35 + 0.6 * r(), a = r() * TAU; put(d * Math.cos(a), g() * 0.4, d * Math.sin(a), 0.035, WARM, 0.5, 1); }
    tilt = 0.4; roll = 0.55; size = 0.78; girth = 0.5;
  } else if (kind === 5) { // irregular cloud
    const lumps = Array.from({ length: 17 }, (_, k) => ({ x: (k / 16 - 0.5) * 1.3 + g() * 0.12, y: g() * 0.1, z: 0.2 * Math.sin(k * 0.42) + g() * 0.2, s: 0.11 + 0.15 * r(), c: [BLUE, VIOLET, PINK][Math.floor(r() * 3)] }));
    for (let k = 0; k < 8200; k++) { if (r() < 0.3) { const x = g() * 0.42; put(x, g() * 0.08, 0.2 * Math.sin((x + 0.65) * 5) + g() * 0.2, star(), pick(INK, VIOLET, 0.5), 0.36); continue; } const l = lumps[Math.floor(r() * lumps.length)]; put(l.x + g() * l.s, l.y + g() * l.s * 0.6, l.z + g() * l.s, star(), r() < 0.35 ? INK : l.c, 0.55); }
    for (const l of lumps) for (let k = 0; k < 15; k++) put(l.x + g() * l.s * 0.7, l.y + g() * l.s * 0.4, l.z + g() * l.s * 0.7, 0.14 + 0.24 * r(), l.c, 0.036, 1);
    for (let k = 0; k < 22; k++) { const l = lumps[Math.floor(r() * lumps.length)]; put(l.x + g() * l.s * 0.7, l.y, l.z + g() * l.s * 0.7, 0.09, PINK, 0.26, 1); }
    tilt = 0.7; roll = -0.32; size = 1.02; spin = 0.4; girth = 0.8;
  } else { // more topics than named types: loose spirals, each its own
    const [a, b] = [[VIOLET, BLUE], [PINK, VIOLET], [BLUE, PINK]][i % 3];
    arms(2 + (i % 4), 6800, 0.12, 2.4 + r() * 3, 0.09 + r() * 0.05, a, b, 24 + Math.floor(r() * 24), r() * TAU); bulge(1100, 0.12 + r() * 0.1, 0.8, WARM);
    tilt = 0.4 + r() * 0.9; roll = r() * 1.2 - 0.6; size = 0.8 + r() * 0.35;
  }
  // Haze first, stars over it, dust last.
  const rows: number[][] = [];
  for (let k = 0; k < out.length; k += STRIDE) rows.push(out.slice(k, k + STRIDE));
  const order = [1, 0, 2];
  rows.sort((a, b) => order[a[8]] - order[b[8]]);
  return { girth, data: new Float32Array(rows.flat()), count: rows.length, tilt, roll, size, spin };
};

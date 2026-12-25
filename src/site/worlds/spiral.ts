import { CONSTELLATIONS, type SectionName } from '../../lib/entries';
import { reducedMotion } from '../util';
import { INK, RAD, SIZE, TAU, clamp, createTags, mix, random, smooth, sprite, type CreateWorld, type Place, type Tag } from './world';

/**
 * Spiral galaxy: you start outside it, every section is one of its arms, and choosing one
 * drops you in from above, looking down on that arm, its entries constellations among its stars.
 *
 * The galaxy is WebGL points on `cv` (haze small in a framebuffer, then stars at full size);
 * the constellations are drawn on a second, 2D canvas laid over it. Both share one camera.
 * At the core is a black hole: it bends the light of everything behind it, and leads to About.
 */
type Vec = [number, number, number];

const EDGE = 12.5;
const CORE = 1.5;
/** Radius of the black hole's shadow: far too small to see until you have flown into the core. */
const HOLE = 0.03;
/** Radius where an arm is at its root angle, and the one its constellations are centred on. */
const HANG = 5.6, MID = 6.8;
/** A constellation's height, and the cell it sits in, in galaxy units. */
const FIG = 0.95, CELL_W = 1.62;
const FLOATS = 11;
const MAX_ARMS = 32;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const blend = (a: Vec, b: Vec, k: number) => unit([mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]);
const turn = (a: number, b: number) => ((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
/** Angle of an arm at radius r: a logarithmic spiral. */
const wind = (base: number, r: number) => base - 1.55 * Math.log(Math.max(r, 0.4) / HANG);
/** Where an arm starts. Real arms are never evenly spaced. */
const rootOf = (arm: number, arms: number) => ((arm + 0.17 * Math.sin(arm * 2.4 + 1)) / arms) * TAU;
const onDisc = (r: number, a: number, y: number): Vec => [r * Math.sin(a), y, r * Math.cos(a)];

const POINTS = `
attribute vec3 p; attribute vec4 c; attribute vec4 k;
uniform vec3 eye, R, U, F; uniform vec4 view, hole; uniform vec3 tune; uniform float t, dim, thin; uniform float lit[${MAX_ARMS}];
varying vec4 v; varying float dust;
void main() {
  vec3 d = p - eye; float z = dot(d, F);
  if (z < .0004) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; v = vec4(0.); dust = 0.; return; }
  vec2 s = vec2(dot(d, R), dot(d, U)) * view.x / z + vec2(view.y, -tune.z);
  if (hole.z > 0. && z > hole.w) { // gravity: what is behind the hole is seen pushed out around it
    vec2 e = s - hole.xy; float r = length(e) + .001, E = hole.z * sqrt(clamp((z - hole.w) / (hole.w * .6), 0., 1.));
    s = hole.xy + e / r * (r + sqrt(r * r + 4. * E * E)) * .5;
  }
  gl_Position = vec4(s * z / view.zw, 0., z);
  float px = k.w > 1.5 ? k.x * tune.x : k.x * view.x / z * tune.x, a = c.a;
  if (tune.y > .5) a *= smoothstep(.25, 2.6, z) * thin;
  else { if (k.w < 1.5) { a *= clamp(px / .9, .18, 1.); px = clamp(px, 1.1 * tune.x, 5.5 * tune.x); a *= smoothstep(.1, .7, z / (hole.w > 0. ? clamp(hole.w, .004, 1.) : 1.)); } a *= .8 + .2 * sin(t * (.6 + k.z) + k.z * 40.); }
  int arm = int(k.y + .5);
  if (k.w < 1.5) a *= k.y < -.5 ? mix(1., dim, .35) : (dim + lit[arm]);
  dust = k.w > .5 && k.w < 1.5 ? 1. : 0.;
  gl_PointSize = px; v = vec4(c.rgb, a);
}`;
// n() needs highp: on phones mediump is 16 bits, which it overflows partway up the screen, leaving that part black.
const HAZE = `
precision mediump float; varying vec4 v; varying float dust; uniform float grain, pack;
float n(highp vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float d = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - d); a = a * a * (3. - 2. * a) * v.a;
  float e = (n(gl_FragCoord.xy + v.rg * 91. + gl_PointCoord) - .5) / 300. * grain; // dither, for 8-bit buffers
  // Stored small, so that where many overlap near the core such a buffer doesn't fill up.
  // Inside an arm far fewer overlap, and pack stores them larger, or the glow shows contour lines.
  gl_FragColor = dust > .5 ? vec4(0., 0., 0., a * .4 * pack + e) : vec4(v.rgb * a * .55 * pack + e, 0.);
}`;
const STAR = `
precision mediump float; varying vec4 v; varying float dust; uniform sampler2D s; uniform vec2 res; uniform float pack, veil;
// Dust hides stars as well as haze.
void main() { float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .25, d) * v.a * exp(-4.8 * texture2D(s, gl_FragCoord.xy / res).a / pack) * veil; gl_FragColor = vec4(v.rgb * a, 0.); }`;
const QUAD = 'attribute vec2 p; varying vec2 u; void main() { u = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
const MERGE = `
precision mediump float; varying vec2 u; uniform sampler2D s; uniform float gain, pack;
float n(highp vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 h = texture2D(s, u) / pack; vec3 c = h.rgb * exp(-4.6 * h.a) * gain / .55;
  c = c * 1.7 / (1. + .9 * max(c.r, max(c.g, c.b)));
  gl_FragColor = vec4(vec3(.031, .035, .051) + c + (n(gl_FragCoord.xy) - .5) / 200., 1.);
}`;

/** The hole: a shadow, its ring of trapped light, and a disc of hot gas whose far side is bent up over the top. */
const WELL = `
precision highp float;
uniform vec3 eye, R, U, F; uniform vec4 view; uniform vec3 tune; uniform float t, size, px, show;
vec4 gas(vec3 X, vec3 dir) {
  float l = length(X.xz), s = l / size; if (s < 1.5 || s > 5.4) return vec4(0.);
  float a = atan(X.x, X.z), turn = a - t * 1.6 / (s * sqrt(s));
  float fade = smoothstep(1.5, 1.95, s) * pow(1. - (s - 1.5) / 3.9, 1.7);
  float lane = .72 + .16 * sin(s * 11. + 1.6 * sin(turn)) + .12 * sin(s * 23. + 2.2 * sin(turn * 2. + 1.));
  vec3 c = mix(vec3(1., .8, .84), vec3(1., .3, .56), smoothstep(1.7, 3., s)); c = mix(c, vec3(.55, .43, .9), smoothstep(2.8, 5., s));
  float beam = 1. - .55 * dot(vec3(X.z, 0., -X.x) / l, dir);
  return vec4(1. - exp(-c * fade * lane * beam * 1.15), fade * .8);
}
void main() {
  vec2 s = gl_FragCoord.xy / tune.x - view.zw - vec2(view.y, -tune.z);
  vec3 dir = normalize(F + (s.x * R + s.y * U) / view.x);
  if (length(eye) < size) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  float tc = -dot(eye, dir), side = -eye.y / dir.y; vec3 P = eye + dir * tc; float b = length(P) / size;
  vec4 front = side > 0. && (tc < 0. || side < tc) ? gas(eye + dir * side, dir) : vec4(0.);
  if (tc < 0.) { gl_FragColor = front * show; return; }
  float soft = max(.012, 1. / px), open = smoothstep(1. - soft, 1. + soft, b), x = min(1., 1. / b), bend = min(3., .85 * x / (1. - .8 * x * x));
  vec3 on = dir * cos(bend) - P / (b * size) * sin(bend); float far = -P.y / on.y;
  vec4 back = far > 0. ? gas(P + on * far, dir) : vec4(0.);
  float w = max(.03, .9 / px), ring = exp(-pow((b - 1.03) / w, 2.)), halo = exp(-(b - 1.) * 1.5);
  vec3 lit = back.rgb + ring * vec3(1., .88, .9) + halo * .16 * vec3(1., .3, .58);
  gl_FragColor = vec4(front.rgb + (1. - front.a) * open * lit, 1. - (1. - front.a) * open * (1. - back.a)) * show;
}`;

/** Every point of the galaxy: x y z, r g b a, size arm phase kind (0 star or haze, 1 dust, 2 far star in px). */
const galaxy = (arms: number, stars: number) => {
  const r = random(4099);
  const bell = () => (r() + r() + r() + r() - 2) * 0.86;
  const near: number[] = [], soft: number[] = [];
  const put = (to: number[], p: Vec, rgb: number[], a: number, size: number, arm: number, kind = 0) => to.push(...p, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a * (kind ? 1 : might(arm)), size, arm, r(), kind);
  const PINK = [255, 77, 148], BLUE = [130, 150, 215], VIOLET = [176, 120, 220], WARM = [255, 212, 190], WHITE = [241, 241, 238], ICE = [201, 212, 255];
  const tint = (a: number[], b: number[], k: number) => a.map((v, i) => mix(v, b[i], k));
  const armAt = (arm: number, spread: number, reach = 1): [Vec, number] => {
    const q = CORE * 0.7 + (EDGE - CORE * 0.7) * r() ** 1.25 * reach, wide = (0.3 + 0.075 * q) * spread;
    const a = wind(rootOf(arm, arms), q) + (bell() * wide) / Math.max(q, 1);
    return [onDisc(q + bell() * 0.25, a, bell() * (0.09 + 0.012 * q)), q];
  };
  // Arms are knotty: most of what is in them gathers round a few hundred clumps.
  const knots = Array.from({ length: arms * 46 }, (_, i) => ({ arm: i % arms, q: CORE + (EDGE - CORE) * r() ** 1.15, off: bell() * 0.8, s: 0.35 + r() * 0.8, pink: r() < 0.3 }));
  // Some arms are stronger than others, as in M101.
  const might = (arm: number) => (arm < 0 ? 1 : 0.86 + 0.24 * Math.sin(arm * 2.9 + 0.6));
  const fade = (q: number) => clamp((EDGE - q) / 4.5) ** 1.2 * clamp(0.35 + q / 5);
  const inKnot = (k: typeof knots[number], spread: number): [Vec, number] => {
    const q = Math.max(0.5, k.q + bell() * k.s * spread * 1.5), wide = 0.3 + 0.07 * q;
    return [onDisc(q, wind(rootOf(k.arm, arms), q) + ((k.off + bell() * k.s * spread) * wide) / Math.max(q, 1), bell() * 0.12), q];
  };
  for (let i = 0; i < stars; i++) {
    const pick = r(), big = r() ** 11;
    if (pick < 0.7) {
      const k = knots[Math.floor(r() * knots.length)], loose = r() < 0.45, arm = loose ? i % arms : k.arm;
      const [p, q] = loose ? armAt(arm, 1.5) : inKnot(k, 1), out = clamp(q / EDGE);
      const c = r() < 0.07 ? tint(PINK, WHITE, 0.4) : tint(tint(WARM, WHITE, r()), ICE, clamp(out * 1.6) * r());
      put(near, p, c, (0.2 + 0.7 * r() ** 2) * (0.25 + 0.75 * fade(q)), 0.012 + 0.06 * big, arm);
    } else if (pick < 0.88) {
      const q = EDGE * 1.1 * Math.sqrt(r());
      put(near, onDisc(q, r() * TAU, bell() * 0.35), r() < 0.5 ? WHITE : ICE, 0.12 + 0.3 * r() ** 2, 0.012 + 0.03 * big, -1);
    } else {
      const s = 0.5 + r() * 1.3;
      put(near, [bell() * s * 1.2, bell() * s * 0.5, bell() * s * 1.2], tint(WARM, WHITE, r()), 0.12 + 0.35 * r(), 0.011 + 0.02 * big, -1);
    }
  }
  // The nuclear cluster: as crowded at every scale, so there are stars all the way down to the hole.
  for (let i = 0; i < 1500; i++) {
    const s = 0.08 * 20 ** r(), y = r() * 2 - 1, a = r() * TAU, d = Math.sqrt(1 - y * y);
    put(near, [s * d * Math.sin(a), s * y * 0.7, s * d * Math.cos(a)], tint(WARM, r() < 0.2 ? ICE : WHITE, r()), 0.25 + 0.5 * r(), s * (0.006 + 0.014 * r() ** 4), -1);
  }
  for (let i = 0; i < 6500; i++) {
    const y = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - y * y), big = r() ** 9;
    put(near, [400 * s * Math.sin(a), 400 * y, 400 * s * Math.cos(a)], r() < 0.1 ? [255, 194, 218] : r() < 0.3 ? ICE : WHITE, 0.3 + 0.6 * r(), 1.3 + 2 * big, -1, 2);
  }
  // Light: broad and blue, then knots of violet and pink, then small hot nurseries.
  for (let i = 0; i < arms * 260; i++) { const [p, q] = armAt(i % arms, 1.15); put(soft, p, tint(WARM, r() < 0.7 ? BLUE : VIOLET, clamp(q / 4)), 0.016 * fade(q), 0.8 + 0.09 * q, i % arms); }
  for (let i = 0; i < arms * 620; i++) { const k = knots[Math.floor(r() * knots.length)], [p, q] = inKnot(k, 0.9); put(soft, p, tint(WARM, tint(k.pink ? PINK : BLUE, VIOLET, r() * 0.7), clamp(q / 3.4)), 0.034 * fade(q) * (0.5 + r()), 0.16 + 0.34 * r() + 0.02 * q, k.arm); }
  for (const k of knots) if (k.pink) for (let i = 0; i < 3; i++) { const [p, q] = inKnot(k, 0.3); put(soft, p, tint(PINK, WHITE, 0.15), 0.17 * fade(q), 0.08 + 0.16 * r(), k.arm); }
  for (let i = 0; i < 300; i++) { const q = EDGE * 0.85 * Math.sqrt(r()); put(soft, onDisc(q, r() * TAU, 0), r() < 0.6 ? BLUE : VIOLET, 0.011 * clamp((EDGE - q) / 5), 2.4, -1); }
  for (let i = 0; i < 160; i++) { const s = 0.3 + r() * 1.2; put(soft, [bell() * s, bell() * s * 0.4, bell() * s], tint(WARM, PINK, r() * 0.3), 0.012, 0.4 + 1.1 * r(), -1); }
  put(soft, [0, 0, 0], WARM, 0.2, 0.9, -1); put(soft, [0, 0, 0], WARM, 0.16, 2.4, -1); put(soft, [0, 0, 0], tint(WARM, PINK, 0.5), 0.09, 5, -1);
  // Fine threads of dust along the inside edge of every arm.
  for (let i = 0; i < arms * 1000; i++) {
    const arm = i % arms, q = 1 + r() * EDGE * 0.68, wave = Math.sin(q * 2.3 + arm * 2) * 0.1;
    put(soft, onDisc(q, wind(rootOf(arm, arms), q) + (0.26 + 0.045 * q + wave + bell() * 0.24) / q, bell() * 0.04), WHITE, 0.03 + 0.06 * r(), 0.08 + 0.24 * r(), -1, 1);
  }
  return { near: new Float32Array(near), soft: new Float32Array(soft) };
};

interface Figure { key: string; /** "r,g,b" of its stars, and their size. */ color: string; size: number; topic: number; x: number; y: number; z: number; stars: Vec[]; lines: number[][] }
interface Arm { name: SectionName; listed: boolean; chart: boolean; /** What its panel covers. */ covered: { right: number; bottom: number }; base: number; at: Vec; /** Where its name sits while you are outside. */ out: Vec; yaw: number; wide: number; tall: number; figs: Figure[]; path: Vec[]; lit: number; near: number }
const AXES = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'far', 'ox', 'oy'] as const;
type View = Record<typeof AXES[number], number>;

const create: CreateWorld = (cv, opt) => {
  const gl = cv.getContext('webgl', { antialias: false, depth: false });
  const top = document.createElement('canvas'), c = top.getContext('2d');
  if (!gl || !c || !cv.parentNode) return null;
  const still = reducedMotion();
  const count = Math.max(1, opt.topics.length);

  /* ---- galaxy, on the GPU */
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const cloud = galaxy(count, small ? 26000 : 46000);
  let gpu: ReturnType<typeof build> = null;
  function build() {
    if (!gl) return null;
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram();
      if (!p) return null;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type);
        if (!s) return null;
        gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
      const at = new Map<string, WebGLUniformLocation | null>();
      return { p, u: (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n) ?? null; } };
    };
    const buffer = (data: Float32Array) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { b, n: data.length / FLOATS }; };
    const haze = program(POINTS, HAZE), star = program(POINTS, STAR), merge = program(QUAD, MERGE), well = program(QUAD, WELL);
    if (!haze || !star || !merge || !well) return null;
    // Half floats where the device can: smooth haze, no dither needed.
    const half = gl.getExtension('OES_texture_half_float'), fine = !!half && !!gl.getExtension('OES_texture_half_float_linear') && !!gl.getExtension('EXT_color_buffer_half_float');
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { haze, star, merge, well, near: buffer(cloud.near), soft: buffer(cloud.soft), quad: buffer(new Float32Array([-1, -1, 3, -1, -1, 3])), tex, fbo, kind: fine && half ? half.HALF_FLOAT_OES : gl.UNSIGNED_BYTE };
  }
  gpu = build();
  if (!gpu) return null;
  top.setAttribute('aria-hidden', 'true');
  top.style.pointerEvents = 'none';
  top.style.background = 'linear-gradient(rgba(8,9,13,0),rgba(8,9,13,.85)) bottom / 100% 170px no-repeat'; // under the section bar
  cv.parentNode.insertBefore(top, cv.nextSibling);

  /* ---- arms and their constellations */
  const r = random(815);
  const arms: Arm[] = opt.topics.map((t, i) => {
    const base = rootOf(i, count);
    return {
      name: t.name, listed: !!t.listed, chart: !!t.chart, covered: { right: 0, bottom: 0 }, base, at: [0, 0, 0], out: [0, 0, 0], yaw: base, wide: 1, tall: 1, lit: 0, near: 0,
      path: Array.from({ length: 12 }, (_, j) => { const q = 2.6 + j * 0.75; return onDisc(q, wind(base, q), 0); }),
      figs: t.entries.map((e) => {
        const s = e.cluster ?? CONSTELLATIONS[e.sky] ?? CONSTELLATIONS.star ?? { stars: [], lines: [] };
        return { key: e.key, color: e.cluster?.color ?? '241,241,238', size: e.cluster?.size ?? 1, topic: i, x: 0, y: 0, z: 0, lines: s.lines, stars: s.stars.map(([x, y]) => [(x - 0.5) * 1.12 * FIG, (0.5 - y) * FIG, (r() - 0.5) * 0.2] as Vec) };
      }),
    };
  });
  const figs = arms.flatMap((a) => a.figs);
  const armOf = (name: string | null) => arms.find((a) => a.name === name);
  const placeTags = createTags(['about', ...arms.map((a) => `topic:${a.name}`), ...figs.map((g) => `entry:${g.key}`)], opt.tag);

  let w = 0, h = 0, q = 1, f = 1;
  /** How sharp to draw at most: lowered if this device can't keep up. */
  let sharp = 2;
  /** Height of a constellation's cell: names wrap onto more lines on a phone. */
  let CELL_H = 1.44;
  let place: Place = { ...opt.start };
  const room = (covered: { right: number; bottom: number }) => {
    const head = cv.parentElement?.querySelector<HTMLElement>('.sky-head')?.offsetHeight ?? 0; // taller with a portrait
    const over = Math.max(w > 900 ? 84 : 100, head), under = covered.bottom ? covered.bottom + 12 : w > 900 ? 92 : 150;
    return { x: (w - covered.right) / 2, y: (over + h - under) / 2, w: Math.max(120, w - covered.right - (w > 900 ? 90 : 24)), h: Math.max(120, h - over - under) };
  };
  /** How far back you stand to see all of an arm's constellations. */
  const reachOf = (a: Arm) => {
    const free = room(a.covered);
    return f * Math.max(a.wide / free.w, a.tall / free.h, 2.15 / Math.min(free.w, free.h * 1.2)) + 0.3;
  };
  /** Set each arm's constellations along it: it runs across a wide window and down a tall one. */
  const hang = () => {
    for (const a of arms) {
      if (a.listed && a.name === place.topic) a.covered = opt.covered();
      const free = room(a.covered), n = a.figs.length, across = free.w > free.h, mid = wind(a.base, MID);
      let best = 0, cols = 1;
      for (let k = 1; k <= n; k++) {
        const rows = Math.ceil(n / k), inLine = across ? rows === 1 : k === 1;
        const size = Math.min(free.w / (k * CELL_W), free.h / (rows * CELL_H)) * (inLine ? 2.2 : 1); // in line, they all lie in the arm
        if (size > best * 1.02) { best = size; cols = k; }
      }
      const rows = Math.ceil(n / cols);
      // A logarithmic spiral crosses every radius at the same angle, so this turns the arm level (or upright).
      a.yaw = mid - Math.atan(1.55) + (across ? Math.PI / 2 : 0) + (a.chart && across ? -0.42 : 0); // tilted, so that the core shows behind the star chart
      const c0 = onDisc(MID, mid, 0), rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
      const line = Array.from({ length: 90 }, (_, i) => { const q = 2 + i * 0.11, p = onDisc(q, wind(a.base, q), 0), x = p[0] - c0[0], z = p[2] - c0[2]; return [x * rx + z * rz, x * rz - z * rx]; });
      const [u, v] = across ? [0, 1] : [1, 0];
      /** How far the arm has curved away from straight, this far along it. */
      const bend = (along: number) => line.reduce((p, o) => (Math.abs(o[u] - along) < Math.abs(p[u] - along) ? o : p))[v];
      a.figs.forEach((g, i) => {
        const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), col = i - row * cols;
        g.x = (col - (inRow - 1) / 2) * CELL_W; g.y = ((rows - 1) / 2 - row) * CELL_H;
        if (across) g.y += bend(g.x); else g.x += bend(g.y);
        g.z = ((i * 2) % 3 - 1) * 0.12;
      });
      const xs = a.figs.map((g) => g.x), ys = a.figs.map((g) => g.y), mx0 = (Math.min(...xs) + Math.max(...xs)) / 2, my0 = (Math.min(...ys) + Math.max(...ys)) / 2;
      a.wide = Math.max(...xs) - Math.min(...xs) + CELL_W; a.tall = Math.max(...ys) - Math.min(...ys) + CELL_H;
      for (const g of a.figs) { g.x -= mx0; g.y -= my0; }
      a.out = onDisc(7.8, wind(a.base, 7.8), 0);
      a.at = [c0[0] + rx * mx0 + rz * my0, 0.15, c0[2] + rz * mx0 - rx * my0];
    }
  };
  /** How steeply you look down on an arm; its constellations face you. */
  const DOWN = 76 * RAD;
  const facing = (yaw: number, pitch: number): [Vec, Vec, Vec] => {
    const F: Vec = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const R = unit(cross(F, [0, 1, 0]));
    return [R, cross(R, F), F];
  };

  /** A quiet spot on the disc, off to one side of the core. */
  const onAxis = (yaw: number) => ({ x: -Math.cos(yaw) * 7, y: 0, z: Math.sin(yaw) * 7 });
  const viewOf = (to: Place): View => {
    // Past the edge of the hole, where there is only black.
    if (to.away === 'about') return { x: 0, y: 0, z: 0, yaw: goal.yaw, pitch: 9 * RAD, roll: -16 * RAD, far: Math.log(HOLE * 0.3), ox: 0, oy: 0 };
    // Edge on and leaning, the disc lies just where the Resume page's haze is (see Band.tsx).
    if (to.away === 'resume') return { ...onAxis(goal.yaw), yaw: goal.yaw, pitch: 5 * RAD, roll: Math.atan2(1.2 * h, 0.42 * w), far: Math.log(8.5), ox: 0.33 * w, oy: 0 };
    const a = armOf(to.topic), g = a?.figs.find((x) => x.key === to.entry);
    if (!a) {
      const tall = w < h, free = room({ right: 0, bottom: 0 }), pitch = (tall ? 56 : 33) * RAD;
      const far = Math.max((f * EDGE * (tall ? 1.4 : 1.55)) / free.w, (f * EDGE * 2 * Math.sin(pitch) * 1.08) / free.h);
      // The near half looks bigger than the far half: settle between the core and the middle of what you see.
      const rim = EDGE * 0.85, up = Math.sin(pitch), along = rim * Math.cos(pitch), sag = (f * rim * up * (1 / (far - along) - 1 / (far + along))) / 4;
      return { x: 0, y: 0, z: 0, yaw: goal.yaw, pitch, roll: (tall ? -16 : -11) * RAD, far: Math.log(far), ox: 0, oy: free.y - h / 2 - sag };
    }
    const free = room(g ? opt.covered() : a.covered), yaw = goal.yaw + turn(goal.yaw, a.yaw);
    const base = { yaw, pitch: DOWN, roll: 0, ox: free.x - w / 2, oy: free.y - h / 2 };
    if (g) {
      const [R, U, F] = facing(a.yaw, DOWN), at = a.at.map((v, j) => v + R[j] * g.x + U[j] * g.y + F[j] * g.z);
      return { ...base, x: at[0], y: at[1], z: at[2], oy: base.oy - 8, far: Math.log((f * FIG) / Math.min(free.h * 0.62, free.w * 0.62)) };
    }
    return { ...base, x: a.at[0], y: a.at[1], z: a.at[2], far: Math.log(reachOf(a)) };
  };

  /* ---- camera: every number is a critically damped spring, so a new goal mid-flight just bends the path */
  const zero = (): View => ({ x: 0, y: 0, z: 0, yaw: 0.5, pitch: 0.5, roll: 0, far: 3, ox: 0, oy: 0 });
  const cam = zero(), vel = zero();
  let goal = zero(), base = zero(), pull = 3.4;
  for (const k of AXES) vel[k] = 0;
  let gone = opt.from || opt.start.away ? 1 : 0, rest = 0, hush = 0, stale = false, dead = false, begun = false, idle = 0, sy = 0, sp = 0, mx = 0, my = 0, nx = 0, ny = 0, shade = 0, inside = 0, open = 0, asked = false;
  const travel = (to: Place) => { const inHole = place.away === 'about' && !to.away; place = { ...to }; if (armOf(to.topic)?.listed) hang(); base = viewOf(place); goal = { ...base }; sy = sp = 0; idle = 0; pull = to.away === 'about' || inHole ? 2.6 : 3.4; asked = false; };

  let R: Vec = [1, 0, 0], U: Vec = [0, 1, 0], F: Vec = [0, 0, -1], eye: Vec = [0, 0, 0];
  const project = (p: Vec): [number, number, number] | null => {
    const d: Vec = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = dot(d, F);
    return z < 0.12 ? null : [w / 2 + cam.ox + (dot(d, R) * f) / z, h / 2 + cam.oy - (dot(d, U) * f) / z, z];
  };
  let hot = '', told = '', drag = false;
  let spots: { id: string; x: number; y: number; r: number }[] = [];

  /** Under the star chart the galaxy is dimmed. */
  let under = 0;
  const veil = () => mix(1, 0.3, under);
  const paint = (t: number) => {
    if (!gpu) return;
    const lit = new Float32Array(MAX_ARMS), some = arms.some((a) => a.lit > 0.01), up = Math.max(0, ...arms.map((a) => a.lit));
    arms.forEach((a, i) => { lit[i % MAX_ARMS] = a.lit * 1.15; });
    const pack = gpu.kind === gl.UNSIGNED_BYTE ? mix(1, 4, clamp(inside)) : 1;
    const W = cv.width, H = cv.height, hw = Math.max(1, Math.ceil(W / (4 * q))), hh = Math.max(1, Math.ceil(H / (4 * q)));
    // The black hole on screen: middle (y up), how far it throws light, and how deep it lies.
    const deep = -dot(eye, F), dist = Math.hypot(...eye), size = (HOLE * f) / Math.sqrt(Math.max(1e-4, dist * dist - HOLE * HOLE));
    const show = smooth(clamp((size - 3) / 14));
    const hole = deep > 0.02 && dist > HOLE ? [(-dot(eye, R) * f) / deep + cam.ox, (-dot(eye, U) * f) / deep - cam.oy, Math.min(size * 1.3, h * 4) * show, deep] as const : [0, 0, 0, 0] as const;
    const points = (prog: NonNullable<typeof gpu>['haze'], buf: NonNullable<typeof gpu>['near'], scale: number, soft: number) => {
      gl.useProgram(prog.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.b);
      for (const [n, size, at] of [['p', 3, 0], ['c', 4, 3], ['k', 4, 7]] as const) { const l = gl.getAttribLocation(prog.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, FLOATS * 4, at * 4); }
      gl.uniform3f(prog.u('eye'), ...eye); gl.uniform3f(prog.u('R'), ...R); gl.uniform3f(prog.u('U'), ...U); gl.uniform3f(prog.u('F'), ...F);
      gl.uniform4f(prog.u('view'), f, cam.ox, w / 2, h / 2); gl.uniform4f(prog.u('hole'), ...hole); gl.uniform3f(prog.u('tune'), scale, soft, cam.oy); gl.uniform1f(prog.u('t'), still ? 0 : t);
      gl.uniform1f(prog.u('thin'), mix(1, 0.6, inside)); // quieter behind the constellations
      gl.uniform1f(prog.u('pack'), pack);
      gl.uniform1f(prog.u('dim'), some ? 1 - 0.5 * up : 1); gl.uniform1fv(prog.u('lit[0]'), lit);
      if (soft) gl.uniform1f(prog.u('grain'), gpu?.kind === gl.UNSIGNED_BYTE ? 1 : 0); else { gl.uniform1f(prog.u('veil'), veil()); gl.uniform1i(prog.u('s'), 0); gl.uniform2f(prog.u('res'), W, H); }
      gl.drawArrays(gl.POINTS, 0, buf.n);
    };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.fbo); gl.viewport(0, 0, hw, hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    points(gpu.haze, gpu.soft, 0.25 * 2, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
    gl.useProgram(gpu.merge.p); gl.bindBuffer(gl.ARRAY_BUFFER, gpu.quad.b);
    const l = gl.getAttribLocation(gpu.merge.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(gpu.merge.u('s'), 0); gl.uniform1f(gpu.merge.u('pack'), pack); gl.uniform1f(gpu.merge.u('gain'), mix(1, 1.15, inside) * veil()); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); points(gpu.star, gpu.near, q, 0);
    if (show <= 0) return;
    const well = gpu.well;
    gl.useProgram(well.p); gl.uniform1f(well.u('show'), show);
    gl.useProgram(well.p); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, gpu.quad.b);
    const k = gl.getAttribLocation(well.p, 'p'); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(well.u('eye'), ...eye); gl.uniform3f(well.u('R'), ...R); gl.uniform3f(well.u('U'), ...U); gl.uniform3f(well.u('F'), ...F);
    gl.uniform4f(well.u('view'), f, cam.ox, w / 2, h / 2); gl.uniform3f(well.u('tune'), q, 0, cam.oy); gl.uniform1f(well.u('t'), still ? 0 : t % 600);
    gl.uniform1f(well.u('size'), HOLE); gl.uniform1f(well.u('px'), size); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const halos = new Map<string, HTMLCanvasElement>();
  const haloOf = (rgb: string) => { const had = halos.get(rgb); if (had) return had; const s = sprite(rgb, true); halos.set(rgb, s); return s; };

  /** Where "About me" sits: on the disc beside the core, so it goes round with the arms. In front as you arrive. */
  const ABOUT: Vec = [2 * Math.sin(0.5), 0, 2 * Math.cos(0.5)];
  let drawn = true;
  const sketch = () => {
    // Clearing a full-screen canvas is slow in some browsers: leave it alone while it is empty.
    const busy = shade > 0.01 || arms.some((a) => !a.chart && a.near > 0.28);
    c.setTransform(q, 0, 0, q, 0, 0);
    if (busy || drawn) c.clearRect(0, 0, w, h);
    drawn = busy;
    if (shade > 0.01 && !armOf(place.topic)?.chart) { // the open panel gets quiet sky behind it
      const cover = opt.covered();
      if (cover.right) { const x = w - cover.right, g = c.createLinearGradient(x - 220, 0, x + 40, 0); g.addColorStop(0, 'rgba(8,9,13,0)'); g.addColorStop(1, `rgba(8,9,13,${0.8 * shade})`); c.fillStyle = g; c.fillRect(x - 220, 0, w, h); }
    }
    const tags: Tag[] = [], here = armOf(place.topic);
    spots = [];
    const clear = !place.topic && gone < 0.2 && cam.far > goal.far - 0.8; // out of the core, or on the way
    const listed = !!here?.listed && !here.chart;
    const edge = place.entry || listed ? w - opt.covered().right - 90 : 1e9; // nothing stray behind the panel
    c.strokeStyle = c.fillStyle = INK; c.lineCap = 'round';
    for (const a of arms) {
      const [aR, aU, aF] = facing(a.yaw, DOWN), k = a.near, X = blend(R, aR, k), Y = blend(U, aU, k), Z = blend(F, aF, k), mine = a === here;
      const arrival = Math.exp(base.far), grow = mix(1.45, 1, k), hub = a.out.map((v, j) => mix(v, a.at[j], k)), seen = a.chart ? 0 : smooth(clamp(k * 1.7 - 0.5)) * clamp(1 - gone * 2.5); // from outside, only its name
      for (const g of a.figs) {
        const isHot = hot === `entry:${g.key}` || told === `entry:${g.key}` || (mine && place.entry === g.key), others = mine && place.entry && place.entry !== g.key;
        const alpha = seen * (others ? mix(1, 0.14, open) : 1) ;
        if (alpha < 0.02) continue;
        const at: Vec = [0, 1, 2].map((j) => hub[j] + (X[j] * g.x + Y[j] * g.y) * grow + Z[j] * g.z * k) as Vec, m = project(at);
        if (!m) continue;
        if (others && m[0] > edge) continue;
        const px = (FIG * grow * f) / m[2];
        const P = g.stars.map(([x, y, z]) => { const s = 1 + (z * k) / Math.max(arrival, 1.5); return project([0, 1, 2].map((j) => at[j] + (X[j] * x + Y[j] * y) * s * grow + Z[j] * z * k) as Vec); });
        const gap = Math.min(10, px * 0.035), size = clamp(px / 330, 0.3, 1.05);
        c.lineWidth = isHot ? 1.75 : mix(0.8, 1.25, clamp(px / 120)); c.globalAlpha = Math.min(1, (isHot ? 0.95 : 0.66) * alpha);
        c.beginPath();
        for (const [i, j] of g.lines) {
          const A = P[i], B = P[j];
          if (!A || !B) continue;
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, e = Math.min(gap, L * 0.2) / L;
          c.moveTo(mix(A[0], B[0], e), mix(A[1], B[1], e)); c.lineTo(mix(B[0], A[0], e), mix(B[1], A[1], e));
        }
        c.stroke();
        let under = -1e9;
        const HALO = haloOf(g.color);
        c.fillStyle = `rgb(${g.color})`;
        P.forEach((p, i) => {
          if (!p) return;
          under = Math.max(under, p[1]);
          const s = Math.max(0.9, (g.size === 1 ? SIZE[i % SIZE.length] * size : 3.2 * g.size * Math.max(0.6, size))), H = s * (isHot || g.size !== 1 ? 7 : 4.6);
          c.globalAlpha = Math.min(1, alpha * 0.75); c.drawImage(HALO, p[0] - H, p[1] - H, 2 * H, 2 * H);
          c.globalAlpha = Math.min(1, alpha); c.beginPath(); c.arc(p[0], p[1], s, 0, TAU); c.fill();
        });
        c.fillStyle = INK;
        if (mine) {
          spots.push({ id: `entry:${g.key}`, x: m[0], y: m[1], r: px * 0.66 });
          if (inside > 0.45 && !((others || listed) && w <= 900)) tags.push({ id: `entry:${g.key}`, x: m[0], y: under + 9, rank: isHot ? -1 : 10 + Math.hypot(m[0] - w / 2, m[1] - h / 2) });
        }
      }
      const name = clear ? project(a.out) : null;
      if (name) tags.push({ id: `topic:${a.name}`, x: name[0], y: name[1] - 18, slide: true, rank: hot === `topic:${a.name}` ? -1 : 0 });
    }
    c.globalAlpha = 1;
    if (clear) { const m = project([0, 0, 0]); if (m) { spots.push({ id: 'about', x: m[0], y: m[1], r: (0.85 * f) / m[2] }); const n = project(ABOUT.map((v) => v * (w < h ? 0.85 : 1)) as Vec); if (n) tags.push({ id: 'about', x: n[0], y: n[1] - 14, rank: 500, snug: true }); } }
    placeTags(begun ? tags : [], hot || told, w, h);
  };

  const draw = (t: number, dt: number) => {
    if (!w || !begun) return;
    const away = place.away, home = !place.topic && !away;
    if (!still) {
      if (!drag) { goal.yaw += sy * dt; goal.pitch += sp * dt; sy *= Math.exp(-dt * 2.8); sp *= Math.exp(-dt * 2.8); }
      idle += dt;
      // Turning this way, the arms trail, as they do in real spirals.
      if (home && !hot && !told && !drag) goal.yaw -= 0.035 * clamp(idle / 2) * dt;
    }
    if (away) { goal.yaw = base.yaw; goal.pitch = base.pitch; } else if (home) goal.pitch = clamp(goal.pitch, 6 * RAD, 84 * RAD);
    else { goal.yaw = clamp(goal.yaw, base.yaw - 1.15, base.yaw + 1.15); goal.pitch = clamp(goal.pitch, 40 * RAD, 84 * RAD); }
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));
    for (const k of AXES) {
      if (still) { cam[k] = goal[k]; continue; }
      const e = Math.exp(-pull * dt), off = cam[k] - goal[k], go = (vel[k] + pull * off) * dt;
      cam[k] = goal[k] + (off + go) * e; vel[k] = (vel[k] - pull * go) * e;
    }
    gone += ((away ? 1 : 0) - gone) * ease(away ? 9 : 1.7);
    mx += (nx - mx) * ease(3); my += (ny - my) * ease(3);
    inside += ((place.topic ? 1 : 0) - inside) * ease(2.6); open += ((place.entry ? 1 : 0) - open) * ease(4); shade += ((place.entry || (armOf(place.topic)?.listed && !armOf(place.topic)?.chart) ? 1 : 0) - shade) * ease(4);
    under += ((armOf(place.topic)?.chart ? 1 : 0) - under) * ease(3.5);
    for (const a of arms) {
      const id = `topic:${a.name}`;
      a.lit += ((home && (hot === id || told === id) ? 1 : 0) - a.lit) * ease(7);
      a.near += ((a.name === place.topic ? 1 : 0) - a.near) * ease(2.6);
    }
    const yaw = cam.yaw + mx * (still || away ? 0 : (armOf(place.topic)?.chart ? 0 : mix(0.07, 0.12, inside))), pitch = cam.pitch + my * (still || away ? 0 : 0.06), far = Math.exp(cam.far);
    [R, U, F] = facing(yaw, pitch);
    if (cam.roll) { const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll), X = R, Y = U; R = X.map((v, i) => v * cr + Y[i] * sr) as Vec; U = Y.map((v, i) => v * cr - X[i] * sr) as Vec; }
    eye = [cam.x - F[0] * far, cam.y - F[1] * far, cam.z - F[2] * far];
    paint(t); sketch();
  };

  /* ---- hands */
  const redraw = () => { if (still) draw(0, 1); };
  const pick = (x: number, y: number) => {
    let id = '', best = 1;
    for (const s of spots) { const d = Math.hypot(s.x - x, s.y - y) / Math.max(s.r, 24); if (d < best) { best = d; id = s.id; } }
    if (id || place.topic) return id;
    let near = Math.max(46, h * 0.07);
    for (const a of arms) for (const p of [a.out, ...a.path]) { const m = project(p), d = m ? Math.hypot(m[0] - x, m[1] - y) : 1e9; if (d < near) { near = d; id = `topic:${a.name}`; } }
    return id;
  };
  const fingers = new Map<number, [number, number]>();
  let went = 0, last = 0;
  const local = (e: PointerEvent | WheelEvent): [number, number] => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const zoom = (by: number) => {
    const now = performance.now() / 1000;
    // What is left of the flick that already took you one level out.
    if (by < 0 && now < hush) { hush = Math.max(hush, now + 0.35); return; }
    opt.onTouch(); idle = 0;
    goal.far = clamp(goal.far - by, base.far - (place.topic ? 0.75 : 1.05), base.far + (place.topic ? 1 : 0.45));
    if (place.topic && !asked && goal.far > base.far + 0.7) { asked = true; hush = now + 0.5; opt.onBack(); }
    redraw();
  };
  const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, local(e)); drag = true; went = fingers.size > 1 ? 99 : 0; sy = sp = 0; last = e.timeStamp; };
  const move = (e: PointerEvent) => {
    if (!w || !h) return; // not measured yet: dividing by it would poison the camera for good
    const [x, y] = local(e), was = fingers.get(e.pointerId);
    if (e.pointerType === 'mouse') { nx = x / w - 0.5; ny = y / h - 0.5; }
    if (!was) { hot = pick(x, y); cv.style.cursor = hot ? 'pointer' : 'grab'; redraw(); return; }
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [x, y]);
    if (other) { zoom(Math.log((Math.hypot(x - other[0], y - other[1]) || 1) / (Math.hypot(was[0] - other[0], was[1] - other[1]) || 1))); return; }
    const dx = x - was[0], dy = y - was[1], sec = Math.max(0.004, (e.timeStamp - last) / 1000), a = -dx * 0.0046, b = dy * 0.0038;
    last = e.timeStamp; went += Math.hypot(dx, dy);
    if (went <= 5) return;
    hot = ''; idle = 0; cv.style.cursor = 'grabbing'; opt.onTouch();
    goal.yaw += a; goal.pitch += b; cam.yaw += a; cam.pitch += b;
    sy = mix(sy, clamp(a / sec, -3, 3), 0.4); sp = mix(sp, clamp(b / sec, -2, 2), 0.4);
    redraw();
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    drag = fingers.size > 0;
    if (drag) return;
    if (e.timeStamp - last > 80) sy = sp = 0;
    cv.style.cursor = 'grab';
    if (went > 5 || e.type !== 'pointerup') return;
    const id = pick(...local(e));
    hot = '';
    if (id === 'about') opt.onAbout();
    else if (id.startsWith('topic:')) { const a = armOf(id.slice(6)); if (a) opt.onTopic(a.name); }
    else if (id) opt.onEntry(id.slice(6));
    else if (place.topic) opt.onBack(); // empty sky: one step out
  };
  const leave = () => { if (!drag) { hot = ''; nx = ny = 0; redraw(); } };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(-clamp(e.deltaY, -120, 120) * 0.0016); };
  let giveUp = 0;
  const check = () => { if (gpu || dead) return; if (document.hidden) giveUp = window.setTimeout(check, 4000); else opt.onFail(); };
  const lost = (e: Event) => { e.preventDefault(); gpu = null; clearTimeout(giveUp); giveUp = window.setTimeout(check, 4000); };
  const found = () => { clearTimeout(giveUp); gpu = build(); if (gpu) shape(); else opt.onFail(); };

  const buffers = () => {
    if (!gl) return;
    q = Math.min(window.devicePixelRatio || 1, sharp);
    for (const x of [cv, top]) { x.width = Math.round(w * q); x.height = Math.round(h * q); }
    drawn = true;
    if (gpu) {
      gl.bindTexture(gl.TEXTURE_2D, gpu.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, Math.max(1, Math.ceil(cv.width / (4 * q))), Math.max(1, Math.ceil(cv.height / (4 * q))), 0, gl.RGBA, gpu.kind, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gpu.tex, 0);
      if (gpu.kind !== gl.UNSIGNED_BYTE && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gpu.kind = gl.UNSIGNED_BYTE;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, Math.max(1, Math.ceil(cv.width / (4 * q))), Math.max(1, Math.ceil(cv.height / (4 * q))), 0, gl.RGBA, gpu.kind, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  };
  function shape() {
    // Hidden under another page: wait until it is needed.
    if (begun && place.away && performance.now() / 1000 > rest) { stale = true; return; }
    stale = false;
    w = cv.clientWidth; h = cv.clientHeight;
    if (!w || !h || !gl) return;
    f = h * 1.05; CELL_H = w > 900 ? 1.44 : 1.66;
    buffers();
    placeTags.forget();
    hang();
    const { yaw, pitch } = goal, speed = pull, turned = yaw - base.yaw;
    // Mid-flight, only the destination changes; the camera keeps going.
    const flying = AXES.some((k) => k !== 'yaw' && k !== 'pitch' && Math.abs(cam[k] - goal[k]) > (k === 'ox' || k === 'oy' ? 2 : 0.02));
    if (!begun && opt.resume) goal.yaw = opt.resume.yaw;
    travel(place);
    if (begun) {
      // An arm lies differently in a wide window and a tall one: keep only how far you turned it.
      goal.yaw = place.topic ? base.yaw + turned : yaw; goal.pitch = pitch;
      if (flying) pull = speed; else for (const k of AXES) if (k !== 'yaw' && k !== 'pitch') { cam[k] = goal[k]; vel[k] = 0; }
    } else {
      begun = true; Object.assign(cam, goal);
      if (opt.resume) {
        Object.assign(cam, opt.resume);
        inside = place.topic ? 1 : 0; open = place.entry ? 1 : 0; shade = place.entry || armOf(place.topic)?.listed ? 1 : 0;
        for (const a of arms) a.near = a.name === place.topic ? 1 : 0;
        under = armOf(place.topic)?.chart ? 1 : 0;
      } else
      if (opt.from && !still) { Object.assign(cam, viewOf({ topic: null, entry: null, away: opt.from })); cam.yaw = goal.yaw; }
      else if (place.topic) { inside = 1; for (const a of arms) a.near = a.name === place.topic ? 1 : 0; if (place.entry) open = shade = 1; }
      // Arrive from far out, turning.
      else if (!still) { cam.far += 1.15; cam.yaw += 0.9; cam.pitch += 0.35; pull = 1.9; }
    }
    draw(performance.now() / 1000, 0);
  }

  let raf = 0, prev = 0, slow = 0, busy = 0;
  const frame = (ms: number) => {
    const t = ms / 1000, took = t - prev;
    // Half a second of slow frames: draw a little less sharply rather than stutter.
    // (Not while the star chart opens or closes: that is the chart's work, not the galaxy's.)
    slow = t < busy ? 0 : took > 0.024 && took < 0.5 ? slow + took : Math.max(0, slow - took);
    if (slow > 0.5 && q > 1) { sharp = Math.max(1, q - 0.5); slow = 0; buffers(); }
    draw(t, clamp(took, 0, 0.12)); prev = t;
    // The star chart covers it: once the camera is there, rest until you leave.
    if (armOf(place.topic)?.chart && under > 0.995 && AXES.every((k) => Math.abs(cam[k] - goal[k]) < (k === 'ox' || k === 'oy' ? 0.3 : 0.002))) { raf = 0; return; }
    // On another page: stop as soon as the fade in site.css is over. Frames drawn while hidden
    // aren't paced by the screen, so they pile up and stall the way back.
    if (place.away && t > rest) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
  };
  const wake = () => { cancelAnimationFrame(raf); raf = 0; prev = performance.now() / 1000; if (!still && !document.hidden) raf = requestAnimationFrame(frame); };
  shape(); // before any mouse event can arrive
  const hands: [string, (e: never) => void, AddEventListenerOptions?][] = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave], ['wheel', wheel, { passive: false }], ['webglcontextlost', lost], ['webglcontextrestored', found]];
  for (const [n, fn, o] of hands) cv.addEventListener(n, fn as EventListener, o);
  document.addEventListener('visibilitychange', wake);
  const ro = new ResizeObserver(() => { if (!begun || cv.clientWidth !== w || cv.clientHeight !== h) { shape(); if (!raf && !place.away) wake(); } });
  ro.observe(cv);
  void document.fonts?.ready.then(() => { if (!dead) { placeTags.forget(); redraw(); } });
  wake();

  return {
    go: (to) => { if (to.topic === place.topic && to.entry === place.entry && to.away === place.away) return; hot = ''; rest = performance.now() / 1000 + (to.away === 'about' ? 1.75 : 1.15); if (!begun) { place = { ...to }; return; } if (stale) shape(); if (armOf(place.topic)?.chart || armOf(to.topic)?.chart) busy = performance.now() / 1000 + 2.5; travel(to); redraw(); if (!raf) wake(); },
    hover: (id) => { told = id; redraw(); },
    view: () => (begun ? { ...cam } : null),
    destroy: () => {
      dead = true; clearTimeout(giveUp);
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', wake);
      for (const [n, fn] of hands) cv.removeEventListener(n, fn as EventListener);
      top.remove();
      if (gpu) { for (const p of [gpu.haze, gpu.star, gpu.merge, gpu.well]) gl.deleteProgram(p.p); for (const b of [gpu.near, gpu.soft, gpu.quad]) gl.deleteBuffer(b.b); gl.deleteTexture(gpu.tex); gl.deleteFramebuffer(gpu.fbo); gpu = null; }
    },
  };
};

export default create;

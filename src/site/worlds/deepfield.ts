import { CONSTELLATIONS, type Entry } from '../../lib/entries';
import { reducedMotion } from '../util';
import { STRIDE, makeGalaxy, type Shape } from './deepfield-galaxies';
import { SIZE, TAU, clamp, createTags, mix, random, smooth, type CreateWorld, type Place, type Tag } from './world';

/**
 * Deep field: every section is a galaxy of a different kind, hanging at its own depth.
 * Choosing one dives the camera into it, where its entries hang as constellations.
 *
 * World space has y down and z away from the viewer. The camera orbits a target point at a
 * distance. Every camera value is a critically damped spring, so a trip can be redirected at
 * any moment without a jolt. Stars and galaxies are WebGL points; constellations are
 * projected here and drawn as a small per-frame batch.
 */
type Vec = [number, number, number];
type Mat = number[];

const HOME = 10;

const CAM = `uniform mat3 rot;uniform vec3 aim;uniform vec4 lens;uniform vec2 res;uniform float dpr;
vec3 see(vec3 p){vec3 q=rot*(p-aim);q.z+=lens.w;return q;}
vec4 put(vec3 q){vec2 s=lens.xy+lens.z*q.xy/max(q.z,.001);return vec4(s.x/res.x*2.-1.,1.-s.y/res.y*2.,0.,1.);}
`;

// Points of a galaxy.
const GAL_V = `attribute vec4 a;attribute vec4 c;attribute vec2 k;
uniform mat3 own;uniform vec3 mid;uniform float R,gain,open,time;
varying vec4 v;varying float kind;
${CAM}void main(){
  vec3 q=see(mid+own*(a.xyz*R));
  float px=a.w*R*lens.z/max(q.z,.001)*dpr,least=1.5*dpr;
  float near=k.x>.5?smoothstep(.12,.9,q.z/R):smoothstep(.06,.5,q.z/R);
  float l=c.a*gain*near;
  kind=k.x;
  if(kind<.5){float s=clamp(px/least,.0,1.);l*=mix(.34,1.,s)*(.85+.15*sin(time*1.3+k.y));px=clamp(px,least,7.*dpr);}
  l*=mix(1.,.22+.78*smoothstep(.05,.6,length(a.xz)),open)*mix(1.,kind>.5?.75:.95,open);
  v=vec4(c.rgb,l);gl_PointSize=min(px,420.);
  gl_Position=q.z<.02||l<.002?vec4(2.,2.,2.,1.):put(q);
}`;
const GAL_F = `precision highp float;varying vec4 v;varying float kind;
void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;
  if(kind>1.5){float d=(1.-r)*v.a;gl_FragColor=vec4(v.rgb*d*.06,d);return;}
  float g=kind>.5?(1.-r)*(1.-r)*(1.-r):exp(-r*3.)*(1.-r);
  gl_FragColor=vec4(v.rgb*v.a*g,0.);}`;

// Stars at infinity and tiny far galaxies (squash < 1).
const FAR_V = `attribute vec4 a;attribute vec4 c;attribute vec2 k;uniform float time;
varying vec4 v;varying vec3 e;
${CAM}void main(){
  vec3 q=rot*a.xyz;v=vec4(c.rgb,c.a*(k.y<1.?1.:.8+.2*sin(time*(.6+k.x*.3)+k.x*9.)));
  e=vec3(cos(k.x),sin(k.x),k.y);gl_PointSize=a.w*dpr;gl_Position=q.z<.05?vec4(2.,2.,2.,1.):put(q);
}`;
const FAR_F = `precision highp float;varying vec4 v;varying vec3 e;
void main(){vec2 p=gl_PointCoord*2.-1.;p=vec2(p.x*e.x+p.y*e.y,(p.y*e.x-p.x*e.y)/e.z);float r=dot(p,p);if(r>1.)discard;
  gl_FragColor=vec4(v.rgb*v.a*(e.z<1.?exp(-r*5.)+.6*exp(-r*40.):exp(-r*3.))*(1.-r),0.);}`;

// Nearby stars: an endless box around the camera. Drawn as points, and as streaks in flight.
const DRIFT_V = `attribute vec4 a;attribute float tail;uniform mat3 rot0;uniform vec3 aim0,eye;uniform vec4 lens0;uniform float streak;
varying vec4 v;
${CAM}void main(){
  const float B=26.;vec3 p=mod(a.xyz*B-eye+B*.5,B)-B*.5;float d=length(p);p+=eye;
  vec3 q=see(p),o=rot0*(p-aim0);o.z+=lens0.w;
  vec2 s=lens.xy+lens.z*q.xy/max(q.z,.001),t=lens0.xy+lens0.z*o.xy/max(o.z,.001);
  float len=distance(s,t),l=a.w*(1.-smoothstep(8.,13.,d))*smoothstep(.15,.9,q.z);
  if(streak>.5){l*=smoothstep(3.,26.,len)*(1.-tail)*.8;s+=(t-s)*tail*min(1.,240./max(len,1.));}
  v=vec4(mix(vec3(.95,.95,.93),vec3(.72,.78,1.),fract(a.w*7.)),l);
  gl_PointSize=clamp(5./max(q.z,.3),1.4,3.6)*dpr;
  gl_Position=q.z<.12||o.z<.12?vec4(2.,2.,2.,1.):vec4(s.x/res.x*2.-1.,1.-s.y/res.y*2.,0.,1.);
}`;
const DRIFT_F = `precision highp float;varying vec4 v;uniform float streak;
void main(){float g=1.;if(streak<.5){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;g=exp(-r*3.);}gl_FragColor=vec4(v.rgb*v.a*g,0.);}`;

// Constellations and the About star, in window pixels. shape: 0 line, 1 dot, 2 glow, 3 star with spikes, 4 shade.
const INK_V = `attribute vec4 a;attribute vec4 c;attribute float s;uniform vec2 res;varying vec4 v;varying vec2 u;varying float t;
void main(){v=c;u=a.zw;t=s;gl_Position=vec4(a.x/res.x*2.-1.,1.-a.y/res.y*2.,0.,1.);}`;
const INK_F = `precision highp float;varying vec4 v;varying vec2 u;varying float t;uniform float dpr;
void main(){float g=1.,r=length(u);
  if(t<.5)g=clamp((u.y-abs(u.x))*dpr+.5,0.,1.);
  else if(t<1.5)g=clamp((1.-r)*8.,0.,1.);
  else if(t<2.5)g=max(0.,exp(-r*r*7.)*(1.-r));
  else if(t<3.5){vec2 q=abs(u),w=abs(vec2(u.x+u.y,u.x-u.y))*.7071;float e=max(0.,1.-r);
    g=exp(-r*r*420.)*1.6+.22*exp(-r*9.)+e*e*(.6*exp(-q.y*150.)*exp(-q.x*4.5)+.6*exp(-q.x*150.)*exp(-q.y*4.5)+.22*(exp(-w.x*170.)*exp(-w.y*9.)+exp(-w.y*170.)*exp(-w.x*9.)));g*=smoothstep(1.,.7,r);}
  else {gl_FragColor=vec4(v.rgb*v.a*u.x,v.a*u.x);return;}
  float k=v.a*min(g,1.);gl_FragColor=vec4(v.rgb*k,t<1.5?k:0.);}`;

const build = (gl: WebGLRenderingContext, vs: string, fs: string) => {
  const p = gl.createProgram();
  if (!p) return null;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const at: Record<string, WebGLUniformLocation | null> = {};
  for (let i = 0; i < (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number); i++) { const u = gl.getActiveUniform(p, i); if (u) at[u.name] = gl.getUniformLocation(p, u.name); }
  return { p, at, a: (n: string) => gl.getAttribLocation(p, n) };
};
type Program = NonNullable<ReturnType<typeof build>>;

/** Columns of a matrix that turns about y, then x. */
const orbit = (yaw: number, pitch: number): Mat => {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [cy, sy * sp, -sy * cp, 0, cp, sp, sy, -cy * sp, cy * cp];
};
const times = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];

interface Figure { entry: Entry; at: Vec; size: number; stars: [number, number, number][]; lines: number[][]; pick: number; lit: number }
interface Galaxy { name: Place['topic'] & string; shape: Shape; buf: WebGLBuffer | null; at: Vec; R: number; dist: number; heat: number; open: number; angle: number; figs: Figure[] }

const NAMES = ['x', 'y', 'z', 'd', 'yaw', 'pitch', 'cx', 'cy'] as const;
type Cam = Record<typeof NAMES[number], number>;
const still0: Cam = { x: 0, y: 0, z: 0, d: 0, yaw: 0, pitch: 0, cx: 0, cy: 0 };

const create: CreateWorld = (cv, opt) => {
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const P = { gal: build(gl, GAL_V, GAL_F), far: build(gl, FAR_V, FAR_F), drift: build(gl, DRIFT_V, DRIFT_F), ink: build(gl, INK_V, INK_F) };
  if (!P.gal || !P.far || !P.drift || !P.ink) return null;
  const prog = P as Record<keyof typeof P, Program>;
  const still = reducedMotion();

  const upload = (data: Float32Array) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const bind = (p: Program, buf: WebGLBuffer | null, stride: number, parts: [string, number][]) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
    let at = 0;
    for (const [n, size] of parts) { const a = p.a(n); if (a >= 0) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, stride * 4, at * 4); } at += size; }
  };

  /* ---- what is out there */
  const r = random(4711);
  const galaxies: Galaxy[] = opt.topics.map((t, i) => {
    const shape = makeGalaxy(i);
    return {
      name: t.name, shape, buf: upload(shape.data), at: [0, 0, 0], R: 1, dist: 1, heat: 0, open: 0, angle: 0,
      figs: t.entries.map((entry) => {
        const c = CONSTELLATIONS[entry.sky] ?? CONSTELLATIONS.star ?? { name: '', stars: [], lines: [] };
        return { entry, at: [0, 0, 0], size: 1, lines: c.lines, pick: 0, lit: 0, stars: c.stars.map(([x, y]) => [(x - 0.5) * 1.12, y - 0.5, (r() - 0.5) * 0.9]) };
      }),
    };
  });
  const far: number[] = [];
  const dir = () => { const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u); return [s * Math.cos(a), u, Math.abs(s * Math.sin(a)) * (r() < 0.12 ? -1 : 1)]; }; // mostly ahead, where the camera looks
  for (let i = 0; i < 7600; i++) { const big = r() ** 9; far.push(...dir(), 1.5 + 2.4 * big, ...(r() < 0.12 ? [1, 0.76, 0.85] : r() < 0.3 ? [0.72, 0.78, 1] : [0.95, 0.95, 0.93]), 0.22 + 0.55 * r() * r() + 0.3 * big, r() * TAU, 1); }
  for (let i = 0; i < 46; i++) far.push(...dir(), 260 + 260 * r(), ...[[1, 0.3, 0.58], [0.45, 0.55, 1], [0.6, 0.4, 0.95]][i % 3], 0.03 + 0.03 * r(), r() * TAU, 1);
  for (let i = 0; i < 1300; i++) far.push(...dir(), 5 + 19 * r() ** 4, ...[[1, 0.5, 0.7], [0.55, 0.65, 1], [0.75, 0.55, 0.95], [1, 0.85, 0.88]][Math.floor(r() * 4)], 0.3 + 0.35 * r(), r() * TAU, 0.22 + 0.6 * r());
  const farBuf = upload(new Float32Array(far)), farCount = far.length / STRIDE;
  const near: number[] = [], COUNT = 2200;
  for (let i = 0; i < COUNT; i++) { const s = [r(), r(), r(), 0.18 + 0.75 * r() ** 3]; near.push(...s, 0, ...s, 1); }
  const nearBuf = upload(new Float32Array(near)), inkBuf = gl.createBuffer();

  /* ---- where it hangs: worked out in window pixels, then pushed to its depth */
  let w = 0, h = 0, dpr = 1, f = 1;
  const about: Vec = [0, 0, 0];
  let aboutScale = 1;
  let place = opt.start;
  const small = () => w <= 900;
  const room = () => ({ top: small() ? 132 : Math.max(118, h * 0.16), bottom: small() ? 164 : 132, side: small() ? 14 : 40 });
  /** The column count that gives the biggest cells, preferring full rows. */
  const grid = (n: number, aw: number, ah: number, shape: number) => {
    let best = { cols: 1, rows: n }, score = 0;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols), s = Math.min(aw / cols, (ah / rows) * shape) * (1 - 0.35 * (1 - n / (cols * rows)));
      if (s > score) { score = s; best = { cols, rows }; }
    }
    return best;
  };
  const layout = () => {
    f = Math.max(w, h * 0.9) * 0.85;
    const m = room(), aw = w - 2 * m.side, ah = h - m.top - m.bottom, n = galaxies.length, { cols, rows } = grid(n, aw, ah, 1.35);
    const q = random(97), cw = aw / cols, ch = ah / rows, unit = Math.min(cw * 0.5, ch * 0.66);
    galaxies.forEach((g, i) => {
      const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols, col = i % cols;
      const depth = HOME + [1.5, 4, -1.2, 2.6, 5, 0.4][i % 6] * 0.8;
      const x = (col + 0.5 - inRow / 2) * cw + (q() - 0.5) * cw * 0.16 + (row % 2 ? 0.07 : -0.05) * cw;
      const y = (row + 0.5 - rows / 2) * ch + (col % 2 ? 0.1 : -0.07) * ch + (q() - 0.5) * ch * 0.08 - 12;
      g.at = [(x * depth) / f, (y * depth) / f, depth - HOME];
      g.R = (unit * g.shape.size * depth) / f;
      // Inside: a loose grid of constellations across the middle of the galaxy.
      const k = grid(g.figs.length, aw, ah, 1.3), fw = Math.min(aw / k.cols, ah * 0.95), fh = ah / k.rows;
      const px = Math.min(fw * 0.56, (fh - (small() ? 62 : 44)) * 0.8, 250), reach = Math.max(fw * k.cols, fh * k.rows) / 2;
      g.dist = (0.6 * g.R * f) / reach;
      const u = g.dist / f;
      g.figs.forEach((s, j) => {
        const rr = Math.floor(j / k.cols), wide = rr === k.rows - 1 ? g.figs.length - rr * k.cols : k.cols, cc = j % k.cols;
        const sway = k.cols > 1 ? (j % 2 ? 0.07 : -0.07) * fh : 0;
        s.at = [g.at[0] + (cc + 0.5 - wide / 2) * fw * u, g.at[1] + ((rr + 0.5 - k.rows / 2) * fh + sway - 14) * u, g.at[2]];
        s.size = px * u;
      });
    });
    const depth = 5.5, ax = small() ? 0 : cw * (cols / 2 - 1) + cw * 0.03, ay = small() ? ah * (0.5 / rows + 0.02) : ah * 0.03;
    about[0] = (ax * depth) / f; about[1] = (ay * depth) / f; about[2] = depth - HOME;
    aboutScale = small() ? 0.62 : 1;
  };

  /* ---- the camera */
  const cam: Cam = { ...still0 }, vel: Cam = { ...still0 }, goal: Cam = { ...still0 };
  let zoom = 1, vy = 0, vp = 0, begun = false, panel = { right: 0, bottom: 0 }, shade = 0;
  let px = 0, py = 0, lx = 0, ly = 0;
  const here = () => galaxies.find((g) => g.name === place.topic);
  const open = () => here()?.figs.find((s) => s.entry.key === place.entry);
  const sight = () => {
    const g = here(), s = open(), m = room();
    panel = s ? opt.covered() : { right: 0, bottom: 0 };
    goal.cx = w / 2; goal.cy = (m.top + h - m.bottom) / 2;
    [goal.x, goal.y, goal.z] = s ? s.at : g ? g.at : [0, 0, 0];
    goal.d = Math.log(g ? g.dist : HOME);
    if (s) {
      const fw = w - panel.right - (panel.right ? 24 : 0), low = panel.bottom ? panel.bottom : m.bottom, fh = h - m.top - low;
      goal.cx = fw / 2; goal.cy = m.top + fh / 2;
      goal.d = Math.log((s.size * f) / Math.max(60, Math.min((fw * 0.6) / 1.12, fh * (panel.bottom ? 0.82 : 0.68))));
    }
  };
  /** Critically damped spring, exact for any step. */
  const spring = (n: typeof NAMES[number], to: number, time: number, dt: number) => {
    const o = 2 / time, x = cam[n] - to, t = (vel[n] + o * x) * dt, e = Math.exp(-o * dt);
    vel[n] = (vel[n] - o * t) * e; cam[n] = to + (x + t) * e;
  };
  const snap = () => { for (const n of NAMES) { cam[n] = goal[n]; vel[n] = 0; } cam.d += Math.log(zoom); };
  const travel = (to: Place) => {
    if (to.topic === place.topic && to.entry === place.entry) return;
    place = to; zoom = 1; vy = vp = 0; goal.yaw = goal.pitch = 0; hot = '';
    sight();
    if (still) { snap(); render(0, 1); }
  };

  let rot = orbit(0, 0), D = HOME;
  const project = (p: Vec): [number, number, number] | null => {
    const q = times(rot, [p[0] - cam.x, p[1] - cam.y, p[2] - cam.z]), z = q[2] + D;
    return z < 0.03 ? null : [cam.cx + (f * q[0]) / z, cam.cy + (f * q[1]) / z, z];
  };

  /* ---- drawing */
  const ids = [...galaxies.flatMap((g) => [`topic:${g.name}`, ...g.figs.map((s) => `entry:${s.entry.key}`)]), 'about'];
  const moveTags = createTags(ids, opt.tag);
  let hot = '', spots: { id: string; x: number; y: number; r: number }[] = [];
  let ink: number[] = [];
  const quad = (x: number, y: number, R: number, c: number[], a: number, shape: number) => {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) ink.push(x + i * R, y + j * R, i, j, c[0], c[1], c[2], a, shape);
  };
  const line = (x0: number, y0: number, x1: number, y1: number, width: number, a: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, half = width / 2, e = half + 1, nx = (-(y1 - y0) / l) * e, ny = ((x1 - x0) / l) * e;
    for (const [x, y, s] of [[x0, y0, 1], [x1, y1, 1], [x1, y1, -1], [x0, y0, 1], [x1, y1, -1], [x0, y0, -1]]) ink.push(x + nx * s, y + ny * s, s * e, half, 0.945, 0.945, 0.933, a, 0);
  };
  const paper = [0.945, 0.945, 0.933];

  const figure = (s: Figure, g: Galaxy, a: number): number => {
    const eye: Vec = [mix(g.at[0], s.at[0], s.pick), mix(g.at[1], s.at[1], s.pick), 0];
    const from = mix(g.dist, Math.exp(goal.d), s.pick);
    const pts = s.stars.map(([x, y, z]) => {
      // Nearer or farther along the line of sight, so it only lines up from the front.
      const k = 1 + (z * s.size) / Math.max(from, s.size);
      const X = s.at[0] + x * s.size, Y = s.at[1] + y * s.size;
      return project([eye[0] + (X - eye[0]) * k, eye[1] + (Y - eye[1]) * k, s.at[2] + z * s.size]);
    });
    const mid = project(s.at), scale = mid ? clamp((s.size * f) / mid[2] / 190, 0.12, 1.25) : 1;
    for (const [i, j] of s.lines) {
      const A = pts[i], B = pts[j];
      if (!A || !B) continue;
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]), gap = Math.min(10 * scale, l * 0.2) / (l || 1);
      line(mix(A[0], B[0], gap), mix(A[1], B[1], gap), mix(B[0], A[0], gap), mix(B[1], A[1], gap), mix(1.25, 1.9, s.lit) * Math.max(0.6, Math.min(1, scale + 0.25)), a * mix(0.68, 1, s.lit));
    }
    let low = -1e9;
    pts.forEach((p, i) => {
      if (!p) return;
      low = Math.max(low, p[1]);
      const R = SIZE[i % SIZE.length] * Math.max(0.28, scale) * 0.95;
      quad(p[0], p[1], R * mix(5, 7.5, s.lit), [1, 0.78, 0.88], a * mix(0.4, 0.75, s.lit), 2);
      quad(p[0], p[1], R + 0.4, paper, a, 1);
    });
    return low;
  };

  const lensOf = (c: Cam, d: number) => [c.cx, c.cy, f, d];
  const shoot = (p: Program) => {
    gl.useProgram(p.p);
    gl.uniformMatrix3fv(p.at.rot, false, rot); gl.uniform3f(p.at.aim, cam.x, cam.y, cam.z); gl.uniform4fv(p.at.lens, lensOf(cam, D));
    gl.uniform2f(p.at.res, w, h); gl.uniform1f(p.at.dpr, dpr);
  };
  let past: { rot: Mat; cam: Cam; d: number } | null = null;

  const render = (t: number, dt: number) => {
    if (!w) return;
    const g = here(), s = open(), quick = 1 - Math.exp(-dt * 7);
    if (!still) {
      if (!drag) { goal.yaw += vy * dt; goal.pitch += vp * dt; vy *= Math.exp(-dt * 2.6); vp *= Math.exp(-dt * 2.6); }
      const wide = g ? 1.25 : 0.85;
      goal.yaw = clamp(goal.yaw, -wide, wide); goal.pitch = clamp(goal.pitch, -0.8, 0.8);
      const time = s || g ? 0.52 : 0.6, away = Math.hypot(cam.x - goal.x, cam.y - goal.y, cam.z - goal.z);
      for (const n of ['x', 'y', 'z'] as const) spring(n, goal[n], time * 0.85, dt);
      // Back off while the target is far, so section to section is out, across and in.
      spring('d', Math.log(Math.exp(goal.d) * zoom + away * (g ? 0.42 : 0)), time, dt);
      spring('cx', goal.cx, time, dt); spring('cy', goal.cy, time, dt);
      spring('yaw', goal.yaw, drag ? 0.07 : 0.3, dt); spring('pitch', goal.pitch, drag ? 0.07 : 0.3, dt);
      lx += (px - lx) * (1 - Math.exp(-dt * 3)); ly += (py - ly) * (1 - Math.exp(-dt * 3));
    }
    const calm = still ? 0 : g ? 0.55 : 1;
    rot = orbit(cam.yaw + calm * (0.035 * Math.sin(t * 0.21) + lx * 0.09), cam.pitch + calm * (0.02 * Math.sin(t * 0.17 + 1) - ly * 0.06));
    D = Math.exp(cam.d);
    const there = g ? 1 - smooth((Math.hypot(cam.x - g.at[0], cam.y - g.at[1], cam.z - g.at[2]) / g.R - 0.7) / 1.2) : 0;
    const inside = g ? there * (1 - smooth((D / g.dist - 1.5) / 1.6)) : 0;
    shade += ((s ? 1 : 0) - shade) * (still ? 1 : quick);

    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0.026, 0.029, 0.046, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    shoot(prog.far); gl.uniform1f(prog.far.at.time, still ? 0 : t);
    bind(prog.far, farBuf, STRIDE, [['a', 4], ['c', 4], ['k', 2]]); gl.drawArrays(gl.POINTS, 0, farCount);

    // rows of rot are the camera's axes in the world
    const eye: Vec = [cam.x - rot[2] * D, cam.y - rot[5] * D, cam.z - rot[8] * D], was = past ?? { rot, cam, d: D };
    shoot(prog.drift);
    gl.uniformMatrix3fv(prog.drift.at.rot0, false, was.rot); gl.uniform3f(prog.drift.at.aim0, was.cam.x, was.cam.y, was.cam.z);
    gl.uniform4fv(prog.drift.at.lens0, lensOf(was.cam, was.d)); gl.uniform3fv(prog.drift.at.eye, eye);
    gl.uniform1f(prog.drift.at.streak, 0); bind(prog.drift, nearBuf, 10, [['a', 4]]); gl.drawArrays(gl.POINTS, 0, COUNT);
    if (past && !still) { gl.uniform1f(prog.drift.at.streak, 1); bind(prog.drift, nearBuf, 5, [['a', 4], ['tail', 1]]); gl.drawArrays(gl.LINES, 0, COUNT * 2); }

    shoot(prog.gal); gl.uniform1f(prog.gal.at.time, still ? 0 : t);
    ink = []; spots = [];
    const tags: Tag[] = [];
    const depth = (q: Galaxy) => times(rot, [q.at[0] - cam.x, q.at[1] - cam.y, q.at[2] - cam.z])[2];
    for (const q of [...galaxies].sort((a, b) => depth(b) - depth(a))) {
      const on = q === g, id = `topic:${q.name}`;
      q.heat += ((hot === id ? 1 : 0) - q.heat) * (still ? 1 : quick);
      q.open += ((on ? inside : 0) - q.open) * (still ? 1 : 1 - Math.exp(-dt * 9));
      if (!still) q.angle += dt * 0.022 * q.shape.spin * (1 + 2.5 * q.heat) * (1 - 0.7 * q.open);
      const c = project(q.at), size = c ? (q.R * f) / c[2] : 1e6;
      if (c && (c[0] + size < 0 || c[0] - size > w || c[1] + size < 0 || c[1] - size > h)) continue;
      if (!c && !on) continue;
      // own spin, then tilt toward the viewer, then roll on the sky
      const ca = Math.cos(q.angle), sa = Math.sin(q.angle), ct = Math.cos(q.shape.tilt - Math.PI / 2), st = Math.sin(q.shape.tilt - Math.PI / 2), cr = Math.cos(q.shape.roll), sr = Math.sin(q.shape.roll);
      const turn = (x: number, y: number, z: number): Vec => { const X = x * ca - z * sa, Z = x * sa + z * ca, Y1 = y * ct - Z * st, Z1 = y * st + Z * ct; return [X * cr - Y1 * sr, X * sr + Y1 * cr, Z1]; };
      const own = [...turn(1, 0, 0), ...turn(0, 1, 0), ...turn(0, 0, 1)];
      gl.uniformMatrix3fv(prog.gal.at.own, false, own); gl.uniform3fv(prog.gal.at.mid, q.at); gl.uniform1f(prog.gal.at.R, q.R);
      gl.uniform1f(prog.gal.at.open, q.open);
      gl.uniform1f(prog.gal.at.gain, on ? mix(1, 0.5, shade) : g ? mix(1, 0.4, inside) : 1 + 0.6 * q.heat);
      bind(prog.gal, q.buf, STRIDE, [['a', 4], ['c', 4], ['k', 2]]); gl.drawArrays(gl.POINTS, 0, q.shape.count);
      if (!c) continue;
      if (!g) {
        // Half its height on screen, whatever way it is turned.
        const tall = size * Math.min(1, Math.hypot(own[1], own[7]) + 0.12) * q.shape.girth;
        spots.push({ id, x: c[0], y: c[1], r: Math.max(size * 0.85, 44) });
        if (D < HOME * 2.2 && Math.abs(Math.log(D / HOME)) < 0.9) tags.push({ id, x: c[0], y: c[1] + tall * 0.9 + 4, rank: hot === id ? -1 : 1 + Math.hypot(c[0] - w / 2, c[1] - h / 2) / w });
      }
      const seen = on ? smooth(inside * 1.4 - 0.4) : q.heat * 0.8;
      for (const k of q.figs) {
        const key = `entry:${k.entry.key}`, quickly = still ? 1 : quick;
        k.lit += ((hot === key || k === s ? 1 : 0) - k.lit) * quickly;
        k.pick += ((k === s ? 1 : 0) - k.pick) * quickly;
        if (seen < 0.02) continue;
        const low = figure(k, q, seen * (on ? mix(1, mix(0.3, 1, k.pick), shade) : 1)), m = project(k.at);
        if (!on || !m || seen < 0.6) continue;
        const free = w - panel.right;
        if (s && (k === s || m[0] > free - 40 || m[1] > h - panel.bottom)) continue;
        spots.push({ id: key, x: m[0], y: m[1], r: ((k.size * f) / m[2]) * 0.62 });
        tags.push({ id: key, x: m[0], y: low + 9, rank: hot === key ? -1 : 1 + Math.hypot(m[0] - w / 2, m[1] - h / 2) / w });
      }
    }
    const star = project(about);
    if (star && !g) {
      const lit = hot === 'about' ? 1.25 : 1, R = 105 * aboutScale * lit * clamp(5.5 / star[2], 0.5, 1.6) * (still ? 1 : 1 + 0.04 * Math.sin(t * 2.1));
      quad(star[0], star[1], R, [1, 0.86, 0.92], clamp(1.5 - Math.abs(Math.log(D / HOME))), 3);
      spots.unshift({ id: 'about', x: star[0], y: star[1], r: 26 });
      if (Math.abs(Math.log(D / HOME)) < 0.9) tags.push({ id: 'about', x: star[0], y: star[1] + 20 * aboutScale + 4, rank: hot === 'about' ? -1 : 0.2 });
    }

    // A soft shadow under the panel, so its text sits on quiet sky.
    const back: number[] = [];
    if (shade > 0.01 && panel.right) {
      const x1 = w - panel.right - 150, x2 = w - panel.right + 40, dark = [0.026, 0.029, 0.046];
      for (const [x, y, u] of [[x1, 0, 0], [x2, 0, 1], [x2, h, 1], [x1, 0, 0], [x2, h, 1], [x1, h, 0], [x2, 0, 1], [w, 0, 1], [w, h, 1], [x2, 0, 1], [w, h, 1], [x2, h, 1]]) back.push(x, y, u, 0, ...dark, 0.8 * shade, 4);
    }
    const all = new Float32Array(ink.length + back.length); all.set(ink); all.set(back, ink.length);
    gl.useProgram(prog.ink.p); gl.uniform2f(prog.ink.at.res, w, h); gl.uniform1f(prog.ink.at.dpr, dpr);
    gl.bindBuffer(gl.ARRAY_BUFFER, inkBuf); gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
    bind(prog.ink, inkBuf, 9, [['a', 4], ['c', 4], ['s', 1]]); gl.drawArrays(gl.TRIANGLES, 0, all.length / 9);

    moveTags(tags, hot, w, h);
    past = { rot, cam: { ...cam }, d: D };
  };
  const redraw = () => { if (still && begun) { snap(); render(0, 1); } };

  /* ---- hands */
  const fingers = new Map<number, [number, number]>();
  let drag = false, went = 0, last = 0, left = false;
  const over = (x: number, y: number) => {
    let best = '', d = 1;
    for (const s of spots) { const e = Math.hypot(s.x - x, s.y - y) / s.r; if (e < d) { d = e; best = s.id; } }
    return best;
  };
  const choose = (id: string) => {
    if (id === 'about') opt.onAbout();
    else if (id.startsWith('topic:')) { const g = galaxies.find((q) => `topic:${q.name}` === id); if (g) opt.onTopic(g.name); }
    else if (id) opt.onEntry(id.slice(6));
  };
  const scale = (by: number) => {
    if (left) return;
    zoom *= by;
    if (place.topic && zoom > 1.9) { left = true; opt.onBack(); return; }
    if (!place.topic && zoom < 0.5 && hot.startsWith('topic:')) { choose(hot); return; }
    zoom = clamp(zoom, place.entry ? 0.6 : 0.45, place.topic ? 2 : 1.5);
    redraw();
  };
  const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = true; went = fingers.size > 1 ? 99 : 0; vy = vp = 0; last = e.timeStamp; opt.onTouch(); };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { px = e.clientX / w - 0.5; py = e.clientY / h - 0.5; }
    const was = fingers.get(e.pointerId);
    if (!was) { hot = over(e.clientX, e.clientY); cv.style.cursor = hot ? 'pointer' : 'grab'; redraw(); return; }
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (other) { scale(Math.hypot(was[0] - other[0], was[1] - other[1]) / (Math.hypot(e.clientX - other[0], e.clientY - other[1]) || 1)); return; }
    const dx = e.clientX - was[0], dy = e.clientY - was[1], sec = Math.max(0.004, (e.timeStamp - last) / 1000);
    last = e.timeStamp; went += Math.hypot(dx, dy);
    if (went > 5) { hot = ''; cv.style.cursor = 'grabbing'; }
    const turn = 2.2 / Math.max(700, w), a = -dx * turn, b = dy * turn;
    goal.yaw += a; goal.pitch += b;
    vy = mix(vy, clamp(a / sec, -2.5, 2.5), 0.4); vp = mix(vp, clamp(b / sec, -2, 2), 0.4);
    redraw();
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    drag = fingers.size > 0;
    if (drag) return;
    if (e.timeStamp - last > 80) vy = vp = 0;
    cv.style.cursor = 'grab';
    if (went <= 5 && e.type === 'pointerup') { const id = over(e.clientX, e.clientY); if (id) choose(id); else if (place.entry) opt.onBack(); }
  };
  const leave = () => { if (!drag) hot = ''; redraw(); };
  const wheel = (e: WheelEvent) => { e.preventDefault(); opt.onTouch(); scale(Math.exp(clamp(e.deltaY, -120, 120) * 0.0014)); };
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', leave); cv.addEventListener('wheel', wheel, { passive: false });

  // On a slow graphics chip, draw fewer pixels rather than fewer frames.
  let fine = 1, slow = 0, frames = 0;
  const fit = () => { dpr = Math.min(window.devicePixelRatio || 1, 2) * fine; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); };
  const pace = (gap: number) => {
    if (gap > 0.5 || !w) return;
    slow += gap;
    if (++frames < 40) return;
    if (slow / frames > 0.027 && dpr > 0.8) { fine *= 0.75; fit(); }
    slow = frames = 0;
  };

  let raf = 0, prev = 0;
  const frame = (ms: number) => { const t = ms / 1000; pace(t - prev); render(t, clamp(t - prev, 0, 0.12)); prev = t; raf = requestAnimationFrame(frame); };
  const wake = () => { cancelAnimationFrame(raf); if (!still && !document.hidden) raf = requestAnimationFrame(frame); };
  const ro = new ResizeObserver(() => {
    w = cv.clientWidth; h = cv.clientHeight;
    if (!w || !h) return;
    fit(); layout(); sight(); past = null;
    if (!begun) { begun = true; snap(); if (!still) { cam.d += place.topic ? 0.8 : 0.45; cam.yaw = 0.22; } } // arrive with a gentle push in
    else if (still) snap();
    render(prev, still ? 1 : 0);
  });
  ro.observe(cv);
  document.addEventListener('visibilitychange', wake); wake();

  return {
    go: (to) => { left = false; travel(to); },
    hover: (id) => { hot = id; redraw(); },
    destroy: () => {
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', wake);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up); cv.removeEventListener('pointerleave', leave); cv.removeEventListener('wheel', wheel);
      for (const g of galaxies) gl.deleteBuffer(g.buf);
      for (const b of [farBuf, nearBuf, inkBuf]) gl.deleteBuffer(b);
      for (const p of Object.values(prog)) gl.deleteProgram(p.p);
    },
  };
};

export default create;

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Course } from '../data/courses';
import { ageColor, groupCourses } from '../lib/entries';
import { useCalm } from '../lib/motion';
import { CloseX, Degree } from './common';
import { clamp, mix, random, smooth, sprite } from './worlds/world';

/**
 * The Education arm: its stars rearrange into a Hertzsprung-Russell diagram of every course.
 * Across is time, as colour: this semester hot and blue, the first one cool and red. Courses
 * lie on the main sequence; humanities are the giants above it, grad courses the supergiants.
 *
 * `plan` places everything. The courses are ordinary elements that CSS lights and animates, over
 * one canvas on the graphics card: the glow, and the small stars. (Blurred shadows, see-through
 * layers and many fades at once are slow in Firefox, so there are none.) On a window
 * too small for the diagram, the same stars run down the page instead and it scrolls.
 */
type Kind = 'main' | 'giant' | 'super';
interface Star { course: Course; term: number; kind: Kind; age: number; x: number; y: number; r: number; wide: number }
/** Where the heading goes: lower left with its line of explanation, there without it, or upper right. */
type Heading = 'full' | 'short' | 'corner';
interface Plan { stars: Star[]; terms: { name: string; color: string; age: number; x: number; y: number; wide: number }[]; w: number; h: number; flat: boolean; line: [number, number, number][]; x: number; heading: Heading; /** Size of the text and stars. */ z: number; keys: { text: string; x: number; y: number }[] }

const RADIUS = { main: 8.5, giant: 15, super: 24 };
const kindOf = (c: Course): Kind => (c.graduate ? 'super' : c.humanities ? 'giant' : 'main');

/** How many lines a course takes in `wide` px, by measuring its words. `size` is that of site.css. */
const pen = document.createElement('canvas').getContext('2d');
const linesOf = (c: Course, wide: number, size: number) => {
  if (!pen) return Math.ceil(((c.code.length + c.name.length + 2) * size * 0.55) / wide);
  pen.font = `${kindOf(c) === 'main' ? 400 : 500} ${size}px "Schibsted Grotesk", sans-serif`;
  const space = pen.measureText(' ').width;
  let lines = 1, x = pen.measureText(c.code).width + 4;
  for (const word of c.name.split(/\s+/)) {
    word.split(/(?<=-)/).forEach((part, i) => {
      const long = pen.measureText(part).width + 0.5, gap = i ? 0 : space;
      if (x + gap + long > wide) { lines++; x = long; } else x += gap + long;
    });
  }
  return lines;
};

const plan = (courses: Course[], w: number, h: number): Plan => {
  const groups = groupCourses(courses).filter((g) => g.color);
  const n = groups.length, side = w > 900 ? Math.min(64, w * 0.05) : 20, across = w - 2 * side;
  const sorted = groups.map((g) => ({ g, by: (k: Kind) => g.courses.filter((c) => kindOf(c) === k) }));
  const big = w > 1700 ? 1.14 : 1; // the text is larger there (site.css)

  /** The diagram, with text and stars at size `z`; null if something would touch. */
  const diagram = (z: number, heading: Heading): Plan | null => {
    // A summer is a short term with a class or two: it gets a narrower column.
    const share = groups.map((g) => (/^summer/i.test(g.name) && g.courses.length < 3 ? 0.7 : 1)), all = share.reduce((a, b) => a + b, 0);
    const step = share.map((k) => (k / all) * across), left = share.map((_, i) => side + step.slice(0, i).reduce((a, b) => a + b, 0));
    if (Math.max(...step) < 150) return null;
    const terms: Plan['terms'] = [], stars: Star[] = [], keys: Plan['keys'] = [], boxes: number[][] = [];
    const R = { main: RADIUS.main * z, giant: RADIUS.giant * z, super: RADIUS.super * z }, slant = 15 * z, top = 104, foot = h - 122;
    /** Width for a name. On the band, each star sits a little further right than the one above. */
    const room = (k: Kind, j: number, i: number) => step[i] - R[k] - 34 - (k === 'main' ? j * slant + 4 : k === 'giant' ? 12 : 0);
    const tall = (c: Course, k: Kind, j: number, i: number) => Math.max(2 * R[k] + 10, linesOf(c, room(k, j, i), (k === 'main' ? (big > 1 ? 16.5 : 14.5) : big > 1 ? 18 : 16) * z) * 18 * big * z + 13 * z);
    const put = (course: Course, term: number, kind: Kind, j: number, x: number, y: number, r: number) => {
      const t = tall(course, kind, j, term), wide = room(kind, j, term);
      stars.push({ course, term, kind, age: groups[term].age ?? 0, x, y: y + t / 2, r, wide }); boxes.push([x - r, x + r + 9 + wide, y, y + t]);
      return y + t;
    };
    const heights = sorted.map(({ by }, i) => (['main', 'giant', 'super'] as const).map((k) => by(k).reduce((s, c, j) => s + tall(c, k, j, i), 0)));
    // The band runs from the top left to the bottom right; a tall column shifts just enough to fit.
    const from = top + heights[0][1] + heights[0][2] + 20 * z, to = foot - heights[n - 1][0] - 4;
    const starts = heights.map(([main, giants, supers], i) => Math.max(top + giants + supers + 6, Math.min(foot - main - 4, mix(from, to, n > 1 ? (left[i] - side) / (left[n - 1] - side) : 0))));
    sorted.forEach(({ g, by }, i) => {
      const x0 = left[i], age = g.age ?? 0;
      terms.push({ name: g.name, color: g.color ?? '', age, x: x0, y: h - 104, wide: step[i] });
      let y = starts[i];
      by('main').forEach((c, j) => { y = put(c, i, 'main', j, x0 + 12 + j * slant, y, R.main * mix(1.35, 0.8, age)); });
      // Giants float higher above the band the cooler they are, as the giant branch does.
      y = top + heights[i][2] + (starts[i] - top - heights[i][2] - heights[i][1]) * (i ? 0.5 : 0.3);
      by('giant').forEach((c, j) => { y = put(c, i, 'giant', j, x0 + 24 + (j % 2) * 12, y, R.giant); });
      y = top;
      by('super').forEach((c, j) => { y = put(c, i, 'super', j, x0 + 30, y, R.super); });
    });
    // The heading's own place, as in site.css.
    const head = heading === 'corner' ? [w - side - 340, w - side - 60, 100, 206] : [side, side + Math.min(330, w * 0.24) + 8, h - 138 - (heading === 'full' ? 168 : 104), h];
    const hits = (a: number[], b: number[]) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
    if (boxes.some((b) => b[3] > foot + 2 || hits(b, head))) return null;

    const free = (k: Kind) => sorted.findIndex(({ by }, i) => i > 0 && !by(k).length && (k === 'super' || i > n / 2));
    for (const [k, text, y] of [['super', 'Supergiants: grad courses', () => top + 14], ['giant', 'Giants: humanities', (i: number) => mix(top, starts[i], 0.55)]] as const) {
      const i = free(k), at = i > 0 ? [left[i] + 8, left[i] + 198, y(i), y(i) + 22] : null;
      if (at && stars.some((x) => x.kind === k) && !hits(at, head) && !boxes.some((b) => hits(at, b))) keys.push({ text, x: at[0], y: at[2] });
    }
    const main = stars.filter((x) => x.kind === 'main');
    const mid = sorted.map((_, i) => { const m = main.filter((x) => x.term === i); return m.length ? [m.reduce((a, x) => a + x.x, 0) / m.length + step[i] * 0.22, m.reduce((a, x) => a + x.y, 0) / m.length, groups[i].age ?? 0] as [number, number, number] : null; }).filter((x) => x !== null);
    const a = mid[0], b = mid[mid.length - 1];
    const line = a && b ? [[-60, a[1] - 90, -0.1] as [number, number, number], ...mid, [w + 40, b[1] + 110, 1.1] as [number, number, number]] : [];
    return { stars, terms, w, h, flat: false, line, x: side, heading, z, keys };
  };
  if (n) for (const [z, heading] of [[1, 'full'], [1, 'short'], [1, 'corner'], [0.93, 'short'], [0.93, 'corner'], [0.87, 'corner']] as const) {
    const fits = diagram(z, heading);
    if (fits) return fits;
  }

  const terms: Plan['terms'] = [], stars: Star[] = [], keys: Plan['keys'] = [];
  const put = (course: Course, term: number, kind: Kind, x: number, y: number, r: number, wide: number) => stars.push({ course, term, kind, age: groups[term].age ?? 0, x, y, r, wide });
  // Down the page: each semester in turn, its giants first.
  const wide = Math.min(w, 620), x0 = (w - wide) / 2 + side, line: Plan['line'] = [];
  let y = 236;
  sorted.forEach(({ g, by }, i) => {
    const age = g.age ?? 0, sway = (k: number) => x0 + 26 + 16 * Math.sin(k / 105);
    terms.push({ name: g.name, color: g.color ?? '', age, x: x0, y, wide: wide - 2 * side });
    y += 44;
    for (const k of ['super', 'giant', 'main'] as const) for (const c of by(k)) {
      const r = k === 'main' ? RADIUS.main * mix(1.25, 0.85, age) : RADIUS[k] * 0.92, x = sway(y), hold2 = wide - side - 104, // clear of the close button
        t = Math.max(2 * r + 20, linesOf(c, hold2 - 32, k === 'main' ? 16 : 17) * 20 + 18);
      put(c, i, k, x, y + t / 2, r, hold2 - (x - x0 - 26)); y += t;
    }
    y += 26;
  });
  for (let k = 0; k <= 12; k++) line.push([x0 + 26 + 16 * Math.sin(mix(200, y, k / 12) / 105), mix(200, y, k / 12), k / 12]);
  return { stars, terms, w, h: Math.max(h, y + 40), flat: true, line, x: x0, heading: 'short', z: 1, keys };
};

const paler = (rgb: string, k: number) => rgb.split(',').map((v) => Math.round(mix(Number(v), 255, k))).join(',');

/** The band as a curve: a point and its age, `k` of the way along, evenly spaced. */
const curve = (p: Plan) => {
  const lens = p.line.slice(1).map((b, i) => Math.hypot(b[0] - p.line[i][0], b[1] - p.line[i][1])), total = lens.reduce((a, b) => a + b, 0) || 1;
  return (k: number): [number, number, number] => {
    let d = clamp(k) * total, i = 0;
    while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
    const t = clamp(d / (lens[i] || 1)), a = p.line[i], b = p.line[i + 1];
    return [mix(a[0], b[0], t), mix(a[1], b[1], p.flat ? t : mix(t, smooth(t), 0.5)), mix(a[2], b[2], t)];
  };
};
const hues = Array.from({ length: 24 }, (_, i) => ageColor(i / 23)), hue = (k: number) => hues[Math.round(clamp(k) * 23)];
const bellOf = (r: () => number) => () => (r() + r() + r() + r() - 2) * 0.86;

/** The glow of the diagram: the band, and a veil round the giants, darker behind the names. Painted once, small. */
const glow = (p: Plan) => {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(p.w / 4); cv.height = Math.ceil(p.h / 4);
  const b = cv.getContext('2d'), r = random(1911), bell = bellOf(r);
  if (!b || p.line.length < 2) return cv;
  const even = curve(p), halos = new Map<string, HTMLCanvasElement>();
  const halo = (rgb: string) => { let h = halos.get(rgb); if (!h) halos.set(rgb, (h = sprite(rgb))); return h; };
  b.setTransform(0.25, 0, 0, 0.25, 0, 0); b.globalCompositeOperation = 'lighter';
  const thick = p.flat ? 40 : 84;
  b.globalAlpha = p.flat ? 0.02 : 0.016;
  for (let i = 0; i < 480; i++) {
    const [x, y, k] = even(r()), R = thick * (0.8 + 1.7 * r());
    b.drawImage(halo(hue(k)), x + bell() * thick - R, y + bell() * thick * 0.8 - R, 2 * R, 2 * R);
  }
  b.globalAlpha = 0.03;
  for (const s of p.stars) if (s.kind !== 'main') for (let i = 0; i < 9; i++) {
    const R = s.r * (3 + 5 * r());
    b.drawImage(halo(hue(s.age)), s.x + bell() * R * 0.7 - R, s.y + bell() * R * 0.5 - R, 2 * R, 2 * R);
  }
  b.globalCompositeOperation = 'source-over'; b.globalAlpha = 0.34;
  const dark = halo('8,9,13');
  for (const s of p.stars) {
    const lines = linesOf(s.course, s.wide, 15 * p.z), W = Math.min(s.wide, (s.course.code.length + s.course.name.length + 2) * 7.9) + 70, H = lines * 20 + 44, x = s.x + s.r - 20;
    b.drawImage(dark, x, s.y - H / 2, W, H); b.drawImage(dark, x, s.y - H / 2, W * 0.7, H); b.drawImage(dark, x + W * 0.3, s.y - H / 2, W * 0.7, H);
  }
  return cv;
};

const FLY = `
attribute vec4 way; attribute vec4 c; attribute vec4 k; // from and to; colour; size, wait, spin, phase (below 0: the glow of a course)
uniform vec3 win; uniform vec2 mid; uniform float age, t; varying vec4 v; varying float wide;
void main() {
  wide = step(k.w, -.001);
  float g = 1. - pow(1. - clamp((age - k.y) / 1.4, 0., 1.), 3.), a = (1. - g) * k.z;
  vec2 d = mix(way.xy, way.zw, g) - mid; d = mid + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
  gl_Position = vec4(d.x / win.x * 2. - 1., 1. - d.y / win.y * 2., 0., 1.);
  gl_PointSize = max(1.6, 2. * k.x * win.z + 1.);
  if (wide > .5) v = vec4(c.rgb, c.a * smoothstep(k.y, k.y + .8, age) * (.7 + .3 * sin(t * (1. - k.w) + k.w * 40.)));
  else v = vec4(c.rgb, c.a * min(1., age * 2.5) * (.86 + .14 * sin(t * (.5 + k.w) + k.w * 40.)));
}`;
const SPECK = `
precision mediump float; varying vec4 v; varying float wide;
void main() { float d = min(1., length(gl_PointCoord - .5) * 2.), a = (wide > .5 ? (1. - d) * (1. - d) : smoothstep(1., .45, d)) * v.a; gl_FragColor = vec4(v.rgb * a, a); }`;
const SHEET = 'attribute vec2 p; varying vec2 u; void main() { u = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }';
const HAZE = 'precision mediump float; varying vec2 u; uniform sampler2D s; uniform float show; void main() { gl_FragColor = texture2D(s, u) * show; }';
const WIDE = 12;

/**
 * Small stars, on the graphics card: they fly in from the arm and settle, most along the band,
 * some up the giant branch, a few hot faint ones below it (white dwarfs).
 */
const fly = (cv: HTMLCanvasElement) => {
  const gl = cv.getContext('webgl', { antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return null; // the glow and the courses are still there
  let prog: WebGLProgram | null = null, sheet: WebGLProgram | null = null, buf: WebGLBuffer | null = null, quad: WebGLBuffer | null = null, tex: WebGLTexture | null = null, n = 0, p: Plan | null = null, raf = 0, began = -1, dead = false, settled = false, still = false;
  const build = () => {
    const make = (vs: string, fs: string) => {
      const to = gl.createProgram();
      if (!to) return null;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const sh = gl.createShader(type);
        if (sh) { gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(to, sh); gl.deleteShader(sh); }
      }
      // The same three slots for both, so that neither leaves the other's switched on.
      ['way', 'c', 'k'].forEach((name, i) => gl.bindAttribLocation(to, i, name)); gl.linkProgram(to);
      return to;
    };
    prog = make(FLY, SPECK); sheet = make(SHEET, HAZE); buf = gl.createBuffer(); quad = gl.createBuffer(); tex = gl.createTexture();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [name, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  };
  const paint = (ms: number) => {
    if (!prog || !sheet || !p || gl.isContextLost()) return;
    const t = ms / 1000;
    if (began < 0) began = t;
    const age = settled ? 99 : t - began, u = (name: string) => (prog ? gl.getUniformLocation(prog, name) : null);
    if (age > 2.3) settled = true;
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.useProgram(sheet); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const at = gl.getAttribLocation(sheet, 'p');
    for (let i = 0; i < 3; i++) if (i !== at) gl.disableVertexAttribArray(i);
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(gl.getUniformLocation(sheet, 'show'), smooth(age / 1.4)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, WIDE * 4, i * 16); }
    gl.uniform3f(u('win'), p.w, p.h, cv.width / p.w); gl.uniform2f(u('mid'), p.w / 2, Math.min(p.h, 800) / 2);
    gl.uniform1f(u('age'), age); gl.uniform1f(u('t'), still ? 0 : t % 600);
    gl.drawArrays(gl.POINTS, 0, n);
  };
  let last = 0;
  const frame = (ms: number) => {
    // Once settled they only twinkle: a third of the frames will do, and none on a page that scrolls.
    if (!settled || ms - last > 45) { paint(ms); last = ms; }
    raf = settled && p?.flat ? 0 : requestAnimationFrame(frame);
  };
  const run = () => { cancelAnimationFrame(raf); raf = 0; if (dead || !p) return; if (still || document.hidden) { settled = true; paint(performance.now()); } else raf = requestAnimationFrame(frame); };
  const show = (next: Plan, calm: boolean) => {
    p = next; still = calm;
    if (still) settled = true;
    const r = random(911), bell = bellOf(r), even = curve(p), giants = p.stars.filter((s) => s.kind !== 'main'), data: number[] = [];
    n = p.line.length > 1 ? (p.flat ? 1500 : 3400) : 0;
    for (let i = 0; i < n; i++) {
      const pick = r(); let x = 0, y = 0, k = 0;
      if (pick < 0.74 || !giants.length || p.flat) { const [ax, ay, ak] = even(r()), s = p.flat ? 44 : 58 + 22 * clamp(ak); x = ax + bell() * s; y = ay + bell() * s; k = ak + bell() * 0.05; }
      else if (pick < 0.93) { const g = giants[Math.floor(r() * giants.length)], s = 40 + 90 * r(); x = g.x + bell() * s * 1.5; y = g.y + bell() * s; k = g.age + bell() * 0.08; }
      else { const t = r(); x = p.w * (0.03 + 0.42 * t); y = p.h * (0.7 + 0.13 * t) + bell() * 26; k = t * 0.3; }
      const turn = r() * 6.283, far = (0.15 + 0.75 * r()) * Math.max(p.w, Math.min(p.h, 900)), rgb = paler(hue(k), 0.25 * r()).split(',').map((v) => Number(v) / 255);
      data.push(p.w / 2 + far * Math.cos(turn), Math.min(p.h, 800) / 2 + far * 0.55 * Math.sin(turn), x, y, ...rgb, 0.25 + 0.65 * r(), 0.45 + 1.25 * r() ** 5, 0.7 * r(), 1.1 + r(), r());
    }
    p.stars.forEach((s, i) => data.push(s.x, s.y, s.x, s.y, ...hue(s.age).split(',').map((v) => Number(v) / 255), 0.62, s.r * (s.kind === 'main' ? 4.4 : 3.2), 0.7 + s.term * 0.12, 0, -0.1 - ((i * 7) % 11) / 12));
    n = data.length / WIDE;
    // Sharp enough, without ever filling more than about four million pixels.
    const q = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4e6 / (p.w * p.h)));
    cv.width = Math.round(p.w * q); cv.height = Math.round(p.h * q);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glow(p));
    if (settled) paint(performance.now()); // never an empty frame while resizing
    run();
  };
  const lost = (e: Event) => { e.preventDefault(); prog = null; };
  const found = () => { if (dead) return; build(); if (p) show(p, still); };
  build();
  cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', found); document.addEventListener('visibilitychange', run);
  return {
    show,
    stop: () => {
      dead = true; cancelAnimationFrame(raf);
      cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', found); document.removeEventListener('visibilitychange', run);
      gl.deleteProgram(prog); gl.deleteProgram(sheet); gl.deleteBuffer(buf); gl.deleteBuffer(quad); gl.deleteTexture(tex); prog = null;
    },
  };
};

/** The lines of one semester's constellation, stopping short of its stars. */
const joins = (stars: Star[]) => {
  const own = [...stars].sort((a, b) => a.y - b.y);
  return own.slice(1).map((s, j) => {
    const a = own[j], dx = s.x - a.x, dy = s.y - a.y, len = Math.hypot(dx, dy) || 1, u = (a.r + 5) / len, v = 1 - (s.r + 5) / len;
    return v > u ? `M${(a.x + dx * u).toFixed(1)} ${(a.y + dy * u).toFixed(1)}L${(a.x + dx * v).toFixed(1)} ${(a.y + dy * v).toFixed(1)}` : '';
  }).join('');
};

/** `leaving`: fading out, just before it goes. */
const StarChart = ({ courses, leaving, onClose }: { courses: Course[]; leaving: boolean; onClose: () => void }) => {
  const box = useRef<HTMLElement>(null), dust = useRef<HTMLCanvasElement>(null);
  const sky = useRef<ReturnType<typeof fly>>(null), off = useRef(0);
  const [size, setSize] = useState<[number, number] | null>(null), [font, setFont] = useState(false), [on, setOn] = useState(-1);
  const calm = useCalm();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    let wait = 0;
    const fit = () => setSize((was) => (was && was[0] === el.clientWidth && was[1] === el.clientHeight ? was : [el.clientWidth, el.clientHeight]));
    fit();
    // While a window is being dragged to a new size, lay it out again only when it pauses.
    const ro = new ResizeObserver(() => { clearTimeout(wait); wait = window.setTimeout(fit, 90); });
    ro.observe(el);
    return () => { clearTimeout(wait); ro.disconnect(); };
  }, []);
  // The database hands over a new list even when nothing in it changed: only real changes count.
  // Names are measured, so lay them out again once their font is there.
  useEffect(() => { let here = true; void document.fonts?.ready.then(() => { if (here) setFont(true); }); return () => { here = false; }; }, []);
  const key = JSON.stringify(courses);
  const p = useMemo(() => (size && size[0] && size[1] ? plan(JSON.parse(key) as Course[], ...size) : null), [key, size, font]); // eslint-disable-line react-hooks/exhaustive-deps -- font: see above
  const ready = !!p;
  useLayoutEffect(() => {
    if (!ready || !dust.current) return;
    const f = fly(dust.current);
    sky.current = f;
    return () => { f?.stop(); sky.current = null; };
  }, [ready]);
  useLayoutEffect(() => { if (p) sky.current?.show(p, calm); }, [p, calm]);
  useEffect(() => () => clearTimeout(off.current), []);
  // Between two names of one semester there is a gap: hold the light a moment instead of flickering.
  const light = (i: number) => { clearTimeout(off.current); if (i >= 0) setOn(i); else off.current = window.setTimeout(() => setOn(-1), 140); };

  const rest = groupCourses(courses).filter((g) => !g.color);
  return (
    <article ref={box} className={`star-chart${p?.flat ? ' flat' : ''}${leaving ? ' bye' : ''}`} aria-label="Education" {...(leaving ? { inert: '' } : {})}
      onClick={(e) => { if (!(e.target as HTMLElement).closest('li,button,h3,header') && !window.getSelection()?.toString()) onClose(); }}>
      <div className="sky-x"><CloseX onClick={onClose} /></div>
      {p && (
        <div className="chart" style={{ height: p.h, '--z': p.z } as CSSProperties}>
          <canvas ref={dust} aria-hidden="true" />
          <header className={`chart-title ${p.heading}`} style={p.heading === 'corner' ? {} : { left: p.x }}>
            <h2>Education</h2>
            <Degree />
            {p.heading === 'full' && <p>A star chart of my classes. New ones burn hot and blue, old ones cool to red. Humanities are the giants, grad courses the supergiants.</p>}
          </header>
          {!p.flat && <div className="chart-scale" aria-hidden="true" style={{ top: p.h - 112, left: p.terms[0]?.x, right: p.terms[0]?.x, background: `linear-gradient(90deg,${p.terms.map((t) => `rgb(${t.color})`).join(',')})` }} />}
          {p.keys.map((k) => <p key={k.text} className="chart-key" aria-hidden="true" style={{ left: k.x, top: k.y }}>{k.text}</p>)}
          {p.terms.map((t, i) => {
            const own = p.stars.filter((s) => s.term === i);
            return (
              <section key={t.name} className={on === i ? 'on' : ''} style={{ '--star': t.color, '--pale': paler(t.color, 0.42), '--white': paler(t.color, 0.9), animationDelay: `${0.65 + i * 0.2}s` } as CSSProperties} onPointerEnter={() => light(i)} onPointerLeave={() => light(-1)}>
                <svg aria-hidden="true" width={p.w} height={p.h}><path d={joins(own)} /></svg>
                {own.map((s, j) => <i key={`${j}:${s.course.code}`} className={`sun ${s.kind}`} aria-hidden="true" style={{ left: s.x, top: s.y, '--r': `${s.r.toFixed(1)}px`, '--beat': `${(3 + ((i * 7 + j * 5) % 9) * 0.35).toFixed(2)}s` } as CSSProperties}><b /></i>)}
                <h3 style={{ left: t.x, top: t.y, width: t.wide }}>{t.name}</h3>
                <ul>
                  {own.map((s, j) => (
                    <li key={`${j}:${s.course.code}`} className={s.kind} style={{ left: s.x - s.r, top: s.y, paddingLeft: 2 * s.r + 9, width: s.wide }}>
                      <span>{s.course.code}</span> {s.course.name}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {rest.length > 0 && <p className="chart-rest" style={{ left: p.x }}>Also: {rest.flatMap((g) => g.courses).map((c) => `${c.code} ${c.name}`).join(', ')}</p>}
        </div>
      )}
    </article>
  );
};

export default StarChart;

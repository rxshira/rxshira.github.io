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
 * Names are ordinary text, placed by `plan`; the light is one canvas behind them. On a window
 * too small for the diagram, the same stars run down the page instead and it scrolls.
 */
type Kind = 'main' | 'giant' | 'super';
interface Star { course: Course; term: number; kind: Kind; age: number; x: number; y: number; r: number; wide: number }
interface Plan { stars: Star[]; terms: { name: string; color: string; age: number; x: number; y: number; wide: number }[]; w: number; h: number; flat: boolean; line: [number, number, number][]; note: { x: number; y: number }; keys: { text: string; x: number; y: number }[] }

const RADIUS = { main: 8.5, giant: 15, super: 24 };
const kindOf = (c: Course): Kind => (c.graduate ? 'super' : c.humanities ? 'giant' : 'main');
const linesOf = (c: Course, wide: number) => Math.ceil(((c.code.length + c.name.length + 2) * 7.9) / Math.max(90, wide));

const plan = (courses: Course[], w: number, h: number): Plan => {
  const groups = groupCourses(courses).filter((g) => g.color);
  const n = groups.length, side = w > 900 ? Math.min(64, w * 0.05) : 20, step = (w - 2 * side) / n;
  const terms: Plan['terms'] = [], stars: Star[] = [], keys: Plan['keys'] = [];
  const sorted = groups.map((g) => ({ g, by: (k: Kind) => g.courses.filter((c) => kindOf(c) === k) }));
  const big = w > 1700 ? 1.14 : 1; // the text is larger there (site.css)
  const tall = (c: Course, wide: number, r: number) => Math.max(2 * r + 12, linesOf(c, wide / big) * 18 * big + 13);
  const put = (course: Course, term: number, kind: Kind, x: number, y: number, r: number, wide: number) => stars.push({ course, term, kind, age: groups[term].age ?? 0, x, y, r, wide });

  // The diagram, if every semester's column fits.
  const top = 104, foot = h - 122, hold = (r: number) => step - r - 40;
  /** Width for a name: each star on the band sits a little further right than the one above. */
  const room1 = (k: Kind, j: number) => hold(RADIUS[k]) - (k === 'main' ? j * 15 + 4 : k === 'giant' ? 12 : 0);
  const heights = sorted.map(({ by }) => (['main', 'giant', 'super'] as const).map((k) => by(k).reduce((s, c, j) => s + tall(c, room1(k, j), RADIUS[k]), 0)));
  const starts = heights.map((_, i) => mix(top + heights[0][1] + heights[0][2] + 26, foot - heights[n - 1][0] - 4, n > 1 ? i / (n - 1) : 0));
  const flat = step < 205 || heights.some((v, i) => starts[i] + v[0] > foot + 2 || starts[i] - v[1] - v[2] < top - 4) || starts[0] + heights[0][0] + 190 > foot + 30;
  if (!flat) {
    sorted.forEach(({ g, by }, i) => {
      const x0 = side + i * step, age = g.age ?? 0;
      terms.push({ name: g.name, color: g.color ?? '', age, x: x0, y: h - 104, wide: step });
      let y = starts[i];
      by('main').forEach((c, j) => { const r = RADIUS.main * mix(1.35, 0.8, age), t = tall(c, room1('main', j), RADIUS.main); put(c, i, 'main', x0 + 12 + j * 15, y + t / 2, r, room1('main', j)); y += t; });
      // Giants float higher above the band the cooler they are, as the giant branch does.
      const room = starts[i] - top - heights[i][2] - heights[i][1];
      y = top + heights[i][2] + room * (i ? 0.5 : 0.3);
      by('giant').forEach((c, j) => { const t = tall(c, room1('giant', j), RADIUS.giant); put(c, i, 'giant', x0 + 24 + (j % 2) * 12, y + t / 2, RADIUS.giant, room1('giant', j)); y += t; });
      y = top;
      by('super').forEach((c) => { const t = tall(c, hold(RADIUS.super), RADIUS.super); put(c, i, 'super', x0 + 30, y + t / 2, RADIUS.super, hold(RADIUS.super)); y += t; });
    });
    const free = (k: Kind) => sorted.findIndex(({ by }, i) => i > 0 && !by(k).length && (k === 'super' || i > n / 2));
    const s = free('super'), g = free('giant');
    if (s > 0 && stars.some((x) => x.kind === 'super')) keys.push({ text: 'Supergiants: grad courses', x: side + s * step + 8, y: top + 14 });
    if (g > 0 && stars.some((x) => x.kind === 'giant')) keys.push({ text: 'Giants: humanities', x: side + g * step + 8, y: mix(top, starts[g], 0.55) });
    const main = stars.filter((x) => x.kind === 'main');
    const mid = sorted.map((_, i) => { const m = main.filter((x) => x.term === i); return m.length ? [m.reduce((a, x) => a + x.x, 0) / m.length + step * 0.22, m.reduce((a, x) => a + x.y, 0) / m.length, groups[i].age ?? 0] as [number, number, number] : null; }).filter((x) => x !== null);
    const a = mid[0], z = mid[mid.length - 1];
    const line = a && z ? [[-60, a[1] - 90, -0.1] as [number, number, number], ...mid, [w + 40, z[1] + 110, 1.1] as [number, number, number]] : [];
    return { stars, terms, w, h, flat: false, line, note: { x: side, y: 0 }, keys };
  }

  // Down the page: each semester in turn, its giants first.
  const wide = Math.min(w, 620), x0 = (w - wide) / 2 + side, line: Plan['line'] = [];
  let y = 236;
  sorted.forEach(({ g, by }, i) => {
    const age = g.age ?? 0, sway = (k: number) => x0 + 26 + 16 * Math.sin(k / 105);
    terms.push({ name: g.name, color: g.color ?? '', age, x: x0, y, wide: wide - 2 * side });
    y += 44;
    for (const k of ['super', 'giant', 'main'] as const) for (const c of by(k)) {
      const r = k === 'main' ? RADIUS.main * mix(1.25, 0.85, age) : RADIUS[k] * 0.92, x = sway(y), hold2 = wide - side - 76, t = Math.max(2 * r + 20, linesOf(c, hold2) * 20 + 18);
      put(c, i, k, x, y + t / 2, r, hold2 - (x - x0 - 26)); y += t;
    }
    y += 26;
  });
  for (let k = 0; k <= 12; k++) line.push([x0 + 26 + 16 * Math.sin(mix(200, y, k / 12) / 105), mix(200, y, k / 12), k / 12]);
  return { stars, terms, w, h: Math.max(h, y + 40), flat: true, line, note: { x: x0, y: 0 }, keys };
};

const rgba = (rgb: string, a: number) => `rgba(${rgb},${a})`;
const paler = (rgb: string, k: number) => rgb.split(',').map((v) => Math.round(mix(Number(v), 255, k))).join(',');

/** Draws the plan. Thousands of small stars fly in from the arm and settle; then only the courses' own stars move. */
const light = (cv: HTMLCanvasElement, p: Plan, still: boolean, hot: () => number, fresh: boolean) => {
  const c = cv.getContext('2d');
  if (!c) return () => {};
  const q = Math.min(window.devicePixelRatio || 1, p.flat ? 1.5 : 2), r = random(1911);
  cv.width = Math.round(p.w * q); cv.height = Math.round(p.h * q);
  const bell = () => (r() + r() + r() + r() - 2) * 0.86;
  const along = (k: number): [number, number, number] => {
    const at = clamp(k) * (p.line.length - 1), i = Math.min(p.line.length - 2, Math.floor(at)), t = smooth(at - i), a = p.line[i], b = p.line[i + 1];
    return [mix(a[0], b[0], at - i), mix(a[1], b[1], p.flat ? at - i : mix(at - i, t, 0.5)), mix(a[2], b[2], at - i)];
  };
  // Evenly along the band, however its points are spaced.
  const lens = p.line.slice(1).map((b, i) => Math.hypot(b[0] - p.line[i][0], b[1] - p.line[i][1])), total = lens.reduce((a, b) => a + b, 0) || 1;
  const even = (k: number) => { let d = k * total, i = 0; while (i < lens.length - 1 && d > lens[i]) d -= lens[i++]; return along((i + clamp(d / (lens[i] || 1))) / Math.max(1, lens.length)); };
  const halos = new Map<string, HTMLCanvasElement>();
  const halo = (rgb: string, core = true) => { const id = rgb + core; let s = halos.get(id); if (!s) halos.set(id, (s = sprite(rgb, core))); return s; };
  const hues = Array.from({ length: 24 }, (_, i) => ageColor(i / 23)), hue = (k: number) => hues[Math.round(clamp(k) * 23)];

  // The glow of the diagram: the band, and a veil round the giants.
  const back = document.createElement('canvas');
  back.width = Math.ceil(p.w / 4); back.height = Math.ceil(p.h / 4);
  const b = back.getContext('2d');
  if (b && p.line.length > 1) {
    b.setTransform(0.25, 0, 0, 0.25, 0, 0); b.globalCompositeOperation = 'lighter';
    const thick = p.flat ? 40 : 84;
    for (let i = 0; i < (p.flat ? 420 : 520); i++) {
      const [x, y, k] = even(r()), R = thick * (0.8 + 1.7 * r());
      b.globalAlpha = p.flat ? 0.02 : 0.016; b.drawImage(halo(hue(k), false), x + bell() * thick - R, y + bell() * thick * 0.8 - R, 2 * R, 2 * R);
    }
    for (const s of p.stars) if (s.kind !== 'main') for (let i = 0; i < 9; i++) {
      const R = s.r * (3 + 5 * r());
      b.globalAlpha = 0.03; b.drawImage(halo(hue(s.age), false), s.x + bell() * R * 0.7 - R, s.y + bell() * R * 0.5 - R, 2 * R, 2 * R);
    }
  }

  // Small stars: most along the band, some up the giant branch, a few hot faint ones below it (white dwarfs).
  const giants = p.stars.filter((s) => s.kind !== 'main');
  const dust = Array.from({ length: p.flat ? 1500 : 3400 }, () => {
    const pick = r(); let x = 0, y = 0, k = 0;
    if (pick < 0.74 || !giants.length || p.flat) { const [ax, ay, ak] = even(r()), s = p.flat ? 44 : 58 + 22 * clamp(ak); x = ax + bell() * s; y = ay + bell() * s; k = ak + bell() * 0.05; }
    else if (pick < 0.93) { const g = giants[Math.floor(r() * giants.length)], s = 40 + 90 * r(); x = g.x + bell() * s * 1.5; y = g.y + bell() * s; k = g.age + bell() * 0.08; }
    else { const t = r(); x = p.w * (0.03 + 0.42 * t); y = p.h * (0.7 + 0.13 * t) + bell() * 26; k = t * 0.3; }
    // Where it comes from: somewhere round a spiral.
    const turn = r() * 6.283, far = (0.15 + 0.75 * r()) * Math.max(p.w, Math.min(p.h, 900));
    return { x, y, rgb: paler(hue(k), 0.25 * r()), s: 0.45 + 1.25 * r() ** 5, a: 0.25 + 0.65 * r(), wait: 0.7 * r(), fx: p.w / 2 + far * Math.cos(turn), fy: Math.min(p.h, 800) / 2 + far * 0.55 * Math.sin(turn), spin: 1.1 + r() };
  });
  const layer = document.createElement('canvas');
  const dot = (to: CanvasRenderingContext2D, d: typeof dust[number], x: number, y: number, a: number) => {
    to.globalAlpha = a; to.fillStyle = `rgb(${d.rgb})`; to.beginPath(); to.arc(x, y, d.s, 0, 6.283); to.fill();
  };
  const settle = () => {
    layer.width = cv.width; layer.height = cv.height;
    const l = layer.getContext('2d');
    if (l) { l.setTransform(q, 0, 0, q, 0, 0); for (const d of dust) dot(l, d, d.x, d.y, d.a); }
  };

  const sun = (s: Star, t: number, grown: number, lit: number) => {
    const rgb = hue(s.age), beat = 1 + 0.035 * Math.sin(t * (s.kind === 'main' ? 1.7 : 0.8) + s.x), R = s.r * grown * beat * (1 + 0.14 * lit);
    if (R < 0.3) return;
    c.globalCompositeOperation = 'lighter';
    const H = R * (s.kind === 'main' ? 4.6 : 3.6);
    c.globalAlpha = 0.34 + 0.4 * lit; c.drawImage(halo(rgb, false), s.x - H, s.y - H, 2 * H, 2 * H);
    // Diffraction spikes, as through a telescope.
    const L = R * (s.kind === 'main' ? 5 : 3.6) * (1 + 0.25 * lit + 0.06 * Math.sin(t * 2.3 + s.y));
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const g = c.createLinearGradient(s.x - dx * L, s.y - dy * L, s.x + dx * L, s.y + dy * L);
      g.addColorStop(0, rgba(rgb, 0)); g.addColorStop(0.5, rgba(paler(rgb, 0.6), 0.75)); g.addColorStop(1, rgba(rgb, 0));
      c.globalAlpha = 0.5; c.fillStyle = g; c.fillRect(s.x - (dx ? L : 0.6), s.y - (dy ? L : 0.6), dx ? 2 * L : 1.2, dy ? 2 * L : 1.2);
    }
    // The ball itself: white hot in the middle, darker at the limb.
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    const g = c.createRadialGradient(s.x - R * 0.22, s.y - R * 0.25, 0, s.x, s.y, R);
    g.addColorStop(0, `rgb(${paler(rgb, 0.92)})`); g.addColorStop(0.45, `rgb(${paler(rgb, 0.45)})`); g.addColorStop(0.86, `rgb(${rgb})`); g.addColorStop(1, rgba(rgb, 0.55));
    c.fillStyle = g; c.beginPath(); c.arc(s.x, s.y, R, 0, 6.283); c.fill();
  };

  const LONG = 2.1, glow = p.terms.map(() => 0);
  let raf = 0, began = 0, last = 0, done = still || !fresh;
  if (done) settle();
  const draw = (t: number) => {
    const age = done ? 9 : t - began, dt = Math.min(0.1, t - last), into = smooth(clamp(age / 1.4)), on = hot();
    last = t;
    c.setTransform(q, 0, 0, q, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, p.w, p.h);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = into; c.drawImage(back, 0, 0, p.w, p.h);
    if (done) { c.globalAlpha = 1; c.drawImage(layer, 0, 0, p.w, p.h); }
    else for (const d of dust) {
      const k = 1 - (1 - clamp((age - d.wait) / 1.4)) ** 3, turn = (1 - k) * d.spin, cx = p.w / 2, cy = Math.min(p.h, 800) / 2;
      const x = mix(d.fx, d.x, k) - cx, y = mix(d.fy, d.y, k) - cy, co = Math.cos(turn), si = Math.sin(turn);
      dot(c, d, cx + x * co - y * si, cy + x * si + y * co, d.a * clamp(age * 2.5));
    }
    // Each semester is still a constellation.
    p.terms.forEach((_, i) => {
      glow[i] += ((on === i ? 1 : 0) - glow[i]) * (still ? 1 : 1 - Math.exp(-dt * 8));
      const own = p.stars.filter((s) => s.term === i).sort((a, z) => a.y - z.y);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = clamp((age - 1.3) / 0.7) * mix(0.3, 0.95, glow[i]); c.strokeStyle = `rgb(${paler(hue(p.terms[i].age), 0.5)})`; c.lineWidth = 1.1; c.beginPath();
      own.slice(1).forEach((s, j) => {
        const a = own[j], dx = s.x - a.x, dy = s.y - a.y, len = Math.hypot(dx, dy) || 1, u = (a.r + 5) / len, v = 1 - (s.r + 5) / len;
        if (v > u) { c.moveTo(a.x + dx * u, a.y + dy * u); c.lineTo(a.x + dx * v, a.y + dy * v); }
      });
      c.stroke();
    });
    p.stars.forEach((s, i) => sun(s, still ? 0 : t, smooth(clamp((age - 0.7 - i * 0.03) / 0.7)), glow[s.term]));
    if (!done && age > LONG + 0.1) { done = true; settle(); }
  };
  const frame = (ms: number) => { const t = ms / 1000; if (!began) began = last = t; if (!done || t - last > 0.03) draw(t); raf = requestAnimationFrame(frame); };
  if (still) draw(0); else raf = requestAnimationFrame(frame);
  const again = () => { if (still) draw(0); };
  cv.addEventListener('redraw', again);
  return () => { cancelAnimationFrame(raf); cv.removeEventListener('redraw', again); };
};

const StarChart = ({ courses, onClose }: { courses: Course[]; onClose: () => void }) => {
  const box = useRef<HTMLElement>(null), cv = useRef<HTMLCanvasElement>(null), hot = useRef(-1), shown = useRef(false);
  const [size, setSize] = useState<[number, number] | null>(null), [on, setOn] = useState(-1);
  const calm = useCalm();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setSize((was) => (was && was[0] === el.clientWidth && was[1] === el.clientHeight ? was : [el.clientWidth, el.clientHeight]));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const p = useMemo(() => (size && size[0] && size[1] ? plan(courses, ...size) : null), [courses, size]);
  useEffect(() => {
    if (!p || !cv.current) return;
    const stop = light(cv.current, p, calm, () => hot.current, !shown.current);
    shown.current = true;
    return stop;
  }, [p, calm]);
  useEffect(() => { hot.current = on; cv.current?.dispatchEvent(new Event('redraw')); }, [on]);

  const rest = groupCourses(courses).filter((g) => !g.color);
  return (
    <article ref={box} className={`star-chart${p?.flat ? ' flat' : ''}`} aria-label="Education"
      onClick={(e) => { if (p?.flat && !(e.target as HTMLElement).closest('li,button,header')) onClose(); }}>
      <div className="sky-x"><CloseX onClick={onClose} /></div>
      {p && (
        <div className="chart" style={{ height: p.h }}>
          <canvas ref={cv} aria-hidden="true" style={{ width: p.w, height: p.h }} />
          <header className="chart-title" style={{ left: p.note.x }}>
            <h2>Education</h2>
            <Degree />
            <p>A star chart of my classes. New ones burn hot and blue, old ones cool to red. Humanities are the giants, grad courses the supergiants.</p>
          </header>
          {!p.flat && <div className="chart-scale" aria-hidden="true" style={{ top: p.h - 112, left: p.terms[0]?.x, right: p.terms[0]?.x, background: `linear-gradient(90deg,${p.terms.map((t) => `rgb(${t.color})`).join(',')})` }} />}
          {p.keys.map((k) => <p key={k.text} className="chart-key" aria-hidden="true" style={{ left: k.x, top: k.y }}>{k.text}</p>)}
          {p.terms.map((t, i) => (
            <section key={t.name} className={on === i ? 'on' : ''} style={{ '--star': t.color, '--pale': paler(t.color, 0.42) } as CSSProperties} onPointerEnter={() => setOn(i)} onPointerLeave={() => setOn(-1)}>
              <h3 style={{ left: t.x, top: t.y, width: t.wide }}>{t.name}</h3>
              <ul>
                {p.stars.filter((s) => s.term === i).map((s, j) => (
                  <li key={`${j}:${s.course.code}`} className={s.kind} style={{ left: s.x - s.r, top: s.y, paddingLeft: 2 * s.r + 9, width: s.wide, animationDelay: `${0.9 + i * 0.12 + j * 0.04}s` }}>
                    <span>{s.course.code}</span> {s.course.name}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rest.length > 0 && <p className="chart-rest" style={{ left: p.note.x }}>Also: {rest.flatMap((g) => g.courses).map((c) => `${c.code} ${c.name}`).join(', ')}</p>}
        </div>
      )}
    </article>
  );
};

export default StarChart;

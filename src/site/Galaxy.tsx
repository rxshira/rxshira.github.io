import { useEffect, useRef } from 'react';
import { reducedMotion } from './util';

/**
 * The Milky Way behind the public pages: a soft band of haze up the right-hand side, and
 * stars that crowd toward it. That is painted once. Over it a few dozen brighter stars
 * sparkle, redrawn in place at a low rate. Stars behind the text column are dimmer.
 */
const paint = (cv: HTMLCanvasElement, w: number, h: number, haze: boolean) => {
  const c = cv.getContext('2d');
  if (!c) return;
  const q = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * q);
  cv.height = Math.round(h * q);
  c.setTransform(q, 0, 0, q, 0, 0);
  // Seeded, so the sky is the same on every visit.
  let seed = 77;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const band = (k: number) => [w * (0.62 + 0.42 * k) + 40 * Math.sin(k * 7), h * (1.1 - 1.2 * k)];

  if (haze) for (let i = 0; i < 110; i++) {
    const [bx, by] = band(r());
    const R = 60 + r() * 170, x = bx + (r() - 0.5) * 260, y = by + (r() - 0.5) * 200;
    const rgb = r() < 0.4 ? '255,77,148' : '130,150,215';
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, `rgba(${rgb},.026)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  for (let i = Math.round(w * h / 900); i > 0; i--) {
    let x = r() * w, y = r() * h;
    if (haze && i % 3) {
      const [bx, by] = band(r());
      x = bx + (r() + r() + r() - 1.5) * 240;
      y = by + (r() - 0.5) * 120;
    }
    c.globalAlpha = (0.2 + 0.7 * r() ** 2) * (x < w * 0.64 ? 0.5 : 1);
    c.fillStyle = r() < 0.12 ? '#FFC2DA' : '#F1F1EE';
    c.beginPath();
    c.arc(x, y, 0.4 + 1.1 * r() ** 4, 0, 6.283);
    c.fill();
  }
};

/** The sparkling ones. Each comes up, glints and goes, then waits a while. */
const sparkle = (cv: HTMLCanvasElement, w: number, h: number) => {
  const c = cv.getContext('2d');
  if (!c) return () => {};
  const q = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * q); cv.height = Math.round(h * q);
  c.setTransform(q, 0, 0, q, 0, 0);
  let seed = 4242;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: Math.round(Math.min(80, 26 + (w * h) / 26000)) }, () => {
    const x = r() * w;
    return { x, y: r() * h, s: 2.2 + 5 * r() ** 3, every: 4 + 7 * r(), at: r() * 11, a: x < w * 0.64 ? 0.5 : 0.95, ink: r() < 0.22 ? '#FFB3D1' : r() < 0.4 ? '#C9D4FF' : '#F1F1EE' };
  });
  const draw = (t: number) => {
    for (const s of stars) {
      const box = s.s + 2;
      c.clearRect(s.x - box, s.y - box, 2 * box, 2 * box);
      const k = ((t + s.at) % s.every) / 2.4, up = k < 1 ? Math.sin(k * Math.PI) ** 2 : 0, R = s.s * (0.35 + 0.65 * up);
      c.fillStyle = s.ink;
      c.globalAlpha = s.a * (0.22 + 0.5 * up);
      c.beginPath(); c.arc(s.x, s.y, 0.7 + 0.45 * up, 0, 6.283); c.fill();
      if (up < 0.05) continue;
      // The site's four-pointed star.
      c.globalAlpha = s.a * up;
      c.beginPath(); c.moveTo(s.x, s.y - R);
      for (const [x, y] of [[R, 0], [0, R], [-R, 0], [0, -R]]) c.quadraticCurveTo(s.x, s.y, s.x + x, s.y + y);
      c.fill();
    }
  };
  if (reducedMotion()) { draw(0); return () => {}; }
  let raf = 0, last = 0;
  // requestAnimationFrame stops by itself in a hidden tab; 24 a second is plenty for this.
  const frame = (ms: number) => { raf = requestAnimationFrame(frame); if (ms - last > 40) { last = ms; draw(ms / 1000); } };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
};

const Galaxy = ({ haze = true }: { haze?: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current, top = over.current;
    if (!cv || !top) return;
    let w = 0, h = 0, raf = 0, stop = () => {};
    // The canvas is 100lvh tall, so a phone's address bar sliding away doesn't repaint it.
    const fit = () => {
      if (cv.clientWidth === w && cv.clientHeight === h) return;
      w = cv.clientWidth; h = cv.clientHeight;
      stop();
      if (w && h) { paint(cv, w, h, haze); stop = sparkle(top, w, h); }
    };
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    fit();
    ro.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); stop(); };
  }, [haze]);

  return <><canvas ref={ref} className="galaxy" aria-hidden="true" /><canvas ref={over} className="galaxy" aria-hidden="true" /></>;
};

export default Galaxy;

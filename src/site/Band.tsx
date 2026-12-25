import { useEffect, useRef } from 'react';

/**
 * The Milky Way behind the Resume page: a soft band of pink and blue haze from the bottom up
 * to the top right, with stars crowded along it. Haze and stars are two strips, each painted
 * once with a pattern that repeats, and CSS slides them along the band at different speeds,
 * so it flows without end and without redrawing.
 */
const WIDE = 860;

const paint = (haze: HTMLCanvasElement, stars: HTMLCanvasElement, L: number, h: number) => {
  let seed = 77;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = (cv: HTMLCanvasElement, q: number) => {
    cv.width = Math.round(2 * L * q); cv.height = Math.round(WIDE * q);
    cv.style.width = `${2 * L}px`; cv.style.height = `${WIDE}px`;
    const c = cv.getContext('2d');
    c?.setTransform(cv.width / (2 * L), 0, 0, q, 0, 0);
    return c;
  };
  // The band's middle wanders a little, and meets itself at the seam.
  const mid = (x: number) => WIDE / 2 + 30 * Math.sin((x / L) * Math.PI * 4);

  const a = start(haze, 0.5);
  if (a) for (let i = Math.round((L * 90) / (1.3 * h)); i > 0; i--) {
    const x = r() * L, y = mid(x) + (r() + r() - 1) * 170, R = 60 + r() * 170, rgb = r() < 0.4 ? '255,77,148' : '130,150,215';
    for (const at of [x - L, x, x + L, x + 2 * L]) {
      if (at + R < 0 || at - R > 2 * L) continue;
      const g = a.createRadialGradient(at, y, 0, at, y, R);
      g.addColorStop(0, `rgba(${rgb},.042)`); g.addColorStop(1, `rgba(${rgb},0)`);
      a.fillStyle = g; a.fillRect(at - R, y - R, 2 * R, 2 * R);
    }
  }
  const b = start(stars, Math.min(window.devicePixelRatio || 1, 1.5));
  if (b) for (let i = Math.round(L * 0.62); i > 0; i--) {
    const x = r() * L, y = mid(x) + (r() + r() + r() - 1.5) * 260, s = 0.4 + 1.1 * r() ** 4;
    b.globalAlpha = 0.2 + 0.7 * r() ** 2;
    b.fillStyle = r() < 0.12 ? '#FFC2DA' : '#F1F1EE';
    for (const at of [x, x + L]) { b.beginPath(); b.arc(at, y, s, 0, 6.283); b.fill(); }
  }
};

const Band = () => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current, strip = el?.firstElementChild as HTMLElement | null, [haze, stars] = el?.querySelectorAll('canvas') ?? [];
    if (!el || !strip || !haze || !stars) return;
    let raf = 0, was = '';
    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || was === `${w},${h}`) return;
      was = `${w},${h}`;
      const x0 = w * 0.62, y0 = h * 1.1, dx = w * 0.42, dy = h * -1.2, len = Math.hypot(dx, dy), L = Math.round(len + 700), a = Math.atan2(dy, dx);
      paint(haze, stars, L, h);
      strip.style.setProperty('--l', `${L}px`);
      strip.style.transform = `translate(${x0}px, ${y0}px) rotate(${a}rad) translate(-350px, ${-WIDE / 2}px)`;
    };
    fit();
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <div ref={box} className="band" aria-hidden="true"><div><canvas /><canvas /></div></div>;
};

export default Band;

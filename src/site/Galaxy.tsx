import { useEffect, useRef } from 'react';

/**
 * The Milky Way behind the public pages: a soft band of haze up the right-hand side, and
 * stars that crowd toward it. Painted once and then left alone (no animation loop), so it
 * costs nothing while you scroll or hover. Stars behind the text column are dimmer.
 */
const paint = (cv: HTMLCanvasElement, w: number, h: number) => {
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

  for (let i = 0; i < 90; i++) {
    const [bx, by] = band(r());
    const R = 60 + r() * 170, x = bx + (r() - 0.5) * 260, y = by + (r() - 0.5) * 200;
    const rgb = r() < 0.4 ? '255,77,148' : '130,150,215';
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, `rgba(${rgb},.035)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  for (let i = Math.round(w * h / 900); i > 0; i--) {
    let x = r() * w, y = r() * h;
    if (i % 3) {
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

const Galaxy = () => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let w = 0, h = 0, raf = 0;
    // The canvas is 100lvh tall, so a phone's address bar sliding away doesn't repaint it.
    const fit = () => {
      if (cv.clientWidth === w && cv.clientHeight === h) return;
      w = cv.clientWidth; h = cv.clientHeight;
      if (w && h) paint(cv, w, h);
    };
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    fit();
    ro.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={ref} className="galaxy" aria-hidden="true" />;
};

export default Galaxy;

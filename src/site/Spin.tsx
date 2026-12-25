import { useEffect, useRef } from 'react';

/**
 * The galaxy behind the Resume page: the one from the homepage, tilted away and slowly
 * turning. Painted once, face on; the tilt and the turning are CSS, so the browser moves a
 * finished picture and nothing is redrawn. Same arms and proportions as worlds/spiral.ts.
 */
const EDGE = 12.5, ARMS = 7, TAU = Math.PI * 2;
let picture: HTMLCanvasElement | null = null; // painted on the first visit, then reused

const puff = (rgb: string) => {
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  cv.width = cv.height = 64;
  if (c) {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.5, `rgba(${rgb},.32)`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  }
  return cv;
};

const paint = (size: number) => {
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  cv.width = cv.height = size;
  if (!c) return cv;
  let seed = 4099;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bell = () => (r() + r() + r() + r() - 2) * 0.86;
  const k = size / 2 / (EDGE * 1.12);
  c.translate(size / 2, size / 2);
  const root = (arm: number) => ((arm + 0.17 * Math.sin(arm * 2.4 + 1)) / ARMS) * TAU;
  const wind = (arm: number, q: number) => root(arm) - 1.55 * Math.log(Math.max(q, 0.4) / 5.6);
  const spot = (q: number, a: number): [number, number] => [q * Math.sin(a) * k, q * Math.cos(a) * k];
  const fade = (q: number) => Math.min(1, Math.max(0, (EDGE - q) / 4.5)) ** 1.2;
  const stamp = (img: HTMLCanvasElement, q: number, a: number, s: number, alpha: number) => {
    const [x, y] = spot(q, a), R = s * k;
    c.globalAlpha = alpha; c.drawImage(img, x - R, y - R, 2 * R, 2 * R);
  };
  const blue = puff('130,150,215'), violet = puff('176,120,220'), pink = puff('255,77,148'), warm = puff('255,190,196'), rose = puff('255,196,200'), dark = puff('0,0,0');

  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < ARMS * 330; i++) {
    const arm = i % ARMS, q = 0.9 + (EDGE - 0.9) * r() ** 1.15, wide = 0.3 + 0.075 * q, tone = r();
    stamp(q < 2.4 ? warm : tone < 0.5 ? blue : tone < 0.86 ? violet : pink, q, wind(arm, q) + (bell() * wide) / Math.max(q, 1), 0.35 + 0.06 * q + 0.4 * r(), 0.1 * fade(q));
  }
  // Dust along the inside edge of each arm takes light away.
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < ARMS * 300; i++) {
    const arm = i % ARMS, q = 1 + r() * EDGE * 0.7;
    stamp(dark, q, wind(arm, q) + (0.28 + 0.045 * q + bell() * 0.24) / q, 0.12 + 0.24 * r(), 0.2 * Math.min(1, q / 3.5));
  }
  c.globalCompositeOperation = 'lighter';
  stamp(rose, 0, 0, 5, 0.3); stamp(rose, 0, 0, 2.6, 0.42); stamp(puff('255,240,234'), 0, 0, 1.2, 0.7);
  for (let i = 0; i < 5200; i++) {
    const loose = r() < 0.25, q = loose ? EDGE * Math.sqrt(r()) : 0.4 + (EDGE - 0.4) * r() ** 1.2;
    const [x, y] = spot(q, loose ? r() * TAU : wind(i % ARMS, q) + (bell() * (0.35 + 0.085 * q)) / Math.max(q, 1));
    const s = (0.5 + 1.3 * r() ** 6) * (size / 1400);
    c.globalAlpha = (0.2 + 0.75 * r() ** 2) * (0.25 + 0.75 * fade(q));
    c.fillStyle = r() < 0.08 ? '#FF9CC2' : r() < 0.4 ? '#C9D4FF' : '#F1F1EE';
    c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
  }
  return cv;
};

const Spin = () => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    picture ??= paint(Math.min(1700, Math.round(Math.max(900, el.offsetWidth * Math.min(window.devicePixelRatio || 1, 2)))));
    el.appendChild(picture);
    return () => { if (picture?.parentNode === el) picture.remove(); };
  }, []);
  return <div className="spin" aria-hidden="true"><div><div ref={box} /></div></div>;
};

export default Spin;

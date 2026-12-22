import { useEffect, useMemo, useRef } from 'react';

const STAR_COUNT = 700;
const GROUPS = 6;

interface Star {
  x: number; // 0..1 of viewport width
  y: number; // 0..1 of viewport height
  size: number;
}

/**
 * Starfield background.
 *
 * Stars are split into a few groups, each drawn once onto its own canvas.
 * Twinkling is a CSS opacity animation per canvas, which the compositor runs
 * off the main thread: a handful of layers instead of 700 animated elements.
 * Canvases are only redrawn when the viewport is resized.
 */
const TwinklingStars = () => {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  const groups = useMemo(() => {
    const out: Star[][] = Array.from({ length: GROUPS }, () => []);
    for (let i = 0; i < STAR_COUNT; i++) {
      out[i % GROUPS].push({
        x: Math.random(),
        y: Math.random(),
        size: 0.5 + Math.random() * 1.3,
      });
    }
    return out.map((stars) => ({
      stars,
      duration: 4 + Math.random() * 6,
      delay: -Math.random() * 10,
    }));
  }, []);

  useEffect(() => {
    let lastW = 0;
    let lastH = 0;

    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mobile browsers fire resize when the URL bar shows/hides; skip tiny height changes.
      if (w === lastW && Math.abs(h - lastH) < 120) return;
      lastW = w;
      lastH = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      groups.forEach(({ stars }, g) => {
        const canvas = canvasRefs.current[g];
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = 'white';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
        for (const s of stars) {
          ctx.shadowBlur = s.size * 1.5;
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    };

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [groups]);

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
      {groups.map(({ duration, delay }, g) => (
        <canvas
          key={g}
          ref={(el) => (canvasRefs.current[g] = el)}
          className="twinkle-layer absolute inset-0"
          style={{
            width: '100%',
            height: '100%',
            animationDuration: `${duration}s`,
            animationDelay: `${delay}s`,
          }}
        />
      ))}
      <style>{`
        .twinkle-layer {
          opacity: 0.55;
          animation: twinkle ease-in-out infinite;
          will-change: opacity;
        }
        @keyframes twinkle {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 0.8; }
        }
        @media (prefers-reduced-motion: reduce) {
          .twinkle-layer { animation: none; }
        }
      `}</style>
    </div>
  );
};

export default TwinklingStars;

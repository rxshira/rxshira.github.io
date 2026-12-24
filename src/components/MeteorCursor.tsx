import { useEffect, useRef } from 'react';

const MAX_AGE = 20;
const MAX_POINTS = 30;

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

/**
 * Meteor-style cursor trail, drawn on a single canvas.
 *
 * The animation loop only runs while there is a trail to draw: it starts on
 * mousemove and stops once every point has faded. It never touches React
 * state, so moving the mouse does not re-render anything. Not mounted at all
 * on touch-only devices (see App).
 */
const MeteorCursor = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const glow =
      getComputedStyle(document.documentElement).getPropertyValue('--pink').trim() || '#ff006e';

    const trail: TrailPoint[] = [];
    let raf = 0;
    let lastX = NaN;
    let lastY = NaN;

    const resize = () => {
      // Capped at 2: a full-window canvas at 3x is 2.25x the pixels for no visible gain.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'white';
      ctx.shadowColor = glow;
      ctx.shadowBlur = 10;
      for (let i = 0; i < trail.length - 1; i++) {
        const p = trail[i];
        const next = trail[i + 1];
        if (Math.hypot(next.x - p.x, next.y - p.y) < 1) continue;
        ctx.globalAlpha = (MAX_AGE - p.age) / 25;
        ctx.lineWidth = Math.max(1, 3 - p.age * 0.15);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();
      }
    };

    const tick = () => {
      // Age in place (no per-frame allocations); points are newest-first, so the
      // expired ones are always at the end.
      let n = 0;
      for (const p of trail) if (++p.age < MAX_AGE) trail[n++] = p;
      trail.length = n;
      draw();
      raf = trail.length > 0 ? requestAnimationFrame(tick) : 0;
    };

    const onMove = (e: MouseEvent) => {
      if (Math.abs(e.clientX - lastX) <= 0.5 && Math.abs(e.clientY - lastY) <= 0.5) return;
      lastX = e.clientX;
      lastY = e.clientY;
      trail.unshift({ x: e.clientX, y: e.clientY, age: 0 });
      if (trail.length > MAX_POINTS) trail.length = MAX_POINTS;
      if (!raf) raf = requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove, { passive: true });

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-[9999]"
      style={{ width: '100vw', height: '100vh' }}
      aria-hidden="true"
    />
  );
};

export default MeteorCursor;

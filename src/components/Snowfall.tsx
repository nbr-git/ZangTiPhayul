import { useEffect, useRef, useState } from 'react';

const reduceQuery = () => window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * A very light snowfall over every screen. One fixed canvas with pointer-events: none, so it never takes a tap,
 * a few dozen small soft flakes, and nothing at all under prefers-reduced-motion.
 */
export default function Snowfall() {
  const [reduce, setReduce] = useState(() => reduceQuery().matches);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const q = reduceQuery();
    const on = () => setReduce(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (reduce) return;
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now(), frames = 0;
    // one pre-rendered flake (soft rim + pale core), stamped with drawImage instead of two path fills per flake per frame
    const sprite = document.createElement('canvas');
    const SPRITE = 32;
    sprite.width = sprite.height = SPRITE;
    const sg = sprite.getContext('2d')!;
    sg.fillStyle = 'rgba(70,95,120,.18)'; sg.beginPath(); sg.arc(SPRITE / 2, SPRITE / 2, SPRITE / 2, 0, Math.PI * 2); sg.fill();
    sg.fillStyle = 'rgb(246,250,255)'; sg.beginPath(); sg.arc(SPRITE / 2, SPRITE / 2, SPRITE / 2 - 4, 0, Math.PI * 2); sg.fill();
    type Flake = { x: number; y: number; r: number; vy: number; drift: number; phase: number; a: number };
    let flakes: Flake[] = [];
    const make = (y?: number): Flake => ({
      x: Math.random() * w, y: y ?? Math.random() * h, r: (w < 1024 ? 0.7 : 0.8) + Math.random() * (w < 1024 ? 1.1 : 1.7),
      vy: 12 + Math.random() * 22, drift: 6 + Math.random() * 12, phase: Math.random() * Math.PI * 2, a: (w < 1024 ? 0.3 : 0.35) + Math.random() * (w < 1024 ? 0.3 : 0.4),
    });
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // phones get a sparse fall so it never competes with content; desktop a little more
      const target = w < 1024 ? 10 : Math.round(Math.min(60, Math.max(24, (w * h) / 22000)));
      while (flakes.length < target) flakes.push(make());
      flakes.length = target;
      canvas.dataset.flakes = String(target);
    };
    // slow flakes look the same at ~30fps, and it halves the canvas work on the main thread
    const STEP = 1000 / 30 - 2;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < STEP) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.phase += dt * 0.8;
        const x = f.x + Math.sin(f.phase) * f.drift;
        if (f.y - f.r > h) Object.assign(f, make(-4));
        // pale blue-white with a faint rim, so flakes read on the cream background and on dark headers alike
        const d = (f.r + 0.6) * 2;
        g.globalAlpha = f.a;
        g.drawImage(sprite, x - d / 2, f.y - d / 2, d, d);
      }
      g.globalAlpha = 1;
      if (++frames % 10 === 0) canvas.dataset.frames = String(frames);
    };
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(draw); } };
    size();
    raf = requestAnimationFrame(draw);
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); flakes = []; };
  }, [reduce]);

  if (reduce) return null;
  return <canvas ref={ref} className="snowfall" aria-hidden="true" data-testid="snowfall" />;
}

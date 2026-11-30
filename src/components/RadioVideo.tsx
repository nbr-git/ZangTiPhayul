import { useEffect, useRef } from 'react';
import { level } from '../audio/radio';
import { LUNGTA } from './Lungta';

type Look = { sky: [string, string, string]; far: string; mid: string; near: string; snow: string; orb: string; glow: string; stars: boolean };
/** One look per piece in the rotation: dawn on the Baspa, bright day at Kalpa, dusk on Kinner Kailash. */
const LOOKS: Look[] = [
  { sky: ['#4b5d99', '#c9a8b8', '#f6caa0'], far: '#8f86b0', mid: '#4f5580', near: '#2a2b45', snow: '#fff2ea', orb: '#ffe1ae', glow: 'rgba(255,214,160,', stars: false },
  { sky: ['#2c6fae', '#7fb3d8', '#d3ecf6'], far: '#8fb0c9', mid: '#3f6c88', near: '#1f3c4a', snow: '#ffffff', orb: '#fff7da', glow: 'rgba(255,246,210,', stars: false },
  { sky: ['#141b38', '#5a3a6a', '#ec8f6a'], far: '#7b5b7b', mid: '#3a2e50', near: '#1a1729', snow: '#ffe2d8', orb: '#ffd59a', glow: 'rgba(255,190,150,', stars: true },
];

/** Periodic ridge height in 0..1 for x in 0..1 (seamless, so layers can drift forever). */
const ridge = (x: number, seed: number) => {
  const a = Math.PI * 2 * x;
  return 0.5 + 0.22 * Math.sin(a * 2 + seed) + 0.14 * Math.sin(a * 5 + seed * 2.1) + 0.07 * Math.sin(a * 11 + seed * 3.7) + 0.035 * Math.sin(a * 23 + seed);
};

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export default function RadioVideo({ piece, playing }: { piece: number; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ piece, playing });
  const redraw = useRef<() => void>(() => {});
  useEffect(() => { live.current = { piece, playing }; redraw.current(); }, [piece, playing]);

  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = rand(7);
    const stars = Array.from({ length: 70 }, () => [r(), r() * 0.5, r() * 1.2 + 0.3]);
    const flakes = Array.from({ length: 90 }, () => [r(), r(), r() * 1.6 + 0.6, r()]);
    let w = 0, h = 0, raf = 0, frames = 0, t = 0, last = performance.now(), lvl = 0, fade = 1, shown = live.current.piece;

    const size = () => {
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const layer = (base: number, amp: number, seed: number, offset: number, color: string, snow?: { col: string; line: number }) => {
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, h * (base - amp * ridge((x / w) * 0.6 + offset, seed)));
      g.lineTo(w, h); g.closePath();
      g.fillStyle = color; g.fill();
      if (snow) {
        g.save(); g.clip();
        const grad = g.createLinearGradient(0, h * (base - amp), 0, h * snow.line);
        grad.addColorStop(0, snow.col); grad.addColorStop(0.85, snow.col); grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad; g.fillRect(0, 0, w, h * snow.line);
        g.restore();
      }
    };

    // Kinnauri tower temple: stone plinth, kath-kuni bands, timber gallery, two slate tiers with fringe, brass finial.
    const temple = (cx: number, base: number, s: number, lit: boolean) => {
      const R = (x: number, y: number, ww: number, hh: number, c: string) => { g.fillStyle = c; g.fillRect(cx + x * s, base + y * s, ww * s, hh * s); };
      const P = (pts: number[], c: string) => { g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(cx + pts[i] * s, base + pts[i + 1] * s); g.closePath(); g.fillStyle = c; g.fill(); };
      R(-42, -7, 84, 7, '#a39a8b'); R(-35, -13, 70, 6, '#cdc5b6'); R(-28, -60, 56, 47, '#cdc5b6');
      for (let y = -58; y < -14; y += 8) R(-29, y, 58, 3, '#6b4428');
      R(-6, -34, 12, 21, '#4a2e1a'); if (lit) R(-4, -32, 8, 17, '#ffcf7a');
      R(-33, -76, 66, 16, '#6b4428'); for (let x = -30; x < 30; x += 7) R(x, -73, 4, 10, lit ? '#ffcf7a' : '#3a2414');
      const roof = (bl: number, yb: number, tl: number, yt: number) => {
        P([-bl, yb, bl, yb, tl, yt, -tl, yt], '#56626c');
        R(-bl, yb, bl * 2, 2.2, '#4a2e1a');
        for (let x = -bl + 1; x < bl - 1; x += 4) P([x, yb + 2.2, x + 2, yb + 5.5, x + 4, yb + 2.2], '#4a2e1a');
      };
      roof(46, -76, 26, -92); R(-22, -104, 44, 12, '#6b4428'); roof(36, -104, 14, -122);
      P([-14, -122, 14, -122, 0, -136], '#56626c');
      R(-1.2, -146, 2.4, 10, '#c9a24a'); g.beginPath(); g.arc(cx, base - 147 * s, 3 * s, 0, Math.PI * 2); g.fillStyle = '#c9a24a'; g.fill();
    };

    const lungta = (x1: number, y1: number, x2: number, y2: number, sag: number, fs: number, phase: number) => {
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + sag * 2;
      g.strokeStyle = 'rgba(70,58,46,.85)'; g.lineWidth = Math.max(0.8, fs / 14);
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
      const n = Math.max(3, Math.floor(Math.hypot(x2 - x1, y2 - y1) / (fs * 1.35)));
      const wind = 0.18 + lvl * 0.9;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        const x = (1 - k) ** 2 * x1 + 2 * (1 - k) * k * cx + k * k * x2;
        const y = (1 - k) ** 2 * y1 + 2 * (1 - k) * k * cy + k * k * y2;
        const slope = Math.atan2(2 * (1 - k) * (cy - y1) + 2 * k * (y2 - cy), 2 * (1 - k) * (cx - x1) + 2 * k * (x2 - cx));
        const sway = Math.sin(t * 2.4 + i * 0.7 + phase) * wind;
        const fw = fs * 0.85, fh = fs * (1 + 0.08 * Math.sin(t * 3.1 + i));
        g.save(); g.translate(x, y); g.rotate(slope + sway);
        g.beginPath(); g.moveTo(-fw / 2, 0); g.lineTo(fw / 2, 0);
        g.quadraticCurveTo(fw / 2 + Math.sin(t * 4 + i) * fs * 0.15, fh * 0.6, fw / 2 + 0.6, fh);
        g.lineTo(-fw / 2 + 0.4, fh * 0.94); g.closePath();
        g.fillStyle = LUNGTA[(i + Math.round(phase)) % 5]; g.fill();
        g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 0.6; g.stroke();
        g.restore();
      }
    };

    const draw = () => {
      const L = LOOKS[shown % LOOKS.length];
      const sky = g.createLinearGradient(0, 0, 0, h * 0.75);
      sky.addColorStop(0, L.sky[0]); sky.addColorStop(0.55, L.sky[1]); sky.addColorStop(1, L.sky[2]);
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      if (L.stars) for (const [x, y, s] of stars) { g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.8 + x * 40)); g.fillStyle = '#fff'; g.fillRect(x * w, y * h, s, s); }
      g.globalAlpha = 1;
      const ox = w * (0.2 + 0.06 * Math.sin(t * 0.03)), oy = h * 0.22, orb = Math.min(w, h) * 0.07;
      const glow = g.createRadialGradient(ox, oy, orb * 0.5, ox, oy, orb * (3.2 + lvl * 2.5));
      glow.addColorStop(0, L.glow + '0.55)'); glow.addColorStop(1, L.glow + '0)');
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
      g.beginPath(); g.arc(ox, oy, orb, 0, Math.PI * 2); g.fillStyle = L.orb; g.fill();

      layer(0.62, 0.4, 1.3, t * 0.004, L.far, { col: L.snow, line: 0.36 });
      layer(0.8, 0.42, 4.1, t * 0.009 + 0.3, L.mid, { col: L.snow, line: 0.5 });
      layer(1.02, 0.2, 7.7, t * 0.02 + 0.6, L.near);

      const s = Math.min(h / 300, w / 330), tx = w * 0.64, tb = h * 0.93;
      lungta(tx, tb - 147 * s, w * 0.03, h * 0.6, h * 0.035, 13 * s, 0);
      lungta(tx, tb - 147 * s, w * 1.01, h * 0.55, h * 0.03, 13 * s, 2);
      g.fillStyle = '#2a1d14'; g.fillRect(w * 0.03 - 1.5, h * 0.6, 3, h * 0.4);
      temple(tx, tb, s, shown === 2);
      lungta(-4, h * 0.8, w * 0.42, h * 0.86, h * 0.02, 10 * s, 4);

      g.fillStyle = 'rgba(255,255,255,.85)';
      for (const f of flakes) {
        const fy = (f[1] + t * 0.03 * f[2]) % 1, fx = (f[0] + Math.sin(t * 0.5 + f[3] * 6) * 0.02 + t * 0.004) % 1;
        g.globalAlpha = shown === 1 ? 0.25 : 0.7;
        g.beginPath(); g.arc(fx * w, fy * h, f[2], 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;

      if (fade < 1) { g.fillStyle = `rgba(20,14,10,${(1 - fade) * 0.8})`; g.fillRect(0, 0, w, h); }
      frames++;
      if (frames % 15 === 0) canvas.dataset.frames = String(frames);
    };

    // a full-scene repaint each frame: 30fps keeps the motion smooth at half the main-thread cost
    const STEP = 1000 / 30 - 2;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < STEP) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const { piece: p, playing } = live.current;
      t += dt * (playing ? 1 : 0.25);
      lvl += ((playing ? level() : 0) - lvl) * 0.2;
      if (p !== shown) { shown = p; fade = 0; }
      fade = Math.min(1, fade + dt * 3.5);
      draw();
    };

    size();
    const ro = new ResizeObserver(() => { size(); if (still) { shown = live.current.piece; draw(); } });
    ro.observe(canvas);
    if (still) { t = 12; draw(); canvas.dataset.still = 'true'; redraw.current = () => { shown = live.current.piece; draw(); }; }
    else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={ref} className="radio-video" data-testid="radio-video" role="img" aria-label="Original animation: Kinnaur peaks, a tower temple and prayer flags moving with the music" />;
}

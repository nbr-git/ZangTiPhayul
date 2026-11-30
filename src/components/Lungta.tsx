import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';

/** Lungta (wind-horse prayer flags) in the traditional order: sky, cloud, fire, water, earth. */
export const LUNGTA = ['#2f6fb5', '#f7f3ea', '#c8372d', '#2f8a4f', '#e9b53c'];
const EDGE = ['#1f4f86', '#bdb3a2', '#8f241c', '#1f5f36', '#a77d1f'];

/**
 * Flags hung along a sagging rope from (x1,y1) to (x2,y2), in SVG user units.
 * Each flag hangs from the rope at the rope's slope; `flutter` adds a staggered sway (disabled for reduced motion in CSS).
 */
export function lungtaEls({ x1, y1, x2, y2, sag, gap = 14, size = 10, key = 'lt', flutter = true, offset = 0 }:
  { x1: number; y1: number; x2: number; y2: number; sag: number; gap?: number; size?: number; key?: string; flutter?: boolean; offset?: number }): ReactElement[] {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + sag * 2;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.floor(len / gap));
  const at = (t: number) => ({
    x: (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2,
    y: (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2,
    dx: 2 * (1 - t) * (cx - x1) + 2 * t * (x2 - cx),
    dy: 2 * (1 - t) * (cy - y1) + 2 * t * (y2 - cy),
  });
  const w = size * 0.82, h = size;
  const els: ReactElement[] = [<path key={key + '-rope'} d={`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`} fill="none" stroke="#6b5a48" strokeWidth={Math.max(0.6, size / 14)} />];
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n);
    const angle = (Math.atan2(p.dy, p.dx) * 180) / Math.PI;
    const c = (i + offset) % 5;
    els.push(
      <g key={key + i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${angle.toFixed(1)})`}>
        <g className={flutter ? 'lungta-flag' : undefined} style={flutter ? { animationDelay: `${-(i % 7) * 0.37}s` } : undefined}>
          <path d={`M${-w / 2} 0 L${w / 2} 0 L${w / 2 + 0.6} ${h} L${-w / 2 + 0.4} ${h * 0.94}Z`} fill={LUNGTA[c]} stroke={EDGE[c]} strokeWidth={0.5} />
          <path d={`M${-w / 4} ${h * 0.35} h${w / 2} M${-w / 4} ${h * 0.55} h${w / 2.6}`} stroke={EDGE[c]} strokeWidth={0.5} opacity={0.7} />
        </g>
      </g>,
    );
  }
  return els;
}

/** A full-width string that measures its container so flags keep their size and spacing at any width. */
export function Lungta({ sag = 6, size = 11, gap = 17, className = '' }: { sag?: number; size?: number; gap?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const h = Math.ceil(sag * 2 + size + 5);
  return (
    <div ref={ref} className={'lungta ' + className} aria-hidden="true" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          {lungtaEls({ x1: 2, y1: 2, x2: w - 2, y2: 2, sag, size, gap, key: 'ls' })}
        </svg>
      )}
    </div>
  );
}

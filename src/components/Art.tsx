import { useMemo, type ReactElement } from 'react';
import type { Scene } from '../data/types';
import { templeEls } from './Temple';
import { lungtaEls } from './Lungta';

type Pal = { top: string; bot: string; far: string; mid: string; near: string; snow: string; orb: string; night?: boolean };
const PALETTES: Pal[] = [
  { top: '#56558c', bot: '#f6c9a0', far: '#9483b0', mid: '#55507a', near: '#2d2a47', snow: '#fff1e8', orb: '#ffe0ae' },
  { top: '#2f73ad', bot: '#c6e4f2', far: '#8db1cc', mid: '#3d6c89', near: '#1f3d4b', snow: '#ffffff', orb: '#fff6d8' },
  { top: '#1d2546', bot: '#ec8c5c', far: '#86617e', mid: '#3d3050', near: '#1c192b', snow: '#ffe6d6', orb: '#ffcf8a' },
  { top: '#0a1326', bot: '#2c4268', far: '#3f5679', mid: '#23344f', near: '#10192a', snow: '#dce7f6', orb: '#f2f0e6', night: true },
];

function rng(seed: string | number) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ridge(r: () => number, base: number, amp: number, n: number): [number, number][] {
  const pts: [number, number][] = [[-10, base]];
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * 420 - 10;
    const peak = i % 2 === 1;
    pts.push([x + (r() - 0.5) * 18, base - (peak ? amp * (0.55 + r() * 0.45) : amp * r() * 0.35)]);
  }
  pts.push([410, base]);
  return pts;
}
const poly = (pts: [number, number][], floor = 240) =>
  [...pts, [410, floor], [-10, floor]].map(p => p.join(',')).join(' ');
function faces(pts: [number, number][], base: number): string[] {
  const out: string[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [, py] = pts[i - 1], [nx, ny] = pts[i + 1];
    if (y < py && y < ny) out.push(`${x},${y} ${nx},${ny} ${nx},${base + 30} ${x + (nx - x) * 0.25},${base + 30}`);
  }
  return out;
}

function caps(pts: [number, number][], frac: number, r: () => number): string[] {
  const out: string[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [px, py] = pts[i - 1], [nx, ny] = pts[i + 1];
    if (!(y < py && y < ny)) continue;
    const d = Math.min(py - y, ny - y) * frac;
    if (d < 6) continue;
    const yb = y + d;
    const lx = x + (px - x) * (d / (py - y)), rx = x + (nx - x) * (d / (ny - y));
    const j = (t: number, dy: number) => `${lx + (rx - lx) * t},${yb + dy}`;
    out.push(`${lx},${yb} ${x},${y} ${rx},${yb} ${j(0.8, -d * 0.25)} ${j(0.62, 3)} ${j(0.45, -d * (0.2 + r() * 0.2))} ${j(0.28, 4)} ${j(0.14, -d * 0.15)}`);
  }
  return out;
}

export default function Art({ scene, seed, className, palette, snowy, side }: { scene: Scene; seed: string | number; className?: string; palette?: number; snowy?: boolean; side?: boolean }) {
  const svg = useMemo(() => {
    const r = rng(seed + scene);
    const pi = palette ?? (scene === 'festival' ? 2 + Math.floor(r() * 2) : Math.floor(r() * 4));
    const P = PALETTES[pi % 4];
    const id = 'g' + Math.floor(r() * 1e9);
    const far = ridge(r, 130, 80, 7);
    const midAmp = scene === 'peak' ? 120 : 70;
    const mid = ridge(r, 175, midAmp, 5);
    if (scene === 'peak') {
      const py = 40 + r() * 20;
      mid[3] = [200 + (r() - 0.5) * 50, py];
      mid[2][1] = Math.max(mid[2][1], py + 55);
      mid[4][1] = Math.max(mid[4][1], py + 55);
    }
    const midTop = Math.min(...mid.map(p => p[1]));
    const orbX = 40 + r() * 320, orbY = 30 + r() * 30;
    const els: ReactElement[] = [];

    if (P.night) for (let i = 0; i < 40; i++) els.push(<circle key={'s' + i} cx={r() * 400} cy={r() * 110} r={r() * 1.2 + 0.2} fill="#fff" opacity={0.4 + r() * 0.6} />);
    els.push(<circle key="orb" cx={orbX} cy={orbY} r={P.night ? 11 : 16} fill={P.orb} opacity={0.95} />);
    els.push(<polygon key="far" points={poly(far)} fill={P.far} />);
    faces(far, 130).forEach((c, i) => els.push(<polygon key={'ff' + i} points={c} fill="#000" opacity={0.1} />));
    caps(far, 0.5, r).forEach((c, i) => els.push(<polygon key={'fc' + i} points={c} fill={P.snow} opacity={0.85} />));
    els.push(<polygon key="mid" points={poly(mid)} fill={P.mid} />);
    faces(mid, 175).forEach((c, i) => els.push(<polygon key={'mf' + i} points={c} fill="#000" opacity={0.16} />));
    caps(mid, scene === 'peak' ? 0.4 : 0.45, r).forEach((c, i) => els.push(<polygon key={'mc' + i} points={c} fill={P.snow} />));
    const near = ridge(r, 215, 28, 9);
    const tree = (x: number, y: number, s: number, k: string) => (
      <g key={k} fill="#1f3b2c">
        <polygon points={`${x},${y - 26 * s} ${x - 8 * s},${y - 8 * s} ${x + 8 * s},${y - 8 * s}`} />
        <polygon points={`${x},${y - 18 * s} ${x - 10 * s},${y} ${x + 10 * s},${y}`} />
      </g>
    );
    const house = (x: number, y: number, s: number, k: string, lit = P.night || pi === 2) => (
      <g key={k}>
        <rect x={x - 12 * s} y={y - 16 * s} width={24 * s} height={16 * s} fill="#7a5136" />
        <rect x={x - 12 * s} y={y - 10 * s} width={24 * s} height={2 * s} fill="#4d3322" />
        <polygon points={`${x - 16 * s},${y - 15 * s} ${x},${y - 27 * s} ${x + 16 * s},${y - 15 * s}`} fill="#6c7782" />
        <rect x={x - 4 * s} y={y - 8 * s} width={5 * s} height={5 * s} fill={lit ? '#ffd27a' : '#2a1d14'} />
      </g>
    );

    switch (scene) {
      case 'waterfall': {
        const x = 170 + r() * 60;
        els.push(<path key="wf" d={`M${x},${midTop + 40} C${x - 6},120 ${x + 8},160 ${x - 2},205 L${x + 22},205 C${x + 30},160 ${x + 14},120 ${x + 16},${midTop + 40}Z`} fill="#e9f6ff" opacity={0.92} />);
        for (let i = 0; i < 5; i++) els.push(<path key={'wl' + i} d={`M${x + 3 + i * 3},${midTop + 50} q4,40 0,${130 - i * 6}`} stroke="#a9d6f2" strokeWidth={1} fill="none" />);
        els.push(<ellipse key="pool" cx={x + 10} cy={212} rx={60} ry={9} fill="#bfe4f7" opacity={0.9} />);
        break;
      }
      case 'lake':
        els.push(<ellipse key="lake" cx={200} cy={214} rx={170} ry={20} fill="#9fd0e6" />);
        els.push(<ellipse key="lake2" cx={200} cy={210} rx={110} ry={6} fill="#e3f4fb" opacity={0.6} />);
        break;
      case 'river':
        els.push(<path key="rv" d="M-10,222 C80,205 150,236 230,218 S350,206 410,224 L410,240 L-10,240Z" fill="#8cc7e2" />);
        break;
    }

    els.push(<polygon key="near" points={poly(near)} fill={P.near} />);
    if (snowy) {
      const top = near.map(([x, y]) => `${x},${y}`).join(' ');
      const under = [...near].reverse().map(([x, y], i) => `${x},${y + 5 + (i % 3) * 2}`).join(' ');
      els.push(<polygon key="nearsnow" points={`${top} ${under}`} fill={P.snow} opacity={0.92} />);
    }

    const temple = (x: number, baseY: number, s: number, k: string) => (
      <g key={k} transform={`translate(${x - 50 * s} ${baseY - 140 * s}) scale(${s})`}>{templeEls({ lit: P.night || pi === 2, snow: snowy ? P.snow : undefined })}</g>
    );

    switch (scene) {
      case 'temple': {
        els.push(<polygon key="court" points="70,240 110,214 290,214 330,240" fill="#b9b1a2" />);
        for (let i = 0; i < 6; i++) els.push(<line key={'cl' + i} x1={110 - i * 7} x2={290 + i * 7} y1={214 + i * 5} y2={214 + i * 5} stroke="#9c9488" strokeWidth={0.8} />);
        els.push(<rect key="wallL" x={40} y={208} width={70} height={10} fill="#a39a8b" />);
        els.push(<rect key="wallR" x={290} y={208} width={70} height={10} fill="#a39a8b" />);
        if (side) {
          els.push(...lungtaEls({ x1: 322, y1: 94, x2: 405, y2: 150, sag: 8, size: 9, gap: 12, key: 'lr' }));
          els.push(...lungtaEls({ x1: 322, y1: 94, x2: 215, y2: 178, sag: 6, size: 9, gap: 12, key: 'll', offset: 2 }));
        } else {
          els.push(...lungtaEls({ x1: 200, y1: 69, x2: 405, y2: 150, sag: 10, size: 9, gap: 12, key: 'lr' }));
          els.push(...lungtaEls({ x1: 200, y1: 69, x2: -5, y2: 150, sag: 10, size: 9, gap: 12, key: 'll', offset: 2 }));
        }
        els.push(side ? temple(322, 216, 0.95, 'tmain') : temple(200, 216, 1.15, 'tmain'));
        for (let i = 0; i < 4; i++) els.push(tree(i < 2 ? 18 + i * 34 : 316 + (i - 2) * 40, 236, 1.3 + r() * 0.4, 'tt' + i));
        break;
      }
      case 'village':
      case 'stay': {
        const n = scene === 'stay' ? 1 : 5;
        const tops: [number, number][] = [];
        const hs: ReactElement[] = [];
        for (let i = 0; i < n; i++) {
          const x = scene === 'stay' ? 200 : 60 + i * 70 + r() * 20;
          const y = 232 - (i % 2) * 8, s = scene === 'stay' ? 2.2 : 1.1 + r() * 0.3;
          tops.push([x, y - 27 * s]);
          hs.push(house(x, y, s, 'h' + i));
        }
        if (scene === 'stay') els.push(...lungtaEls({ x1: 200, y1: tops[0][1], x2: 400, y2: 178, sag: 8, size: 9, gap: 12, key: 'ls' }));
        else for (let i = 0; i < n - 1; i += 2) els.push(...lungtaEls({ x1: tops[i][0], y1: tops[i][1], x2: tops[i + 1][0], y2: tops[i + 1][1], sag: 6, size: 7, gap: 10, key: 'lv' + i, offset: i }));
        els.push(...hs);
        if (scene === 'village') els.push(temple(320 + r() * 30, 232, 0.42, 'vt'));
        if (scene === 'stay') els.push(<path key="smoke" d="M218,165 c-8,-10 8,-16 0,-28 c-6,-10 6,-14 2,-24" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={4} fill="none" strokeLinecap="round" />);
        for (let i = 0; i < 6; i++) els.push(tree(20 + r() * 360, 238, 0.9 + r() * 0.6, 't' + i));
        break;
      }
      case 'orchard':
        for (let i = 0; i < 7; i++) {
          const x = 25 + i * 58 + r() * 10, y = 222 + r() * 8;
          els.push(<g key={'o' + i}><rect x={x - 2} y={y} width={4} height={16} fill="#4a3424" /><circle cx={x} cy={y - 6} r={14} fill="#2f6b4f" />
            {[0, 1, 2, 3].map(k => <circle key={k} cx={x - 8 + r() * 16} cy={y - 14 + r() * 14} r={2.4} fill="#d6382c" />)}</g>);
        }
        break;
      case 'trek': {
        els.push(<path key="trail" d="M40,240 L120,212 L80,196 L190,170 L150,150 L250,128" stroke="#f3e3c3" strokeWidth={2.5} strokeDasharray="5 5" fill="none" />);
        els.push(<g key="hiker" transform="translate(186,166)"><circle cy={-12} r={3} fill="#f5d36b" /><rect x={-2} y={-9} width={4} height={9} fill="#d6382c" /><rect x={1} y={-9} width={5} height={6} fill="#e0a33a" /></g>);
        break;
      }
      case 'climb':
        els.push(<polygon key="cliff" points="250,240 262,80 300,60 330,90 360,70 410,90 410,240" fill={P.near} />);
        els.push(<polygon key="cliffshade" points="262,80 300,60 290,240 250,240" fill="#000" opacity={0.18} />);
        els.push(<line key="rope" x1={300} y1={62} x2={286} y2={240} stroke="#e0a33a" strokeWidth={1.5} />);
        els.push(<g key="climber" transform="translate(290,140)"><circle cy={-8} r={3} fill="#f5d36b" /><rect x={-2} y={-5} width={4} height={8} fill="#d6382c" /></g>);
        break;
      case 'festival': {
        const cols = ['#2f6bd6', '#ffffff', '#d6382c', '#2f9e5a', '#f2c230'];
        for (let row = 0; row < 2; row++) for (let i = 0; i < 16; i++) {
          const x = 10 + i * 25, y = 60 + row * 40 + Math.sin(i / 2.5) * 12;
          els.push(<polygon key={`f${row}-${i}`} points={`${x},${y} ${x + 16},${y + 2} ${x + 8},${y + 16}`} fill={cols[i % 5]} opacity={0.92} />);
        }
        els.push(<path key="fl1" d="M0,58 Q200,90 410,58" stroke="#ddd" strokeWidth={0.7} fill="none" />);
        els.push(<g key="fire" transform="translate(200,232)"><polygon points="-18,0 0,-38 18,0" fill="#ec6b2d" /><polygon points="-10,0 0,-24 10,0" fill="#ffd27a" /></g>);
        break;
      }
      case 'taxi':
        els.push(<path key="road" d="M-10,236 L200,214 L60,200 L300,180 L180,168 L420,150" stroke="#cfc7b8" strokeWidth={7} fill="none" strokeLinejoin="round" />);
        els.push(<g key="car" transform="translate(215,206)"><rect x={-14} y={-8} width={28} height={9} rx={2} fill="#f2c230" /><rect x={-8} y={-14} width={16} height={7} rx={2} fill="#f2c230" /><circle cx={-8} cy={2} r={3} fill="#111" /><circle cx={8} cy={2} r={3} fill="#111" /></g>);
        break;
      case 'goods':
        els.push(<rect key="band" x={0} y={190} width={400} height={50} fill="#6e1f2a" />);
        for (let i = 0; i < 20; i++) {
          const x = i * 20 + 10;
          const c = ['#e0a33a', '#2f6b4f', '#f4f1ea', '#d6382c'][i % 4];
          els.push(<polygon key={'d' + i} points={`${x},197 ${x + 9},215 ${x},233 ${x - 9},215`} fill={c} />);
          els.push(<rect key={'dd' + i} x={x - 2} y={213} width={4} height={4} fill="#6e1f2a" />);
        }
        els.push(<rect key="b1" x={0} y={190} width={400} height={3} fill="#e0a33a" />);
        els.push(<rect key="b2" x={0} y={237} width={400} height={3} fill="#e0a33a" />);
        break;
    }

    if (snowy) for (let i = 0; i < 70; i++) els.push(<circle key={'sn' + i} cx={r() * 400} cy={r() * 240} r={0.8 + r() * 1.6} fill="#fff" opacity={0.55 + r() * 0.4} />);

    return (
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className={"art" + (className ? " " + className : "")} role="img" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={P.top} /><stop offset="1" stopColor={P.bot} /></linearGradient>
        </defs>
        <rect width="400" height="240" fill={`url(#${id})`} />
        {els}
      </svg>
    );
  }, [scene, seed, palette, className, snowy, side]);
  return svg;
}


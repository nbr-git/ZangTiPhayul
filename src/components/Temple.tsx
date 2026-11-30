import type { ReactElement } from 'react';
import { lungtaEls } from './Lungta';

export const TIMBER = '#6b4428';
export const TIMBER_D = '#4a2e1a';
export const STONE = '#cdc5b6';
export const STONE_D = '#a39a8b';
export const SLATE = '#56626c';
export const SLATE_L = '#738089';
export const BRASS = '#c9a24a';

type Opts = { mono?: string; lit?: boolean; snow?: string };

// Kinnauri tower temple in a 100×140 box, base at y=140: stone plinth, kath-kuni walls
// (alternating deodar beams and dry stone), a carved timber gallery, two slate-roofed tiers
// with hanging wooden fringe (jhalar), a pyramidal cap and a brass kalash finial.
export function templeEls({ mono, lit, snow }: Opts = {}): ReactElement[] {
  const c = (col: string) => mono ?? col;
  const els: ReactElement[] = [];
  let k = 0;
  const key = () => 't' + k++;
  const fringe = (x1: number, x2: number, y: number) => {
    for (let x = x1; x < x2 - 1; x += 4) els.push(<polygon key={key()} points={`${x},${y} ${x + 2},${y + 3.5} ${x + 4},${y}`} fill={c(TIMBER_D)} />);
  };
  const roof = (bl: number, br: number, tl: number, tr: number, yb: number, yt: number) => {
    els.push(<polygon key={key()} points={`${bl},${yb} ${br},${yb} ${tr},${yt} ${tl},${yt}`} fill={c(SLATE)} />);
    if (!mono) for (let i = 1; i < 4; i++) {
      const y = yt + ((yb - yt) * i) / 4, t = i / 4;
      els.push(<line key={key()} x1={tl + (bl - tl) * t} x2={tr + (br - tr) * t} y1={y} y2={y} stroke={SLATE_L} strokeWidth={0.8} />);
    }
    if (snow) els.push(<polygon key={key()} points={`${tl - 2},${yt + 3} ${tr + 2},${yt + 3} ${tr},${yt} ${tl},${yt}`} fill={snow} />);
    els.push(<rect key={key()} x={bl} y={yb} width={br - bl} height={2.2} fill={c(TIMBER_D)} />);
    fringe(bl + 1, br, yb + 2.2);
  };

  els.push(<rect key={key()} x={8} y={133} width={84} height={7} fill={c(STONE_D)} />);
  els.push(<rect key={key()} x={15} y={127} width={70} height={6} fill={c(STONE)} />);
  els.push(<rect key={key()} x={22} y={80} width={56} height={47} fill={c(STONE)} />);
  for (let y = 82; y < 126; y += 8) els.push(<rect key={key()} x={21} y={y} width={58} height={3} fill={c(TIMBER)} />);
  if (!mono) for (let y = 85; y < 126; y += 8) {
    els.push(<rect key={key()} x={22} y={y} width={5} height={5} fill={TIMBER} />);
    els.push(<rect key={key()} x={73} y={y} width={5} height={5} fill={TIMBER} />);
  }
  els.push(<rect key={key()} x={43} y={104} width={14} height={23} fill={c('#3a2416')} />);
  if (!mono) els.push(<rect key={key()} x={41.5} y={102.5} width={17} height={24.5} fill="none" stroke={BRASS} strokeWidth={1.2} />);

  els.push(<rect key={key()} x={15} y={64} width={70} height={16} fill={c('#7a4e2c')} />);
  if (!mono) {
    for (let x = 18; x < 84; x += 4) els.push(<line key={key()} x1={x} x2={x} y1={66} y2={78} stroke={TIMBER_D} strokeWidth={1} />);
    [26, 46, 66].forEach(x => els.push(<rect key={key()} x={x} y={68} width={8} height={7} fill={lit ? '#ffd27a' : '#2c1b10'} />));
  }
  fringe(16, 85, 80);

  roof(5, 95, 28, 72, 64, 47);
  els.push(<rect key={key()} x={34} y={35} width={32} height={12} fill={c(TIMBER)} />);
  if (!mono) {
    els.push(<rect key={key()} x={34} y={39} width={32} height={2} fill={TIMBER_D} />);
    els.push(<rect key={key()} x={46} y={41.5} width={8} height={5} fill={lit ? '#ffd27a' : '#2c1b10'} />);
  }
  roof(24, 76, 41, 59, 36, 22);
  els.push(<polygon key={key()} points="40,22 60,22 50,11" fill={c(SLATE)} />);
  if (snow) els.push(<polygon key={key()} points="46,15 54,15 50,11" fill={snow} />);
  els.push(<circle key={key()} cx={50} cy={9.5} r={2.6} fill={c(BRASS)} />);
  els.push(<circle key={key()} cx={50} cy={5.6} r={1.8} fill={c(BRASS)} />);
  els.push(<line key={key()} x1={50} x2={50} y1={4} y2={0} stroke={c(BRASS)} strokeWidth={1.2} />);
  return els;
}

export function TempleTower({ size = 90, className, mono, lit, snow, title }: { size?: number; className?: string; mono?: string; lit?: boolean; snow?: string; title?: string }) {
  return (
    <svg width={size * (100 / 140)} height={size} viewBox="0 0 100 140" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {templeEls({ mono, lit, snow })}
    </svg>
  );
}

export function TempleMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M0 34 L11 14 L17 22 L24 9 L40 34Z" fill="#8c98a1" />
      <path d="M24 9 L28 16 L25.5 15 L23 17 L21.4 14.2Z" fill="#fff" />
      <g transform="translate(9 6) scale(0.2)">{templeEls({})}</g>
    </svg>
  );
}

export function TempleScene({ height = 120, snow }: { height?: number; snow?: boolean }) {
  return (
    <svg viewBox="0 0 240 120" height={height} className="temple-scene" aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      <path d="M0 96 L40 52 L62 70 L96 30 L128 66 L150 50 L190 84 L214 62 L240 80 L240 120 L0 120Z" fill="#c9d1d6" />
      <path d="M96 30 L106 42 L101 41 L96 45 L91 41 L86 42Z M40 52 L47 60 L40 59 L34 61Z M150 50 L156 57 L150 56 L145 58Z" fill="#fff" />
      <rect x="0" y="112" width="240" height="8" fill="#b9b1a2" />
      {lungtaEls({ x1: 118, y1: 25, x2: 236, y2: 84, sag: 5, size: 8, gap: 11, key: 'sr' })}
      {lungtaEls({ x1: 118, y1: 25, x2: 4, y2: 84, sag: 5, size: 8, gap: 11, key: 'sl', offset: 2 })}
      <g transform="translate(84 18) scale(0.68)">{templeEls({ snow: snow ? '#fff' : undefined })}</g>
    </svg>
  );
}

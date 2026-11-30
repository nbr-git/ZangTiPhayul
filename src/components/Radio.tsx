import { Link } from 'react-router-dom';
import { pulse } from '../motion';
import { entryAt, next, setVolume, toggle, useCatalogue, useRadio } from '../audio/radio';
import { Icon } from './ui';
import { TempleTower } from './Temple';

export const ORIGINAL_LABEL = 'Original sample music';

export function EqBars({ on }: { on: boolean }) {
  return <span className={'eq' + (on ? ' on' : '')} aria-hidden="true"><i /><i /><i /><i /></span>;
}

export function PlayButton({ big = false }: { big?: boolean }) {
  const r = useRadio();
  const playing = r.status === 'playing';
  return (
    <button className={'radio-play' + (big ? ' big' : '')} onClick={e => { pulse(e.currentTarget); toggle(); }} aria-label={playing ? 'Pause valley radio' : 'Play valley radio'} aria-pressed={playing}>
      <Icon name={playing ? 'pause' : 'play'} size={big ? 34 : 20} fill />
    </button>
  );
}

export function NextButton({ big = false }: { big?: boolean }) {
  const r = useRadio();
  useCatalogue();
  const upcoming = entryAt(r.piece + 1).title;
  return (
    <button className={'radio-next' + (big ? ' big' : '')} onClick={e => { pulse(e.currentTarget); void next(); }} aria-label={'Next track: ' + upcoming} title={'Next: ' + upcoming}>
      <Icon name="next" size={big ? 24 : 18} fill />
    </button>
  );
}

export function VolumeSlider() {
  const r = useRadio();
  return (
    <label className="radio-volume">
      <span className="sr-only">Volume</span>
      <Icon name={r.volume === 0 ? 'mute' : 'volume'} size={20} />
      <input type="range" min={0} max={100} step={1} value={Math.round(r.volume * 100)} onChange={e => setVolume(Number(e.target.value) / 100)} aria-label="Volume" />
      <output>{Math.round(r.volume * 100)}</output>
    </label>
  );
}

/** Docked player: above the bottom nav on phones, inside the sidebar on desktop. Hidden until the stream is started. */
export function MiniPlayer({ variant = 'dock' }: { variant?: 'dock' | 'side' }) {
  const r = useRadio();
  useCatalogue();
  if (r.status === 'idle') return null;
  const p = entryAt(r.piece);
  return (
    <div className={'mini-player ' + variant} role="region" aria-label="Valley radio player">
      <Link to="/music" className="mini-info" aria-label="Open valley radio">
        <span className="mini-art"><TempleTower size={30} /></span>
        <span className="mini-text">
          <small><EqBars on={r.status === 'playing'} /> {r.status === 'playing' ? 'Now playing' : 'Paused'}</small>
          <strong data-testid="now-playing">{p.title}</strong>
        </span>
      </Link>
      <PlayButton />
      <NextButton />
    </div>
  );
}

/** Compact launcher for home/explore: starts the stream in place. */
export function RadioCard() {
  const r = useRadio();
  useCatalogue();
  const p = entryAt(r.piece);
  return (
    <div className="radio-card">
      <PlayButton />
      <Link to="/music" className="radio-card-text">
        <span className="eyebrow">Valley radio · {ORIGINAL_LABEL.toLowerCase()}</span>
        <strong>{r.status === 'idle' ? 'Kinnauri-inspired flute, drone & drum' : p.title}</strong>
        <small>{r.status === 'playing' ? 'Keeps playing while you browse' : 'One continuous stream. No ads, no breaks.'}</small>
      </Link>
      <EqBars on={r.status === 'playing'} />
    </div>
  );
}

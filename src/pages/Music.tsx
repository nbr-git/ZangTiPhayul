import { PIECES, useRadio } from '../audio/radio';
import Art from '../components/Art';
import { EqBars, NextButton, ORIGINAL_LABEL, PlayButton, VolumeSlider } from '../components/Radio';

export default function MusicPage() {
  const r = useRadio();
  const p = PIECES[r.piece];
  const playing = r.status === 'playing';
  return (
    <div className="page music">
      <section className="music-hero">
        <Art scene="temple" seed="valley-radio" palette={2} side />
        <div>
          <span className="eyebrow">ZangTi valley radio</span>
          <h1>Kinnaur, on loop</h1>
          <p>One continuous stream of flute, drone and dholak-style drum. No ads, no breaks. It keeps playing while you move around the app.</p>
        </div>
      </section>

      <section className="radio-deck" aria-label="Player">
        <div className="deck-buttons"><PlayButton big /><NextButton big /></div>
        <div className="deck-now">
          <small><EqBars on={playing} /> {r.status === 'idle' ? 'Ready' : playing ? 'Now playing' : 'Paused'}</small>
          <strong data-testid="deck-title">{p.title}</strong>
          <span className="muted small">{p.mood}</span>
          <span className="deck-next small">Up next: {PIECES[(r.piece + 1) % PIECES.length].title}</span>
        </div>
        <VolumeSlider />
      </section>

      <p className="original-note" role="note">
        <b>{ORIGINAL_LABEL}.</b> Composed and synthesised live in your browser by ZangTi Fayul using folk-style pentatonic modes.
        It is not a recording of any artist, label or traditional Kinnauri song.
      </p>

      <h3 className="sub">In the rotation</h3>
      <ol className="rotation">
        {PIECES.map((x, i) => (
          <li key={x.id} className={i === r.piece && r.status !== 'idle' ? 'current' : ''}>
            <span className="rot-num">{i + 1}</span>
            <span className="grow"><strong>{x.title}</strong><small>{x.mood} · {x.bpm} bpm</small></span>
            {i === r.piece && r.status !== 'idle' && <EqBars on={playing} />}
          </li>
        ))}
      </ol>
      <p className="muted small">Each piece plays for about a minute and a half, then the stream flows into the next and starts again from the top. The drone carries straight across, so there is never a gap.</p>
    </div>
  );
}

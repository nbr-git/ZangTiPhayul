import { useState } from 'react';
import { PIECES, useRadio } from '../audio/radio';
import Art from '../components/Art';
import { Icon } from '../components/ui';
import { EqBars, NextButton, ORIGINAL_LABEL, PlayButton, VolumeSlider } from '../components/Radio';
import RadioVideo from '../components/RadioVideo';

export default function MusicPage() {
  const r = useRadio();
  const [video, setVideo] = useState(false);
  const p = PIECES[r.piece];
  const playing = r.status === 'playing';
  return (
    <div className="page music">
      <section className={'radio-deck player-stage' + (video ? ' video-on' : '')} aria-label="Valley radio player">
        <div className="stage-visual">
          {video ? <RadioVideo piece={r.piece} playing={playing} /> : <Art scene="temple" seed="valley-radio" palette={2} />}
          <span className="stage-badge"><EqBars on={playing} /> {playing ? 'Live' : r.status === 'paused' ? 'Paused' : 'Ready'} · no ads</span>
          {video && <span className="stage-caption">Original animation, drawn live in your browser</span>}
        </div>
        <div className="stage-body">
          <span className="eyebrow">ZangTi valley radio</span>
          <div className="deck-now">
            <small>{r.status === 'idle' ? 'Ready to play' : playing ? 'Now playing' : 'Paused'}</small>
            <strong data-testid="deck-title">{p.title}</strong>
            <span className="muted">{p.mood}</span>
            <span className="deck-next small">Up next: {PIECES[(r.piece + 1) % PIECES.length].title}</span>
          </div>
          <div className="stage-controls">
            <PlayButton big />
            <NextButton big />
            <button className={'video-toggle' + (video ? ' on' : '')} aria-pressed={video} onClick={() => setVideo(v => !v)}>
              <Icon name={video ? 'x' : 'video'} size={20} /> {video ? 'Hide video' : 'Show video'}
            </button>
          </div>
          <VolumeSlider />
        </div>
      </section>

      <p className="music-intro">One continuous stream of flute, drone and dholak-style drum. No ads, no breaks. It keeps playing while you move around the app.</p>
      <p className="original-note" role="note">
        <b>{ORIGINAL_LABEL}.</b> Composed and synthesised live in your browser by ZangTi Fayul using folk-style pentatonic modes.
        It is not a recording of any artist, label or traditional Kinnauri song. The video is an original animation drawn in code, not footage.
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

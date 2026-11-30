import { useState } from 'react';
import { Lungta } from '../components/Lungta';
import { Link } from 'react-router-dom';
import { useDB } from '../data/store';
import Art from '../components/Art';
import { CATEGORIES } from '../components/categories';
import { Icon } from '../components/ui';
import type { Place } from '../data/types';

const KINDS: { key: Place['kind'] | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'temple', label: 'Temples' }, { key: 'peak', label: 'Peaks' }, { key: 'village', label: 'Villages' },
  { key: 'waterfall', label: 'Waterfalls' }, { key: 'lake', label: 'Lakes' }, { key: 'pass', label: 'Passes' },
];

export default function Explore() {
  const db = useDB();
  const [kind, setKind] = useState<(typeof KINDS)[number]['key']>('all');
  const places = db.places.filter(p => kind === 'all' || p.kind === kind);
  return (
    <div className="page">
      <Lungta className="title-lungta" sag={4} size={9} gap={14} />
      <h1 className="page-title">Explore Kinnaur</h1>
      <p className="muted">From Tapri on the Sutlej to Nako under Reo Purgyil.</p>
      <div className="cat-pills">
        {CATEGORIES.map(c => (
          <Link key={c.key} to={c.to} className={'cat-pill ' + c.tone}><Icon name={c.icon} /><span>{c.title}</span></Link>
        ))}
        <Link to="/weather" className="cat-pill tone-snow"><Icon name="mountain" /><span>Snow & Weather</span></Link>
        <Link to="/music" className="cat-pill tone-radio"><Icon name="music" /><span>Valley Radio</span></Link>
      </div>
      <div className="kin-border" aria-hidden="true" />
      <div className="chips" role="tablist">
        {KINDS.map(k => <button key={k.key} role="tab" aria-selected={kind === k.key} className={'chip' + (kind === k.key ? ' on' : '')} onClick={() => setKind(k.key)}>{k.label}</button>)}
      </div>
      <div className="place-list">
        {places.map(p => (
          <article key={p.id} className="place">
            <Art scene={p.scene} seed={p.id} />
            <div className="place-body">
              <div className="place-top"><h3>{p.name}</h3><span className="tag">{p.kind}</span></div>
              <small className="alt">{p.altitude.toLocaleString('en-IN')} m</small>
              <p>{p.blurb}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

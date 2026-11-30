import { useState } from 'react';
import { Cover, uploadImage } from '../components/Photo';
import { Lungta } from '../components/Lungta';
import { Link } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { addPlacePhoto } from '../data/actions';
import { CATEGORIES } from '../components/categories';
import { Icon, toast } from '../components/ui';
import type { Place } from '../data/types';

const KINDS: { key: Place['kind'] | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'temple', label: 'Temples' }, { key: 'peak', label: 'Peaks' }, { key: 'village', label: 'Villages' },
  { key: 'waterfall', label: 'Waterfalls' }, { key: 'lake', label: 'Lakes' }, { key: 'pass', label: 'Passes' },
];

function PlacePhotoButton({ place }: { place: Place }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className={'place-photo-btn' + (busy ? ' busy' : '')} aria-label={`Add a photo of ${place.name}`}>
      <Icon name="camera" size={18} /><span>{busy ? 'Uploading…' : place.photos?.length ? `${place.photos.length} photo${place.photos.length > 1 ? 's' : ''} · add` : 'Add photo'}</span>
      <input type="file" accept="image/*" hidden disabled={busy} onChange={async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        setBusy(true);
        try { addPlacePhoto(place.id, await uploadImage(f)); toast('Photo added to ' + place.name); }
        catch (x) { toast((x as Error).message); }
        finally { setBusy(false); e.target.value = ''; }
      }} />
    </label>
  );
}

export default function Explore() {
  const db = useDB();
  const { me } = useSession();
  const [kind, setKind] = useState<(typeof KINDS)[number]['key']>('all');
  const places = db.places.filter(p => kind === 'all' || p.kind === kind);
  return (
    <div className="page explore">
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
            <Cover item={p} />
            {me && <PlacePhotoButton place={p} />}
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

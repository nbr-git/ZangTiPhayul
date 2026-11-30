import { useState } from 'react';
import { uploadImage } from '../components/Photo';
import { Lungta } from '../components/Lungta';
import { Link } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { createPost } from '../data/actions';
import type { Attachment, Scene } from '../data/types';
import Art from '../components/Art';
import { CATEGORIES } from '../components/categories';
import { PostCard, ShareSheet } from '../components/social';
import { Avatar, Empty, Icon, daysUntil, toast } from '../components/ui';
import { VILLAGE_NAMES } from '../data/geo';
import { SnowBanner } from './Weather';
import { RadioCard } from '../components/Radio';

export default function UserHome() {
  const db = useDB();
  const { me } = useSession();
  const upcoming = db.orders.filter(o => o.userId === me!.id && o.serviceDate > Date.now() && o.status !== 'cancelled').sort((a, b) => a.serviceDate - b.serviceDate);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const available = db.taxis.filter(t => t.available && !t.takenDown).length;

  return (
    <div className="page">
      <section className="greet">
        <Lungta className="greet-lungta" sag={7} size={11} />
        <div>
          <span className="eyebrow">{greet}</span>
          <h1>{me!.name.split(' ')[0]}, where to today?</h1>
        </div>
      </section>

      {upcoming.length > 0 && (
        <Link to="/history" className="next-up">
          <Icon name="clock" />
          <span><small>Next up · {daysUntil(upcoming[0].serviceDate)}</small><strong>{upcoming[0].title}</strong></span>
          <span className="count">{upcoming.length} upcoming</span>
        </Link>
      )}

      <div className="home-cols">
      <div className="home-main">
      <section className="section"><SnowBanner /></section>
      <section className="section"><RadioCard /></section>

      <section className="section">
        <div className="cat-stack">
          {CATEGORIES.map(c => (
            <Link key={c.key} to={c.to} className={'cat-wide ' + c.tone}>
              <Art scene={c.scene} seed={c.key + '-w'} />
              <div className="cat-wide-copy">
                <Icon name={c.icon} size={26} />
                <span><strong>{c.title}</strong><small>{c.key === 'taxi' ? `${available} drivers available now` : c.blurb}</small></span>
                <Icon name="back" className="flip" />
              </div>
            </Link>
          ))}
        </div>
      </section>
      </div>

      <section className="section home-side">
        <div className="section-head"><h2>Recent from Kinnaur</h2><Link to="/feed">Feed</Link></div>
        <Feed limit={8} />
      </section>
      </div>
    </div>
  );
}

export function Composer() {
  const { me } = useSession();
  const [text, setText] = useState('');
  const [village, setVillage] = useState('');
  const [scene, setScene] = useState<Scene>('peak');
  const [image, setImage] = useState<string>();
  if (!me) return null;
  const scenes: Scene[] = ['peak', 'village', 'waterfall', 'trek', 'climb', 'lake', 'orchard'];
  return (
    <form className="composer" onSubmit={e => {
      e.preventDefault();
      if (!text.trim()) return toast('Write something first');
      createPost({ kind: 'post', text: text.trim(), scene, village: village || undefined, image });
      setText(''); setImage(undefined); toast('Posted to the feed');
    }}>
      <div className="composer-top">
        <Avatar user={me} size={36} />
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="Share a trail report, a view, a tip…" aria-label="New post" />
      </div>
      {image && <img src={image} alt="" className="composer-img" />}
      <div className="composer-row">
        <select value={village} onChange={e => setVillage(e.target.value)} aria-label="Village">
          <option value="">Location</option>
          {VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}
        </select>
        {!image && <select value={scene} onChange={e => setScene(e.target.value as Scene)} aria-label="Cover art">
          {scenes.map(s => <option key={s} value={s}>{s}</option>)}
        </select>}
        <label className="btn ghost small file-btn">Photo<input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; if (f) { try { setImage(await uploadImage(f)); } catch (x) { toast((x as Error).message); } } }} /></label>
        <button className="btn primary small">Post</button>
      </div>
    </form>
  );
}

export function Feed({ limit }: { limit?: number }) {
  const db = useDB();
  const [share, setShare] = useState<Attachment | null>(null);
  const posts = db.posts.filter(p => !p.takenDown).sort((a, b) => b.at - a.at).slice(0, limit);
  return (
    <div className="feed">
      <Composer />
      {posts.length === 0 && <Empty title="Quiet in the valley" >No posts yet. Be the first to share.</Empty>}
      {posts.map(p => <PostCard key={p.id} post={p} onShare={setShare} />)}
      <ShareSheet item={share} open={!!share} onClose={() => setShare(null)} />
    </div>
  );
}

export function FeedPage() {
  return (
    <div className="page">
      <h1 className="page-title">Community feed</h1>
      <p className="muted">Trail reports, views and offers from travellers and local businesses.</p>
      <Feed />
    </div>
  );
}

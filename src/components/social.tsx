import { useState } from 'react';
import { pulse } from '../motion';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { addComment, deletePost, sendMessage, toggleLike } from '../data/actions';
import type { Attachment, DB, Post } from '../data/types';
import Art from './Art';
import { Avatar, Icon, Sheet, ago, toast } from './ui';

export function useGuard() {
  const { me } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  return (fn: () => void) => {
    if (!me) { toast('Log in or sign up to continue'); nav('/login?next=' + encodeURIComponent(loc.pathname + loc.search)); return; }
    fn();
  };
}

const PATHS: Record<Attachment['type'], string> = { post: '/feed', event: '/events', stay: '/stays', activity: '/adventures', good: '/shop' };
export function liveTitle(db: DB, a: Attachment): string {
  const item =
    a.type === 'post' ? db.posts.find(x => x.id === a.id)?.title :
    a.type === 'event' ? db.events.find(x => x.id === a.id)?.title :
    a.type === 'stay' ? db.stays.find(x => x.id === a.id)?.name :
    a.type === 'activity' ? db.activities.find(x => x.id === a.id)?.title :
    db.goods.find(x => x.id === a.id)?.name;
  return item ?? a.title;
}
export const attachmentHref = (a: Attachment) => a.type === 'stay' ? `/stays/${a.id}` : `${PATHS[a.type]}#${a.id}`;

export function ShareSheet({ item, open, onClose }: { item: Attachment | null; open: boolean; onClose: () => void }) {
  const db = useDB();
  const { me } = useSession();
  const [sent, setSent] = useState<string[]>([]);
  if (!item) return null;
  const url = location.origin + attachmentHref(item);
  const text = `${item.title} — on ZangTi Fayul, Kinnaur`;
  const friends = me ? db.users.filter(u => me.friends.includes(u.id)) : [];
  const native = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: item.title, text, url }); } catch { /* user dismissed */ }
    } else {
      await navigator.clipboard?.writeText(`${text} ${url}`).catch(() => {});
      toast('Link copied');
    }
  };
  const enc = encodeURIComponent;
  return (
    <Sheet open={open} onClose={() => { setSent([]); onClose(); }} title="Share">
      <p className="muted small">{item.title}</p>
      <button className="btn primary block" onClick={native}><Icon name="share" /> Share via phone apps</button>
      <div className="social-row">
        <a className="chip-link wa" href={`https://wa.me/?text=${enc(text + ' ' + url)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className="chip-link" href={`https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`} target="_blank" rel="noreferrer">Telegram</a>
        <a className="chip-link" href={`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`} target="_blank" rel="noreferrer">Facebook</a>
        <a className="chip-link" href={`https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`} target="_blank" rel="noreferrer">X</a>
      </div>
      <h4 className="sheet-sub">Send to friends</h4>
      {!me && <p className="muted small">Log in to share with your friend list.</p>}
      {me && friends.length === 0 && <p className="muted small">No friends yet. <Link to="/inbox?tab=people" onClick={onClose}>Find people</Link></p>}
      <ul className="friend-list">
        {friends.map(f => (
          <li key={f.id}>
            <Avatar user={f} size={36} /><span>{f.name}<small>@{f.username}</small></span>
            <button className={'btn small ' + (sent.includes(f.id) ? 'ghost' : 'primary')} disabled={sent.includes(f.id)}
              onClick={() => { sendMessage(f.id, 'Check this out', 'share', item); setSent(s => [...s, f.id]); toast(`Sent to ${f.name}`); }}>
              {sent.includes(f.id) ? 'Sent' : 'Send'}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function PostCard({ post, onShare }: { post: Post; onShare: (a: Attachment) => void }) {
  const db = useDB();
  const { me } = useSession();
  const guard = useGuard();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const author = db.users.find(u => u.id === post.authorId);
  const liked = !!me && post.likes.includes(me.id);
  const ctaLink = post.cta?.includes('Shop') ? '/shop' : post.cta?.includes('adventure') ? '/adventures' : post.cta?.includes('stay') ? '/stays' : '/events';
  return (
    <article className={'post' + (post.kind === 'ad' ? ' ad' : '')} id={post.id}>
      <header>
        <Avatar user={author} size={38} />
        <div className="post-who">
          <strong>{author?.name ?? 'Unknown'}</strong>
          <small>{post.village && <><Icon name="pin" size={12} /> {post.village} · </>}{ago(post.at)}</small>
        </div>
        {post.kind === 'ad' && <span className="tag sponsor">Sponsored</span>}
        {me && me.id === post.authorId && <button className="icon-btn" aria-label="Delete post" onClick={() => { deletePost(post.id); toast('Post deleted'); }}><Icon name="x" size={18} /></button>}
      </header>
      <div className="post-media">
        {post.image ? <img src={post.image} alt="" /> : <Art scene={post.scene} seed={post.id} />}
        {post.title && <div className="post-title">{post.title}</div>}
      </div>
      <p className="post-text">{post.text}</p>
      {post.kind === 'ad' && post.cta && <Link className="btn ghost small cta" to={ctaLink}>{post.cta} →</Link>}
      <footer className="post-actions">
        <button className={liked ? 'liked' : ''} aria-pressed={liked} onClick={e => { const b = e.currentTarget; guard(() => { toggleLike(post.id); pulse(b); }); }}>
          <Icon name="heart" fill={liked} /> {post.likes.length}
        </button>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open}><Icon name="comment" /> {post.comments.length}</button>
        <button onClick={() => onShare({ type: 'post', id: post.id, title: post.title ?? post.text.slice(0, 60) })}><Icon name="share" /> Share</button>
      </footer>
      {open && (
        <div className="comments">
          {post.comments.map(c => {
            const cu = db.users.find(u => u.id === c.userId);
            return <div key={c.id} className="comment"><Avatar user={cu} size={28} /><p><strong>{cu?.name}</strong> {c.text}</p></div>;
          })}
          {post.comments.length === 0 && <p className="muted small">No comments yet.</p>}
          <form className="comment-form" onSubmit={e => { e.preventDefault(); guard(() => { addComment(post.id, text); setText(''); }); }}>
            <input value={text} onChange={e => setText(e.target.value)} placeholder={me ? 'Add a comment…' : 'Log in to comment'} aria-label="Comment" />
            <button className="icon-btn" aria-label="Send comment"><Icon name="send" /></button>
          </form>
        </div>
      )}
    </article>
  );
}

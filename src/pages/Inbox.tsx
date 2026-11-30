import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { markRead, sendMessage, toggleFriend } from '../data/actions';
import { attachmentHref, liveTitle } from '../components/social';
import { Avatar, Empty, Icon, ago, fmtDateTime } from '../components/ui';
import { RequireView } from '../components/Layout';

export default function Inbox() {
  return <RequireView views={['user', 'business', 'admin']}><InboxInner /></RequireView>;
}

function InboxInner() {
  const db = useDB();
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'people' ? 'people' : 'chats';
  const [q, setQ] = useState('');
  const mine = db.messages.filter(m => m.fromId === me!.id || m.toId === me!.id);
  const threads = new Map<string, typeof mine[number]>();
  for (const m of [...mine].sort((a, b) => b.at - a.at)) {
    const other = m.fromId === me!.id ? m.toId : m.fromId;
    if (!threads.has(other)) threads.set(other, m);
  }
  const people = db.users.filter(u => u.id !== me!.id && u.role !== 'admin' && (!q || (u.name + u.username).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(me!.friends.includes(b.id)) - Number(me!.friends.includes(a.id)));

  return (
    <div className="page">
      <h1 className="page-title">Inbox</h1>
      <div className="seg wide">
        <button className={tab === 'chats' ? 'on' : ''} onClick={() => setParams({})}><Icon name="chat" /> Chats</button>
        <button className={tab === 'people' ? 'on' : ''} onClick={() => setParams({ tab: 'people' })}><Icon name="users" /> Friends</button>
      </div>
      {tab === 'chats' && <>
        {threads.size === 0 && <Empty icon="chat" title="No conversations yet">Message a driver, host or guide from their listing.</Empty>}
        <ul className="thread-list">
          {[...threads.entries()].map(([otherId, m]) => {
            const other = db.users.find(u => u.id === otherId);
            const unread = mine.filter(x => x.fromId === otherId && !x.read).length;
            return (
              <li key={otherId}>
                <Link to={'/inbox/' + otherId} className={unread ? 'unread' : ''}>
                  <Avatar user={other} size={46} />
                  <span className="grow"><strong>{other?.name}</strong><small>{m.kind === 'call' ? '📞 Call request' : m.kind === 'share' ? `Shared: ${m.attachment ? liveTitle(db, m.attachment) : ''}` : m.text}</small></span>
                  <span className="thread-meta"><small>{ago(m.at)}</small>{unread > 0 && <span className="badge inline">{unread}</span>}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </>}
      {tab === 'people' && <>
        <input className="search" placeholder="Search people & businesses" value={q} onChange={e => setQ(e.target.value)} aria-label="Search people" />
        <ul className="friend-list roomy">
          {people.map(u => {
            const fr = me!.friends.includes(u.id);
            return (
              <li key={u.id}>
                <Avatar user={u} size={42} />
                <span>{u.name}<small>@{u.username} · {u.role === 'business' ? 'Business' : 'Traveller'}</small></span>
                <Link className="icon-btn" to={'/inbox/' + u.id} aria-label={'Message ' + u.name}><Icon name="chat" /></Link>
                <button className={'btn small ' + (fr ? 'ghost' : 'primary')} onClick={() => toggleFriend(u.id)}>{fr ? 'Friends ✓' : 'Add'}</button>
              </li>
            );
          })}
        </ul>
      </>}
    </div>
  );
}

export function Chat() {
  return <RequireView views={['user', 'business', 'admin']}><ChatInner /></RequireView>;
}

function ChatInner() {
  const { id } = useParams();
  const db = useDB();
  const { me } = useSession();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const other = db.users.find(u => u.id === id);
  const msgs = db.messages.filter(m => (m.fromId === me!.id && m.toId === id) || (m.fromId === id && m.toId === me!.id)).sort((a, b) => a.at - b.at);
  useEffect(() => { if (id) markRead(id); end.current?.scrollIntoView(); }, [id, msgs.length]);
  if (!other) return <div className="page"><Empty title="Person not found" /></div>;
  const taxi = db.taxis.find(t => t.ownerId === other.id);
  const phone = taxi?.phone ?? other.phone;

  return (
    <div className="page chat">
      <header className="chat-head">
        <button className="icon-btn" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>
        <Avatar user={other} size={38} />
        <span className="grow"><strong>{other.name}</strong><small>{taxi ? `${taxi.vehicle} · ${taxi.available ? 'available' : 'off duty'}` : '@' + other.username}</small></span>
        <a className="icon-btn" href={'tel:' + phone.replace(/\s/g, '')} aria-label="Call"><Icon name="phone" /></a>
      </header>
      <div className="bubbles">
        {msgs.length === 0 && <p className="muted center small">Say hello to {other.name.split(' ')[0]}.</p>}
        {msgs.map(m => (
          <div key={m.id} className={'bubble ' + (m.fromId === me!.id ? 'out' : 'in') + (m.kind !== 'text' ? ' special' : '')}>
            {m.kind === 'call' && <strong><Icon name="phone" size={14} /> Call-back request</strong>}
            {m.text && <p>{m.text}</p>}
            {m.attachment && <Link to={attachmentHref(m.attachment)} className="attach"><Icon name="share" size={14} /> {liveTitle(db, m.attachment)}</Link>}
            <small>{fmtDateTime(m.at)}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="quick-row">
        <button className="chip" onClick={() => sendMessage(other.id, 'Please call me back when you are free.', 'call')}><Icon name="phone" size={14} /> Request call</button>
        {taxi && <button className="chip" onClick={() => sendMessage(other.id, 'Are you available for a ride today?')}>Available today?</button>}
      </div>
      <form className="chat-form" onSubmit={e => { e.preventDefault(); sendMessage(other.id, text); setText(''); }}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Message…" aria-label="Message" />
        <button className="btn primary" aria-label="Send"><Icon name="send" /></button>
      </form>
    </div>
  );
}

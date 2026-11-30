import { useState } from 'react';
import { PayBadge } from './Pay';
import { useTracks } from '../components/AdminMusic';
import { Link, useNavigate } from 'react-router-dom';
import { useDB } from '../data/store';
import { setOrderStatus, setPriority, setTakenDown, switchView } from '../data/actions';
import type { Order, Priority, Scene } from '../data/types';
import Art from '../components/Art';
import { RequireView } from '../components/Layout';
import { Avatar, Empty, Icon, ago, fmtDate, inr, toast } from '../components/ui';

const PRIORITIES: Priority[] = ['urgent', 'high', 'normal', 'low'];
const RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export default function AdminConsole() {
  return <RequireView views={['admin']}><Overview /></RequireView>;
}

function Overview() {
  const db = useDB();
  const nav = useNavigate();
  const openOrders = db.orders.filter(o => o.status === 'placed' || o.status === 'confirmed');
  const urgent = openOrders.filter(o => o.priority === 'urgent' || o.priority === 'high').length;
  const down = [db.posts, db.events, db.stays, db.taxis, db.goods, db.activities, db.guides].flat().filter(x => x.takenDown).length;
  const cards = [
    { to: '/admin/orders', icon: 'list', title: 'All orders', sub: `${db.orders.length} total · ${urgent} high priority`, tone: 'tone-apple' },
    { to: '/admin/moderate?tab=merchant', icon: 'calendar', title: 'Merchant events & ads', sub: `${db.events.length} events · ${db.posts.filter(p => p.kind === 'ad').length} ads`, tone: 'tone-dusk' },
    { to: '/admin/moderate?tab=posts', icon: 'comment', title: 'User posts', sub: `${db.posts.filter(p => p.kind === 'post').length} posts`, tone: 'tone-glacier' },
    { to: '/admin/moderate?tab=listings', icon: 'store', title: 'Listings', sub: 'Stays, taxis, guides, activities, goods', tone: 'tone-thepang' },
  ];
  const tracks = useTracks();
  return (
    <div className="page">
      <section className="admin-head">
        <Art scene="temple" seed="admin-kamru" palette={3} side />
        <div>
          <span className="eyebrow">Configurations</span>
          <h1>Admin console</h1>
          <div className="stats light">
            <div><b>{db.users.length}</b><small>accounts</small></div>
            <div><b>{openOrders.length}</b><small>open orders</small></div>
            <div><b>{down}</b><small>taken down</small></div>
          </div>
        </div>
      </section>
      <div className="config-grid">
        {cards.map(c => (
          <Link key={c.to} to={c.to} className={'config-card ' + c.tone}><Icon name={c.icon} size={26} /><strong>{c.title}</strong><small>{c.sub}</small></Link>
        ))}
        <Link to="/admin/music" className="config-card tone-radio">
          <Icon name="music" size={26} /><strong>Valley Radio music</strong><small>Managed in Music · {tracks.length} uploaded track{tracks.length === 1 ? '' : 's'}</small>
        </Link>
      </div>
      <section className="section">
        <h3 className="sub">See what others see</h3>
        <div className="row stretch">
          <button className="btn ghost grow" onClick={() => { switchView('business'); nav('/business'); toast('Now viewing as Business'); }}><Icon name="store" /> Business view</button>
          <button className="btn ghost grow" onClick={() => { switchView('user'); nav('/'); toast('Now viewing as User'); }}><Icon name="user" /> User view</button>
        </div>
      </section>
      <div className="admin-cols">
      <section className="section">
        <div className="section-head"><h2>Needs attention</h2><Link to="/admin/orders">All orders</Link></div>
        <ul className="order-list">
          {[...openOrders].sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.at - a.at).slice(0, 4).map(o => <AdminOrder key={o.id} o={o} />)}
        </ul>
      </section>
      <section className="section">
        <h3 className="sub">Accounts</h3>
        <ul className="friend-list roomy">
          {db.users.slice(0, 50).map(u => (
            <li key={u.id}><Avatar user={u} size={36} /><span>{u.name}<small>@{u.username} · {u.role}</small></span></li>
          ))}
        </ul>
      </section>
      </div>
    </div>
  );
}

function AdminOrder({ o }: { o: Order }) {
  const db = useDB();
  const buyer = db.users.find(u => u.id === o.userId);
  const seller = db.users.find(u => u.id === o.sellerId);
  return (
    <li className={'order admin-order p-' + o.priority}>
      <div className="grow">
        <small className="order-kind">{o.type} · placed {ago(o.at)} ago · for {fmtDate(o.serviceDate)}</small>
        <strong>{o.title}</strong>
        <small>{o.detail}</small>
        <small>{buyer?.name} → {seller?.name}</small>
        <div className="prio" role="radiogroup" aria-label="Priority">
          {PRIORITIES.map(p => (
            <button key={p} role="radio" aria-checked={o.priority === p} className={'prio-btn ' + p + (o.priority === p ? ' on' : '')}
              onClick={() => { setPriority(o.id, p); toast(`Priority set to ${p}`); }}>{p}</button>
          ))}
        </div>
      </div>
      <div className="order-side">
        <b>{inr(o.amount)}</b>
        <PayBadge o={o} />
        <select className={'pill s-' + o.status} value={o.status} onChange={e => { setOrderStatus(o.id, e.target.value as Order['status']); toast('Status updated'); }} aria-label="Order status">
          {['placed', 'confirmed', 'completed', 'cancelled'].map(s => <option key={s}>{s}</option>)}
        </select>
      </div>
    </li>
  );
}

export function AdminOrders() {
  return <RequireView views={['admin']}><OrdersInner /></RequireView>;
}

function OrdersInner() {
  const db = useDB();
  const [status, setStatus] = useState<'open' | 'all' | Order['status']>('open');
  const [sort, setSort] = useState<'priority' | 'newest' | 'date'>('priority');
  const orders = db.orders
    .filter(o => status === 'all' || (status === 'open' ? o.status === 'placed' || o.status === 'confirmed' : o.status === status))
    .sort((a, b) => sort === 'priority' ? RANK[a.priority] - RANK[b.priority] || a.serviceDate - b.serviceDate : sort === 'newest' ? b.at - a.at : a.serviceDate - b.serviceDate);
  const total = orders.reduce((s, o) => s + o.amount, 0);
  return (
    <div className="page">
      <h1 className="page-title">All orders</h1>
      <p className="muted">Every booking and purchase placed by users. Set priority to order the fulfilment queue.</p>
      <div className="chips">
        {(['open', 'all', 'placed', 'confirmed', 'completed', 'cancelled'] as const).map(s => <button key={s} className={'chip' + (status === s ? ' on' : '')} onClick={() => setStatus(s)}>{s}</button>)}
      </div>
      <label className="inline-select">Sort by
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="priority">Priority</option><option value="newest">Newest</option><option value="date">Service date</option></select>
      </label>
      <p className="small muted">{orders.length} orders · {inr(total)}</p>
      {orders.length === 0 && <Empty icon="list" title="No orders in this filter" />}
      <ul className="order-list">{orders.map(o => <AdminOrder key={o.id} o={o} />)}</ul>
    </div>
  );
}

export function AdminModerate() {
  return <RequireView views={['admin']}><ModerateInner /></RequireView>;
}

type Col = 'posts' | 'events' | 'stays' | 'taxis' | 'guides' | 'activities' | 'goods';
type Row = { col: Col; id: string; title: string; sub: string; owner?: string; down?: boolean; scene?: Scene };

function ModerateInner() {
  const db = useDB();
  const initial = new URLSearchParams(location.search).get('tab');
  const [tab, setTab] = useState<'merchant' | 'posts' | 'listings'>(initial === 'posts' || initial === 'listings' ? initial : 'merchant');
  const name = (id: string) => db.users.find(u => u.id === id)?.name;
  let rows: Row[] = [];
  if (tab === 'merchant') rows = [
    ...db.posts.filter(p => p.kind === 'ad').map(p => ({ col: 'posts' as Col, id: p.id, title: p.title ?? p.text.slice(0, 50), sub: 'Advertisement', owner: name(p.authorId), down: p.takenDown, scene: p.scene })),
    ...db.events.map(e => ({ col: 'events' as Col, id: e.id, title: e.title, sub: `Event · ${e.village} · ${fmtDate(e.date)}`, owner: name(e.ownerId), down: e.takenDown, scene: e.scene })),
  ];
  if (tab === 'posts') rows = db.posts.filter(p => p.kind === 'post').map(p => ({ col: 'posts' as Col, id: p.id, title: p.text.slice(0, 80), sub: `Post · ${p.likes.length} likes · ${p.comments.length} comments`, owner: name(p.authorId), down: p.takenDown, scene: p.scene }));
  if (tab === 'listings') rows = [
    ...db.stays.map(s => ({ col: 'stays' as Col, id: s.id, title: s.name, sub: `Stay · ${s.village}`, owner: name(s.ownerId), down: s.takenDown, scene: s.scene })),
    ...db.taxis.map(t => ({ col: 'taxis' as Col, id: t.id, title: `${t.driverName} · ${t.vehicle}`, sub: 'Taxi', owner: name(t.ownerId), down: t.takenDown, scene: 'taxi' as Scene })),
    ...db.guides.map(g => ({ col: 'guides' as Col, id: g.id, title: g.name, sub: 'Trek guide', owner: name(g.ownerId), down: g.takenDown, scene: 'trek' as Scene })),
    ...db.activities.map(a => ({ col: 'activities' as Col, id: a.id, title: a.title, sub: 'Activity', owner: name(a.ownerId), down: a.takenDown, scene: a.scene })),
    ...db.goods.map(g => ({ col: 'goods' as Col, id: g.id, title: g.name, sub: 'Product', owner: name(g.ownerId), down: g.takenDown, scene: g.scene })),
  ];
  return (
    <div className="page">
      <h1 className="page-title">Moderation</h1>
      <div className="seg wide three">
        <button className={tab === 'merchant' ? 'on' : ''} onClick={() => setTab('merchant')}>Events & ads</button>
        <button className={tab === 'posts' ? 'on' : ''} onClick={() => setTab('posts')}>User posts</button>
        <button className={tab === 'listings' ? 'on' : ''} onClick={() => setTab('listings')}>Listings</button>
      </div>
      <ul className="mod-list">
        {rows.map(r => (
          <li key={r.col + r.id} className={r.down ? 'down' : ''}>
            {r.scene && <span className="thumb"><Art scene={r.scene} seed={r.id} /></span>}
            <span className="grow"><strong>{r.title}</strong><small>{r.sub} · {r.owner}</small></span>
            <button className={'btn small ' + (r.down ? 'ghost' : 'danger')} onClick={() => { setTakenDown(r.col, r.id, !r.down); toast(r.down ? 'Restored' : 'Taken down'); }}>
              {r.down ? 'Restore' : 'Take down'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

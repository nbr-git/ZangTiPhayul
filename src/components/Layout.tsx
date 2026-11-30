import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getDB, getSession, onRemoteChange, onSyncError, useDB, useSession } from '../data/store';
import type { Message, Order } from '../data/types';
import { allowedViews, logout, switchView } from '../data/actions';
import type { View } from '../data/types';
import { Avatar, Icon, Sheet, Toaster, toast } from './ui';
import { TempleMark, TempleScene } from './Temple';
import { Lungta } from './Lungta';
import { EqBars, MiniPlayer } from './Radio';
import { useRadio } from '../audio/radio';

const NAV: Record<'public' | View, { to: string; icon: string; label: string; end?: boolean }[]> = {
  public: [
    { to: '/', icon: 'home', label: 'Home', end: true },
    { to: '/explore', icon: 'compass', label: 'Explore' },
    { to: '/stays', icon: 'bed', label: 'Stays' },
    { to: '/events', icon: 'calendar', label: 'Events' },
    { to: '/login', icon: 'user', label: 'Log in' },
  ],
  user: [
    { to: '/', icon: 'home', label: 'Home', end: true },
    { to: '/explore', icon: 'compass', label: 'Explore' },
    { to: '/inbox', icon: 'chat', label: 'Inbox' },
    { to: '/history', icon: 'clock', label: 'History' },
    { to: '/settings', icon: 'user', label: 'Me' },
  ],
  business: [
    { to: '/business', icon: 'store', label: 'Dashboard', end: true },
    { to: '/business/new', icon: 'plus', label: 'Post' },
    { to: '/business/orders', icon: 'list', label: 'Bookings' },
    { to: '/inbox', icon: 'chat', label: 'Inbox' },
    { to: '/settings', icon: 'user', label: 'Me' },
  ],
  admin: [
    { to: '/admin', icon: 'shield', label: 'Console', end: true },
    { to: '/admin/orders', icon: 'list', label: 'Orders' },
    { to: '/admin/music', icon: 'music', label: 'Music' },
    { to: '/admin/moderate', icon: 'flag', label: 'Moderate' },
    { to: '/explore', icon: 'compass', label: 'Explore' },
    { to: '/settings', icon: 'user', label: 'Me' },
  ],
};

const DISCOVER = [
  { to: '/music', icon: 'music', label: 'Valley radio' },
  { to: '/weather', icon: 'mountain', label: 'Snow & weather' },
  { to: '/stays', icon: 'bed', label: 'Hotels & homestays' },
  { to: '/taxi', icon: 'car', label: 'Taxis & ride share' },
  { to: '/adventures', icon: 'flag', label: 'Adventures & guides' },
  { to: '/events', icon: 'calendar', label: 'Events & festivals' },
  { to: '/shop', icon: 'bag', label: 'Kinnauri goods' },
  { to: '/feed', icon: 'comment', label: 'Community feed' },
];

const DESKTOP = '(min-width: 1024px)';
function useIsDesktop() {
  return useSyncExternalStore(
    cb => { const m = matchMedia(DESKTOP); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => matchMedia(DESKTOP).matches,
  );
}

export const VIEW_LABEL: Record<View, string> = { admin: 'Admin', business: 'Business', user: 'User' };
export const VIEW_HOME: Record<View, string> = { admin: '/admin', business: '/business', user: '/' };

const STATUS_TEXT: Record<string, string> = { confirmed: 'was confirmed', completed: 'is complete', declined: 'was declined', cancelled: 'was cancelled' };

/** In-app notices for changes that arrive live from other browsers, plus server rejections of local edits. */
function LiveNotices() {
  const nav = useNavigate();
  const seen = useRef(new Map<string, string>());
  useEffect(() => {
    for (const o of getDB().orders) { seen.current.set(o.id, o.status); if (o.payment) seen.current.set(o.id + ':paid', '1'); if (o.upi) seen.current.set(o.id + ':upi', o.upi.stage + (o.upi.note ?? '')); }
    for (const m of getDB().messages) seen.current.set(m.id, 'msg');
    const offSync = onSyncError(msg => toast(msg || 'That change was not saved.'));
    const offRemote = onRemoteChange(changes => {
      const me = getSession()?.userId;
      if (!me) return;
      const db = getDB();
      for (const c of changes) {
        if (c.coll === 'messages' && c.data) {
          const m = c.data as unknown as Message;
          if (m.toId === me && !m.read && !seen.current.has(m.id)) {
            const from = db.users.find(u => u.id === m.fromId);
            toast(`New message from ${from?.name ?? 'someone'}`);
          }
          seen.current.set(m.id, 'msg');
        }
        if (c.coll === 'orders' && c.data) {
          const o = c.data as unknown as Order;
          const prev = seen.current.get(o.id);
          if (!prev && o.sellerId === me && o.userId !== me) toast(`New booking: ${o.title}`);
          else if (prev && prev !== o.status && o.userId === me && o.status !== 'cancelled' && STATUS_TEXT[o.status]) toast(`Your booking “${o.title}” ${STATUS_TEXT[o.status]}`);
          else if (o.payment && o.sellerId === me && !seen.current.has(o.id + ':paid')) { toast(`Payment received for ${o.title}`); seen.current.set(o.id + ':paid', '1'); }
          const upi = o.upi && !o.payment ? o.upi.stage + (o.upi.note ?? '') : '';
          if (upi && seen.current.get(o.id + ':upi') !== upi) {
            const s = o.upi!.stage;
            if (o.sellerId === me && s === 'requested') toast(`Payment requested for ${o.title}: send your UPI QR`);
            else if (o.sellerId === me && s === 'transferred') toast(`${o.title}: buyer marked ₹${o.amount} as transferred`);
            else if (o.userId === me && s === 'qr') toast(o.upi!.note ? `UPI transfer for ${o.title} not received yet` : `UPI QR received for ${o.title}`);
          }
          if (upi) seen.current.set(o.id + ':upi', upi);
          seen.current.set(o.id, o.status);
        }
      }
    });
    const onSw = (e: MessageEvent) => { if (e.data?.type === 'open' && typeof e.data.url === 'string') nav(e.data.url); };
    navigator.serviceWorker?.addEventListener('message', onSw);
    return () => { offSync(); offRemote(); navigator.serviceWorker?.removeEventListener('message', onSw); };
  }, [nav]);
  return null;
}

export default function Layout() {
  const { me, view } = useSession();
  const db = useDB();
  const nav = useNavigate();
  const [switcher, setSwitcher] = useState(false);
  const routeKey = useLocation().pathname;
  const items = NAV[view ?? 'public'];
  const views = me ? allowedViews(me.role) : [];
  const desktop = useIsDesktop();
  const radio = useRadio();
  const unread = me ? db.messages.filter(m => m.toId === me.id && !m.read).length : 0;

  return (
    <div className={'app view-' + (view ?? 'public') + (radio.status !== 'idle' && !desktop ? ' has-player' : '')}>
      {desktop && <aside className="sidenav" aria-label="Sidebar">
        <Link to={view ? VIEW_HOME[view] : '/'} className="brand side-brand" aria-label="ZangTi Fayul home">
          <TempleMark size={42} />
          <span>ZangTi<em>Fayul</em><small>Kinnaur · Himachal</small></span>
        </Link>
        <nav className="side-group" aria-label="Main">
          {items.filter(i => i.to !== '/login').map(i => (
            <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => 'side-item' + (isActive ? ' active' : '')}>
              <Icon name={i.icon} size={20} /><span>{i.label === 'Me' ? 'Settings' : i.label}</span>
              {i.to === '/inbox' && unread > 0 && <span className="badge inline">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        {(view === 'user' || !view) && (
          <nav className="side-group" aria-label="Discover Kinnaur">
            <h4>Discover Kinnaur</h4>
            {DISCOVER.filter(d => !items.some(i => i.to === d.to)).map(d => (
              <NavLink key={d.to} to={d.to} className={({ isActive }) => 'side-item' + (isActive ? ' active' : '')}>
                <Icon name={d.icon} size={20} /><span>{d.label}</span>
              </NavLink>
            ))}
          </nav>
        )}
        <div className="side-foot">
          <TempleScene height={96} />
          <MiniPlayer variant="side" />
          {me ? (
            <button className="side-account" onClick={() => setSwitcher(true)}>
              <Avatar user={me} size={36} />
              <span><strong>{me.name}</strong><small>{view ? VIEW_LABEL[view] + ' view' : ''}{views.length > 1 ? ' · switch' : ''}</small></span>
              <Icon name="swap" size={18} />
            </button>
          ) : (
            <div className="side-auth">
              <Link to="/login" className="btn ghost small">Log in</Link>
              <Link to="/signup" className="btn primary small">Join</Link>
            </div>
          )}
        </div>
      </aside>}

      <header className="topbar">
        <Link to={view ? VIEW_HOME[view] : '/'} className="brand" aria-label="ZangTi Fayul home">
          <TempleMark size={34} />
          <span>ZangTi<em>Fayul</em></span>
        </Link>
        {desktop && <span className="topbar-place">Kinnaur · Sutlej, Baspa &amp; Spiti valleys</span>}
        <div className="topbar-right">
          {!desktop && (
            <Link to="/music" className={'radio-btn' + (radio.status === 'playing' ? ' on' : '')} aria-label="Valley radio">
              {radio.status === 'playing' ? <EqBars on /> : <Icon name="music" size={20} />}
            </Link>
          )}
          {me && views.length > 1 && (
            <button className={'view-pill v-' + view} onClick={() => setSwitcher(true)} aria-label="Switch view">
              <Icon name="swap" size={16} /> {VIEW_LABEL[view!]}
            </button>
          )}
          {me ? (
            <button className="avatar-btn" onClick={() => setSwitcher(true)} aria-label="Account menu">
              <Avatar user={me} size={34} />{unread > 0 && <span className="dot" />}
            </button>
          ) : (
            <Link to="/signup" className="btn small primary">Join</Link>
          )}
        </div>
      </header>
      <Lungta className="lungta-band" sag={5} size={10} gap={16} />

      <main className="main"><div className="route-view" key={routeKey}><Outlet /></div></main>

      {!desktop && <MiniPlayer />}
      {!desktop && <nav className="bottomnav" aria-label="Main">
        {items.map(i => (
          <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
            <span className="nav-icon"><Icon name={i.icon} />{i.to === '/inbox' && unread > 0 && <span className="badge">{unread}</span>}</span>
            <span>{i.label}</span>
          </NavLink>
        ))}
      </nav>}

      <Sheet open={switcher} onClose={() => setSwitcher(false)} title={me ? me.name : ''}>
        {me && (
          <>
            <p className="muted small">@{me.username} · {VIEW_LABEL[me.role]} account</p>
            {views.length > 1 && <h4 className="sheet-sub">See the app as</h4>}
            <div className="view-options">
              {views.length > 1 && views.map(v => (
                <button key={v} className={'view-option' + (v === view ? ' current' : '')} onClick={() => {
                  switchView(v); setSwitcher(false); nav(VIEW_HOME[v]); toast(`Now viewing as ${VIEW_LABEL[v]}`);
                }}>
                  <Icon name={v === 'admin' ? 'shield' : v === 'business' ? 'store' : 'user'} />
                  <span><strong>{VIEW_LABEL[v]} view</strong><small>{v === 'admin' ? 'Configurations, orders, moderation' : v === 'business' ? 'Listings, rooms, bookings' : 'Feed, categories, bookings'}</small></span>
                  {v === view && <Icon name="check" />}
                </button>
              ))}
            </div>
            <div className="menu-list">
              <Link to="/settings" onClick={() => setSwitcher(false)}><Icon name="settings" /> Settings</Link>
              <Link to="/inbox" onClick={() => setSwitcher(false)}><Icon name="chat" /> Inbox {unread > 0 && <span className="badge inline">{unread}</span>}</Link>
              <Link to="/history" onClick={() => setSwitcher(false)}><Icon name="clock" /> My bookings & history</Link>
              <button onClick={() => { logout(); setSwitcher(false); nav('/'); toast('Logged out'); }}><Icon name="logout" /> Log out</button>
            </div>
          </>
        )}
      </Sheet>
      <Toaster />
      <LiveNotices />
    </div>
  );
}

export function RequireView({ views, children }: { views: View[]; children: ReactNode }) {
  const { me, view } = useSession();
  if (!me) return <Gate title="Log in to continue" body="This page is for signed-in members." />;
  if (!view || !views.includes(view)) {
    const can = views.find(v => allowedViews(me.role).includes(v));
    return (
      <Gate title={can ? `Switch to ${VIEW_LABEL[can]} view` : 'Not available for your account'}
        body={can ? 'You are currently viewing the app as ' + VIEW_LABEL[view!] + '.' : 'Your account type cannot open this page.'}
        action={can ? <button className="btn primary" onClick={() => switchView(can)}>Switch to {VIEW_LABEL[can]}</button> : undefined} />
    );
  }
  return <>{children}</>;
}

function Gate({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="gate">
      <TempleScene height={130} />
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      {action ?? <Link className="btn primary" to={'/login?next=' + encodeURIComponent(location.pathname)}>Log in</Link>}
    </div>
  );
}

import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { allowedViews, logout, switchView } from '../data/actions';
import type { View } from '../data/types';
import { Avatar, Icon, Sheet, Toaster, toast } from './ui';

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
    { to: '/admin/moderate', icon: 'flag', label: 'Moderate' },
    { to: '/explore', icon: 'compass', label: 'Explore' },
    { to: '/settings', icon: 'user', label: 'Me' },
  ],
};

export const VIEW_LABEL: Record<View, string> = { admin: 'Admin', business: 'Business', user: 'User' };
export const VIEW_HOME: Record<View, string> = { admin: '/admin', business: '/business', user: '/' };

export default function Layout() {
  const { me, view } = useSession();
  const db = useDB();
  const nav = useNavigate();
  const [switcher, setSwitcher] = useState(false);
  const items = NAV[view ?? 'public'];
  const views = me ? allowedViews(me.role) : [];
  const unread = me ? db.messages.filter(m => m.toId === me.id && !m.read).length : 0;

  return (
    <div className={'app view-' + (view ?? 'public')}>
      <header className="topbar">
        <Link to={view ? VIEW_HOME[view] : '/'} className="brand" aria-label="ZangTi Fayul home">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><path d="M2 26 L11 10 L16 17 L21 8 L30 26Z" fill="currentColor" /><path d="M21 8 L24.5 14.5 L22 13.5 L20 15 L18.4 12.6Z" fill="#fff" /></svg>
          <span>ZangTi<em>Fayul</em></span>
        </Link>
        <div className="topbar-right">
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

      <main className="main"><Outlet /></main>

      <nav className="bottomnav" aria-label="Main">
        {items.map(i => (
          <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
            <span className="nav-icon"><Icon name={i.icon} />{i.to === '/inbox' && unread > 0 && <span className="badge">{unread}</span>}</span>
            <span>{i.label}</span>
          </NavLink>
        ))}
      </nav>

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
      <Icon name="mountain" size={42} />
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      {action ?? <Link className="btn primary" to={'/login?next=' + encodeURIComponent(location.pathname)}>Log in</Link>}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { PasswordRules } from './Auth';
import { disablePush, enablePush, pushState, type PushState } from '../data/push';
import { uploadImage } from '../components/Photo';
import { Link, useNavigate } from 'react-router-dom';
import { useSession, resetDemo } from '../data/store';
import { changePassword, logout, updateProfile } from '../data/actions';
import { RequireView, VIEW_LABEL } from '../components/Layout';
import { Avatar, Icon, toast } from '../components/ui';

export default function Settings() {
  return <RequireView views={['user', 'business', 'admin']}><SettingsInner /></RequireView>;
}

function SettingsInner() {
  const { me } = useSession();
  const nav = useNavigate();
  const [f, setF] = useState({ name: me!.name, username: me!.username, email: me!.email, phone: me!.phone, bio: me!.bio ?? '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  return (
    <div className="page settings">
      <h1 className="page-title">Settings</h1>
      <section className="profile-card">
        <label className="avatar-edit" aria-label="Change profile picture">
          <Avatar user={me} size={92} />
          <span className="cam"><Icon name="plus" size={18} /></span>
          <input type="file" accept="image/*" onChange={async e => {
            const file = e.target.files?.[0];
            if (!file) return;
            try { updateProfile({ avatar: await uploadImage(file, 480) }); toast('Profile picture updated'); } catch (x) { toast((x as Error).message); }
          }} />
        </label>
        <div><strong>{me!.name}</strong><small>@{me!.username} · {VIEW_LABEL[me!.role]}</small>
          {me!.avatar && <button className="link-btn" onClick={() => updateProfile({ avatar: undefined })}>Remove photo</button>}
        </div>
      </section>

      <form className="form-card" onSubmit={e => {
        e.preventDefault();
        const r = updateProfile({ name: f.name.trim() || me!.name, username: f.username, email: f.email.trim(), phone: f.phone.trim(), bio: f.bio.trim() });
        setErr(r ?? ''); if (!r) toast('Profile saved');
      }}>
        <h3>Profile</h3>
        <label>Display name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label>Username<input value={f.username} onChange={e => setF({ ...f, username: e.target.value })} autoCapitalize="none" /></label>
        <label>Email<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label>Phone<input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label>Bio<input value={f.bio} onChange={e => setF({ ...f, bio: e.target.value })} placeholder="A line about you" /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary block">Save profile</button>
      </form>

      <form className="form-card" onSubmit={async e => {
        e.preventDefault();
        setPwBusy(true);
        const r = await changePassword(pw.current, pw.next);
        setPwBusy(false);
        setPwErr(r ?? ''); if (!r) { setPw({ current: '', next: '' }); toast('Password changed'); }
      }}>
        <h3>Password</h3>
        <label>Current password<input type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></label>
        <label>New password<input type="password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></label>
        {pw.next && <PasswordRules value={pw.next} />}
        {pwErr && <p className="error" role="alert">{pwErr}</p>}
        <button className="btn primary block" disabled={pwBusy}>Change password</button>
      </form>

      <NotificationsCard />

      {me!.role === 'admin' && <p className="form-card small">Google Drive and Valley Radio uploads are managed in the admin <Link to="/admin/music">Music</Link> section.</p>}

      <div className="form-card">
        <button className="btn ghost block" onClick={() => { logout(); nav('/'); }}><Icon name="logout" /> Log out</button>
        {me!.role === 'admin' && <button className="btn danger block" onClick={() => { if (confirm('Reset all demo data to the original seed?')) { resetDemo(); nav('/'); toast('Demo data reset'); } }}>Reset demo data</button>}
      </div>
    </div>
  );
}

function NotificationsCard() {
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void pushState().then(setSt); }, []);
  const run = async (f: () => Promise<PushState>) => {
    setBusy(true);
    try { const r = await f(); setSt(r); toast(r === 'on' ? 'Notifications on' : r === 'denied' ? 'Notifications are blocked in this browser' : 'Notifications off'); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="form-card" data-testid="push-card" data-state={st ?? 'loading'}>
      <h3>Notifications</h3>
      <p className="muted small">Get a browser notification for new messages and booking updates, even when ZangTi Fayul is closed.</p>
      {st === 'unsupported' && <p className="small">This browser does not support push notifications.</p>}
      {st === 'denied' && <p className="small">Notifications are blocked. Allow them in your browser's site settings, then try again.</p>}
      {st === 'on'
        ? <button className="btn ghost block" disabled={busy} onClick={() => run(disablePush)}>Turn off notifications</button>
        : <button className="btn primary block" disabled={busy || st === 'unsupported' || st === null} onClick={() => run(enablePush)}>Turn on notifications</button>}
    </section>
  );
}

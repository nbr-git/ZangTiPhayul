import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { login, signup } from '../data/actions';
import { VILLAGE_NAMES } from '../data/geo';
import Art from '../components/Art';
import { Icon, toast } from '../components/ui';
import { VIEW_HOME } from '../components/Layout';

export function Login() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="page auth">
      <div className="auth-art"><Art scene="temple" seed="login-mathi-devi" palette={2} /></div>
      <form className="auth-card" onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        const r = await login(username, password);
        setBusy(false);
        if (typeof r === 'string') return setErr(r);
        toast(`Welcome, ${r.name}`);
        nav(params.get('next') || VIEW_HOME[r.role], { replace: true });
      }}>
        <h1>Log in</h1>
        <p className="muted">One login for travellers, businesses and admins. Your homepage depends on your account.</p>
        <div className="role-legend">
          <span><Icon name="user" size={16} /> User</span><span><Icon name="store" size={16} /> Business</span><span><Icon name="shield" size={16} /> Admin</span>
        </div>
        <label>Username<input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required autoCapitalize="none" /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary block" disabled={busy}>Log in</button>
        <p className="muted small center">New here? <Link to={'/signup' + (params.get('next') ? '?next=' + encodeURIComponent(params.get('next')!) : '')}>Create an account</Link></p>
        <details className="demo">
          <summary>Demo accounts</summary>
          <ul>
            <li><button type="button" onClick={() => { setUsername('Admin'); setPassword('Admin'); }}>Admin / Admin</button></li>
            <li><button type="button" onClick={() => { setUsername('negi_homestays'); setPassword('demo123'); }}>negi_homestays / demo123 (business)</button></li>
            <li><button type="button" onClick={() => { setUsername('tashi_taxi'); setPassword('demo123'); }}>tashi_taxi / demo123 (taxi)</button></li>
            <li><button type="button" onClick={() => { setUsername('ankita'); setPassword('demo123'); }}>ankita / demo123 (user)</button></li>
          </ul>
        </details>
      </form>
    </div>
  );
}

export function Signup() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [role, setRole] = useState<'user' | 'business'>(params.get('role') === 'business' ? 'business' : 'user');
  const [f, setF] = useState({ name: '', username: '', email: '', phone: '', password: '', village: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="page auth">
      <div className="auth-art"><Art scene={role === 'business' ? 'temple' : 'village'} seed={'signup' + role} palette={1} /></div>
      <form className="auth-card" onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        const r = await signup({ ...f, role, village: f.village || undefined });
        setBusy(false);
        if (typeof r === 'string') return setErr(r);
        toast(role === 'business' ? 'Business account created' : 'Welcome to ZangTi Fayul');
        nav(params.get('next') || (role === 'business' ? '/business' : '/'), { replace: true });
      }}>
        <h1>Create account</h1>
        <div className="seg" role="radiogroup" aria-label="Account type">
          <button type="button" role="radio" aria-checked={role === 'user'} className={role === 'user' ? 'on' : ''} onClick={() => setRole('user')}><Icon name="user" /> Traveller</button>
          <button type="button" role="radio" aria-checked={role === 'business'} className={role === 'business' ? 'on' : ''} onClick={() => setRole('business')}><Icon name="store" /> Business</button>
        </div>
        <p className="muted small">{role === 'business' ? 'Homestays, hotels, taxi drivers, trek guides, shops and event organisers.' : 'Book stays, rides and treks; follow friends and festivals.'}</p>
        <label>{role === 'business' ? 'Business or your name' : 'Full name'}<input value={f.name} onChange={set('name')} required /></label>
        <label>Username<input value={f.username} onChange={set('username')} required autoCapitalize="none" autoComplete="username" /></label>
        <label>Email<input type="email" value={f.email} onChange={set('email')} required /></label>
        <label>Phone<input type="tel" value={f.phone} onChange={set('phone')} placeholder="+91" required /></label>
        {role === 'business' && (
          <label>Based in<select value={f.village} onChange={set('village')}><option value="">Choose village</option>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select></label>
        )}
        <label>Password<input type="password" value={f.password} onChange={set('password')} required autoComplete="new-password" /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary block" disabled={busy}>Sign up</button>
        <p className="muted small center">Have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}

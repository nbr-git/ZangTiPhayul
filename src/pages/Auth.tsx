import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { login, signup } from '../data/actions';
import { api } from '../data/store';
import { NAME_MAX, PASSWORD_MIN, checkEmail, checkPassword, checkUsername, validateSignup, type FieldErrors, type SignupField } from '../data/validate';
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
        <p className="forgot-link small"><Link to="/forgot">Forgot password?</Link></p>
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
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>({});
  const [serverErr, setServerErr] = useState<FieldErrors>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const taken = useUsernameTaken(f.username);
  const local = validateSignup(f);
  if (!local.username && taken) local.username = 'That username is taken. Try another.';
  const shown = (k: SignupField) => (touched[k] ? local[k] : undefined) ?? serverErr[k];
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value });
    if (serverErr[k as SignupField]) setServerErr({ ...serverErr, [k]: undefined });
  };
  const blur = (k: SignupField) => () => setTouched(t => ({ ...t, [k]: true }));
  const field = (k: SignupField) => ({
    onBlur: blur(k), 'aria-invalid': !!shown(k) || undefined, 'aria-describedby': shown(k) ? `err-${k}` : `hint-${k}`,
  });
  const errEl = (k: SignupField, hint?: string) => shown(k)
    ? <span className="field-error" id={`err-${k}`} role="alert" data-testid={`err-${k}`}>{shown(k)}</span>
    : hint ? <span className="field-hint" id={`hint-${k}`}>{hint}</span> : null;
  return (
    <div className="page auth">
      <div className="auth-art"><Art scene={role === 'business' ? 'temple' : 'village'} seed={'signup' + role} palette={1} /></div>
      <form className="auth-card signup-form" noValidate onSubmit={async e => {
        e.preventDefault();
        setTouched({ name: true, username: true, email: true, phone: true, password: true });
        if (Object.keys(local).length) {
          setErr('Fix the highlighted fields.');
          (e.currentTarget.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus();
          return;
        }
        setBusy(true); setErr('');
        const r = await signup({ ...f, role, village: f.village || undefined });
        setBusy(false);
        if ('error' in r) { setServerErr(r.fields); return setErr(r.error); }
        toast(role === 'business' ? 'Business account created' : 'Welcome to ZangTi Fayul');
        nav(params.get('next') || (role === 'business' ? '/business' : '/'), { replace: true });
      }}>
        <h1>Create account</h1>
        <div className="seg" role="radiogroup" aria-label="Account type">
          <button type="button" role="radio" aria-checked={role === 'user'} className={role === 'user' ? 'on' : ''} onClick={() => setRole('user')}><Icon name="user" /> Traveller</button>
          <button type="button" role="radio" aria-checked={role === 'business'} className={role === 'business' ? 'on' : ''} onClick={() => setRole('business')}><Icon name="store" /> Business</button>
        </div>
        <p className="muted small">{role === 'business' ? 'Homestays, hotels, taxi drivers, trek guides, shops and event organisers.' : 'Book stays, rides and treks; follow friends and festivals.'}</p>
        <label>{role === 'business' ? 'Business or your name' : 'Full name'}
          <input name="name" value={f.name} onChange={set('name')} {...field('name')} autoComplete="name" />
          {errEl('name', `${[...f.name.trim()].length}/${NAME_MAX} characters`)}
        </label>
        <label>Username
          <input name="username" value={f.username} onChange={set('username')} {...field('username')} autoCapitalize="none" autoComplete="username" spellCheck={false} />
          {errEl('username', taken === false && !local.username ? `@${f.username.trim()} is available` : 'Pick a unique name: letters, numbers, dots or underscores')}
        </label>
        <label>Email
          <input name="email" type="email" value={f.email} onChange={set('email')} {...field('email')} autoCapitalize="none" autoComplete="email" inputMode="email" />
          {errEl('email')}
        </label>
        <label>Phone
          <input name="phone" type="tel" value={f.phone} onChange={set('phone')} {...field('phone')} placeholder="+91 98765 43210" autoComplete="tel" inputMode="tel" />
          {errEl('phone', 'Indian mobile, or international starting with +')}
        </label>
        {role === 'business' && (
          <label>Based in<select value={f.village} onChange={set('village')}><option value="">Choose village</option>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select></label>
        )}
        <label>Password
          <input name="password" type="password" value={f.password} onChange={set('password')} {...field('password')} autoComplete="new-password" />
          {errEl('password')}
        </label>
        <PasswordRules value={f.password} />
        {err && <p className="error" role="alert" data-testid="signup-error">{err}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Creating account…' : 'Sign up'}</button>
        <p className="muted small center">Have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}

/** Live checklist of the password rules (same rules the server enforces). */
export function PasswordRules({ value }: { value: string }) {
  const rules: [string, boolean][] = [
    [`${PASSWORD_MIN}+ characters`, value.length >= PASSWORD_MIN],
    ['a letter', /[A-Za-z]/.test(value)],
    ['a number', /[0-9]/.test(value)],
    ['a special character (! @ # $ % …)', /[^A-Za-z0-9\s]/.test(value)],
    ['no spaces', value.length > 0 && !/\s/.test(value)],
  ];
  return (
    <ul className="pw-rules" aria-label="Strength checklist" data-testid="pw-rules">
      {rules.map(([t, ok]) => <li key={t} className={ok ? 'ok' : ''}><span aria-hidden="true">{ok ? '✓' : '•'}</span> {t}<span className="sr-only">{ok ? ' (met)' : ' (missing)'}</span></li>)}
    </ul>
  );
}

function useUsernameTaken(username: string): boolean | null {
  const [res, setRes] = useState<{ u: string; taken: boolean } | null>(null);
  const u = username.trim();
  useEffect(() => {
    if (checkUsername(u)) return;
    const t = setTimeout(() => {
      api<{ taken: boolean }>('/api/auth/username?u=' + encodeURIComponent(u)).then(r => setRes({ u, taken: r.taken })).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [u]);
  return res && res.u.toLowerCase() === u.toLowerCase() ? res.taken : null;
}

type Standin = { to: string; from: string; subject: string; link: string; username: string };

export function Forgot() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ message: string; mail: string; standin?: Standin[] } | null>(null);
  return (
    <div className="page auth">
      <div className="auth-art"><Art scene="temple" seed="login-mathi-devi" palette={2} /></div>
      <form className="auth-card" noValidate onSubmit={async e => {
        e.preventDefault();
        const bad = checkEmail(email);
        if (bad) { setDone(null); return setErr(bad); }
        setBusy(true); setErr(''); setDone(null);
        try { setDone(await api('/api/auth/forgot', { method: 'POST', json: { email } })); }
        catch (x) { setErr((x as Error).message); }
        finally { setBusy(false); }
      }}>
        <h1>Forgot password</h1>
        <p className="muted">Enter the email on your account. We'll send a reset link from the ZangTi Fayul admin address.</p>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setErr(''); }} required autoCapitalize="none" aria-invalid={!!err || undefined} aria-describedby={err ? 'forgot-err' : undefined} /></label>
        {err && <p className="error" role="alert" id="forgot-err" data-testid="forgot-error">{err}{/No .*account/.test(err) && <> <Link to="/signup">Create an account</Link></>}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Sending…' : 'Email me a reset link'}</button>
        {done && <p className="notice" role="status">{done.message}</p>}
        {done?.mail === 'local-standin' && (
          <div className="mail-standin" data-testid="mail-standin">
            <p><b>Local mail stand-in.</b> No mail server is configured (set SMTP_HOST and MAIL_FROM), so the email is shown here instead of being sent.</p>
            {done.standin?.length ? done.standin.map(m => (
              <div key={m.link} className="mail-preview">
                <small>From {m.from} · To {m.to}</small>
                <strong>{m.subject}</strong>
                <a href={m.link} data-testid="reset-link">Open reset link for {m.username}</a>
              </div>
            )) : <small>No account uses that email, so nothing was sent.</small>}
          </div>
        )}
        <p className="muted small center"><Link to="/login">Back to log in</Link></p>
      </form>
    </div>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<{ username?: string; error?: string } | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ username: string }>('/api/auth/reset/check?token=' + encodeURIComponent(token)).then(r => setState(r), e => setState({ error: (e as Error).message }));
  }, [token]);
  return (
    <div className="page auth">
      <div className="auth-art"><Art scene="temple" seed="login-mathi-devi" palette={2} /></div>
      <form className="auth-card" onSubmit={async e => {
        e.preventDefault();
        const weak = checkPassword(pw);
        if (weak) return setErr(weak);
        if (pw !== pw2) return setErr('The two passwords do not match.');
        setBusy(true); setErr('');
        try {
          await api('/api/auth/reset', { method: 'POST', json: { token, password: pw } });
          toast('Password changed. Log in with your new password.');
          nav('/login', { replace: true });
        } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        <h1>Set a new password</h1>
        {!state && <p className="muted">Checking your link…</p>}
        {state?.error && <><p className="error" role="alert">{state.error}</p><Link className="btn ghost block" to="/forgot">Ask for a new link</Link></>}
        {state?.username && <>
          <p className="muted">For <b>@{state.username}</b>. The link works once.</p>
          <label>New password<input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} required /></label>
          <PasswordRules value={pw} />
          <label>Repeat new password<input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} required /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn primary block" disabled={busy}>Save new password</button>
        </>}
      </form>
    </div>
  );
}

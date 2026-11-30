import { useEffect, useState, type ReactNode } from 'react';
import { Lungta } from './Lungta';
import type { User } from '../data/types';
import { TempleTower } from './Temple';

const paths: Record<string, string> = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  compass: 'M12 2a10 10 0 100 20 10 10 0 000-20zm4 6l-2.5 5.5L8 16l2.5-5.5z',
  bed: 'M3 18V7m0 7h18v4M3 11h7a3 3 0 013 3M14 11h4a3 3 0 013 3',
  car: 'M5 16h14M6 16v2m12-2v2M4 12l2-5h12l2 5v4H4zm3 2h.01M17 14h.01',
  mountain: 'M2 20l7-12 4 6 3-4 6 10z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4',
  bag: 'M5 8h14l-1 12H6zM9 8a3 3 0 016 0',
  chat: 'M4 5h16v11H8l-4 4z',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4v5l3 2',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zm-8 9a8 8 0 0116 0',
  plus: 'M12 5v14M5 12h14',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z',
  comment: 'M4 5h16v11H9l-5 4z',
  share: 'M12 3v12m0-12l-4 4m4-4l4 4M5 13v6h14v-6',
  send: 'M4 12l16-8-6 16-3-6z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  store: 'M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10 3a3 3 0 100-6 3 3 0 000 6z',
  back: 'M15 5l-7 7 7 7',
  pin: 'M12 21s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12zm0-9a3 3 0 100-6 3 3 0 000 6z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  video: 'M3 6.5h12v11H3zM15 10.5l6-3.5v10l-6-3.5',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 00-.1-1.3l2-1.6-2-3.4-2.4 1a7 7 0 00-2.2-1.3L14.4 3h-4l-.4 2.4a7 7 0 00-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.6l-2 1.6 2 3.4 2.4-1a7 7 0 002.2 1.3l.4 2.4h4l.4-2.4a7 7 0 002.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0M17 11a3 3 0 100-6M22 20a6 6 0 00-5-6',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  swap: 'M7 4l-4 4 4 4M3 8h14M17 12l4 4-4 4M21 16H7',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zm11-2a3 3 0 11-6 0 3 3 0 016 0z',
  play: 'M7 4.5l12.5 7.5L7 19.5z',
  next: 'M5 5l10 7-10 7zM17 5h2.5v14H17z',
  pause: 'M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z',
};

export function Icon({ name, size = 22, className, fill = false }: { name: string; size?: number; className?: string; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true"
      fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] ?? paths.star} />
    </svg>
  );
}

export function Avatar({ user, size = 40 }: { user?: User | null; size?: number }) {
  if (!user) return <span className="avatar" style={{ width: size, height: size }} />;
  if (user.avatar) return <img className="avatar" src={user.avatar} alt="" style={{ width: size, height: size }} />;
  const hues = [12, 148, 38, 205, 280, 350];
  const h = hues[user.username.length % hues.length];
  const initials = user.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${h} 45% 38%)`, fontSize: size * 0.38 }}>{initials}</span>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        {title && <div className="sheet-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div>}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

let toastFn: ((m: string) => void) | null = null;
export function toast(msg: string) { toastFn?.(msg); }
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: number | undefined;
    toastFn = m => { setMsg(m); clearTimeout(t); t = window.setTimeout(() => setMsg(null), 2600); };
    return () => { toastFn = null; };
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

export function Empty({ icon = 'mountain', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Lungta className="empty-lungta" sag={5} size={9} gap={13} />
      <span className="empty-art"><TempleTower size={72} /><span className="empty-icon"><Icon name={icon} size={18} /></span></span>
      <strong>{title}</strong>{children && <p>{children}</p>}
    </div>
  );
}

export const inr = (n: number) => n === 0 ? 'Free' : '₹' + n.toLocaleString('en-IN');
export const fmtDate = (t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('en-IN', opts);
export const fmtDateTime = (t: number) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}
export function daysUntil(t: number) {
  const d = Math.ceil((t - Date.now()) / 86400000);
  return d <= 0 ? 'Today' : d === 1 ? 'Tomorrow' : `in ${d} days`;
}
export const toDateInput = (t: number) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const fromDateInput = (s: string, hour = 10) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, hour).getTime(); };

export function resizeImage(file: File, max = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.8));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// Signup and profile rules shared by the form and the API server, so both enforce the same thing.

export type SignupField = 'name' | 'username' | 'email' | 'phone' | 'password';
export type FieldErrors = Partial<Record<SignupField, string>>;

export const NAME_MAX = 20;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

export function checkName(v: string): string | null {
  const s = v.trim();
  if (!s) return 'Enter your name.';
  if ([...s].length > NAME_MAX) return `Name can be at most ${NAME_MAX} characters (now ${[...s].length}).`;
  if (/[<>{}\\]|[\u0000-\u001f]/.test(s)) return 'Name has characters that are not allowed.';
  return null;
}

export function checkUsername(v: string): string | null {
  const s = v.trim();
  if (s.length < USERNAME_MIN) return `Username needs at least ${USERNAME_MIN} characters.`;
  if (s.length > USERNAME_MAX) return `Username can be at most ${USERNAME_MAX} characters.`;
  if (!/^[a-zA-Z0-9_.]+$/.test(s)) return 'Username can use only letters, numbers, dots and underscores.';
  if (!/^[a-zA-Z0-9]/.test(s) || /[._]$/.test(s) || /[._]{2}/.test(s)) return 'Username must start with a letter or number and cannot end with, or repeat, dots or underscores.';
  return null;
}

// Reserved by RFC 2606/6761 or never delivered to a person.
const RESERVED_DOMAIN = /(^|\.)(example\.(com|net|org)|test|invalid|localhost|local|example)$/i;

export function checkEmail(v: string): string | null {
  const s = v.trim();
  if (!s) return 'Enter your email address.';
  if (s.length > 254) return 'That email address is too long.';
  const at = s.lastIndexOf('@');
  if (at < 1 || s.indexOf('@') !== at) return 'Enter an email like name@gmail.com.';
  const local = s.slice(0, at), domain = s.slice(at + 1).toLowerCase();
  if (local.length > 64 || !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local)) return 'The part before @ is not a valid email name.';
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(l => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return 'The email domain after @ is not valid.';
  if (!/^[a-z]{2,24}$/.test(labels[labels.length - 1])) return 'The email domain must end in a real extension such as .com or .in.';
  if (RESERVED_DOMAIN.test(domain)) return 'Use a real email address, not an example or test domain.';
  return null;
}

/** Indian mobile (+91, 91 or 0 prefix optional) or an international number in +country format. */
export function normalizePhone(v: string): string | null {
  const s = v.trim();
  if (!/^\+?[0-9 ()-]+$/.test(s)) return null;
  const digits = s.replace(/\D/g, '');
  if (s.startsWith('+') && !s.startsWith('+91')) return /^[1-9]\d{7,14}$/.test(digits) ? '+' + digits : null;
  const m = /^(?:91|0)?([6-9]\d{9})$/.exec(digits);
  return m ? '+91' + m[1] : null;
}

export function checkPhone(v: string): string | null {
  if (!v.trim()) return 'Enter your phone number.';
  return normalizePhone(v) ? null : 'Enter a 10-digit Indian mobile (starting 6–9, e.g. +91 98765 43210) or an international number starting with +.';
}

export function passwordProblems(v: string): string[] {
  const out: string[] = [];
  if (v.length < PASSWORD_MIN) out.push(`at least ${PASSWORD_MIN} characters`);
  if (v.length > PASSWORD_MAX) out.push(`at most ${PASSWORD_MAX} characters`);
  if (!/[A-Za-z]/.test(v)) out.push('a letter');
  if (!/[0-9]/.test(v)) out.push('a number');
  if (!/[^A-Za-z0-9\s]/.test(v)) out.push('a special character such as ! @ # $ %');
  if (/\s/.test(v)) out.push('no spaces');
  return out;
}

export function checkPassword(v: string): string | null {
  const p = passwordProblems(v);
  return p.length ? `Password needs ${p.join(', ')}.` : null;
}

export function validateSignup(d: { name: string; username: string; email: string; phone: string; password: string }): FieldErrors {
  const e: FieldErrors = {};
  const set = (k: SignupField, m: string | null) => { if (m) e[k] = m; };
  set('name', checkName(d.name ?? ''));
  set('username', checkUsername(d.username ?? ''));
  set('email', checkEmail(d.email ?? ''));
  set('phone', checkPhone(d.phone ?? ''));
  set('password', checkPassword(d.password ?? ''));
  return e;
}

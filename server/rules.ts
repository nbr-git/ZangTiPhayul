import type { User } from '../src/data/types.ts';
import type { Coll, Rec } from './db.ts';
import { allOf } from './db.ts';
import { checkEmail, checkName, checkPhone, checkUsername } from '../src/data/validate.ts';

const OWNER: Partial<Record<Coll, string>> = {
  posts: 'authorId', stays: 'ownerId', taxis: 'ownerId', guides: 'ownerId', activities: 'ownerId', events: 'ownerId', goods: 'ownerId', rides: 'hostId',
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function changed(a: Rec, b: Rec): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !same(a[k], b[k]));
}
const only = (keys: string[], allowed: string[]) => keys.every(k => allowed.includes(k));
/** The membership list changed only by adding or removing `self`. */
function selfToggled(a: unknown, b: unknown, self: string) {
  const A = new Set((a as string[]) ?? []), B = new Set((b as string[]) ?? []);
  for (const x of A) if (!B.has(x) && x !== self) return false;
  for (const x of B) if (!A.has(x) && x !== self) return false;
  return true;
}

type Others = (before: Rec, after: Rec, keys: string[], me: string) => boolean;
/** What a signed-in member may change on someone else's record (booking, liking, joining). */
const OTHERS: Partial<Record<Coll, Others>> = {
  posts: (b, a, k, me) => only(k, ['likes', 'comments']) && selfToggled(b.likes, a.likes, me) && (() => {
    const bc = (b.comments as { id: string }[]) ?? [], ac = (a.comments as { id: string; userId: string }[]) ?? [];
    return same(ac.slice(0, bc.length), bc) && ac.slice(bc.length).every(c => c.userId === me);
  })(),
  stays: (b, a, k) => only(k, ['rooms']) && (() => {
    const br = b.rooms as Rec[], ar = a.rooms as Rec[];
    return br.length === ar.length && br.every((r, i) => ar[i].id === r.id && ar[i].name === r.name);
  })(),
  activities: (b, a, k) => only(k, ['booked']) && (a.booked as number) >= (b.booked as number),
  events: (b, a, k, me) => only(k, ['attendees']) && selfToggled(b.attendees, a.attendees, me),
  goods: (b, a, k) => only(k, ['stock']) && (a.stock as number) <= (b.stock as number) && (a.stock as number) >= 0,
  rides: (b, a, k, me) => only(k, ['riders']) && selfToggled(b.riders, a.riders, me),
};

/** Returns an error message when `actor` may not turn `before` into `after` (either may be null for create/delete). */
export function authorize(actor: User | null, coll: Coll, before: Rec | null, after: Rec | null): string | null {
  if (!actor) return 'Log in first.';
  const me = actor.id, admin = actor.role === 'admin';
  const deny = (why = 'Not allowed.') => why;

  if (coll === 'users') {
    if (!before || !after) return deny('Accounts are created and removed through sign-up only.');
    const k = changed(before, after);
    if (k.includes('id') || k.includes('role') || k.includes('passwordHash')) return deny();
    const bad = (k.includes('name') && checkName(String(after.name ?? ''))) || (k.includes('username') && checkUsername(String(after.username ?? '')))
      || (k.includes('email') && checkEmail(String(after.email ?? ''))) || (k.includes('phone') && checkPhone(String(after.phone ?? '')));
    if (bad) return deny(bad);
    if (k.includes('username') && allOf('users').some(u => u.id !== after.id && String(u.username).toLowerCase() === String(after.username).trim().toLowerCase())) return deny('That username is taken.');
    if (before.id === me || admin) return null;
    return only(k, ['friends']) && selfToggled(before.friends, after.friends, me) ? null : deny();
  }

  if (coll === 'orders') {
    if (!before && after) return after.userId === me && after.status === 'placed' && !after.payment ? null : deny();
    if (before && !after) return admin || (before.userId === me && before.type === 'event') ? null : deny();
    const k = changed(before!, after!);
    if (k.includes('payment') || k.includes('id') || k.includes('userId') || k.includes('sellerId') || k.includes('amount')) return deny('Payments are recorded by the server.');
    if (admin) return null;
    if (before!.sellerId === me && only(k, ['status', 'title', 'detail', 'serviceDate'])) return null;
    if (before!.userId === me && only(k, ['status']) && after!.status === 'cancelled') return null;
    return deny();
  }

  if (coll === 'messages') {
    if (!before && after) return after.fromId === me ? null : deny();
    if (before && after && before.toId === me && only(changed(before, after), ['read'])) return null;
    return admin && !after ? null : deny();
  }

  if (coll === 'places') {
    if (admin) return null;
    if (before && after) {
      const k = changed(before, after), bp = (before.photos as string[]) ?? [], ap = (after.photos as string[]) ?? [];
      if (only(k, ['photos']) && same(ap.slice(0, bp.length), bp)) return null;
    }
    return deny();
  }

  const owner = OWNER[coll];
  if (!owner) return deny();
  if (!before && after) return after[owner] === me && !after.takenDown ? null : deny();
  if (before && !after) return admin || before[owner] === me ? null : deny();
  const k = changed(before!, after!);
  if (k.includes('id') || k.includes(owner)) return deny();
  if (admin) return null;
  if (before![owner] === me) return k.includes('takenDown') ? deny('Only an admin can take items down or restore them.') : null;
  const rule = OTHERS[coll];
  return rule && rule(before!, after!, k, me) ? null : deny();
}

/** What each viewer receives: no password hashes for anyone; messages and orders only for the people in them. */
export function visible(viewer: User | null, coll: Coll, r: Rec): Rec | null {
  if (coll === 'users') return { ...r, passwordHash: '' };
  if (coll === 'messages') return viewer && (r.fromId === viewer.id || r.toId === viewer.id) ? r : null;
  if (coll === 'orders') return viewer && (viewer.role === 'admin' || r.userId === viewer.id || r.sellerId === viewer.id) ? r : null;
  return r;
}

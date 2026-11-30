import { checkEmail, checkName, checkPhone, checkUsername, normalizePhone, validateSignup, type FieldErrors } from './validate';
import { api, type ApiError, getDB, getSession, mutate, reloadAs, saved, setSession, uid } from './store';
import type {
  Activity, Attachment, DB, EventItem, Good, Guide, Order, OrderType, Post, Priority, Role, Stay, Taxi, User, View,
} from './types';

export const allowedViews = (role: Role): View[] =>
  role === 'admin' ? ['admin', 'business', 'user'] : role === 'business' ? ['business', 'user'] : ['user'];

const me = () => getSession()?.userId ?? '';

export async function login(username: string, password: string): Promise<User | string> {
  try {
    const { user } = await api<{ user: User }>('/api/auth/login', { method: 'POST', json: { username, password } });
    localStorage.removeItem('zangti.view.v2');
    await reloadAs();
    setSession({ userId: user.id, view: user.role });
    return getDB().users.find(u => u.id === user.id) ?? user;
  } catch (e) { return (e as Error).message; }
}

export async function signup(data: { username: string; password: string; name: string; email: string; phone: string; role: 'business' | 'user'; village?: string }): Promise<User | { error: string; fields: FieldErrors }> {
  const fields = validateSignup(data);
  if (Object.keys(fields).length) return { error: 'Fix the highlighted fields.', fields };
  try {
    const { user } = await api<{ user: User }>('/api/auth/signup', { method: 'POST', json: data });
    await reloadAs();
    setSession({ userId: user.id, view: user.role });
    return user;
  } catch (e) { return { error: (e as Error).message, fields: ((e as ApiError).fields ?? {}) as FieldErrors }; }
}

export async function logout() {
  setSession(null);
  await saved();
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  await reloadAs();
}

export function switchView(view: View) {
  const s = getSession();
  const user = getDB().users.find(u => u.id === s?.userId);
  if (!s || !user || !allowedViews(user.role).includes(view)) return;
  setSession({ ...s, view });
}

export async function changePassword(current: string, next: string): Promise<string | null> {
  try { await api('/api/auth/password', { method: 'POST', json: { current, next } }); return null; }
  catch (e) { return (e as Error).message; }
}

export function updateProfile(patch: Partial<Pick<User, 'username' | 'email' | 'phone' | 'avatar' | 'name' | 'village' | 'bio'>>): string | null {
  const id = me();
  const cur = getDB().users.find(u => u.id === id)!;
  const changedTo = (k: 'name' | 'email' | 'phone') => patch[k] !== undefined && patch[k] !== cur[k];
  const bad = (changedTo('name') && checkName(patch.name!)) || (changedTo('email') && checkEmail(patch.email!)) || (changedTo('phone') && checkPhone(patch.phone!));
  if (bad) return bad;
  if (changedTo('phone')) patch.phone = normalizePhone(patch.phone!)!;
  if (patch.username !== undefined && patch.username.trim() !== cur.username) {
    const name = patch.username.trim();
    const m = checkUsername(name);
    if (m) return m;
    if (getDB().users.some(u => u.id !== id && u.username.toLowerCase() === name.toLowerCase())) return 'That username is taken.';
    patch.username = name;
  }
  mutate(d => { Object.assign(d.users.find(u => u.id === id)!, patch); });
  return null;
}

// ---- social ----
export function createPost(p: Pick<Post, 'kind' | 'text' | 'scene'> & Partial<Post>) {
  mutate(d => { d.posts.unshift({ id: uid('po'), authorId: me(), likes: [], comments: [], at: Date.now(), ...p }); });
}
export function toggleLike(postId: string) {
  mutate(d => {
    const p = d.posts.find(x => x.id === postId)!;
    p.likes = p.likes.includes(me()) ? p.likes.filter(x => x !== me()) : [...p.likes, me()];
  });
}
export function addComment(postId: string, text: string) {
  if (!text.trim()) return;
  mutate(d => { d.posts.find(x => x.id === postId)!.comments.push({ id: uid('c'), userId: me(), text: text.trim(), at: Date.now() }); });
}
export function deletePost(postId: string) { mutate(d => { d.posts = d.posts.filter(p => p.id !== postId); }); }

export function toggleFriend(otherId: string) {
  mutate(d => {
    const a = d.users.find(u => u.id === me())!, b = d.users.find(u => u.id === otherId)!;
    if (a.friends.includes(otherId)) {
      a.friends = a.friends.filter(x => x !== otherId); b.friends = b.friends.filter(x => x !== a.id);
    } else { a.friends.push(otherId); b.friends.push(a.id); }
  });
}

export function sendMessage(toId: string, text: string, kind: 'text' | 'call' | 'share' = 'text', attachment?: Attachment) {
  if (!text.trim() && !attachment) return;
  mutate(d => { d.messages.push({ id: uid('m'), fromId: me(), toId, text: text.trim(), kind, attachment, at: Date.now() }); });
}
export function markRead(otherId: string) {
  const unread = getDB().messages.some(m => m.fromId === otherId && m.toId === me() && !m.read);
  if (unread) mutate(d => { d.messages.forEach(m => { if (m.fromId === otherId && m.toId === me()) m.read = true; }); });
}

// ---- editing own listings ----
type Owned = { id: string; ownerId?: string; authorId?: string; takenDown?: boolean };
function editOwned<T extends Owned>(d: DB, items: T[], id: string, patch: Partial<T>): T | null {
  const item = items.find(x => x.id === id);
  const user = d.users.find(u => u.id === me());
  if (!item || !user) return null;
  if ((item.ownerId ?? item.authorId) !== user.id && user.role !== 'admin') return null;
  const { id: _id, ownerId: _o, authorId: _a, takenDown: _t, ...safe } = patch as Owned;
  Object.assign(item, safe);
  return item;
}
function syncOrders(d: DB, type: OrderType, refId: string, title: string, serviceDate?: number) {
  for (const o of d.orders) {
    if (o.type !== type || o.refId !== refId || o.status === 'cancelled') continue;
    o.title = title;
    if (serviceDate !== undefined && o.status !== 'completed') o.serviceDate = serviceDate;
  }
}

export function updateGood(id: string, patch: Partial<Good>) {
  let ok = false;
  mutate(d => { const g = editOwned(d, d.goods, id, patch); if (g) { ok = true; syncOrders(d, 'goods', id, g.name); } });
  return ok;
}
export function updatePost(id: string, patch: Partial<Post>) {
  let ok = false;
  mutate(d => { ok = !!editOwned(d, d.posts, id, patch); });
  return ok;
}
export function updateStay(id: string, patch: Partial<Stay>) {
  let ok = false;
  mutate(d => { const s = editOwned(d, d.stays, id, patch); if (s) { ok = true; syncOrders(d, 'stay', id, s.name); } });
  return ok;
}
export function updateTaxi(id: string, patch: Partial<Taxi>) {
  let ok = false;
  mutate(d => { ok = !!editOwned(d, d.taxis, id, patch); });
  return ok;
}
export function updateGuide(id: string, patch: Partial<Guide>) {
  let ok = false;
  mutate(d => { ok = !!editOwned(d, d.guides, id, patch); });
  return ok;
}
export function updateActivity(id: string, patch: Partial<Activity>) {
  let ok = false;
  mutate(d => {
    const a = editOwned(d, d.activities, id, patch);
    if (a) { ok = true; a.slots = Math.max(a.slots, a.booked); syncOrders(d, 'activity', id, a.title, a.nextDate); }
  });
  return ok;
}
export function updateEvent(id: string, patch: Partial<EventItem>) {
  let ok = false;
  mutate(d => {
    const e = editOwned(d, d.events, id, patch);
    if (e) {
      ok = true;
      for (const o of d.orders) if (o.type === 'event' && o.refId === id && o.status !== 'cancelled') o.detail = `${e.village} · ${e.kind}`;
      syncOrders(d, 'event', id, e.title, e.date);
    }
  });
  return ok;
}

// ---- moderation / admin ----
type Moderatable = 'posts' | 'events' | 'stays' | 'taxis' | 'guides' | 'activities' | 'goods';
export function setTakenDown(col: Moderatable, id: string, down: boolean) {
  mutate(d => { const item = (d[col] as { id: string; takenDown?: boolean }[]).find(x => x.id === id); if (item) item.takenDown = down; });
}
export function setPriority(orderId: string, priority: Priority) {
  mutate(d => { d.orders.find(o => o.id === orderId)!.priority = priority; });
}
export function setOrderStatus(orderId: string, status: Order['status']) {
  mutate(d => { d.orders.find(o => o.id === orderId)!.status = status; });
}

function placeOrder(d: DB, o: { type: OrderType; refId: string; sellerId: string; title: string; detail: string; serviceDate: number; endDate?: number; qty: number; amount: number }): Order {
  const order: Order = { id: uid('o'), userId: me(), status: 'placed', priority: 'normal', at: Date.now(), ...o };
  d.orders.unshift(order);
  return order;
}

// ---- stays ----
export function addStay(s: Omit<Stay, 'id' | 'ownerId' | 'rating'>) {
  mutate(d => { d.stays.unshift({ ...s, id: uid('s'), ownerId: me(), rating: 5 }); });
}
export function toggleRoom(stayId: string, roomId: string, guest?: string) {
  mutate(d => {
    const r = d.stays.find(s => s.id === stayId)!.rooms.find(r => r.id === roomId)!;
    r.occupied = !r.occupied; r.guest = r.occupied ? guest || 'Walk-in' : undefined;
  });
}
export function addRoom(stayId: string, name: string) {
  mutate(d => { d.stays.find(s => s.id === stayId)!.rooms.push({ id: uid('r'), name: name || 'New room', occupied: false }); });
}
export function bookStay(stayId: string, roomId: string, checkIn: number, nights: number): Order {
  let order!: Order;
  mutate(d => {
    const s = d.stays.find(x => x.id === stayId)!, r = s.rooms.find(x => x.id === roomId)!;
    const guest = d.users.find(u => u.id === me())!;
    r.occupied = true; r.guest = guest.name;
    order = placeOrder(d, { type: 'stay', refId: s.id, sellerId: s.ownerId, title: s.name, detail: `${r.name} · ${nights} night${nights > 1 ? 's' : ''}`, serviceDate: checkIn, endDate: checkIn + nights * 86400000, qty: nights, amount: nights * s.pricePerNight });
  });
  return order;
}

// ---- taxi ----
export function addTaxi(t: Omit<Taxi, 'id' | 'ownerId' | 'rating'>) {
  mutate(d => { d.taxis.unshift({ ...t, id: uid('t'), ownerId: me(), rating: 5 }); });
}
export function setTaxiAvailable(id: string, available: boolean) {
  mutate(d => { d.taxis.find(t => t.id === id)!.available = available; });
}
export function bookTaxi(taxiId: string, from: string, to: string, km: number, date: number): Order {
  let order!: Order;
  mutate(d => {
    const t = d.taxis.find(x => x.id === taxiId)!;
    order = placeOrder(d, { type: 'taxi', refId: t.id, sellerId: t.ownerId, title: `Taxi · ${from} → ${to}`, detail: `${t.driverName} · ${t.vehicle} · ~${km} km`, serviceDate: date, qty: 1, amount: Math.max(500, km * t.perKm) });
  });
  return order;
}
export function offerRide(r: { from: string; to: string; date: number; seatsTotal: number; pricePerSeat: number; note?: string; taxiId?: string }) {
  mutate(d => { d.rides.unshift({ ...r, id: uid('rd'), hostId: me(), riders: [] }); });
}
export function joinRide(rideId: string): Order | string {
  const ride = getDB().rides.find(r => r.id === rideId)!;
  if (ride.riders.includes(me())) return 'You already have a seat.';
  if (ride.riders.length >= ride.seatsTotal) return 'Ride is full.';
  let order!: Order;
  mutate(d => {
    const r = d.rides.find(x => x.id === rideId)!;
    r.riders.push(me());
    order = placeOrder(d, { type: 'ride', refId: r.id, sellerId: r.hostId, title: `Shared ride · ${r.from} → ${r.to}`, detail: '1 seat', serviceDate: r.date, qty: 1, amount: r.pricePerSeat });
  });
  return order;
}

// ---- guides & activities ----
export function addGuide(g: Omit<Guide, 'id' | 'ownerId'>) {
  mutate(d => { d.guides.unshift({ ...g, id: uid('gd'), ownerId: me() }); });
}
export function addActivity(a: Omit<Activity, 'id' | 'ownerId' | 'booked'>) {
  mutate(d => { d.activities.unshift({ ...a, id: uid('a'), ownerId: me(), booked: 0 }); });
}
export function bookActivity(id: string, people: number): Order | string {
  const a = getDB().activities.find(x => x.id === id)!;
  if (a.booked + people > a.slots) return `Only ${a.slots - a.booked} slots left.`;
  let order!: Order;
  mutate(d => {
    const x = d.activities.find(v => v.id === id)!;
    x.booked += people;
    order = placeOrder(d, { type: 'activity', refId: x.id, sellerId: x.ownerId, title: x.title, detail: `${people} ${people > 1 ? 'people' : 'person'} · ${x.days} day${x.days > 1 ? 's' : ''}`, serviceDate: x.nextDate, qty: people, amount: people * x.price });
  });
  return order;
}

// ---- events ----
export function addEvent(e: Omit<EventItem, 'id' | 'ownerId' | 'attendees'>) {
  mutate(d => { d.events.unshift({ ...e, id: uid('e'), ownerId: me(), attendees: [] }); });
}
export function toggleEventSignup(id: string) {
  mutate(d => {
    const e = d.events.find(x => x.id === id)!;
    if (e.attendees.includes(me())) {
      e.attendees = e.attendees.filter(x => x !== me());
      d.orders = d.orders.filter(o => !(o.type === 'event' && o.refId === id && o.userId === me()));
    } else {
      e.attendees.push(me());
      placeOrder(d, { type: 'event', refId: e.id, sellerId: e.ownerId, title: e.title, detail: `${e.village} · ${e.kind}`, serviceDate: e.date, qty: 1, amount: e.price });
    }
  });
}

// ---- goods ----
export function addGood(g: Omit<Good, 'id' | 'ownerId'>) {
  mutate(d => { d.goods.unshift({ ...g, id: uid('g'), ownerId: me() }); });
}
export function orderGoods(items: { id: string; qty: number }[], address: string): Order[] {
  const out: Order[] = [];
  mutate(d => {
    for (const it of items) {
      const g = d.goods.find(x => x.id === it.id)!;
      const qty = Math.min(it.qty, g.stock);
      if (qty <= 0) continue;
      g.stock -= qty;
      out.push(placeOrder(d, { type: 'goods', refId: g.id, sellerId: g.ownerId, title: g.name, detail: `${qty} × ship to ${address || 'pickup in Kalpa'}`, serviceDate: Date.now() + 5 * 86400000, qty, amount: qty * g.price }));
    }
  });
  return out;
}

// ---- photos ----
export function addPlacePhoto(placeId: string, url: string) {
  mutate(d => { const p = d.places.find(x => x.id === placeId); if (p) p.photos = [...(p.photos ?? []), url]; });
}

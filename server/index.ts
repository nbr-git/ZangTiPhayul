import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { COLLS, NEWEST_FIRST, allOf, bumpRev, delRec, ensureHashes, findUser, getRec, isEmpty, putRec, rev, seed, snapshot, sql, tx, type Coll, type Rec } from './db.ts';
import { authorize, visible } from './rules.ts';
import { distances, dropSubscription, forecasts, notify, pushLog, saveSubscription, vapidPublicKey, type Origin } from './services.ts';
import { chargeTestCard, getPayment, markPaid, provider, startPayment, upiStep, verifyStripe, type UpiStep } from './pay.ts';
import { MAX_TRACK_BYTES, clearTracks, driveStatus, linkCallback, linkStart, listTracks, removeTrack, standinConsentPage, streamTrack, unlink, uploadTrack } from './music.ts';
import { hashPassword, verifyPassword } from '../src/data/password.ts';
import { RESET_MINUTES, checkResetToken, issueResetToken, mailConfigured, outbox, sendResetMail } from './mail.ts';
import type { Message, Order, User } from '../src/data/types.ts';
import { checkEmail, checkPassword, normalizePhone, validateSignup } from '../src/data/validate.ts';

/** Forgot-password tells people whether an email has an account, so cap lookups per client to slow enumeration. */
const forgotHits = new Map<string, number[]>();
function forgotLimit(req: IncomingMessage) {
  const key = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  const now = Date.now(), recent = (forgotHits.get(key) ?? []).filter(t => now - t < 10 * 60e3);
  if (recent.length >= (Number(process.env.FORGOT_LIMIT) || 10)) throw new HttpError(429, 'Too many reset requests. Wait a few minutes and try again.');
  recent.push(now); forgotHits.set(key, recent);
}
import { emailDomainProblem } from './email.ts';

const allOfUsers = () => allOf<User>('users');
const PORT = Number(process.env.PORT ?? 8787);
const DEV_RESET = process.env.ZANGTI_DEV_RESET === '1';
const DIST = 'dist';

if (isEmpty()) seed();
await ensureHashes();

// ---------- helpers ----------
class HttpError extends Error { constructor(public status: number, msg: string, public fields?: Record<string, string>) { super(msg); } }
const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }).end(JSON.stringify(body));
};
async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > limit) throw new HttpError(413, 'Too large.'); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}
const readJSON = async <T>(req: IncomingMessage, limit = 1_000_000) => { const b = await readBody(req, limit); return (b.length ? JSON.parse(b.toString()) : {}) as T; };
const origin = (req: IncomingMessage) => process.env.PUBLIC_ORIGIN ?? `${req.headers['x-forwarded-proto'] ?? 'http'}://${req.headers['x-forwarded-host'] ?? req.headers.host}`;

const COOKIE = 'zt_sid';
function sessionUser(req: IncomingMessage): User | null {
  const m = new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{48})`).exec(req.headers.cookie ?? '');
  if (!m) return null;
  const s = sql.prepare('SELECT user_id FROM sessions WHERE token = ?').get(m[1]) as { user_id: string } | undefined;
  return s ? getRec<User>('users', s.user_id) ?? null : null;
}
function startSession(userId: string) {
  const token = randomBytes(24).toString('hex');
  sql.prepare('INSERT INTO sessions (token, user_id, at) VALUES (?, ?, ?)').run(token, userId, Date.now());
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}
const clearCookie = `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
const publicUser = (u: User) => ({ ...u, passwordHash: '' });
const need = (u: User | null) => { if (!u) throw new HttpError(401, 'Log in first.'); return u; };
const needAdmin = (u: User | null) => { if (need(u).role !== 'admin') throw new HttpError(403, 'Admins only.'); return u!; };

// ---------- live updates (Server-Sent Events) ----------
type Client = { res: ServerResponse; user: User | null };
const clients = new Set<Client>();
type Change = { coll: Coll; id: string; data: Rec | null };
function broadcast(r: number, changes: Change[], extra?: Record<string, unknown>) {
  for (const c of clients) {
    const viewer = c.user ? getRec<User>('users', c.user.id) ?? null : null;
    const mine = changes.map(ch => {
      const before = ch.data ? visible(viewer, ch.coll, ch.data) : null;
      return ch.data && !before ? { coll: ch.coll, id: ch.id, data: null } : { coll: ch.coll, id: ch.id, data: before };
    });
    c.res.write(`data: ${JSON.stringify({ rev: r, changes: mine, ...extra })}\n\n`);
  }
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25_000).unref();

// ---------- push triggers ----------
const STATUS_WORD: Record<string, string> = { confirmed: 'confirmed', completed: 'completed', cancelled: 'cancelled' };
function pushFor(actor: User, coll: Coll, before: Rec | null, after: Rec | null) {
  if (coll === 'messages' && !before && after) {
    const m = after as unknown as Message;
    void notify(m.toId, { title: `Message from ${actor.name}`, body: m.text || (m.attachment ? 'Shared ' + m.attachment.title : 'New message'), url: '/inbox/' + actor.id, tag: 'msg-' + actor.id });
  }
  if (coll === 'orders' && after) {
    const o = after as unknown as Order;
    if (!before) void notify(o.sellerId, { title: 'New booking', body: `${actor.name}: ${o.title} · ₹${o.amount}`, url: '/business/orders', tag: 'order-' + o.id });
    else if ((before as unknown as Order).status !== o.status && STATUS_WORD[o.status]) {
      const to = actor.id === o.userId ? o.sellerId : o.userId;
      void notify(to, { title: `Booking ${STATUS_WORD[o.status]}`, body: o.title, url: to === o.userId ? '/history' : '/business/orders', tag: 'order-' + o.id });
    }
  }
}

// ---------- routes ----------
async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const p = url.pathname, method = req.method ?? 'GET';
  const me = sessionUser(req);

  if (p === '/api/health') return json(res, 200, { ok: true, rev: rev() });

  if (p === '/api/db' && method === 'GET') {
    return json(res, 200, { rev: rev(), db: snapshot((c, r) => visible(me, c, r)), me: me ? publicUser(me) : null });
  }

  if (p === '/api/events' && method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(`retry: 2000\ndata: ${JSON.stringify({ hello: true, rev: rev() })}\n\n`);
    const c: Client = { res, user: me };
    clients.add(c);
    req.on('close', () => clients.delete(c));
    return;
  }

  if (p === '/api/ops' && method === 'POST') {
    const actor = need(me);
    const { changes } = await readJSON<{ changes: Change[] }>(req, 4_000_000);
    if (!Array.isArray(changes) || !changes.length) throw new HttpError(400, 'No changes.');
    const applied: Change[] = [];
    const pushes: [Coll, Rec | null, Rec | null][] = [];
    const r = tx(() => {
      for (const ch of changes) {
        if (!COLLS.includes(ch.coll) || typeof ch.id !== 'string') throw new HttpError(400, 'Bad change.');
        const before = getRec(ch.coll, ch.id) ?? null;
        let after = ch.data ? { ...ch.data, id: ch.id } as Rec : null;
        if (after && ch.coll === 'orders') { if (before?.upi) after.upi = before.upi; else delete after.upi; }
        if (after && ch.coll === 'users' && before) after.passwordHash = before.passwordHash;
        const err = authorize(actor, ch.coll, before, after);
        if (err) throw new HttpError(403, err);
        if (after && ch.coll === 'orders' && before?.payment) after = { ...after, payment: before.payment };
        if (after) putRec(ch.coll, after); else delRec(ch.coll, ch.id);
        applied.push({ coll: ch.coll, id: ch.id, data: after });
        pushes.push([ch.coll, before, after]);
      }
      return bumpRev();
    });
    broadcast(r, applied);
    for (const [c, b, a] of pushes) pushFor(actor, c, b, a);
    return json(res, 200, { rev: r });
  }

  // ----- auth -----
  if (p === '/api/auth/login' && method === 'POST') {
    const { username, password } = await readJSON<{ username: string; password: string }>(req);
    const u = findUser(x => x.username.toLowerCase() === String(username ?? '').trim().toLowerCase());
    const ok = await verifyPassword(String(password ?? ''), u?.passwordHash ?? 'pbkdf2-sha512$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!u || !ok) throw new HttpError(401, 'Username or password is incorrect.');
    return json(res, 200, { user: publicUser(u) }, { 'set-cookie': startSession(u.id) });
  }
  if (p === '/api/auth/signup' && method === 'POST') {
    const d = await readJSON<{ username: string; password: string; name: string; email: string; phone: string; role: string; village?: string }>(req);
    const username = String(d.username ?? '').trim();
    const fields: Record<string, string> = { ...validateSignup({ name: String(d.name ?? ''), username, email: String(d.email ?? ''), phone: String(d.phone ?? ''), password: String(d.password ?? '') }) };
    if (!fields.username && findUser(x => x.username.toLowerCase() === username.toLowerCase())) fields.username = 'That username is taken. Try another.';
    if (!fields.email) { const m = await emailDomainProblem(String(d.email).trim()); if (m) fields.email = m; }
    if (Object.keys(fields).length) throw new HttpError(400, Object.values(fields)[0], fields);
    if (d.role !== 'business' && d.role !== 'user') throw new HttpError(400, 'Choose an account type.');
    const passwordHash = await hashPassword(d.password);
    const user: User = {
      id: (d.role === 'business' ? 'b-' : 'u-') + randomBytes(5).toString('hex'), username, passwordHash, role: d.role,
      name: String(d.name).trim(), email: String(d.email).trim(), phone: normalizePhone(String(d.phone))!,
      village: d.village, friends: [], createdAt: Date.now(),
    };
    const r = tx(() => {
      if (findUser(x => x.username.toLowerCase() === username.toLowerCase())) throw new HttpError(409, 'That username is taken. Try another.', { username: 'That username is taken. Try another.' });
      putRec('users', user as unknown as Rec);
      return bumpRev();
    });
    broadcast(r, [{ coll: 'users', id: user.id, data: user as unknown as Rec }]);
    return json(res, 200, { user: publicUser(user) }, { 'set-cookie': startSession(user.id) });
  }
  if (p === '/api/auth/logout' && method === 'POST') {
    const m = new RegExp(`${COOKIE}=([a-f0-9]{48})`).exec(req.headers.cookie ?? '');
    if (m) sql.prepare('DELETE FROM sessions WHERE token = ?').run(m[1]);
    return json(res, 200, { ok: true }, { 'set-cookie': clearCookie });
  }
  if (p === '/api/auth/password' && method === 'POST') {
    const u = need(me);
    const { current, next } = await readJSON<{ current: string; next: string }>(req);
    if (!(await verifyPassword(String(current ?? ''), u.passwordHash))) throw new HttpError(400, 'Current password is wrong.');
    { const m = checkPassword(String(next ?? '')); if (m) throw new HttpError(400, m); }
    const passwordHash = await hashPassword(next);
    tx(() => { putRec('users', { ...u, passwordHash } as unknown as Rec); bumpRev(); });
    return json(res, 200, { ok: true });
  }
  if (p === '/api/auth/username' && method === 'GET') {
    const name = (url.searchParams.get('u') ?? '').trim().toLowerCase();
    return json(res, 200, { taken: !!findUser(x => x.username.toLowerCase() === name && x.id !== me?.id) });
  }

  // ----- forgot password -----
  if (p === '/api/auth/forgot' && method === 'POST') {
    const { email } = await readJSON<{ email: string }>(req);
    const addr = String(email ?? '').trim().toLowerCase();
    { const m = checkEmail(addr); if (m) throw new HttpError(400, m, { email: m }); }
    forgotLimit(req);
    const users = allOfUsers().filter(u => u.email.trim().toLowerCase() === addr);
    if (!users.length) throw new HttpError(404, 'No ZangTi Fayul account uses that email. Check it for typos, or create an account.', { email: 'No account uses this email.' });
    const standin: { to: string; from: string; subject: string; link: string; username: string }[] = [];
    for (const u of users) {
      const link = `${origin(req)}/reset?token=${issueResetToken(u.id)}`;
      try {
        const r = await sendResetMail(u.email, u.name, link);
        if (r.standin) standin.push({ to: u.email, from: process.env.MAIL_FROM ?? 'ZangTi Fayul <admin@zangti.in>', subject: 'Reset your ZangTi Fayul password', link, username: u.username });
      } catch (e) { console.error('reset mail failed:', (e as Error).message); throw new HttpError(502, 'Could not send the email right now. Try again in a minute.'); }
    }
    return json(res, 200, {
      message: `A reset link was sent to ${addr}. It works once and expires in ${RESET_MINUTES} minutes.`,
      mail: mailConfigured() ? 'smtp' : 'local-standin',
      ...(mailConfigured() ? {} : { standin }),
    });
  }
  if (p === '/api/auth/reset/check' && method === 'GET') {
    const id = checkResetToken(url.searchParams.get('token') ?? '', false);
    const u = id ? getRec<User>('users', id) : undefined;
    if (!u) throw new HttpError(400, 'This reset link is invalid or has expired. Ask for a new one.');
    return json(res, 200, { username: u.username });
  }
  if (p === '/api/auth/reset' && method === 'POST') {
    const { token, password } = await readJSON<{ token: string; password: string }>(req);
    { const m = checkPassword(String(password ?? '')); if (m) throw new HttpError(400, m); }
    const id = checkResetToken(String(token ?? ''), false);
    const u = id ? getRec<User>('users', id) : undefined;
    if (!u) throw new HttpError(400, 'This reset link is invalid or has expired. Ask for a new one.');
    const passwordHash = await hashPassword(password);
    tx(() => {
      if (!checkResetToken(String(token), true)) throw new HttpError(400, 'This reset link was already used.');
      putRec('users', { ...u, passwordHash } as unknown as Rec);
      sql.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      bumpRev();
    });
    return json(res, 200, { ok: true, username: u.username });
  }
  if (p === '/api/mail/outbox' && method === 'GET') { needAdmin(me); return json(res, 200, { configured: mailConfigured(), messages: outbox() }); }

  // ----- admin reset -----
  if (p === '/api/reset' && method === 'POST') {
    if (!DEV_RESET) needAdmin(me);
    seed(); clearTracks(); forgotHits.clear(); await ensureHashes();
    broadcast(rev(), [], { reset: true });
    return json(res, 200, { ok: true }, { 'set-cookie': clearCookie });
  }

  // ----- uploads (photos) -----
  if (p === '/api/uploads' && method === 'POST') {
    const u = need(me);
    const mime = String(req.headers['content-type'] ?? '');
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new HttpError(415, 'Upload a JPEG, PNG, WebP or GIF image.');
    const bytes = await readBody(req, 6_000_000);
    if (!bytes.length) throw new HttpError(400, 'Empty file.');
    const id = 'img-' + randomBytes(9).toString('hex');
    sql.prepare('INSERT INTO uploads (id, mime, bytes, owner, at) VALUES (?, ?, ?, ?, ?)').run(id, mime, bytes, u.id, Date.now());
    return json(res, 200, { url: '/api/uploads/' + id });
  }
  const up = /^\/api\/uploads\/(img-[a-f0-9]+)$/.exec(p);
  if (up && method === 'GET') {
    const r = sql.prepare('SELECT mime, bytes FROM uploads WHERE id = ?').get(up[1]) as { mime: string; bytes: Uint8Array } | undefined;
    if (!r) throw new HttpError(404, 'Not found');
    res.writeHead(200, { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }).end(Buffer.from(r.bytes));
    return;
  }

  // ----- distances & weather -----
  if (p === '/api/distances' && method === 'GET') {
    const from = url.searchParams.get('from') ?? '';
    const ll = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(from);
    const o: Origin = ll ? { lat: Number(ll[1]), lng: Number(ll[2]) } : { village: from };
    return json(res, 200, await distances(o, (url.searchParams.get('to') ?? '').split('|').filter(Boolean).slice(0, 40)));
  }
  if (p === '/api/weather' && method === 'GET') return json(res, 200, await forecasts());

  // ----- push -----
  if (p === '/api/push/key') return json(res, 200, { key: vapidPublicKey() });
  if (p === '/api/push/subscribe' && method === 'POST') {
    const u = need(me);
    const sub = await readJSON<{ endpoint: string; keys: { p256dh: string; auth: string } }>(req);
    if (!sub.endpoint?.startsWith('https://') && !sub.endpoint?.startsWith('http://localhost') || !sub.keys?.p256dh) throw new HttpError(400, 'Bad subscription.');
    saveSubscription(u.id, sub);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/push/unsubscribe' && method === 'POST') {
    need(me);
    dropSubscription((await readJSON<{ endpoint: string }>(req)).endpoint);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/push/log' && method === 'GET') { needAdmin(me); return json(res, 200, pushLog); }

  // ----- payments -----
  if (p === '/api/pay/provider') return json(res, 200, { provider: provider() });
  if (p === '/api/pay/start' && method === 'POST') {
    const u = need(me);
    const { orderIds } = await readJSON<{ orderIds: string[] }>(req);
    try { return json(res, 200, await startPayment(u.id, orderIds ?? [], origin(req))); }
    catch (e) { throw new HttpError(400, (e as Error).message); }
  }
  const um = /^\/api\/orders\/([\w-]+)\/upi\/(request|qr|transferred|approve|reject)$/.exec(p);
  if (um && method === 'POST') {
    const u = need(me);
    const body = await readJSON<{ qr?: string; upiId?: string; utr?: string }>(req).catch(() => ({}));
    let out: ReturnType<typeof upiStep>;
    try { out = tx(() => { const r = upiStep(u.id, um[1], um[2] as UpiStep, body); bumpRev(); return r; }); }
    catch (e) { throw new HttpError(e instanceof HttpError ? e.status : 400, (e as Error).message); }
    broadcast(rev(), [{ coll: 'orders', id: out.order.id, data: out.order as unknown as Rec }]);
    void notify(out.notice.to, { title: out.notice.title, body: out.notice.body, url: out.notice.url, tag: 'upi-' + out.order.id });
    return json(res, 200, { order: out.order });
  }
  const pm = /^\/api\/pay\/(pay_[a-f0-9]+)(\/confirm|\/verify)?$/.exec(p);
  if (pm) {
    const u = need(me);
    const pay = getPayment(pm[1]);
    if (!pay || pay.userId !== u.id) throw new HttpError(404, 'Payment not found.');
    const orders = pay.orderIds.map(id => getRec<Order>('orders', id)).filter(Boolean);
    if (!pm[2]) return json(res, 200, { ...pay, orders });
    if (pay.status === 'paid') return json(res, 200, { ...pay, orders });
    let ok = false;
    if (pm[2] === '/confirm') {
      if (pay.provider !== 'test') throw new HttpError(400, 'This payment is handled by Stripe Checkout.');
      const card = await readJSON<{ number: string; exp: string; cvc: string; name: string }>(req);
      const r = chargeTestCard(pay, { number: String(card.number ?? ''), exp: String(card.exp ?? ''), cvc: String(card.cvc ?? ''), name: String(card.name ?? '') });
      if (!r.ok) return json(res, 402, { error: r.error, status: pay.status });
      ok = true;
    } else ok = await verifyStripe(pay);
    if (!ok) return json(res, 402, { error: 'Payment not completed yet.', status: pay.status });
    const changed = tx(() => { const c = markPaid(pay); bumpRev(); return c; });
    broadcast(rev(), changed.map(o => ({ coll: 'orders' as Coll, id: o.id, data: o })));
    for (const o of changed as unknown as Order[]) void notify(o.sellerId, { title: 'Payment received', body: `${o.title} · ₹${o.amount}${pay.provider === 'test' ? ' (test payment)' : ''}`, url: '/business/orders', tag: 'pay-' + o.id });
    return json(res, 200, { ...getPayment(pay.id), orders: changed });
  }

  // ----- music: Drive link (admin) -----
  if (p === '/api/drive/status') { needAdmin(me); return json(res, 200, driveStatus()); }
  if (p === '/api/drive/link' && method === 'POST') { needAdmin(me); return json(res, 200, { url: linkStart(origin(req)) }); }
  if (p === '/api/drive/standin/consent' && method === 'GET') {
    needAdmin(me);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(standinConsentPage(url.searchParams.get('state') ?? ''));
    return;
  }
  if (p === '/api/drive/callback' && method === 'GET') {
    needAdmin(me);
    try { await linkCallback(origin(req), url.searchParams); res.writeHead(302, { location: '/admin/music?drive=linked' }).end(); }
    catch (e) { res.writeHead(302, { location: '/admin/music?drive=error&reason=' + encodeURIComponent((e as Error).message) }).end(); }
    return;
  }
  if (p === '/api/drive/unlink' && method === 'POST') { needAdmin(me); await unlink(); return json(res, 200, driveStatus()); }

  // ----- music: catalogue -----
  if (p === '/api/music/tracks' && method === 'GET') return json(res, 200, { tracks: listTracks() });
  if (p === '/api/music/tracks' && method === 'POST') {
    const u = needAdmin(me);
    const mime = String(req.headers['content-type'] ?? '').split(';')[0];
    const title = decodeURIComponent(String(req.headers['x-track-title'] ?? '')).trim();
    const artist = decodeURIComponent(String(req.headers['x-track-artist'] ?? '')).trim();
    const bytes = await readBody(req, MAX_TRACK_BYTES);
    try {
      const t = await uploadTrack(u.id, title, artist, mime, bytes);
      broadcast(rev(), [], { music: true });
      return json(res, 200, t);
    } catch (e) { throw new HttpError(400, (e as Error).message); }
  }
  const tm = /^\/api\/music\/tracks\/(tr-[a-f0-9]+)(\/stream)?$/.exec(p);
  if (tm && method === 'DELETE') { needAdmin(me); await removeTrack(tm[1]); broadcast(rev(), [], { music: true }); return json(res, 200, { ok: true }); }
  if (tm && tm[2] && method === 'GET') return streamTrack(tm[1], req, res);

  throw new HttpError(404, 'Not found');
}

// ---------- static files (production build) ----------
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
function serveStatic(res: ServerResponse, pathname: string) {
  let file = normalize(join(DIST, decodeURIComponent(pathname)));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  if (!existsSync(file)) { res.writeHead(404).end('Run npm run build first.'); return; }
  const immutable = file.includes(join(DIST, 'assets'));
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(readFileSync(file));
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(res, url.pathname);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) json(res, status, { error: status === 500 ? 'Server error' : (e as Error).message, ...(e instanceof HttpError && e.fields ? { fields: e.fields } : {}) });
    else res.end();
  }
}).listen(PORT, () => console.log(`ZangTi Fayul API on http://localhost:${PORT} (rev ${rev()})${DEV_RESET ? ' [dev reset enabled]' : ''}`));

export { NEWEST_FIRST };

// Direct UPI order payment across two browsers: user asks to pay, business sends its UPI QR, user marks it transferred,
// business approves (order paid + confirmed) and completes it. Also checks the server refuses out-of-turn steps.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/upi';
mkdirSync(OUT, { recursive: true });

/** A black-and-white QR-like test image (not a real payment code). */
function qrPng(path, n = 29, cell = 8) {
  const w = n * cell;
  const crcT = Array.from({ length: 256 }, (_, k) => { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const finder = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => { const dx = x - fx, dy = y - fy; if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null; return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx > 1 && dx < 5 && dy > 1 && dy < 5); });
  const inFinder = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x - fx >= -1 && y - fy >= -1 && x - fx <= 7 && y - fy <= 7);
  const raw = Buffer.alloc((w + 1) * w);
  for (let py = 0; py < w; py++) for (let px = 0; px < w; px++) {
    const x = Math.floor(px / cell), y = Math.floor(py / cell);
    const dark = inFinder(x, y) ? finder(x, y) : ((x * 7 + y * 13 + x * y) % 5 < 2);
    raw[py * (w + 1) + 1 + px] = dark ? 0 : 255;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr[8] = 8; ihdr[9] = 0;
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const QR = '/tmp/zangti-test-upi-qr.png';
qrPng(QR);

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };
async function session(name, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name} pageerror: ` + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 40[0-9]/i.test(m.text())) errors.push(`${name} console: ` + m.text()); });
  return page;
}
// A: traveller on a phone. B: the homestay business on another browser (also phone size, to check the mobile layout).
const a = await session('A', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const b = await session('B', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
let current = a;
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await current.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const go = async (p, path) => { await p.goto(BASE + path); await p.waitForLoadState('networkidle'); };
const login = async (p, u, pw) => {
  await p.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await go(p, '/login');
  await p.getByLabel('Username').fill(u);
  await p.getByLabel('Password').fill(pw);
  await p.getByRole('button', { name: 'Log in', exact: true }).click();
  await p.waitForURL(u => !u.pathname.startsWith('/login'));
  await p.waitForLoadState('networkidle');
};
const post = (p, path, body) => p.evaluate(async ([path, body]) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }); return { status: r.status, body: await r.json().catch(() => ({})) }; }, [path, body]);
const order = (p, id) => p.evaluate(async id => (await (await fetch('/api/db')).json()).db.orders.find(o => o.id === id), id);
const rowOf = p => p.locator('li.order').filter({ has: p.locator('strong', { hasText: new RegExp('^' + TITLE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) });
const noOverflow = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

await go(a, '/');
await a.evaluate(() => fetch('/api/reset', { method: 'POST' }));
await login(a, 'ankita', 'demo123');
await go(b, '/');
await login(b, 'negi_homestays', 'demo123');

const ORDER = 'o-upi-' + Date.now().toString(36);
const TITLE = 'UPI test stay · Apple Room';
let row, brow;

await step('setup: traveller has an unpaid order with the homestay business', async () => {
  const db = (await a.evaluate(async () => (await fetch('/api/db')).json()));
  const me = db.me, seller = db.db.users.find(u => u.username === 'negi_homestays');
  const stay = db.db.stays.find(s => s.ownerId === seller.id);
  const o = { id: ORDER, userId: me.id, type: 'stay', refId: stay.id, sellerId: seller.id, title: TITLE, detail: '2 nights · 2 guests', serviceDate: Date.now() + 5 * 86400_000, qty: 2, amount: 4200, status: 'placed', priority: 'normal', at: Date.now() };
  const r = await post(a, '/api/ops', { changes: [{ coll: 'orders', id: ORDER, data: o }] });
  expect(r.status === 200, 'could not create order: ' + JSON.stringify(r));
  await go(a, '/history');
  row = rowOf(a);
  await row.waitFor();
  expect(await row.getByText('Unpaid').isVisible(), 'order should start unpaid');
});

await step('1. user initiates payment: Pay by UPI', async () => {
  await row.getByRole('button', { name: 'Pay by UPI' }).click();
  await row.locator('[data-testid=upi-buyer][data-stage=requested]').waitFor();
  expect(await row.getByTestId('upi-badge').textContent() === 'UPI · awaiting QR', 'badge not updated');
  expect(await row.getByRole('button', { name: /^Pay ₹/ }).count() === 0, 'card checkout still offered during UPI flow');
  expect(await noOverflow(a), 'history overflows at 390px');
  await a.screenshot({ path: `${OUT}/1-user-requested.png`, fullPage: true });
});

await step('2. business is notified and uploads its UPI QR back to that user', async () => {
  current = b;
  await go(b, '/business');
  const live = post(a, `/api/orders/${ORDER}/upi/request`); // second request must be refused
  expect((await live).status === 400, 'duplicate request accepted');
  await go(b, '/business/orders');
  brow = rowOf(b);
  await brow.locator('[data-testid=upi-seller][data-stage=requested]').waitFor();
  await brow.getByLabel('Choose UPI QR image').setInputFiles(QR);
  await brow.getByLabel('Your UPI ID, optional').fill('negihomestays@okaxis');
  await brow.getByRole('button', { name: 'Send QR to buyer' }).click();
  await brow.locator('[data-testid=upi-seller][data-stage=qr]').waitFor({ timeout: 10000 });
  expect(await noOverflow(b), 'business orders overflow at 390px');
  await b.screenshot({ path: `${OUT}/2-business-qr-sent.png`, fullPage: true });
});

await step('2b. live notice reached the business for the request (fresh page, then a new request)', async () => {
  current = b;
  // a second order, requested while the business page is open, must raise an in-app notice live
  const db = await a.evaluate(async () => (await fetch('/api/db')).json());
  const first = db.db.orders.find(o => o.id === ORDER);
  const id2 = ORDER + '-2';
  const r = await post(a, '/api/ops', { changes: [{ coll: 'orders', id: id2, data: { ...first, id: id2, title: TITLE + ' (2)', upi: undefined, payment: undefined, status: 'placed', at: Date.now() } }] });
  expect(r.status === 200, 'second order: ' + JSON.stringify(r));
  await b.waitForTimeout(500);
  expect((await post(a, `/api/orders/${id2}/upi/request`)).status === 200, 'second request failed');
  await b.getByText(/Payment requested for .*send your UPI QR/).waitFor({ timeout: 8000 });
});

await step('3. user sees the QR and marks the amount as transferred', async () => {
  current = a;
  await row.locator('[data-testid=upi-buyer][data-stage=qr]').waitFor({ timeout: 8000 });
  const img = row.getByTestId('upi-qr');
  await img.waitFor();
  const info = await img.evaluate(el => ({ src: el.getAttribute('src'), w: el.naturalWidth, box: el.getBoundingClientRect().width }));
  expect(/^\/api\/uploads\/img-[a-f0-9]+$/.test(info.src) && info.w > 100, 'QR upload not visible to user: ' + JSON.stringify(info));
  expect(info.box >= 180, 'QR too small to scan on phone: ' + info.box);
  expect(await row.getByText('negihomestays@okaxis').isVisible(), 'UPI ID not shown');
  await a.screenshot({ path: `${OUT}/3-user-sees-qr.png`, fullPage: true });
  await row.getByLabel(/UPI reference/).fill('4123 4567 8901');
  const btn = row.getByRole('button', { name: "I've transferred ₹4,200" });
  expect((await btn.boundingBox()).height >= 40, 'transfer button too small to tap');
  await btn.click();
  await row.locator('[data-testid=upi-buyer][data-stage=transferred]').waitFor();
  expect(await row.getByText(/UTR 412345678901/).isVisible(), 'UTR not shown back');
});

await step('server refuses out-of-turn and cross-role steps', async () => {
  expect((await post(a, `/api/orders/${ORDER}/upi/approve`)).status === 400, 'buyer could approve');
  expect((await post(b, `/api/orders/${ORDER}/upi/transferred`)).status === 400, 'business could mark transferred');
  expect((await post(a, '/api/pay/start', { orderIds: [ORDER] })).status === 400, 'card checkout allowed during UPI flow');
  // a client cannot forge the UPI stage or payment through the generic sync endpoint
  const o = await order(a, ORDER);
  const forged = await post(a, '/api/ops', { changes: [{ coll: 'orders', id: ORDER, data: { ...o, upi: { ...o.upi, stage: 'requested' } } }] });
  expect((await order(a, ORDER)).upi.stage === 'transferred', 'client changed the UPI stage via /api/ops: ' + forged.status);
  // the business cannot send someone else's upload as its QR
  const other = await a.evaluate(async () => (await (await fetch('/api/uploads', { method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([137, 80, 78, 71]) })).json()).url);
  const id2 = ORDER + '-2';
  expect((await post(b, `/api/orders/${id2}/upi/qr`, { qr: other })).status === 400, 'business sent an upload it does not own');
});

await step('4a. business reports not received; user sees the note and marks again', async () => {
  current = b;
  await brow.locator('[data-testid=upi-seller][data-stage=transferred]').waitFor({ timeout: 8000 });
  expect(await brow.getByText('412345678901').isVisible(), 'business does not see the UTR');
  await brow.getByRole('button', { name: 'Not received' }).click();
  await brow.locator('[data-testid=upi-seller][data-stage=qr]').waitFor();
  current = a;
  await row.locator('.upi-note').waitFor({ timeout: 8000 });
  await row.getByRole('button', { name: "I've transferred ₹4,200" }).click();
  await row.locator('[data-testid=upi-buyer][data-stage=transferred]').waitFor();
});

await step('4b. business approves: order paid by UPI and confirmed; business can then complete it', async () => {
  current = b;
  await brow.locator('[data-testid=upi-seller][data-stage=transferred]').waitFor({ timeout: 8000 });
  await b.screenshot({ path: `${OUT}/4-business-approve.png`, fullPage: true });
  await brow.getByRole('button', { name: 'Approve payment' }).click();
  await brow.getByTestId('paid-badge').waitFor();
  expect((await brow.getByTestId('paid-badge').innerText()).includes('UPI'), 'not marked paid via UPI');
  expect(await brow.locator('.pill.s-confirmed').isVisible(), 'order not confirmed after approval');
  expect(await brow.locator('[data-testid=upi-seller]').count() === 0, 'UPI panel still open after approval');
  const o = await order(b, ORDER);
  expect(o.payment?.provider === 'upi' && o.payment.ref === '412345678901' && o.status === 'confirmed', 'server record: ' + JSON.stringify(o.payment));
  await brow.getByRole('button', { name: 'Complete' }).click();
  await brow.locator('.pill.s-completed').waitFor();
});

await step('user sees the order paid by UPI and the business progress live', async () => {
  current = a;
  await a.getByText(/Your booking .* (was confirmed|is complete)/).first().waitFor({ timeout: 8000 }).catch(() => {});
  await a.getByRole('button', { name: /^Past/ }).click();
  const done = rowOf(a);
  await done.getByTestId('paid-badge').waitFor({ timeout: 8000 });
  expect((await done.getByTestId('paid-badge').innerText()).includes('UPI'), 'user badge not Paid · UPI');
  expect(await done.locator('.pill.s-completed').isVisible(), 'user does not see completed');
  await a.screenshot({ path: `${OUT}/5-user-paid.png`, fullPage: true });
});

await step('roles intact: a third user cannot see or act on the order', async () => {
  current = a;
  await login(a, 'tashi_taxi', 'demo123');
  expect(!(await order(a, ORDER)), 'other business can see the order');
  expect((await post(a, `/api/orders/${ORDER + '-2'}/upi/qr`, { qr: '/api/uploads/img-00' })).status === 400, 'other business could send a QR');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('Errors: ' + (errors.length ? errors.join('\n') : 'none'));
console.log(`${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

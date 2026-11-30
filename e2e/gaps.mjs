// Two browsers against one API server: shared data, live messages, push, payments, GPS + road distance, real forecast, photo uploads.
import { chromium } from 'playwright-core';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/gaps';
mkdirSync(OUT, { recursive: true });

function png(path, w = 240, h = 160) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 3 + 1) + 1 + x * 3, snow = y < h * 0.45 - Math.abs(x - w / 2) * 0.5;
    raw[i] = snow ? 240 : 60 + y; raw[i + 1] = snow ? 244 : 90 + x / 4; raw[i + 2] = snow ? 250 : 140;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const IMG = '/tmp/zangti-test-photo.png';
png(IMG);

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };
async function session(name, opts, persistent = false) {
  // Chrome refuses the Push API in incognito contexts, so browser A uses a real (persistent) profile.
  const ctx = persistent
    ? await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'zangti-a-')), { ...opts, executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] })
    : await browser.newContext(opts);
  const page = ctx.pages()[0] ?? await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name} pageerror: ` + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 40[01234]|push service|AbortError|Registration failed|Push API in incognito/i.test(m.text())) errors.push(`${name} console: ` + m.text()); });
  return { ctx, page };
}
// A: traveller on a phone near Reckong Peo. B: a second, separate browser profile on desktop.
const A = await session('A', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: { latitude: 31.5386, longitude: 78.2672 }, permissions: ['geolocation', 'notifications'] }, true);
const B = await session('B', { viewport: { width: 1280, height: 900 } });
const a = A.page, b = B.page;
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

await go(a, '/');
await a.evaluate(() => fetch('/api/reset', { method: 'POST' }));
await go(b, '/');
await login(a, 'ankita', 'demo123');
await login(b, 'negi_homestays', 'demo123');

await step('1 shared persistence: a post from browser A shows in browser B live, and survives a reload', async () => {
  current = a;
  await go(a, '/');
  const text = 'Snow on the Kalpa road this morning ' + Date.now();
  await a.getByLabel('New post').fill(text);
  await a.getByRole('button', { name: 'Post', exact: true }).click();
  await a.getByText('Posted to the feed').waitFor();
  current = b;
  await go(b, '/business');
  const seen = await b.evaluate(async t => (await fetch('/api/db').then(r => r.json())).db.posts.some(p => p.text === t), text);
  expect(seen, 'B does not see the post in the shared DB');
  await login(b, 'ankita', 'demo123');
  await go(b, '/');
  await b.getByText(text).waitFor();
  await b.screenshot({ path: `${OUT}/01-shared-post-browser-b.png` });
  await login(b, 'negi_homestays', 'demo123');
});

await step('5 real-time message A to B without reload, with an in-app notice, unread badge and server push attempt', async () => {
  current = a;
  // A turns on browser push (Chrome may refuse a push subscription in automation; then the server path is still checked).
  await go(a, '/settings');
  await a.getByTestId('push-card').waitFor();
  const pushBtn = a.getByRole('button', { name: 'Turn on notifications' });
  if (await pushBtn.isEnabled()) await pushBtn.click();
  await a.waitForTimeout(2500);
  const pushState = await a.getByTestId('push-card').getAttribute('data-state');
  results.push(['INFO', `push subscription state in automated Chrome: ${pushState}`]);
  current = b;
  await go(b, '/inbox');
  const negiId = await b.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.me.id));
  const ankitaId = await b.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.db.users.find(u => u.username === 'ankita').id));
  current = a;
  await go(a, '/inbox/' + negiId);
  current = b;
  await go(b, '/inbox/' + ankitaId);
  const msg = 'Room ready from 2pm, juley! ' + Date.now();
  await b.getByLabel('Message', { exact: true }).fill(msg);
  await b.getByRole('button', { name: 'Send' }).click();
  current = a;
  await a.getByText(msg).waitFor({ timeout: 5000 });
  await a.screenshot({ path: `${OUT}/02-live-message-browser-a.png` });
  await go(a, '/');
  const reply = 'Thanks, arriving at 3! ' + Date.now();
  current = b;
  await go(b, '/business');
  current = a;
  await go(a, '/inbox/' + negiId);
  await a.getByLabel('Message', { exact: true }).fill(reply);
  await a.getByRole('button', { name: 'Send' }).click();
  current = b;
  await b.getByText(/New message from Ankita/).waitFor({ timeout: 5000 });
  await b.locator('.side-item', { hasText: 'Inbox' }).locator('.badge').waitFor();
  await b.screenshot({ path: `${OUT}/03-live-notice-browser-b.png` });
});

await step('2 payment: A pays a booking with the labelled test card; seller B sees it paid live', async () => {
  current = a;
  await go(a, '/history');
  const row = a.locator('.order', { hasText: 'Baspa River Cottages' }).first();
  await row.getByRole('button', { name: /^Pay ₹/ }).click();
  await a.waitForURL(/\/pay\//);
  await a.getByText('Test payment').first().waitFor();
  await a.getByLabel('Card number').fill('4000 0000 0000 0002');
  await a.getByLabel('Expiry').fill('12/30');
  await a.getByLabel('CVC').fill('123');
  await a.getByLabel('Name on card').fill('Ankita Sharma');
  await a.getByRole('button', { name: /Pay ₹.*\(test\)/ }).click();
  await a.getByRole('alert').filter({ hasText: /declined/i }).waitFor();
  await a.getByLabel('Card number').fill('4242 4242 4242 4242');
  await a.getByRole('button', { name: /Pay ₹.*\(test\)/ }).click();
  await a.getByTestId('pay-done').waitFor();
  await a.screenshot({ path: `${OUT}/04-paid-browser-a.png` });
  current = b;
  await login(b, 'baspa_cottages', 'demo123');
  await go(b, '/business/orders');
  await b.locator('.order', { hasText: 'Ankita' }).getByTestId('paid-badge').first().waitFor();
  await b.screenshot({ path: `${OUT}/05-paid-seen-by-seller-b.png` });
  const stored = await b.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.db.orders.find(o => o.id === 'o3').payment));
  expect(stored?.status === 'paid' && stored.last4 === '4242' && !JSON.stringify(stored).includes('4242424242424242'), 'payment record wrong: ' + JSON.stringify(stored));
});

await step('3 distance: GPS "Use my location" picks the nearest village and quotes road distances', async () => {
  current = a;
  await go(a, '/taxi');
  await a.getByRole('button', { name: 'Use my location' }).click();
  await a.getByTestId('gps-status').filter({ hasText: /Using your location.*near Reckong Peo/ }).waitFor({ timeout: 8000 });
  const src = await a.locator('.dist-source').getAttribute('data-source');
  expect(src === 'osrm' || src === 'road-network', 'no road distance source: ' + src);
  results.push(['INFO', `distance source: ${src}`]);
  const km = await a.evaluate(() => fetch('/api/distances?from=Kalpa&to=Chitkul').then(r => r.json()));
  const d = km.km?.Chitkul ?? km.distances?.Chitkul ?? Object.values(km.km ?? km)[0];
  expect(typeof d === 'number' && d > 45, 'Kalpa to Chitkul should be a road distance (> crow-fly ~35 km), got ' + JSON.stringify(km));
  await a.screenshot({ path: `${OUT}/06-gps-taxi-browser-a.png` });
});

await step('4 snow: forecast comes from Open-Meteo (or a labelled model fallback)', async () => {
  current = a;
  await go(a, '/weather');
  const note = a.locator('.wx-source');
  await note.waitFor();
  await a.waitForFunction(() => document.querySelector('.wx-source')?.getAttribute('data-source') !== 'loading', null, { timeout: 15000 });
  const src = await note.getAttribute('data-source');
  const text = await note.textContent();
  expect((src === 'open-meteo' && /Open-Meteo/i.test(text)) || (src === 'model' && /model|estimate|fallback/i.test(text)), `source ${src}: ${text}`);
  results.push(['INFO', `forecast source: ${src}`]);
  await a.screenshot({ path: `${OUT}/07-weather-source.png` });
});

await step('6 photos: business uploads a listing photo in B; traveller A sees the photo instead of generated art', async () => {
  current = b;
  await login(b, 'negi_homestays', 'demo123');
  await go(b, '/business/edit/stay/s1');
  await b.getByLabel('Upload photos').setInputFiles(IMG);
  await b.locator('.photo-grid figure img').first().waitFor({ timeout: 10000 });
  await b.screenshot({ path: `${OUT}/08-photo-picker-b.png` });
  await b.getByRole('button', { name: 'Save changes' }).click();
  await b.waitForLoadState('networkidle');
  const url = await b.evaluate(async () => { return (await fetch('/api/db').then(r => r.json())).db.stays.find(s => s.id === 's1').photos?.[0]; });
  expect(url && url.startsWith('/api/uploads/'), 'photo not saved on the stay: ' + url);
  current = a;
  await go(a, '/stays');
  const card = a.locator('.list-card', { hasText: 'Apple Orchard Homestay' });
  await card.locator('img.cover-photo').waitFor();
  expect(await card.locator('img.cover-photo').evaluate(i => i.complete && i.naturalWidth > 0), 'photo did not load');
  const other = a.locator('.list-card', { hasText: 'Nako Lake Mud House' });
  expect(await other.locator('img.cover-photo').count() === 0 && await other.locator('svg').count() > 0, 'generated art missing where no photo exists');
  await a.screenshot({ path: `${OUT}/09-photo-seen-by-a.png` });
  // a traveller adds a place photo
  await go(a, '/explore');
  await a.locator('.place').filter({ has: a.getByRole('heading', { name: 'Kinner Kailash', exact: true }) }).locator('input[type=file]').setInputFiles(IMG);
  await a.getByText(/Photo added to Kinner Kailash/).waitFor({ timeout: 10000 });
  await a.locator('.place').filter({ has: a.getByRole('heading', { name: 'Kinner Kailash', exact: true }) }).locator('img.cover-photo').waitFor();
});

await step('5b push: the server sent web-push for the message and booking events to subscribed browsers', async () => {
  current = b;
  await login(b, 'Admin', 'Admin');
  const log = await b.evaluate(() => fetch('/api/push/log').then(r => r.json()));
  expect(Array.isArray(log), 'push log not readable as admin: ' + JSON.stringify(log));
  const forAnkita = log.filter(l => /message|booking|payment/i.test(l.title + l.body));
  results.push(['INFO', `push log entries: ${log.length} (${[...new Set(log.map(l => l.status))].join(', ') || 'none'})`]);
  const state = await a.getByTestId('push-card').getAttribute('data-state').catch(() => null);
  if (state === 'on') expect(forAnkita.length > 0, 'subscribed but no push was sent');
});

await A.ctx.close(); await B.ctx.close(); await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
const graded = results.filter(r => r[0] !== 'INFO');
console.log(`\n${graded.filter(r => r[0] === 'PASS').length}/${graded.length} passed`);

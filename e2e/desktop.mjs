import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/desktop';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error(sel + ' not visible'); return b; };
const sameRow = (a, b) => Math.abs(a.y - b.y) < 4;
function expect(cond, msg) { if (!cond) throw new Error(msg); }
async function loginAs(u, p = 'demo123') {
  await page.evaluate(async () => { await fetch('/api/auth/logout', { method: 'POST' }); localStorage.removeItem('zangti.view.v2'); });
  await go('/login');
  await page.getByLabel('Username').fill(u);
  await page.getByLabel('Password').fill(p);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
}

await go('/');
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');

await step('desktop shell: sidebar shown, bottom nav hidden, page wider than phone', async () => {
  await go('/');
  expect(await page.locator('.sidenav').isVisible(), 'sidebar hidden');
  expect(!(await page.locator('.bottomnav').isVisible()), 'bottom nav still visible');
  const main = await box('.page');
  expect(main.x >= 250, 'content overlaps sidebar');
  expect(main.width > 900, 'content still phone width: ' + main.width);
});

await step('public home: hero copy beside the temple art, categories on a 3-column grid', async () => {
  const art = await box('.hero-frame'), copy = await box('.hero-copy');
  expect(copy.x > art.x + art.width - 2 && sameRow(art, copy), 'hero copy not beside art');
  const cards = page.locator('.cat-grid .cat-card');
  const b = await Promise.all([0, 1, 2, 3, 4].map(i => cards.nth(i).boundingBox()));
  expect(sameRow(b[0], b[1]) && b[0].width > b[1].width * 1.6, 'first row should be a wide card beside one card');
  expect(sameRow(b[2], b[3]) && sameRow(b[3], b[4]) && Math.abs(b[2].height - b[0].height) < 2, 'second row should hold 3 equal-height cards');
  await shot('01-public-home');
});

await step('sidebar navigates to Weather; featured cards and ranked list use columns', async () => {
  await page.locator('.sidenav').getByRole('link', { name: 'Snow & weather' }).click();
  await page.waitForURL(/\/weather$/);
  const rows = page.locator('.wx-row');
  const [r1, r2] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox()];
  expect(sameRow(r1, r2), 'ranked list not 2 columns');
  const cards = page.locator('.featured-snow .snow-card');
  const [c1, c2] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
  expect(sameRow(c1, c2) && c1.width > c2.width * 1.6, 'lead snow card should span two columns beside #2');
  await shot('02-weather');
});

await step('user home: categories and the community feed side by side', async () => {
  await loginAs('ankita');
  const cats = await box('.home-main'), feed = await box('.home-side');
  expect(feed.x > cats.x + cats.width - 2, 'feed not beside categories');
  const w = page.locator('.cat-stack .cat-wide');
  expect(sameRow(await w.nth(0).boundingBox(), await w.nth(1).boundingBox()), 'category tiles not 2-up');
  await shot('03-user-home');
});

await step('booking on desktop: stay list grid, booking panel beside details, book a room', async () => {
  await page.locator('.sidenav').getByRole('link', { name: 'Hotels & homestays' }).click();
  await page.waitForURL(/\/stays$/);
  const l = page.locator('.card-list .list-card');
  expect(sameRow(await l.nth(0).boundingBox(), await l.nth(1).boundingBox()), 'stay cards not in a grid');
  await l.first().click();
  await page.waitForURL(/\/stays\/s/);
  const body = await box('.detail-body'), panel = await box('.sticky-cta');
  expect(panel.x > body.x + body.width - 2, 'booking panel not beside details');
  const room = page.locator('.rooms .room:not(.occupied)').first();
  const roomName = (await room.locator('span').textContent()).trim();
  await room.click();
  await shot('04-stay-detail');
  await page.getByRole('button', { name: 'Book room' }).click();
  await page.getByText('Booking placed').waitFor();
  const dialog = await box('.sheet');
  expect(dialog.y > 10 && dialog.y + dialog.height < 795, 'confirmation should be a centred dialog');
  await shot('05-booked');
  await page.getByRole('link', { name: 'Pay at the property' }).click();
  await page.waitForURL(/\/history/);
  await page.getByText(roomName).first().waitFor();
});

await step('business dashboard: rooms beside listing groups; edit saves on desktop', async () => {
  await loginAs('negi_homestays');
  await page.waitForURL(/\/business$/);
  const main = await box('.dash-main'), side = await box('.dash-side');
  expect(side.x > main.x + main.width - 2, 'dashboard not two columns');
  await shot('06-business');
  await page.getByRole('link', { name: 'Edit Apple Orchard Homestay' }).click();
  await page.waitForURL(/\/business\/edit\/stay\//);
  await page.getByLabel('Property name').fill('Apple Orchard Homestay (desk)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await page.getByText('Apple Orchard Homestay (desk)').first().waitFor();
});

await step('admin console: 4 config cards in a row; attention list beside accounts; set priority', async () => {
  await loginAs('Admin', 'Admin');
  await page.waitForURL(/\/admin$/);
  const cards = page.locator('.config-grid .config-card');
  const b = await Promise.all([0, 1, 2, 3].map(i => cards.nth(i).boundingBox()));
  expect(b.every(x => sameRow(x, b[0])), 'config cards not in one row');
  const cols = page.locator('.admin-cols > .section');
  const [a1, a2] = [await cols.nth(0).boundingBox(), await cols.nth(1).boundingBox()];
  expect(a2.x > a1.x + a1.width - 2, 'attention and accounts not side by side');
  const first = page.locator('.admin-cols .admin-order').first();
  await first.getByRole('radio', { name: 'low' }).click();
  await page.getByText('Priority set to low').waitFor();
  await shot('07-admin');
});

await step('settings: profile and password forms side by side', async () => {
  await go('/settings');
  const f = page.locator('.settings > .form-card');
  const [a, b] = [await f.nth(0).boundingBox(), await f.nth(1).boundingBox()];
  expect(sameRow(a, b), 'settings forms not side by side');
});

await step('phone width still uses the phone shell', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go('/explore');
  expect(!(await page.locator('.sidenav').isVisible()), 'sidebar visible on phone');
  expect(await page.locator('.bottomnav').isVisible(), 'bottom nav missing on phone');
  const p = await box('.page');
  expect(p.width <= 390, 'page wider than phone');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

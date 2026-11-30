import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/edit';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const see = async (text, scope = page) => { await scope.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 }); };
const notSee = async (text) => { if (await page.getByText(text, { exact: false }).count()) throw new Error(`should not show "${text}"`); };
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const db = () => page.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.db));
async function loginAs(u, p = 'demo123') {
  await page.evaluate(async () => { await fetch('/api/auth/logout', { method: 'POST' }); localStorage.removeItem('zangti.view.v2'); });
  await go('/login');
  await page.getByLabel('Username').fill(u);
  await page.getByLabel('Password').fill(p);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
}
async function openEdit(label) {
  await go('/business');
  await page.getByRole('link', { name: 'Edit ' + label }).first().click();
  await page.waitForURL(/\/business\/edit\//);
}
async function assertSameRecord(col, id, field, value, before) {
  const d = await db();
  const rec = d[col].find(x => x.id === id);
  if (!rec) throw new Error(`${col}/${id} missing`);
  if (rec[field] !== value) throw new Error(`${col}/${id}.${field} = ${JSON.stringify(rec[field])}, expected ${JSON.stringify(value)}`);
  if (d[col].length !== before) throw new Error(`${col} count changed ${before} → ${d[col].length} (duplicate created?)`);
}

await go('/');
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');
await go('/');
const start = await db();
const count = c => start[c].length;

await step('user books activity and orders product before edits', async () => {
  await loginAs('ankita');
  await go('/adventures');
  await page.locator('.activity', { hasText: 'Sangla Kanda Meadow Hike' }).getByRole('button', { name: 'Book' }).click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await see('Booked!');
  await go('/shop');
  await page.getByRole('button', { name: 'Add Thepang Cap (green velvet)' }).click();
  await page.getByRole('button', { name: /Checkout/ }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await see('1 order placed');
  await go('/history');
  await see('Sangla Kanda Meadow Hike');
  await see('Bonfire & Kinnauri Nati Night');
});

await step('admin takes down an event before the business edits it', async () => {
  await loginAs('Admin', 'Admin');
  await go('/admin/moderate');
  await page.locator('.mod-list li', { hasText: 'Bonfire & Kinnauri Nati Night' }).getByRole('button', { name: 'Take down' }).click();
});

await step('product: edit prefills and updates same record', async () => {
  await loginAs('kinnauri_looms');
  await shot('01-dashboard-edit-buttons');
  await openEdit('Thepang Cap (green velvet)');
  const name = page.getByLabel('Product name');
  if ((await name.inputValue()) !== 'Thepang Cap (green velvet)') throw new Error('name not prefilled');
  if ((await page.getByLabel('Price (₹)').inputValue()) !== '950') throw new Error('price not prefilled');
  await shot('02-edit-product');
  await name.fill('Thepang Cap — Green Velvet Band');
  await page.getByLabel('Price (₹)').fill('990');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await see('Product updated');
  await see('Thepang Cap — Green Velvet Band');
  await assertSameRecord('goods', 'g2', 'name', 'Thepang Cap — Green Velvet Band', count('goods'));
});

await step('ad: edit headline and text', async () => {
  await openEdit('Winter Shawl Sale — 15% off');
  if ((await page.getByLabel('Headline').inputValue()) !== 'Winter Shawl Sale — 15% off') throw new Error('headline not prefilled');
  await page.getByLabel('Headline').fill('Winter Shawl Sale — 20% off');
  await page.getByLabel('Text').fill('Extended to 20% off every Kalpa-woven shawl until Losar.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('posts', 'po1', 'title', 'Winter Shawl Sale — 20% off', count('posts'));
});

await step('lodging: edit name, price, rename and add rooms', async () => {
  await loginAs('negi_homestays');
  await openEdit('Apple Orchard Homestay');
  if ((await page.getByLabel('Price / night (₹)').inputValue()) !== '2500') throw new Error('price not prefilled');
  if (!(await page.getByRole('button', { name: 'Remove Kinner Kailash View' }).isDisabled())) throw new Error('occupied room should not be removable');
  await page.getByLabel('Property name').fill('Apple Orchard Homestay & Café');
  await page.getByLabel('Price / night (₹)').fill('2700');
  await page.getByLabel('Room 2 name').fill('Orchard Room (balcony)');
  await page.getByLabel('New room name').fill('Garden Room');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Attic Loft' }).click();
  await shot('03-edit-stay', true);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('stays', 's1', 'name', 'Apple Orchard Homestay & Café', count('stays'));
  const s1 = (await db()).stays.find(s => s.id === 's1');
  const names = s1.rooms.map(r => r.name).join('|');
  if (names !== 'Kinner Kailash View|Orchard Room (balcony)|Garden Room') throw new Error('rooms wrong: ' + names);
  if (!s1.rooms[0].occupied) throw new Error('occupied state lost');
});

await step('event: edit taken-down event keeps takedown and shows notice', async () => {
  await openEdit('Bonfire & Kinnauri Nati Night');
  await see('An admin has taken this listing down');
  await page.getByLabel('Title').fill('Bonfire & Nati Night at Kalpa');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  const e1 = (await db()).events.find(e => e.id === 'e1');
  if (e1.title !== 'Bonfire & Nati Night at Kalpa') throw new Error('event not updated');
  if (!e1.takenDown) throw new Error('edit should not undo admin takedown');
  if ((await db()).events.length !== count('events')) throw new Error('duplicate event');
});

await step('event: edit a live event title and date', async () => {
  await openEdit('Saazo — Kinnauri New Year');
  await page.getByLabel('Title').fill('Saazo — Kinnauri New Year at Peo');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('events', 'e3', 'title', 'Saazo — Kinnauri New Year at Peo', count('events'));
});

await step('taxi: edit vehicle and rate', async () => {
  await loginAs('tashi_taxi');
  await openEdit('Mahindra Bolero');
  if ((await page.getByLabel('Number plate').inputValue()) !== 'HP-25-A-4411') throw new Error('plate not prefilled');
  await page.getByLabel('Vehicle').fill('Mahindra Bolero Neo');
  await page.getByLabel('Rate ₹/km').fill('24');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('taxis', 't1', 'vehicle', 'Mahindra Bolero Neo', count('taxis'));
  if ((await db()).taxis.find(t => t.id === 't1').available !== true) throw new Error('availability changed by edit');
});

await step('activity: edit title, price and date; slots guard', async () => {
  await loginAs('dorje_treks');
  await openEdit('Sangla Kanda Meadow Hike');
  if ((await page.getByLabel('Route / location').inputValue()) !== 'Sangla') throw new Error('location not prefilled');
  await page.getByLabel('Slots').fill('2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  if (!/\/business\/edit\//.test(page.url())) throw new Error('saved with fewer slots than booked');
  if (await page.getByLabel('Slots').evaluate(el => el.validity.valid)) throw new Error('slots below booked count should be invalid');
  await page.getByLabel('Slots').fill('14');
  await page.getByLabel('Title').fill('Sangla Kanda Meadow & Lake Hike');
  await page.getByLabel('Price (₹, 0 = free)').fill('1600');
  const d = new Date(); d.setDate(d.getDate() + 6);
  await page.getByLabel('Date').fill(d.toISOString().slice(0, 10));
  await shot('04-edit-activity', true);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('activities', 'a2', 'title', 'Sangla Kanda Meadow & Lake Hike', count('activities'));
});

await step('guide: edit profile', async () => {
  await openEdit('Dorje Negi');
  await page.getByLabel('Years guiding').fill('15');
  await page.getByLabel('Specialties (comma separated)').fill('Kinner Kailash parikrama, High passes, Rock climbing, Winter treks');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/business$/);
  await assertSameRecord('guides', 'gd1', 'years', 15, count('guides'));
});

await step('business cannot edit another business listing', async () => {
  await go('/business/edit/stay/s1');
  await see('Listing not found');
});

await step('admin moderation shows updated content', async () => {
  await loginAs('Admin', 'Admin');
  await go('/admin/moderate');
  await see('Winter Shawl Sale — 20% off');
  await see('Bonfire & Nati Night at Kalpa');
  await page.getByRole('button', { name: 'Listings' }).click();
  await see('Apple Orchard Homestay & Café');
  await see('Mahindra Bolero Neo');
  await see('Thepang Cap — Green Velvet Band');
  await see('Sangla Kanda Meadow & Lake Hike');
  await go('/admin/orders');
  await page.getByRole('button', { name: 'all', exact: true }).click();
  await see('Thepang Cap — Green Velvet Band');
});

await step('user view: shop, feed, stay, taxi, adventures, guide, events show edits', async () => {
  await loginAs('ankita');
  await go('/shop');
  await see('Thepang Cap — Green Velvet Band'); await see('₹990');
  await go('/feed');
  await see('Winter Shawl Sale — 20% off'); await see('Extended to 20% off');
  await go('/stays/s1');
  await see('Apple Orchard Homestay & Café'); await see('Orchard Room (balcony)'); await see('Garden Room');
  await notSee('Attic Loft');
  await shot('05-user-stay');
  await go('/taxi');
  const tashi = page.locator('.driver', { hasText: 'Tashi Negi' });
  await see('Mahindra Bolero Neo', tashi); await see('₹24/km', tashi);
  await go('/adventures');
  const act = page.locator('.activity', { hasText: 'Sangla Kanda Meadow & Lake Hike' });
  await see('₹1,600', act);
  await shot('06-user-activity');
  await page.getByRole('button', { name: /Guides/ }).click();
  await see('15 years');
  await see('Winter treks');
  await go('/events');
  await see('Saazo — Kinnauri New Year at Peo');
  await notSee('Bonfire & Nati Night at Kalpa');
});

await step('user history reflects edits to booked listings', async () => {
  await go('/history');
  await see('Sangla Kanda Meadow & Lake Hike');
  await see('Thepang Cap — Green Velvet Band');
  await see('Bonfire & Nati Night at Kalpa');
  const d = await db();
  const o = d.orders.find(x => x.type === 'activity' && x.refId === 'a2' && x.userId === 'u-ankita');
  const a2 = d.activities.find(x => x.id === 'a2');
  if (o.serviceDate !== a2.nextDate) throw new Error('booked activity date not synced');
  await shot('07-user-history', true);
});

await step('chat shows live title of shared event', async () => {
  await go('/inbox/u-pema');
  await see('Saazo — Kinnauri New Year at Peo');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

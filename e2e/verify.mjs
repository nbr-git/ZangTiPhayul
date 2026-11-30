import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots';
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
const see = async (text) => { await page.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 }); };
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const logout = async () => { await page.evaluate(async () => { await fetch('/api/auth/logout', { method: 'POST' }); localStorage.removeItem('zangti.view.v2'); }); };

await go('/');
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');

await step('public homepage without login', async () => {
  await go('/');
  await see('Beyond the last');
  await see('Plan your trip');
  await see('Kinner Kailash');
  await shot('01-public-home');
  await shot('01b-public-home-full', true);
});

for (const [path, text, n] of [
  ['/explore', 'Explore Kinnaur', '02-explore'], ['/stays', 'Apple Orchard Homestay', '03-stays'], ['/taxi', 'Tashi Negi', '04-taxi-public'],
  ['/adventures', 'Kinner Kailash Parikrama', '05-adventures'], ['/events', 'Saazo', '06-events'], ['/shop', 'Thepang Cap', '07-shop'], ['/feed', 'Community feed', '08-feed'],
]) {
  await step(`public ${path} browsable`, async () => { await go(path); await see(text); await shot(n); });
}

await step('public booking prompts login', async () => {
  await go('/events');
  await page.getByRole('button', { name: 'Sign up' }).first().click();
  await page.waitForURL(/\/login\?next=/);
});

await step('admin login opens configurations', async () => {
  await go('/login');
  await page.getByLabel('Username').fill('Admin');
  await page.getByLabel('Password').fill('Admin');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/admin$/);
  await see('Admin console');
  await see('Configurations');
  await shot('10-admin-console');
});

await step('admin sees all orders and sets priority', async () => {
  await go('/admin/orders');
  await see('All orders');
  await page.getByRole('button', { name: 'all', exact: true }).click();
  const count = await page.locator('.admin-order').count();
  if (count < 7) throw new Error('expected seeded orders, got ' + count);
  const first = page.locator('.admin-order').last();
  const title = await first.locator('strong').innerText();
  await first.getByRole('radio', { name: 'urgent' }).click();
  await page.locator('.admin-order', { hasText: title }).getByRole('radio', { name: 'urgent', checked: true }).waitFor();
  await shot('11-admin-orders');
});

await step('admin takes down merchant ad, event and user post', async () => {
  await go('/admin/moderate');
  const ad = page.locator('.mod-list li', { hasText: 'Lake is freezing' });
  await ad.getByRole('button', { name: 'Take down' }).click();
  await ad.getByRole('button', { name: 'Restore' }).waitFor();
  const ev = page.locator('.mod-list li', { hasText: 'Weavers Open Day' });
  await ev.getByRole('button', { name: 'Take down' }).click();
  await page.getByRole('button', { name: 'User posts' }).click();
  const post = page.locator('.mod-list li', { hasText: 'Chitkul at -6' });
  await post.getByRole('button', { name: 'Take down' }).click();
  await post.getByRole('button', { name: 'Restore' }).waitFor();
  await shot('12-admin-moderate');
  await go('/feed');
  if (await page.getByText('Chitkul at -6').count()) throw new Error('taken-down post still in feed');
  if (await page.getByText('Lake is freezing').count()) throw new Error('taken-down ad still in feed');
  await go('/events');
  if (await page.getByText('Weavers Open Day').count()) throw new Error('taken-down event still listed');
});

await step('admin switches to business and user views', async () => {
  await go('/admin');
  await page.getByRole('button', { name: 'Business view' }).click();
  await page.waitForURL(/\/business$/);
  await see('Admin preview');
  await shot('13-admin-as-business');
  await page.getByRole('button', { name: 'Switch view' }).click();
  await page.getByRole('button', { name: /User view/ }).click();
  await page.waitForURL(BASE + '/');
  await see('where to today');
  await shot('14-admin-as-user');
  await page.getByRole('button', { name: 'Switch view' }).click();
  await page.getByRole('button', { name: /Admin view/ }).click();
  await page.waitForURL(/\/admin$/);
});

await step('business signup lands on dashboard', async () => {
  await logout();
  await go('/signup?role=business');
  await page.getByLabel('Business or your name').fill('Sutlej View Homestay');
  await page.getByLabel('Username').fill('sutlej_view');
  await page.getByLabel('Email').fill('sutlej.view@gmail.com');
  await page.getByLabel('Phone').fill('+91 98160 12345');
  await page.getByLabel('Based in').selectOption('Kalpa');
  await page.getByLabel('Password').fill('Kinnaur#1');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.waitForURL(/\/business$/);
  await see('Nothing listed yet');
  await shot('20-business-empty');
});

await step('business posts a homestay listing and manages rooms', async () => {
  await page.getByRole('link', { name: /Post a listing/ }).click();
  await see('What would you like to post');
  await shot('21-business-post-menu');
  await page.getByRole('link', { name: /Hotel or homestay/ }).click();
  await page.getByLabel('Property name').fill('Sutlej View Homestay');
  await page.getByLabel('Village').selectOption('Kalpa');
  await page.getByLabel('Price / night (₹)').fill('2400');
  await page.getByLabel('Rooms').fill('3');
  await page.getByLabel('Description').fill('Stone-and-deodar house above Kalpa with the Sutlej gorge below.');
  await page.getByRole('button', { name: 'List property' }).click();
  await page.waitForURL(/\/business$/);
  await see('Sutlej View Homestay');
  await page.locator('.rooms.manage .room', { hasText: 'Room 1' }).click();
  await see('1 occupied');
  await shot('22-business-dashboard-rooms');
});

await step('business lists taxi and toggles availability', async () => {
  await go('/business/new/taxi');
  await page.getByLabel('Number plate').fill('HP-25-Z-1001');
  await page.getByRole('button', { name: 'List my taxi' }).click();
  await page.waitForURL(/\/business$/);
  const t = page.getByRole('switch', { name: 'Available for rides' });
  await t.click();
  await see('Off duty');
  await t.click();
  await see('On duty');
});

await step('business posts an ad, event and product', async () => {
  await go('/business/new/ad');
  await page.getByLabel('Headline').fill('Winter rates at Sutlej View');
  await page.getByLabel('Text').fill('20% off December nights, bonfire included.');
  await page.getByRole('button', { name: 'Publish ad' }).click();
  await page.waitForURL(/\/business$/);
  await go('/business/new/event');
  await page.getByLabel('Title').fill('Kalpa Sunrise Photo Walk');
  await page.getByRole('button', { name: 'Publish event' }).click();
  await page.waitForURL(/\/business$/);
  await go('/business/new/product');
  await page.getByLabel('Product name').fill('Kinnauri Rajmah (1 kg)');
  await page.getByLabel('Category').selectOption('Food');
  await page.getByRole('button', { name: 'List product' }).click();
  await page.waitForURL(/\/business$/);
  await see('Kinnauri Rajmah');
  await shot('23-business-dashboard-full', true);
});

await step('business switches to user view', async () => {
  await page.getByRole('button', { name: 'Switch view' }).click();
  await page.getByRole('button', { name: /User view/ }).click();
  await see('where to today');
  await see('Winter rates at Sutlej View');
});

await step('user signup sees home with categories and feed', async () => {
  await logout();
  await go('/signup');
  await page.getByLabel('Full name').fill('Kavya Rao');
  await page.getByLabel('Username').fill('kavya');
  await page.getByLabel('Email').fill('kavya.rao@gmail.com');
  await page.getByLabel('Phone').fill('+91 99000 11111');
  await page.getByLabel('Password').fill('Trek#2026');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.waitForURL(BASE + '/');
  await see('Kavya, where to today');
  for (const c of ['Hotels & Homestays', 'Taxis & Ride Share', 'Adventures & Guides', 'Events & Festivals', 'Kinnauri Goods']) await see(c);
  await see('Recent from Kinnaur');
  await shot('30-user-home');
});

await step('user likes, comments and posts', async () => {
  const post = page.locator('.post', { hasText: 'Sunrise on Kinner Kailash' });
  const like = post.locator('.post-actions button').first();
  const before = Number((await like.innerText()).trim());
  await like.click();
  await page.waitForFunction(([b]) => {
    const el = [...document.querySelectorAll('.post')].find(p => p.textContent.includes('Sunrise on Kinner Kailash'));
    return Number(el.querySelector('.post-actions button').textContent.trim()) === b + 1;
  }, [before]);
  await post.locator('.post-actions button').nth(1).click();
  await post.getByLabel('Comment', { exact: true }).fill('Heading there next week!');
  await post.getByLabel('Send comment').click();
  await post.getByText('Heading there next week!').waitFor();
  await page.getByLabel('New post').fill('First day in Kinnaur — Karcham dam roaring.');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await see('First day in Kinnaur');
});

await step('user adds friend and shares a post to them', async () => {
  await go('/inbox?tab=people');
  await page.locator('.friend-list li', { hasText: 'Ankita Sharma' }).getByRole('button', { name: 'Add' }).click();
  await go('/');
  await page.locator('.post', { hasText: 'Sunrise on Kinner Kailash' }).getByRole('button', { name: 'Share' }).click();
  await see('Share via phone apps');
  await page.locator('.sheet .friend-list li', { hasText: 'Ankita' }).getByRole('button', { name: 'Send' }).click();
  await page.locator('.sheet .friend-list li', { hasText: 'Ankita' }).getByRole('button', { name: 'Sent' }).waitFor();
  await shot('31-share-sheet');
  await page.keyboard.press('Escape');
});

await step('taxi toggle filters available drivers nearby', async () => {
  await go('/taxi');
  const toggle = page.getByRole('switch', { name: 'Show only available taxis nearby' });
  if ((await toggle.getAttribute('aria-checked')) !== 'true') throw new Error('toggle should start on');
  const on = await page.locator('.driver').count();
  if (await page.locator('.driver', { hasText: 'Off duty' }).count()) throw new Error('off-duty driver visible with toggle on');
  await shot('40-taxi-toggle-on');
  await toggle.click();
  const off = await page.locator('.driver').count();
  if (off <= on) throw new Error(`toggle off should show more drivers (${on} → ${off})`);
  await see('Off duty');
  await shot('41-taxi-toggle-off');
  await toggle.click();
});

await step('taxi contact, call request, message and booking', async () => {
  const tashi = page.locator('.driver', { hasText: 'Tashi Negi' });
  await tashi.getByRole('button', { name: 'Contact' }).click();
  await see('+91 94180 41122');
  await shot('42-taxi-contact');
  await page.getByRole('button', { name: 'Request a call back' }).click();
  await see('Call request sent');
  await tashi.getByRole('button', { name: 'Book' }).click();
  await page.getByRole('button', { name: 'Request this taxi' }).click();
  await see('Taxi requested');
  await tashi.getByRole('button', { name: 'Message' }).click();
  await page.waitForURL(/\/inbox\//);
  await see('Call-back request');
  await page.getByLabel('Message', { exact: true }).fill('Can you pick me up at Peo bus stand at 7?');
  await page.getByRole('button', { name: 'Send' }).click();
  await see('Peo bus stand at 7');
  await shot('43-chat');
});

await step('ride share: reserve a seat', async () => {
  await go('/taxi');
  await page.getByRole('button', { name: /Ride share/ }).click();
  const ride = page.locator('.ride', { hasText: 'Pooh' });
  await ride.getByRole('button', { name: 'Reserve a seat' }).click();
  await ride.getByRole('button', { name: "You're riding" }).waitFor();
  await shot('44-rideshare');
});

await step('book a homestay room', async () => {
  await go('/stays');
  await page.getByRole('link', { name: /Nako Lake Mud House/ }).click();
  await see('Choose a room');
  await page.getByRole('button', { name: /Lake Room/ }).click();
  await page.getByRole('button', { name: 'More nights' }).click();
  await shot('50-stay-detail');
  await page.getByRole('button', { name: 'Book room' }).click();
  await see('Booking placed');
  await see('3 nights');
  await shot('51-stay-booked');
  await page.getByRole('link', { name: 'Pay at the property' }).click();
  await page.waitForURL(/\/history/);
});

await step('book an adventure and sign up for an event', async () => {
  await go('/adventures');
  await page.locator('.activity', { hasText: 'Rakchham Bouldering' }).getByRole('button', { name: 'Book' }).click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await see('Booked!');
  await go('/events');
  await page.locator('.event-card', { hasText: 'Losar' }).getByRole('button', { name: 'Sign up' }).click();
  await page.locator('.event-card', { hasText: 'Losar' }).getByRole('button', { name: 'Going' }).waitFor();
});

await step('order Kinnauri goods', async () => {
  await go('/shop');
  await page.getByRole('button', { name: 'Add Thepang Cap (green velvet)' }).click();
  await page.getByRole('button', { name: 'Add Chilgoza Pine Nuts (500 g)' }).click();
  await shot('60-shop-cart');
  await page.getByRole('button', { name: /Checkout/ }).click();
  await page.getByPlaceholder(/Address/).fill('MG Road, Bengaluru');
  await page.getByRole('button', { name: 'Place order' }).click();
  await see('2 orders placed');
});

await step('history shows upcoming bookings and events', async () => {
  await go('/history');
  for (const t of ['Nako Lake Mud House', 'Rakchham Bouldering Day', 'Losar in Upper Kinnaur', 'Thepang Cap', 'Shared ride · Pooh → Nako', 'Taxi · ']) await see(t);
  await shot('70-history', true);
});

await step('settings: edit username, email, phone, password, picture', async () => {
  await go('/settings');
  await page.getByLabel('Username').fill('kavya_treks');
  await page.getByLabel('Email').fill('kavya.treks@outlook.com');
  await page.getByLabel('Phone').fill('+91 99000 22222');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await see('Profile saved');
  await page.getByLabel('Current password').fill('Trek#2026');
  await page.getByLabel('New password').fill('Chitkul#99');
  await page.getByRole('button', { name: 'Change password' }).click();
  await see('Password changed');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  await page.locator('.avatar-edit input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await see('Profile picture updated');
  await shot('80-settings');
  await logout();
  await go('/login');
  await page.getByLabel('Username').fill('kavya_treks');
  await page.getByLabel('Password').fill('Chitkul#99');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(BASE + '/');
  await see('Kavya, where to today');
});

await step('admin sees the new user orders', async () => {
  await logout();
  await go('/login');
  await page.getByLabel('Username').fill('Admin');
  await page.getByLabel('Password').fill('Admin');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/admin$/);
  await go('/admin/orders');
  await see('Nako Lake Mud House');
  await see('Thepang Cap');
});

await step('business sees incoming booking', async () => {
  await logout();
  await go('/login');
  await page.getByLabel('Username').fill('nako_mudhouse');
  await page.getByLabel('Password').fill('demo123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/business$/);
  await go('/business/orders');
  await see('Kavya Rao');
  await page.getByRole('button', { name: 'Confirm' }).first().click();
  await see('Confirmed');
  await shot('24-business-orders');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

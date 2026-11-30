import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/auth';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
const consoleText = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { consoleText.push(m.text()); if (m.type() === 'error') errors.push('console: ' + m.text()); });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const expect = (c, m) => { if (!c) throw new Error(m); };
const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('zangti.db.v1')));
const storage = () => page.evaluate(() => Object.values(localStorage).join('\n'));
const session = () => page.evaluate(() => localStorage.getItem('zangti.session.v1'));
const HASH = /^pbkdf2-sha512\$\d+\$[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}$/;
const RAW = ['Admin', 'demo123', 'snowline7', 'chitkul42'];

async function assertNoRawPasswords() {
  const d = await db();
  for (const u of d.users) {
    expect(!('password' in u), `user ${u.username} still has a password field`);
    expect(HASH.test(u.passwordHash), `user ${u.username} has no valid hash`);
  }
  const salts = d.users.map(u => u.passwordHash.split('$')[2]);
  expect(new Set(salts).size === salts.length, 'salts are not unique per account');
  const all = await storage();
  for (const raw of ['demo123', 'snowline7', 'chitkul42']) expect(!all.includes(raw), `raw password "${raw}" found in storage`);
  expect(!/"password"\s*:/.test(all), 'a "password" key is in storage');
}
async function login(u, p) {
  await page.evaluate(() => localStorage.removeItem('zangti.session.v1'));
  await go('/login');
  await page.getByLabel('Username').fill(u);
  await page.getByLabel('Password').fill(p);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

await go('/');
await page.evaluate(() => localStorage.clear());
await go('/');

await step('fresh seed: every account stores a salted PBKDF2 hash, no raw passwords', assertNoRawPasswords);

await step('login with Admin/Admin and a demo123 account', async () => {
  await login('Admin', 'Admin');
  await page.waitForURL(/\/admin$/);
  await login('negi_homestays', 'demo123');
  await page.waitForURL(/\/business$/);
});

await step('wrong password is rejected and creates no session', async () => {
  await login('ankita', 'demo124');
  await page.getByRole('alert').filter({ hasText: 'Username or password is incorrect.' }).waitFor();
  expect(!(await session()), 'session was created');
  expect(new URL(page.url()).pathname === '/login', 'left the login page');
  await shot('01-wrong-password');
  await login('nobody_here', 'demo123');
  await page.getByRole('alert').filter({ hasText: 'Username or password is incorrect.' }).waitFor();
});

await step('signup stores only a hash, then re-login works', async () => {
  await page.evaluate(() => localStorage.removeItem('zangti.session.v1'));
  await go('/signup');
  await page.getByLabel('Full name').fill('Tenzin Kalpa');
  await page.getByLabel('Username').fill('tenzin');
  await page.getByLabel('Email').fill('tenzin@example.com');
  await page.getByLabel('Phone').fill('+91 98160 22222');
  await page.getByLabel('Password').fill('snowline7');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.waitForURL(BASE + '/');
  await page.getByText('Tenzin, where to today').waitFor();
  await assertNoRawPasswords();
  await login('tenzin', 'snowline7');
  await page.waitForURL(BASE + '/');
  await shot('02-signup-relogin');
});

await step('password change: wrong current rejected, new works, old fails', async () => {
  await go('/settings');
  await page.getByLabel('Current password').fill('wrong-one');
  await page.getByLabel('New password').fill('chitkul42');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByRole('alert').filter({ hasText: 'Current password is wrong.' }).waitFor();
  const before = (await db()).users.find(u => u.username === 'tenzin').passwordHash;
  await page.getByLabel('Current password').fill('snowline7');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByText('Password changed').waitFor();
  await shot('03-password-changed');
  const after = (await db()).users.find(u => u.username === 'tenzin').passwordHash;
  expect(after !== before && HASH.test(after), 'hash did not change');
  await assertNoRawPasswords();
  await login('tenzin', 'snowline7');
  await page.getByRole('alert').filter({ hasText: 'Username or password is incorrect.' }).waitFor();
  await login('tenzin', 'chitkul42');
  await page.waitForURL(BASE + '/');
});

await step('older saved data with plain-text passwords is migrated and logins still work', async () => {
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('zangti.db.v1'));
    d.version = 2;
    for (const u of d.users) { delete u.passwordHash; u.password = u.username === 'Admin' ? 'Admin' : u.username === 'tenzin' ? 'chitkul42' : 'demo123'; }
    localStorage.setItem('zangti.db.v1', JSON.stringify(d));
    localStorage.removeItem('zangti.session.v1');
  });
  expect((await storage()).includes('"password":"demo123"'), 'legacy data not planted');
  await go('/login');
  await page.getByLabel('Username').fill('Admin');
  await page.getByLabel('Password').fill('Admin');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL(/\/admin$/);
  await assertNoRawPasswords();
  expect((await db()).version >= 3, 'version not bumped');
  for (const [u, p, url] of [['ankita', 'demo123', BASE + '/'], ['tashi_taxi', 'demo123', /\/business$/], ['tenzin', 'chitkul42', BASE + '/']]) {
    await login(u, p);
    await page.waitForURL(url);
  }
});

await step('raw passwords never appear in the console', async () => {
  for (const raw of RAW.slice(1)) expect(!consoleText.some(t => t.includes(raw)), `console logged "${raw}"`);
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

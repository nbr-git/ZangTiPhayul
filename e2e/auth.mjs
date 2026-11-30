// Accounts against the API server: hashed storage in SQLite, signup validation (form + server), forgot/reset password.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/auth';
const DB = process.env.ZANGTI_DB ?? 'data/zangti.db';
const API_LOG = process.env.API_LOG ?? '/tmp/api.log';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
const consoleText = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { consoleText.push(m.text()); if (m.type() === 'error' && !/status of 40[0349]/.test(m.text())) errors.push('console: ' + m.text()); });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const expect = (c, m) => { if (!c) throw new Error(m); };
const sql = q => { const d = new DatabaseSync(DB, { readOnly: true }); try { return d.prepare(q).all(); } finally { d.close(); } };
const users = () => sql("SELECT data FROM records WHERE coll = 'users'").map(r => JSON.parse(r.data));
const userCount = () => users().length;
const outboxCount = () => sql('SELECT count(*) AS n FROM outbox')[0].n;
const tokenCount = () => sql('SELECT count(*) AS n FROM reset_tokens')[0].n;
const HASH = /^pbkdf2-sha512\$\d+\$[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}$/;
const me = () => page.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.me?.username ?? null));
const logout = () => page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
const apiPost = (path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; }, [path, body]);

async function login(u, p) {
  await logout();
  await go('/login');
  await page.getByLabel('Username').fill(u);
  await page.getByLabel('Password').fill(p);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

function assertHashed(raws) {
  const us = users();
  for (const u of us) {
    expect(!('password' in u), `user ${u.username} has a password field`);
    expect(HASH.test(u.passwordHash), `user ${u.username} has no valid hash`);
  }
  const salts = us.map(u => u.passwordHash.split('$')[2]);
  expect(new Set(salts).size === salts.length, 'salts are not unique per account');
  const raw = readFileSync(DB).toString('latin1');
  for (const r of raws) expect(!raw.includes(r), `raw password "${r}" found in the database file`);
}

const VALID = { name: 'Lhamo Negi', username: 'lhamo_negi', email: 'lhamo.negi@gmail.com', phone: '98160 33333', password: 'Sangla#2026' };
async function fillSignup(v) {
  await page.getByLabel('Full name').fill(v.name);
  await page.getByLabel('Username').fill(v.username);
  await page.getByLabel('Email').fill(v.email);
  await page.getByLabel('Phone').fill(v.phone);
  await page.getByLabel('Password', { exact: true }).fill(v.password);
}

await go('/');
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); await fetch('/api/auth/logout', { method: 'POST' }); localStorage.clear(); });
await go('/');

await step('fresh seed: every account stores a salted PBKDF2 hash in SQLite, no raw passwords', () => assertHashed(['demo123']));

await step('seed logins still work (Admin, a business, a user)', async () => {
  await login('Admin', 'Admin'); await page.waitForURL(/\/admin$/);
  await login('negi_homestays', 'demo123'); await page.waitForURL(/\/business$/);
  await login('ankita', 'demo123'); await page.waitForURL(BASE + '/');
});

// ---------- signup validation, one invalid field at a time ----------
const INVALID = [
  ['name over 20 characters', { name: 'Lhamo Dolma Negi Kalpa' }, 'name', /at most 20 characters/],
  ['empty name', { name: '   ' }, 'name', /Enter your name/],
  ['phone too short', { phone: '98160' }, 'phone', /10-digit Indian mobile/],
  ['phone with letters', { phone: '98160abc12' }, 'phone', /10-digit Indian mobile/],
  ['Indian number not starting 6-9', { phone: '+91 51234 56789' }, 'phone', /10-digit Indian mobile/],
  ['email without @', { email: 'lhamo.gmail.com' }, 'email', /name@gmail\.com/],
  ['email with double dot', { email: 'lhamo..negi@gmail.com' }, 'email', /before @/],
  ['email without a real extension', { email: 'lhamo@gmail' }, 'email', /domain/],
  ['email on a reserved example domain', { email: 'lhamo@example.com' }, 'email', /not an example or test domain/],
  ['password with no special character', { password: 'Sangla2026' }, 'password', /special character/],
  ['password with no number', { password: 'Sangla#Kalpa' }, 'password', /a number/],
  ['password with no letter', { password: '2026#2026' }, 'password', /a letter/],
  ['password too short', { password: 'Ab#1' }, 'password', /at least 8 characters/],
  ['username with spaces', { username: 'lhamo negi' }, 'username', /letters, numbers, dots and underscores/],
  ['username too short', { username: 'lh' }, 'username', /at least 3 characters/],
  ['username already taken (different case)', { username: 'ANKITA' }, 'username', /taken/],
];

await step('signup form: password checklist and username availability update live', async () => {
  await logout(); await go('/signup');
  await page.getByLabel('Password', { exact: true }).fill('abc');
  expect(await page.locator('[data-testid=pw-rules] li.ok').count() === 2, 'expected letter + no-spaces met for "abc"');
  await page.getByLabel('Password', { exact: true }).fill('Sangla#2026');
  expect(await page.locator('[data-testid=pw-rules] li.ok').count() === 5, 'all five rules should be met');
  await page.getByLabel('Username').fill('lhamo_negi');
  await page.getByText('@lhamo_negi is available').waitFor();
  await page.getByLabel('Username').fill('tashi_taxi');
  await page.getByLabel('Email').click();
  await page.getByTestId('err-username').filter({ hasText: 'taken' }).waitFor();
  await shot('01-live-checks');
});

for (const [label, patch, field, msg] of INVALID) {
  await step(`signup rejects ${label}: clear error on the ${field} field, no account`, async () => {
    const before = userCount();
    await logout(); await go('/signup');
    await fillSignup({ ...VALID, ...patch });
    await page.getByRole('button', { name: 'Sign up' }).click();
    const err = page.getByTestId('err-' + field);
    await err.waitFor({ timeout: 4000 });
    const text = await err.textContent();
    expect(msg.test(text), `error text was "${text}"`);
    expect(await page.locator(`input[name=${field}]`).getAttribute('aria-invalid') === 'true', 'field not marked invalid');
    expect(await page.locator('[data-testid=err-' + field + ']').evaluate(el => getComputedStyle(el).color) !== 'rgb(0, 0, 0)', 'error not styled');
    expect(/\/signup/.test(page.url()), 'left the signup page');
    expect(userCount() === before, 'an account was created');
    expect((await me()) === null, 'a session was started');
    if (label.startsWith('name over') || label.startsWith('phone too') || label.startsWith('email on') || label.startsWith('password with no special') || label.startsWith('username already')) await shot('02-' + field + '-' + label.replace(/\W+/g, '-'));
  });
}

await step('signup rejects an email whose domain has no mail server (server DNS check)', async () => {
  const before = userCount();
  await logout(); await go('/signup');
  await fillSignup({ ...VALID, email: 'lhamo@zangti-no-such-domain-4821.com' });
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('err-email').filter({ hasText: 'No mail server exists' }).waitFor();
  await page.getByTestId('signup-error').waitFor();
  expect(userCount() === before && (await me()) === null, 'account or session created');
  await shot('03-email-no-mx');
});

await step('server enforces the same rules when the form is bypassed', async () => {
  const before = userCount();
  const cases = [
    [{ name: 'A'.repeat(21) }, 'name'], [{ phone: '12345' }, 'phone'], [{ email: 'x@test' }, 'email'],
    [{ password: 'password1' }, 'password'], [{ password: 'short' }, 'password'], [{ username: 'admin' }, 'username'], [{ username: 'bad name!' }, 'username'],
  ];
  for (const [patch, field] of cases) {
    const r = await apiPost('/api/auth/signup', { ...VALID, role: 'user', ...patch });
    expect(r.status === 400 || r.status === 409, `${JSON.stringify(patch)} got ${r.status}`);
    expect(r.body.fields?.[field], `${JSON.stringify(patch)} did not flag ${field}: ${JSON.stringify(r.body)}`);
  }
  expect(userCount() === before, 'server created an account for invalid data');
  // profile edits go through the same rules
  await login('ankita', 'demo123'); await page.waitForURL(BASE + '/');
  const id = users().find(u => u.username === 'ankita').id;
  const r = await apiPost('/api/ops', { changes: [{ coll: 'users', id, data: { ...users().find(u => u.id === id), passwordHash: undefined, name: 'X'.repeat(25) } }] });
  expect(r.status >= 400 && /Name can be at most 20/.test(r.body.error), 'server accepted a 25-character name in a profile edit: ' + JSON.stringify(r));
  expect(users().find(u => u.id === id).name !== 'X'.repeat(25), 'name was saved');
});

await step('valid unique signup succeeds: account saved hashed, phone normalised, signed in', async () => {
  const before = userCount();
  await logout(); await go('/signup');
  await fillSignup(VALID);
  await page.getByText('@lhamo_negi is available').waitFor();
  await shot('04-valid-filled');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.waitForURL(BASE + '/');
  await page.getByText('Lhamo, where to today', { exact: false }).waitFor();
  expect(userCount() === before + 1, 'no account added');
  const u = users().find(x => x.username === 'lhamo_negi');
  expect(u && u.email === VALID.email && u.name === VALID.name && u.phone === '+919816033333', 'saved fields wrong: ' + JSON.stringify(u && { ...u, passwordHash: '…' }));
  expect((await me()) === 'lhamo_negi', 'not signed in');
  assertHashed(['demo123', VALID.password]);
  await shot('05-valid-signed-in');
});

await step('the same username cannot be registered twice', async () => {
  await logout(); await go('/signup');
  await fillSignup({ ...VALID, username: 'Lhamo_Negi', email: 'other@gmail.com' });
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('err-username').filter({ hasText: 'taken' }).waitFor();
  const r = await apiPost('/api/auth/signup', { ...VALID, role: 'user', username: 'LHAMO_NEGI' });
  expect(r.status === 400 && r.body.fields?.username, 'server allowed a duplicate username: ' + r.status);
});

// ---------- forgot password ----------
await step('forgot password: unknown email shows a clear error and sends nothing', async () => {
  await logout(); await go('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.waitForURL(/\/forgot$/);
  const [mails, tokens] = [outboxCount(), tokenCount()];
  await page.getByLabel('Email').fill('nobody.here@gmail.com');
  await page.getByRole('button', { name: /reset link/ }).click();
  await page.getByTestId('forgot-error').filter({ hasText: 'No ZangTi Fayul account uses that email' }).waitFor();
  expect(await page.getByTestId('mail-standin').count() === 0, 'a stand-in mail was shown');
  expect(await page.getByLabel('Email').getAttribute('aria-invalid') === 'true', 'field not marked invalid');
  expect(outboxCount() === mails, 'a mail was written to the outbox');
  expect(tokenCount() === tokens, 'a reset token was issued');
  await shot('06-forgot-unknown');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByRole('button', { name: /reset link/ }).click();
  await page.getByTestId('forgot-error').filter({ hasText: 'name@gmail.com' }).waitFor();
  expect(outboxCount() === mails && tokenCount() === tokens, 'something was sent for a malformed email');
});

let link = '';
await step('forgot password: known email sends a time-limited link from the admin address (stand-in shows it)', async () => {
  const [mails, tokens] = [outboxCount(), tokenCount()];
  await page.getByLabel('Email').fill('LHAMO.NEGI@gmail.com');
  await page.getByRole('button', { name: /reset link/ }).click();
  const box = page.getByTestId('mail-standin');
  await box.waitFor();
  const text = await box.textContent();
  expect(/admin@zangti\.in/.test(text), 'not from the admin address: ' + text);
  expect(/lhamo\.negi@gmail\.com/.test(text), 'wrong recipient');
  expect(/stand-in|not configured|local/i.test(text), 'stand-in not labelled');
  link = await page.getByTestId('reset-link').getAttribute('href');
  expect(/\/reset\?token=/.test(link), 'no reset link');
  expect(outboxCount() === mails + 1 && tokenCount() === tokens + 1, 'expected exactly one mail and one token');
  expect(!readFileSync(DB).toString('latin1').includes(new URL(link, BASE).searchParams.get('token')), 'raw token stored in the database');
  await shot('07-forgot-known');
});

await step('reset link: weak password rejected, strong one saved hashed, old fails, new works, link is single-use', async () => {
  const before = users().find(u => u.username === 'lhamo_negi').passwordHash;
  await go(new URL(link, BASE).pathname + new URL(link, BASE).search);
  await page.getByText('@lhamo_negi').waitFor();
  await page.getByLabel('New password', { exact: true }).fill('weakpass1');
  await page.getByLabel('Repeat new password').fill('weakpass1');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await page.getByRole('alert').filter({ hasText: 'special character' }).waitFor();
  await page.getByLabel('New password', { exact: true }).fill('Chitkul#88');
  await page.getByLabel('Repeat new password').fill('Chitkul#88');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await page.waitForURL(/\/login$/);
  const after = users().find(u => u.username === 'lhamo_negi').passwordHash;
  expect(after !== before && HASH.test(after), 'hash not replaced with a PBKDF2 hash');
  await login('lhamo_negi', VALID.password);
  await page.getByRole('alert').filter({ hasText: 'Username or password is incorrect.' }).waitFor();
  await login('lhamo_negi', 'Chitkul#88');
  await page.waitForURL(BASE + '/');
  await go(new URL(link, BASE).pathname + new URL(link, BASE).search);
  await page.getByRole('alert').waitFor();
  expect(await page.getByLabel('New password', { exact: true }).count() === 0, 'used link still offers a form');
  assertHashed(['demo123', VALID.password, 'Chitkul#88']);
});

await step('raw passwords never appear in the browser console or the API log', async () => {
  const raws = ['demo123', VALID.password, 'Chitkul#88', 'weakpass1'];
  for (const raw of raws) expect(!consoleText.some(t => t.includes(raw)), `console logged "${raw}"`);
  if (existsSync(API_LOG)) { const log = readFileSync(API_LOG, 'utf8'); for (const raw of raws) expect(!log.includes(raw), `API log contains "${raw}"`); }
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

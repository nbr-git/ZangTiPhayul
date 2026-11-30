// Admin console: link/unlink Drive and upload/remove Valley Radio tracks; a separate user session streams the upload.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/music';
mkdirSync(OUT, { recursive: true });

// A short original tone sequence (pentatonic, generated here), so no third-party audio is involved.
function makeWav(path, seconds = 6) {
  const rate = 22050, n = rate * seconds, data = Buffer.alloc(n * 2);
  const notes = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33];
  for (let i = 0; i < n; i++) {
    const t = i / rate, f = notes[Math.floor(t * 2) % notes.length], env = Math.min(1, (t % 0.5) * 20) * Math.exp(-(t % 0.5) * 3);
    data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * f * t) * env * 12000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}
const WAV = '/tmp/kalpa-morning-test.wav';
makeWav(WAV);

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

async function session(name, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name} pageerror: ` + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 40[134]/.test(m.text())) errors.push(`${name} console: ` + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const admin = await session('admin', { width: 1280, height: 900 });
const user = await session('user', { width: 390, height: 844 });
let current = admin;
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
};

await go(admin, '/');
await admin.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); });
await login(admin, 'Admin', 'Admin');
await admin.waitForURL(/\/admin$/);
await admin.evaluate(() => fetch('/api/drive/unlink', { method: 'POST' }));
await go(admin, '/admin');

let card = null;
await step('Admin console no longer shows the Drive link button or the upload window', async () => {
  await admin.getByRole('heading', { name: 'Admin console' }).waitFor();
  await admin.locator('.config-card', { hasText: 'Valley Radio music' }).waitFor();
  expect(await admin.getByTestId('admin-radio-config').count() === 0, 'console still has the radio config section');
  expect(await admin.getByTestId('drive-card').count() === 0, 'console still shows the Drive card');
  expect(await admin.getByRole('button', { name: /Link (Google )?Drive|Unlink Drive/ }).count() === 0, 'console still has a Drive link button');
  expect(await admin.getByLabel('Audio file').count() === 0, 'console still has the upload window');
  expect(await admin.locator('.music-lib').count() === 0, 'console still has the music library');
  await admin.screenshot({ path: `${OUT}/01-console-without-controls.png`, fullPage: true });
});

await step('Admin navigation has Music beside Console, Orders and Explore; it opens the Music section with both controls', async () => {
  const side = admin.getByRole('navigation', { name: 'Main' });
  const labels = (await side.locator('a.side-item').allInnerTexts()).map(t => t.trim().split('\n')[0]);
  for (const l of ['Console', 'Orders', 'Music', 'Explore']) expect(labels.includes(l), `sidebar missing ${l}: ${labels}`);
  await side.getByRole('link', { name: 'Music' }).click();
  await admin.waitForURL(/\/admin\/music$/);
  card = admin.getByTestId('admin-music-page');
  await card.getByTestId('drive-card').waitFor();
  expect(await card.getByTestId('drive-card').getAttribute('data-linked') === 'false', 'drive should start unlinked');
  await card.getByText('Google OAuth is not configured').waitFor();
  expect(await card.getByRole('button', { name: 'Link a Drive first' }).isDisabled(), 'upload should wait for a linked Drive');
  await card.getByRole('button', { name: /Link Drive/ }).waitFor();
  await card.getByLabel('Audio file').waitFor();
  expect(await side.getByRole('link', { name: 'Music' }).getAttribute('aria-current') === 'page', 'Music not marked current');
  await admin.screenshot({ path: `${OUT}/01b-admin-music-1280.png` });
  // phone-size admin: Music sits in the bottom navigation and fits
  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.waitForTimeout(300);
  const bottom = admin.locator('nav.bottomnav');
  const items = await bottom.locator('a.nav-item').allInnerTexts();
  expect(items.map(t => t.trim()).includes('Music'), 'bottom nav missing Music: ' + items);
  const boxes = await bottom.locator('a.nav-item').evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => [r.left, r.right, r.width]));
  expect(boxes.every(([l, rr, w]) => l >= 0 && rr <= 391 && w >= 44), 'bottom nav items overflow or are too small: ' + JSON.stringify(boxes));
  await admin.screenshot({ path: `${OUT}/01c-admin-music-phone.png` });
  await admin.setViewportSize({ width: 1280, height: 900 });
});

await step('Link Drive from the Music section: stand-in consent, back to /admin/music, account shown', async () => {
  await card.getByRole('button', { name: /Link Drive/ }).click();
  await admin.waitForURL(/\/api\/drive\/standin\/consent/);
  await admin.getByText('Local stand-in, not Google.').waitFor();
  await admin.screenshot({ path: `${OUT}/02-standin-consent.png` });
  await admin.getByRole('button', { name: 'Allow' }).click();
  await admin.waitForURL(/\/admin\/music(\?|$)/);
  await admin.waitForLoadState('networkidle');
  await card.getByTestId('drive-status').filter({ hasText: 'admin@zangti.in' }).waitFor();
  await card.getByText('local stand-in, not Google').first().waitFor();
  expect(await card.getByTestId('drive-card').getAttribute('data-linked') === 'true', 'not linked');
  expect(!admin.url().includes('drive='), 'query param left in the URL');
  await card.screenshot({ path: `${OUT}/03-music-linked.png` });
});

await step('Upload a short original WAV from the Music section; it is listed', async () => {
  await card.getByLabel('Audio file').setInputFiles(WAV);
  await card.getByLabel('Title').fill('Kalpa Morning Test');
  await card.getByLabel('Artist').fill('ZangTi admin');
  await card.getByLabel(/I made this audio/).check();
  await card.getByRole('button', { name: 'Upload to local stand-in' }).click();
  await card.locator('.track-list li', { hasText: 'Kalpa Morning Test' }).waitFor();
  await go(admin, '/admin');
  await admin.locator('.config-card', { hasText: '1 uploaded track' }).waitFor();
  expect(await admin.getByLabel('Audio file').count() === 0 && await admin.getByTestId('drive-card').count() === 0, 'controls reappeared on the console');
  await go(admin, '/admin/music');
  await card.screenshot({ path: `${OUT}/04-music-uploaded.png` });
});

current = user;
await step('A user session (phone) streams the upload in Valley Radio, then Next moves on', async () => {
  await go(user, '/');
  await login(user, 'ankita', 'demo123');
  await user.waitForURL(BASE + '/');
  expect((await user.evaluate(() => fetch('/api/drive/status').then(r => r.status))) === 403, 'user can read admin drive status');
  expect((await user.evaluate(() => fetch('/api/music/tracks', { method: 'POST', body: 'x', headers: { 'content-type': 'audio/wav' } }).then(r => r.status))) === 403, 'user can upload');
  await go(user, '/music');
  await user.getByTestId('deck-title').filter({ hasText: 'Kalpa Morning Test' }).waitFor();
  await user.locator('.rotation li[data-kind=upload]', { hasText: 'Kalpa Morning Test' }).waitFor();
  await user.getByRole('button', { name: 'Play valley radio' }).first().click();
  await user.waitForFunction(() => { const r = window.__zangtiRadio(); return r.status === 'playing' && r.kind === 'upload' && r.audioTime > 1 && !r.audioPaused; }, null, { timeout: 10000 });
  const p = await user.evaluate(() => window.__zangtiRadio());
  expect(p.piece.startsWith('up-'), 'not playing the upload: ' + p.piece);
  await user.screenshot({ path: `${OUT}/05-user-playing-upload.png` });
  await user.getByRole('button', { name: 'Pause valley radio' }).first().click();
  await user.waitForFunction(() => window.__zangtiRadio().audioPaused && window.__zangtiRadio().status === 'paused');
  await user.getByRole('button', { name: 'Play valley radio' }).first().click();
  await user.waitForFunction(() => !window.__zangtiRadio().audioPaused);
  await user.getByRole('slider', { name: 'Volume' }).first().fill('40');
  expect((await user.evaluate(() => window.__zangtiRadio())).status === 'playing', 'volume change stopped playback');
  await user.getByRole('button', { name: /Next track/ }).first().click();
  await user.waitForFunction(() => { const r = window.__zangtiRadio(); return r.kind === 'synth' && r.status === 'playing' && r.audioPaused; });
  await user.waitForFunction(() => window.__zangtiRadio().notes > 0, null, { timeout: 8000 });
  await user.getByTestId('deck-title').filter({ hasText: 'Baspa Dawn' }).waitFor();
  await user.screenshot({ path: `${OUT}/06-user-next.png` });
});

current = admin;
await step('Remove the track from the Music section; the user rotation drops it live', async () => {
  await card.getByRole('button', { name: 'Remove Kalpa Morning Test' }).click();
  await card.getByText('No uploads yet').waitFor();
  await user.waitForFunction(() => window.__zangtiRadio().uploads === 0, null, { timeout: 8000 });
  expect(await user.locator('.rotation li[data-kind=upload]').count() === 0, 'upload still in user rotation');
});

await step('Unlink Drive from the Music section', async () => {
  await card.getByRole('button', { name: 'Unlink Drive' }).click();
  await card.getByTestId('drive-status').filter({ hasText: 'Not linked' }).waitFor();
  expect(await card.getByRole('button', { name: 'Link a Drive first' }).isDisabled(), 'upload enabled without a Drive');
  await card.screenshot({ path: `${OUT}/07-music-unlinked-again.png` });
});

await step('User and business views never show the Music section, and cannot open it', async () => {
  for (const [u, pw, home] of [['ankita', 'demo123', BASE + '/'], ['negi_homestays', 'demo123', /\/business$/]]) {
    for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
      await user.setViewportSize(vp);
      await login(user, u, pw);
      await user.waitForURL(home);
      const navs = await user.locator('nav.bottomnav a, nav.sidenav a, aside.sidenav a').allInnerTexts();
      expect(!navs.some(t => t.trim() === 'Music'), `${u} at ${vp.width}px sees Music in navigation: ${navs}`);
      expect(await user.locator('a[href="/admin/music"]').count() === 0, `${u} has a link to /admin/music`);
      await go(user, '/admin/music');
      expect(await user.getByTestId('admin-music-page').count() === 0 && await user.getByTestId('drive-card').count() === 0, `${u} opened the Music section`);
      if (u === 'ankita' && vp.width === 390) await user.screenshot({ path: `${OUT}/08-user-no-music-nav.png` });
    }
  }
  await user.setViewportSize({ width: 390, height: 844 });
  await login(user, 'ankita', 'demo123');
});

await step('Settings has no Drive or upload controls (only a pointer to Music); users see neither', async () => {
  await go(admin, '/settings');
  await admin.getByRole('link', { name: 'Music' }).filter({ hasText: 'Music' }).last().waitFor();
  expect(await admin.getByTestId('drive-card').count() === 0 && await admin.getByLabel('Audio file').count() === 0, 'settings still shows the controls');
  await go(user, '/settings');
  await user.locator('.form-card').first().waitFor();
  expect(await user.getByTestId('drive-card').count() === 0, 'user sees the Drive control');
  await go(user, '/admin');
  expect(await user.getByTestId('admin-radio-config').count() === 0, 'user reached the admin radio config');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

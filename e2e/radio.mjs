import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/radio';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
const requests = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('request', r => requests.push(r.url()));

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const expect = (c, m) => { if (!c) throw new Error(m); };
const probe = () => page.evaluate(() => window.__zangtiRadio());
const wait = ms => page.waitForTimeout(ms);
const overlap = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

await go('/');
await page.evaluate(() => localStorage.clear());
await go('/');

await step('public home (no login) shows the radio card; no player until started', async () => {
  expect(!(await page.evaluate(() => localStorage.getItem('zangti.session.v1'))), 'unexpected session');
  await page.locator('.radio-card').waitFor();
  expect(await page.locator('.mini-player').count() === 0, 'player shown before start');
  expect((await probe()).status === 'idle', 'radio not idle');
});

await step('top-bar radio button opens the player page with the original-music label', async () => {
  await page.getByRole('link', { name: 'Valley radio', exact: true }).click();
  await page.waitForURL(/\/music$/);
  await page.getByRole('note').filter({ hasText: 'Original sample music.' }).waitFor();
  await page.getByText('not a recording of any artist', { exact: false }).waitFor();
});

let marker;
await step('play starts the stream: audio clock advances and notes are scheduled', async () => {
  await page.locator('.radio-deck').getByRole('button', { name: 'Play valley radio' }).click();
  await wait(400);
  const a = await probe();
  await wait(2000);
  const b = await probe();
  expect(b.status === 'playing' && b.context === 'running', `not running: ${JSON.stringify(b)}`);
  expect(b.time - a.time > 1.5, `audio clock not advancing (${a.time} → ${b.time})`);
  expect(b.notes > a.notes && b.notes > 0, 'no notes scheduled');
  await page.locator('.mini-player [data-testid="now-playing"]').filter({ hasText: 'Baspa Dawn' }).waitFor();
  expect(await page.locator('.radio-deck').getByRole('button', { name: 'Pause valley radio' }).isVisible(), 'no pause control');
  marker = await page.evaluate(() => (window.__noReload = Math.random()));
  await shot('01-music-playing');
});

await step('keeps playing across page changes (Explore, Stays, a stay page)', async () => {
  for (const name of ['Explore', 'Stays']) {
    const before = await probe();
    await page.locator('.bottomnav').getByRole('link', { name }).click();
    await page.waitForLoadState('networkidle');
    await wait(1500);
    const after = await probe();
    expect(after.status === 'playing' && after.context === 'running', `stopped on ${name}`);
    expect(after.time - before.time > 1, `audio clock stalled on ${name}`);
    expect(after.notes > before.notes, `no new notes on ${name}`);
    expect(await page.locator('.mini-player.dock').isVisible(), `player missing on ${name}`);
  }
  await shot('02-stays-still-playing');
  await page.locator('.list-card').first().click();
  await page.waitForURL(/\/stays\/s/);
  await wait(600);
  expect((await probe()).status === 'playing', 'stopped on stay page');
  const [cta, player] = [await page.locator('.sticky-cta').boundingBox(), await page.locator('.mini-player.dock').boundingBox()];
  expect(!overlap(cta, player), 'player covers the booking bar');
  expect(await page.evaluate(() => window.__noReload) === marker, 'page reloaded');
  await shot('03-stay-page-player');
});

await step('pause from the docked player freezes the stream', async () => {
  await page.locator('.mini-player').getByRole('button', { name: 'Pause valley radio' }).click();
  await wait(300);
  const a = await probe();
  await wait(1200);
  const b = await probe();
  expect(b.status === 'paused' && b.context === 'suspended', `not paused: ${JSON.stringify(b)}`);
  expect(Math.abs(b.time - a.time) < 0.05 && b.notes === a.notes, 'audio still advancing while paused');
  await page.locator('.mini-player').getByText('Paused').waitFor();
  await shot('04-paused');
});

await step('resume continues the same stream; volume control works and is remembered', async () => {
  await page.locator('.mini-player').getByRole('button', { name: 'Play valley radio' }).click();
  await wait(1200);
  const p = await probe();
  expect(p.status === 'playing' && p.context === 'running', 'did not resume');
  await page.locator('.mini-player .mini-info').click();
  await page.waitForURL(/\/music$/);
  await page.getByLabel('Volume').fill('35');
  await page.locator('.radio-volume output').filter({ hasText: '35' }).waitFor();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('zangti.radio.v1'))).volume === 0.35, 'volume not saved');
});

await step('no audio files or third-party streams are requested', async () => {
  const bad = requests.filter(u => /\.(mp3|ogg|wav|m4a|aac|opus|flac|webm)(\?|$)/i.test(u) || /deluxsalon/i.test(u) || !u.startsWith(BASE) && !u.startsWith('data:'));
  expect(bad.length === 0, 'unexpected requests: ' + bad.slice(0, 3).join(', '));
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

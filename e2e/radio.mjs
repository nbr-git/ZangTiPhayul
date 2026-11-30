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
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');
await go('/');

await step('public home (no login) shows the radio card; no player until started', async () => {
  expect(!(await page.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.me))), 'unexpected session');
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

async function expectSkipTo(locator, title, id, where) {
  const before = await probe();
  await locator.getByRole('button', { name: /^Next track/ }).click();
  await page.locator('[data-testid="now-playing"], [data-testid="deck-title"]').filter({ hasText: title }).first().waitFor({ timeout: 1000 });
  const soon = await probe();
  expect(soon.piece === id, `${where}: expected ${id}, got ${soon.piece}`);
  expect(soon.skips === before.skips + 1, `${where}: skip not registered`);
  expect(soon.status === 'playing' && soon.context === 'running', `${where}: stream stopped on skip`);
  expect(soon.queuedAhead > 0.3, `${where}: nothing queued right after skip (${soon.queuedAhead}s)`);
  await wait(1500);
  const later = await probe();
  expect(later.time - soon.time > 1, `${where}: audio clock stalled after skip`);
  expect(later.notes > soon.notes, `${where}: no new notes after skip`);
  expect(later.piece === id, `${where}: piece changed again unexpectedly`);
}

await step('Next on the /music deck skips immediately and keeps playing', async () => {
  await page.waitForURL(/\/music$/);
  expect((await probe()).status === 'playing', 'radio not playing before skip');
  await page.locator('.deck-next').filter({ hasText: 'Up next: Kalpa Nati Steps' }).waitFor();
  await expectSkipTo(page.locator('.radio-deck'), 'Kalpa Nati Steps', 'kalpa-nati', 'deck');
  await page.locator('.rotation li.current').filter({ hasText: 'Kalpa Nati Steps' }).waitFor();
  await page.locator('.mini-player [data-testid="now-playing"]').filter({ hasText: 'Kalpa Nati Steps' }).waitFor();
  await shot('05-next-on-deck');
});

await step('/music is a large player at phone size, not a small card', async () => {
  const stage = await page.locator('.player-stage').boundingBox();
  const visual = await page.locator('.stage-visual').boundingBox();
  const play = await page.locator('.player-stage .radio-play').boundingBox();
  expect(stage.width >= 350 && stage.height >= 600, `player too small: ${Math.round(stage.width)}x${Math.round(stage.height)}`);
  expect(visual.width >= 350 && visual.height >= 250, 'player picture too small');
  expect(play.width >= 80, 'play button not prominent');
  const fs = await page.getByTestId('deck-title').evaluate(e => parseFloat(getComputedStyle(e).fontSize));
  expect(fs >= 28, 'title not prominent: ' + fs + 'px');
  for (const name of ['Pause valley radio', /^Next track/, 'Show video']) await page.locator('.player-stage').getByRole('button', { name }).waitFor();
  await page.locator('.player-stage').getByLabel('Volume').waitFor();
});

await step('Show video opens an original animation while the same stream keeps playing', async () => {
  const before = await probe();
  await page.getByRole('button', { name: 'Show video' }).click();
  const canvas = page.getByTestId('radio-video');
  await canvas.waitFor();
  expect(await page.getByRole('button', { name: 'Hide video' }).getAttribute('aria-pressed') === 'true', 'toggle not pressed');
  await wait(1500);
  const f1 = Number(await canvas.getAttribute('data-frames'));
  await wait(1000);
  const f2 = Number(await canvas.getAttribute('data-frames'));
  expect(f2 > f1 && f1 > 0, `animation not running (${f1} -> ${f2})`);
  const px = await canvas.evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return seen.size; });
  expect(px > 30, 'canvas looks blank: ' + px + ' colours');
  const after = await probe();
  expect(after.status === 'playing' && after.context === 'running', 'audio stopped when video opened');
  expect(after.piece === before.piece && after.skips === before.skips, 'stream changed when video opened');
  expect(after.time - before.time > 2 && after.notes > before.notes, 'audio clock stalled with video open');
  expect(await page.locator('video, iframe, source').count() === 0, 'embedded media element found');
  await shot('05b-video-open');
  await expectSkipTo(page.locator('.player-stage'), 'Kinner Kailash Dusk', 'kailash-dusk', 'deck with video');
  await canvas.waitFor();
  await page.getByRole('button', { name: 'Hide video' }).click();
  await page.getByRole('button', { name: 'Show video' }).waitFor();
  expect(await canvas.count() === 0, 'video still shown after hide');
  expect((await probe()).status === 'playing', 'audio stopped when video closed');
});

await step('Next on the phone dock wraps to the first piece, then again after a page change', async () => {
  await expectSkipTo(page.locator('.mini-player.dock'), 'Baspa Dawn', 'baspa-dawn', 'dock on /music');
  await page.locator('.bottomnav').getByRole('link', { name: 'Explore' }).click();
  await page.waitForURL(/\/explore$/);
  await wait(800);
  const p = await probe();
  expect(p.status === 'playing' && p.piece === 'baspa-dawn', 'stream changed on page change');
  await expectSkipTo(page.locator('.mini-player.dock'), 'Kalpa Nati Steps', 'kalpa-nati', 'dock on /explore');
  await page.locator('.bottomnav').getByRole('link', { name: 'Stays' }).click();
  await page.waitForURL(/\/stays$/);
  await wait(1200);
  const q = await probe();
  expect(q.status === 'playing' && q.context === 'running' && q.piece === 'kalpa-nati', 'stream stopped after page change');
  await page.locator('.mini-player [data-testid="now-playing"]').filter({ hasText: 'Kalpa Nati Steps' }).waitFor();
  expect(await page.evaluate(() => window.__noReload) === marker, 'page reloaded during client navigation');
  await shot('06-next-dock-after-nav');
});

await step('desktop sidebar mini player also has Next', async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('.mini-player.side').waitFor();
  await expectSkipTo(page.locator('.mini-player.side'), 'Kinner Kailash Dusk', 'kailash-dusk', 'sidebar');
  await page.setViewportSize({ width: 390, height: 844 });
});

await step('no audio files or third-party streams are requested', async () => {
  const bad = requests.filter(u => /\.(mp3|ogg|wav|m4a|aac|opus|flac|webm)(\?|$)/i.test(u) || /deluxsalon/i.test(u) || !u.startsWith(BASE) && !u.startsWith('data:'));
  expect(bad.length === 0, 'unexpected requests: ' + bad.slice(0, 3).join(', '));
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

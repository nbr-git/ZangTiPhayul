// Home tiles: at 1280px they fill the category column/grid with no empty slot; at 390px they keep the phone sizes.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/tiles';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const results = [];
const errors = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

async function run(label, opts) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  const step = async (name, fn) => {
    try { await fn(); results.push(['PASS', `[${label}] ${name}`]); }
    catch (e) { results.push(['FAIL', `[${label}] ${name}`, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${(label + '-' + name).replace(/\W+/g, '-')}.png` }); }
  };
  const go = async path => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
  const rects = sel => page.locator(sel).evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }));
  await go('/');
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await go('/');

  await step('public home tiles', async () => {
    const grid = (await rects('.landing .cat-grid'))[0];
    const t = await rects('.landing .cat-card');
    expect(t.length === 5, 'expected 5 tiles');
    const rows = [...new Set(t.map(x => Math.round(x.y)))].map(y => t.filter(x => Math.round(x.y) === y));
    if (label === '1280') {
      for (const row of rows) {
        expect(Math.abs(Math.min(...row.map(x => x.x)) - grid.x) < 2 && Math.abs(Math.max(...row.map(x => x.r)) - grid.x - grid.w) < 2, 'a tile row does not span the grid width');
      }
      expect(t.every(x => x.h >= 260), 'tiles not enlarged: ' + t.map(x => x.h));
    } else {
      expect(Math.abs(t[0].w - grid.w) < 2 && Math.abs(t[0].h - t[0].w / 2) < 2, 'phone: first tile is no longer full-width 2:1');
      expect(t.slice(1).every(x => Math.abs(x.h - x.w * 1.05) < 2 && Math.abs(x.w - (grid.w - 10) / 2) < 2), 'phone: small tiles changed: ' + JSON.stringify(t.slice(1)));
    }
    await page.locator('.landing .cat-grid').screenshot({ path: `${OUT}/public-${label}.png` });
  });

  await step('signed-in home tiles', async () => {
    await go('/login');
    await page.getByLabel('Username').fill('ankita');
    await page.getByLabel('Password').fill('demo123');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.waitForURL(BASE + '/');
    await page.locator('.cat-stack .cat-wide').first().waitFor();
    const stack = (await rects('.cat-stack'))[0];
    const t = await rects('.cat-stack .cat-wide');
    expect(t.length === 5, 'expected 5 tiles');
    if (label === '1280') {
      const rows = [...new Set(t.map(x => Math.round(x.y)))].map(y => t.filter(x => Math.round(x.y) === y));
      for (const row of rows) expect(Math.abs(Math.min(...row.map(x => x.x)) - stack.x) < 2 && Math.abs(Math.max(...row.map(x => x.r)) - stack.x - stack.w) < 2, 'a tile row leaves an empty slot');
      expect(rows.length === 3 && rows[2].length === 1, 'odd last tile should span the row');
      expect(t.every(x => x.h >= 190), 'tiles not enlarged: ' + t.map(x => x.h));
      const fs = await page.locator('.cat-stack .cat-wide-copy strong').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));
      expect(fs >= 22, 'tile title not enlarged: ' + fs);
    } else {
      expect(t.every(x => Math.abs(x.w - stack.w) < 2 && Math.abs(x.h - 104) < 1), 'phone tiles changed: ' + JSON.stringify(t));
      const fs = await page.locator('.cat-stack .cat-wide-copy strong').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));
      expect(Math.abs(fs - 19.2) < 0.6, 'phone tile title size changed: ' + fs);
    }
    await page.screenshot({ path: `${OUT}/user-home-${label}.png`, fullPage: label !== '1280' });
  });
  await ctx.close();
}

await run('1280', { viewport: { width: 1280, height: 900 } });
await run('390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

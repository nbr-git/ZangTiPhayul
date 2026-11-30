// Light snowfall: visible and moving on home and admin (phone + 1280px), never blocks taps, absent under reduced motion.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/snow';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };
const SIZES = [['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }], ['1280', { viewport: { width: 1280, height: 900 } }]];

for (const reduce of [false, true]) for (const [label, opts] of SIZES) {
  const tag = label + (reduce ? ' reduced' : '');
  const ctx = await browser.newContext({ ...opts, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${tag} pageerror: ${e.message}`));
  const step = async (name, fn) => {
    try { await fn(); results.push(['PASS', `[${tag}] ${name}`]); }
    catch (e) { results.push(['FAIL', `[${tag}] ${name}`, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${(tag + '-' + name).replace(/\W+/g, '-')}.png` }); }
  };
  const go = async path => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
  async function checkSnow(where) {
    const snow = page.getByTestId('snowfall');
    if (reduce) {
      await page.waitForTimeout(600);
      expect(await snow.count() === 0, 'snow canvas rendered under reduced motion');
      expect(await page.locator('canvas.snowfall').count() === 0, 'snow canvas present');
      return;
    }
    await snow.waitFor({ state: 'attached' });
    const s = await snow.evaluate(el => { const cs = getComputedStyle(el); return { pe: cs.pointerEvents, pos: cs.position, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, flakes: Number(el.dataset.flakes), frames: Number(el.dataset.frames) }; });
    expect(s.pe === 'none' && s.pos === 'fixed', 'snow layer can take taps or scrolls with the page: ' + JSON.stringify(s));
    expect(Math.abs(s.w - opts.viewport.width) < 2 && Math.abs(s.h - opts.viewport.height) < 2, 'snow does not cover the screen: ' + JSON.stringify(s));
    if (label === 'phone') expect(s.flakes >= 6 && s.flakes <= 12, 'phone should get a sparse fall: ' + s.flakes);
    else expect(s.flakes >= 18 && s.flakes <= 60, 'flake count not "very light": ' + s.flakes);
    await page.waitForTimeout(500);
    const frames2 = Number(await snow.getAttribute('data-frames'));
    expect(frames2 > s.frames + 5, 'snow is not falling (frames did not advance)');
    // flakes actually painted, and small
    const painted = await snow.evaluate(el => {
      const c = el; const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n / (c.width * c.height);
    });
    expect(painted > 0 && painted < 0.01, `painted coverage ${painted} (should be visible but under 1% of the screen)`);
    // taps go through the snow
    const btn = page.locator(where === 'home' ? '.hero-cta a, .hero-cta button' : '.config-card').first();
    const box = await btn.boundingBox();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit !== 'CANVAS', 'the snow canvas is on top of a control');
  }

  await go('/');
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await go('/');
  await step('home: light snow visible and falling, taps unaffected', async () => {
    await checkSnow('home');
    await page.screenshot({ path: `${OUT}/home-${tag.replace(' ', '-')}.png` });
  });
  await step('a tap on a hero button still navigates with snow on top', async () => {
    await page.locator('.hero-cta a').first().click();
    await page.waitForLoadState('networkidle');
    expect(page.url() !== BASE + '/', 'tap did not navigate');
  });
  await step('admin console: light snow visible and falling', async () => {
    await go('/login');
    await page.getByLabel('Username').fill('Admin');
    await page.getByLabel('Password').fill('Admin');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.waitForURL(/\/admin$/);
    await checkSnow('admin');
    await page.screenshot({ path: `${OUT}/admin-${tag.replace(' ', '-')}.png` });
  });
  await step('admin Music section: snow persists across route changes', async () => {
    await page.getByRole('link', { name: 'Music', exact: true }).first().click();
    await page.waitForURL(/\/admin\/music$/);
    if (!reduce) expect(await page.getByTestId('snowfall').count() === 1, 'snow missing (or duplicated) after navigation');
    else expect(await page.getByTestId('snowfall').count() === 0, 'snow under reduced motion');
  });
  await ctx.close();
}

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

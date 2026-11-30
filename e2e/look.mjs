// Lungta across screens, tap feedback at phone size, hover feedback at 1280px, reduced motion.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/look';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const results = [];
let page;
async function open(opts) {
  const ctx = await browser.newContext(opts);
  page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return ctx;
}
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); await page.waitForTimeout(200); };
const expect = (c, m) => { if (!c) throw new Error(m); };
const wait = ms => page.waitForTimeout(ms);
const login = async (u, p) => {
  await go('/login');
  await page.getByLabel('Username').fill(u); await page.getByLabel('Password').fill(p);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'));
};
const LUNGTA = ['rgb(47, 111, 181)', 'rgb(247, 243, 234)', 'rgb(200, 55, 45)', 'rgb(47, 138, 79)', 'rgb(233, 181, 60)'];

/** Visible flags on screen: their colours must cover all five, and none may take pointer events. */
async function lungtaOnScreen() {
  return page.evaluate(cols => {
    const flags = [...document.querySelectorAll('g[transform] > g > path:first-child, g[transform] > path:first-child')].filter(p => {
      const r = p.getBoundingClientRect();
      return r.width > 2 && r.bottom > 0 && r.top < innerHeight && cols.includes(getComputedStyle(p).fill);
    });
    const colours = new Set(flags.map(p => getComputedStyle(p).fill));
    const blocking = [...document.querySelectorAll('.lungta')].filter(l => getComputedStyle(l).pointerEvents !== 'none').length;
    return { flags: flags.length, colours: colours.size, strips: document.querySelectorAll('.lungta').length, blocking };
  }, LUNGTA);
}
const scaleOf = loc => loc.evaluate(e => { const t = getComputedStyle(e).transform; return t === 'none' ? 1 : new DOMMatrix(t).a; });
const shiftOf = loc => loc.evaluate(e => { const t = getComputedStyle(e).transform; const m = t === 'none' ? new DOMMatrix() : new DOMMatrix(t); return [m.e, m.f]; });

// ---------- phone ----------
let ctx = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await go('/'); await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');

for (const [path, name, as] of [['/', 'public home', null], ['/', 'signed-in home', 'ankita'], ['/explore', 'explore', 'ankita'], ['/weather', 'weather', 'ankita'], ['/weather/Atlantis', 'empty state', 'ankita']]) {
  await step(`phone: five-colour lungta visible on ${name} and never block taps`, async () => {
    if (as && !(await page.evaluate(() => fetch('/api/db').then(r => r.json()).then(j => j.me)))) await login(as, 'demo123');
    await go(path);
    const l = await lungtaOnScreen();
    expect(l.flags >= 15, `only ${l.flags} flags visible`);
    expect(l.colours === 5, `only ${l.colours} of 5 lungta colours`);
    expect(l.blocking === 0, `${l.blocking} lungta strips take pointer events`);
    await shot('lungta-' + name.replace(/\W+/g, '-'));
  });
}

await step('phone: header lungta band sits under the top bar without covering controls', async () => {
  await go('/explore');
  const band = await page.locator('.lungta-band').boundingBox();
  const bar = await page.locator('.topbar').boundingBox();
  expect(band && band.y >= bar.y + bar.height - 2, 'band overlaps the top bar');
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.lungta'), [band.x + band.width / 2, band.y + 8]);
  expect(!hit, 'lungta band intercepts taps');
  await page.locator('.cat-pill').first().click();
  await page.waitForURL(/\/stays$/);
});

await step('phone: pressing a button gives press-in feedback, and the tap still works', async () => {
  await go('/explore');
  const btn = page.locator('.chips .chip').nth(1);
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await wait(160);
  const pressed = await scaleOf(btn);
  await page.mouse.up(); await wait(260);
  const released = await scaleOf(btn);
  expect(pressed < 0.99 && pressed > 0.9, 'no press-in on button: scale ' + pressed);
  expect(Math.abs(released - 1) < 0.001, 'button did not spring back: ' + released);
  expect(await btn.evaluate(e => e.classList.contains('active') || e.getAttribute('aria-pressed') === 'true' || e.matches('.on, .selected, [aria-checked="true"]')), 'tap on chip did not register');
  const dur = await btn.evaluate(e => getComputedStyle(e).transitionDuration.split(',').map(parseFloat));
  expect(Math.max(...dur) >= 0.15 && Math.max(...dur) <= 0.25, 'transition not 150–250ms: ' + dur);
});

await step('phone: pressing a card gives press-in feedback, and the tap still opens it', async () => {
  await go('/');
  const card = page.locator('.cat-wide').first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down(); await wait(160);
  const pressed = await scaleOf(card);
  await shot('tap-card-pressed');
  await page.mouse.up();
  expect(pressed < 0.99 && pressed > 0.95, 'no press-in on card: scale ' + pressed);
  await page.waitForURL(/\/stays$/);
});

await step('phone: tapping does not leave a hover lift stuck on cards', async () => {
  await go('/');
  const card = page.locator('.cat-wide').nth(1);
  await card.tap();
  await page.goBack(); await wait(400);
  const [, y] = await shiftOf(page.locator('.cat-wide').nth(1));
  expect(Math.abs(y) < 0.5, 'card stuck lifted after tap: ' + y);
});
await ctx.close();

// ---------- desktop 1280 ----------
ctx = await open({ viewport: { width: 1280, height: 800 } });
await login('ankita', 'demo123');

await step('1280: hovering a card lifts it with a deeper shadow', async () => {
  await go('/');
  const card = page.locator('.cat-wide').first();
  const shadow0 = await card.evaluate(e => getComputedStyle(e).boxShadow);
  await card.hover(); await wait(300);
  const [, y] = await shiftOf(card);
  const shadow1 = await card.evaluate(e => getComputedStyle(e).boxShadow);
  expect(y <= -2.5, 'card not lifted on hover: ' + y);
  expect(shadow1 !== shadow0, 'shadow unchanged on hover');
  await shot('hover-card');
  await page.mouse.move(5, 795); await wait(300);
  expect(Math.abs((await shiftOf(card))[1]) < 0.5, 'card did not settle after hover');
});

await step('1280: hovering a list card (Explore place) lifts it', async () => {
  await go('/explore');
  const place = page.locator('.place').first();
  await place.scrollIntoViewIfNeeded();
  await place.hover(); await wait(300);
  expect((await shiftOf(place))[1] <= -2.5, 'place card not lifted');
});

await step('1280: hovering a sidebar nav item shifts colour and nudges it', async () => {
  await go('/');
  const item = page.locator('.sidenav .side-item:not(.active)').filter({ hasText: 'Explore' });
  const bg0 = await item.evaluate(e => getComputedStyle(e).backgroundColor);
  await item.hover(); await wait(300);
  const bg1 = await item.evaluate(e => getComputedStyle(e).backgroundColor);
  const [x] = await shiftOf(item);
  expect(bg1 !== bg0, 'no colour shift on nav hover');
  expect(x >= 3, 'nav item not nudged: ' + x);
  await shot('hover-nav');
  await item.click();
  await page.waitForURL(/\/explore$/);
});

await step('1280: lungta visible in the header band, home and weather', async () => {
  for (const path of ['/', '/weather']) {
    await go(path);
    const l = await lungtaOnScreen();
    expect(l.flags >= 15 && l.colours === 5, `${path}: ${l.flags} flags / ${l.colours} colours`);
  }
});
await ctx.close();

// ---------- reduced motion ----------
ctx = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
await login('ankita', 'demo123');
await step('reduced motion: no lift, no press-in, no flag sway', async () => {
  await go('/');
  const card = page.locator('.cat-wide').first();
  await card.hover(); await wait(300);
  expect((await shiftOf(card))[1] === 0, 'card still lifts with reduced motion');
  const box = await card.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 30); await page.mouse.down(); await wait(150);
  expect(await scaleOf(card) === 1, 'card still presses in with reduced motion');
  await page.mouse.move(5, 795); await page.mouse.up();
  const anim = await page.evaluate(() => [...document.querySelectorAll('.lungta-flag')].filter(f => getComputedStyle(f).animationName !== 'none').length);
  expect(anim === 0, anim + ' flags still animate');
});
await ctx.close();

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

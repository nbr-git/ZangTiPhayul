// Phone stays clutter-free (390px): home, Explore and admin Music are readable and tappable with light decoration.
// Desktop (1280px) keeps the richer layout: sidebar, title flags and roof marks, tile hover motion.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/mobile';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const results = [];
const errors = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

async function open(label, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/status of 40[0134]/.test(m.text())) errors.push(`${label} console: ${m.text()}`); });
  const step = async (name, fn) => {
    try { await fn(); results.push(['PASS', `[${label}] ${name}`]); }
    catch (e) { results.push(['FAIL', `[${label}] ${name}`, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${(label + '-' + name).replace(/\W+/g, '-')}.png` }); }
  };
  const go = async path => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); await page.waitForTimeout(300); };
  const login = async (u, p) => {
    await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
    await go('/login');
    await page.getByLabel('Username').fill(u);
    await page.getByLabel('Password').fill(p);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.waitForURL(x => !x.pathname.startsWith('/login'));
    await page.waitForLoadState('networkidle');
  };
  return { ctx, page, step, go, login };
}

// Readability + tappability audit of the visible screen.
const audit = page => page.evaluate(() => {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const lungtas = [...document.querySelectorAll('.lungta')].filter(vis).length;
  const roofMarks = [...document.querySelectorAll('.page-title')].filter(el => getComputedStyle(el, '::before').display !== 'none' && getComputedStyle(el, '::before').content !== 'none').length;
  const overflow = document.documentElement.scrollWidth - innerWidth;
  const small = [...document.querySelectorAll('main p, main small, main span, main strong, main label, main a, main button')].filter(vis)
    .filter(el => el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 2))
    .filter(el => parseFloat(getComputedStyle(el).fontSize) < 11.5).map(el => el.textContent.trim().slice(0, 30));
  const controls = [...document.querySelectorAll('main button, main a.btn, main [role=button], nav.bottomnav a, main input:not([type=hidden]):not([hidden]), main select, main summary, main .place-photo-btn')].filter(vis);
  const tooSmall = controls.filter(el => { const r = el.getBoundingClientRect(); return r.height < 32 && !el.closest('.post-actions') && !el.classList.contains('link-btn'); }).map(el => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30));
  const covered = controls.filter(el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (y > innerHeight - 70 && !el.closest('.bottomnav')) return false;
    const hit = document.elementFromPoint(x, y);
    return hit && !el.contains(hit) && !hit.contains(el) && !(el.htmlFor && hit.id === el.htmlFor);
  }).map(el => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30));
  const snow = document.querySelector('canvas.snowfall');
  return { lungtas, roofMarks, overflow, small, tooSmall, covered, flakes: snow ? Number(snow.dataset.flakes) : 0 };
});

// ---------------- phone ----------------
{
  const { ctx, page, step, go, login } = await open('390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await go('/');
  await page.evaluate(() => fetch('/api/reset', { method: 'POST' }));
  await login('ankita', 'demo123');

  const checkPhone = async (name, extra) => {
    const a = await audit(page);
    expect(a.overflow <= 0, `${name}: page scrolls sideways by ${a.overflow}px`);
    expect(a.lungtas === 1, `${name}: ${a.lungtas} flag strings visible (want only the band under the top bar)`);
    expect(a.roofMarks === 0, `${name}: roof marks still above titles`);
    expect(a.small.length === 0, `${name}: text under 11.5px: ${a.small.slice(0, 4).join(' | ')}`);
    expect(a.tooSmall.length === 0, `${name}: controls under 32px tall: ${a.tooSmall.slice(0, 4).join(' | ')}`);
    expect(a.covered.length === 0, `${name}: controls covered by something: ${a.covered.slice(0, 4).join(' | ')}`);
    expect(a.flakes <= 12, `${name}: ${a.flakes} snowflakes (phone should be sparse)`);
    if (extra) await extra(a);
    await page.screenshot({ path: `${OUT}/phone-${name.replace(/\W+/g, '-')}.png` });
  };

  await step('home is readable and tappable with light decoration', async () => {
    await go('/');
    await page.getByText('where to today', { exact: false }).waitFor();
    await checkPhone('home');
    const motion = await page.evaluate(() => ({ hero: [...document.querySelectorAll('.lungta-flag')].filter(f => getComputedStyle(f).animationName !== 'none').length }));
    expect(motion.hero === 0, `${motion.hero} flags still sway on phone`);
    await page.locator('.cat-wide').first().tap();
    await page.waitForURL(/\/stays$/);
    const route = await page.locator('.route-view').evaluate(el => getComputedStyle(el).animationName);
    expect(route === 'route-fade', 'phone page change should be a short fade: ' + route);
  });

  await step('Explore is readable and tappable; the place photo button is compact', async () => {
    await go('/explore');
    await checkPhone('explore');
    const kin = await page.locator('.explore > .kin-border').evaluate(el => getComputedStyle(el).display);
    expect(kin === 'none', 'stone divider still shown');
    const btn = await page.locator('.place-photo-btn').first().boundingBox();
    expect(btn.width <= 46 && btn.height >= 44, 'photo button not a compact 44px icon: ' + JSON.stringify(btn));
    await page.locator('.cat-pill', { hasText: 'Snow & Weather' }).tap();
    await page.waitForURL(/\/weather$/);
  });

  await step('admin Music is readable and tappable; both controls reachable', async () => {
    await login('Admin', 'Admin');
    await page.locator('nav.bottomnav').getByRole('link', { name: 'Music' }).tap();
    await page.waitForURL(/\/admin\/music$/);
    await page.getByTestId('drive-card').waitFor();
    await checkPhone('admin music');
    const note = page.locator('details.standin-note');
    expect(!(await note.evaluate(el => el.open)), 'setup note should start collapsed on phone');
    await note.locator('summary').tap();
    expect(await note.evaluate(el => el.open), 'setup note did not open on tap');
    await page.getByRole('button', { name: /Link Drive/ }).scrollIntoViewIfNeeded();
    const link = await page.getByRole('button', { name: /Link Drive/ }).boundingBox();
    expect(link.height >= 44, 'Link Drive button too small');
    await page.getByLabel('Audio file').scrollIntoViewIfNeeded();
    await page.getByLabel('Audio file').waitFor();
    await page.screenshot({ path: `${OUT}/phone-admin-music-upload.png` });
  });
  await ctx.close();
}

// ---------------- desktop ----------------
{
  const { ctx, page, step, go, login } = await open('1280', { viewport: { width: 1280, height: 900 } });
  await go('/');
  await login('ankita', 'demo123');
  await step('desktop keeps its richer layout and decoration', async () => {
    await go('/explore');
    expect(await page.locator('aside.sidenav').isVisible(), 'no sidebar');
    expect(await page.locator('nav.bottomnav').count() === 0, 'bottom nav on desktop');
    const a = await audit(page);
    expect(a.lungtas >= 2, 'title flags removed on desktop');
    expect(a.roofMarks >= 1, 'roof mark removed on desktop');
    expect(a.flakes >= 18, 'desktop snow thinned: ' + a.flakes);
    expect(a.overflow <= 0, 'desktop scrolls sideways');
    await page.screenshot({ path: `${OUT}/desktop-explore.png` });
    await go('/');
    const tiles = await page.locator('.cat-stack .cat-wide').evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
    expect(tiles.every(h => h >= 190), 'desktop tiles not enlarged');
    const card = page.locator('.cat-wide').first();
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + 20);
    await page.mouse.move(box.x + box.width * 0.8, box.y + 40, { steps: 4 });
    await page.waitForTimeout(250);
    expect(await card.evaluate(el => el.classList.contains('tilting')), 'desktop tile tilt removed');
    const flags = await page.evaluate(() => [...document.querySelectorAll('.lungta-flag')].filter(f => getComputedStyle(f).animationName !== 'none').length);
    expect(flags > 0, 'desktop flags stopped swaying');
    await page.screenshot({ path: `${OUT}/desktop-home.png` });
  });
  await step('desktop admin Music sits in the sidebar with both controls', async () => {
    await login('Admin', 'Admin');
    await page.locator('aside.sidenav').getByRole('link', { name: 'Music' }).click();
    await page.waitForURL(/\/admin\/music$/);
    await page.getByTestId('drive-card').waitFor();
    await page.getByLabel('Audio file').waitFor();
    await page.screenshot({ path: `${OUT}/desktop-admin-music.png` });
  });
  await ctx.close();
}

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

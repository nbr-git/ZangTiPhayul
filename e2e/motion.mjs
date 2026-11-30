// Motion at phone size and 1280px: page transitions, mountain/lungta drift, tile tilt + ripple, like/radio/booking feedback.
// The same checks under prefers-reduced-motion must find everything still.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/motion';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

const SIZES = [
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
  ['1280', { viewport: { width: 1280, height: 900 } }],
];

for (const reduce of [false, true]) {
  for (const [label, opts] of SIZES) {
    const tag = `${label}${reduce ? ' reduced' : ''}`;
    const ctx = await browser.newContext({ ...opts, reducedMotion: reduce ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${tag} pageerror: ` + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/status of 40[0134]/.test(m.text())) errors.push(`${tag} console: ` + m.text()); });
    const step = async (name, fn) => {
      try { await fn(); results.push(['PASS', `[${tag}] ${name}`]); }
      catch (e) { results.push(['FAIL', `[${tag}] ${name}`, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${(tag + '-' + name).replace(/\W+/g, '-')}.png` }); }
    };
    const go = async path => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
    const anim = sel => page.locator(sel).first().evaluate(el => getComputedStyle(el).animationName);
    await go('/');
    await page.evaluate(() => fetch('/api/reset', { method: 'POST' }));
    await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
    await go('/');

    await step('page transition on route change', async () => {
      await page.getByRole('link', { name: /Hotels & Homestays/ }).first().click();
      await page.waitForURL(/\/stays$/);
      const name = await (await page.waitForFunction(() => {
        const v = document.querySelectorAll('.route-view');
        const n = v.length === 1 ? getComputedStyle(v[0]).animationName : '';
        return n || false;
      })).jsonValue();
      if (reduce) expect(name === 'none', 'route animation runs under reduced motion: ' + name);
      else if (label === 'phone') expect(name === 'route-fade', 'phone should use the short fade: ' + name);
      else expect(name === 'route-in', 'no route animation: ' + name);
      await page.waitForTimeout(400);
      const op = await page.locator('.route-view').evaluate(el => getComputedStyle(el).opacity);
      expect(op === '1', 'page not fully visible after the transition: ' + op);
      expect((await page.locator('.route-view').evaluate(el => getComputedStyle(el).transform)) === 'none', 'transform left on the route view');
    });

    await step('mountains and lungta drift lightly (still when reduced)', async () => {
      await go('/');
      const hero = await anim('.hero-art');
      const flags = await anim('.lungta');
      if (label === 'phone') expect(hero === 'none' && flags === 'none', `phone keeps decorative motion off: ${hero} / ${flags}`);
      else if (reduce) expect(hero === 'none' && flags === 'none', `moving under reduced motion: ${hero} / ${flags}`);
      else {
        expect(hero === 'mountain-drift', 'hero not drifting: ' + hero);
        expect(flags === 'lungta-gust', 'lungta not gusting: ' + flags);
        const dur = await page.locator('.hero-art').first().evaluate(el => parseFloat(getComputedStyle(el).animationDuration));
        expect(dur >= 20, 'mountain drift too fast to be "light": ' + dur);
      }
    });

    await step('category tiles: tilt with the mouse, ripple on press, taps still land', async () => {
      await go('/');
      const tile = page.locator('.cat-card').first();
      await tile.scrollIntoViewIfNeeded();
      const box = await tile.boundingBox();
      if (label === '1280') {
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
        await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 4 });
        await page.waitForTimeout(250);
        const t = await tile.evaluate(el => ({ cls: el.classList.contains('tilting'), tf: getComputedStyle(el).transform }));
        if (reduce) expect(!t.cls && (t.tf === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t.tf)), 'tile tilts under reduced motion: ' + JSON.stringify(t));
        else expect(t.cls && t.tf.startsWith('matrix3d'), 'tile does not tilt: ' + JSON.stringify(t));
        if (!reduce) await page.screenshot({ path: `${OUT}/tile-tilt-1280.png`, clip: { x: box.x - 20, y: box.y - 20, width: box.width + 40, height: box.height + 40 } });
      }
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const ripples = await tile.locator('.ripple').count();
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.cat-card') !== null, [box.x + box.width / 2, box.y + box.height / 2]);
      await page.mouse.up();
      if (reduce || label === 'phone') expect(ripples === 0, 'ripple on phone or under reduced motion');
      else expect(ripples === 1, 'no ripple on press');
      expect(hit, 'the press point is not on the tile (something covers it)');
      await page.waitForURL(/\/(stays|taxi|adventures|events|shop)/);
    });

    await step('like gives a heart pop (none when reduced)', async () => {
      await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
      await go('/login');
      await page.getByLabel('Username').fill('ankita');
      await page.getByLabel('Password').fill('demo123');
      await page.getByRole('button', { name: 'Log in', exact: true }).click();
      await page.waitForURL(BASE + '/');
      const like = page.locator('.post-actions button[aria-pressed]').first();
      await like.scrollIntoViewIfNeeded();
      const before = await like.getAttribute('aria-pressed');
      await like.click();
      const cls = await like.evaluate(el => ({ pulse: el.hasAttribute('data-pulse'), svg: getComputedStyle(el.querySelector('svg')).animationName }));
      expect((await like.getAttribute('aria-pressed')) !== before, 'like did not toggle');
      if (reduce) expect(cls.svg === 'none', 'heart animates under reduced motion: ' + JSON.stringify(cls));
      else expect(cls.pulse && cls.svg === 'heart-pop', 'no heart pop: ' + JSON.stringify(cls));
      if (!reduce && label === 'phone') await like.screenshot({ path: `${OUT}/like-pop-phone.png` });
      await like.click();
    });

    await step('radio play/next give feedback and keep working', async () => {
      await go('/music');
      const play = await page.getByRole('button', { name: 'Play valley radio' }).first().elementHandle();
      await play.click();
      const ring = await play.evaluate(el => el.hasAttribute('data-pulse') ? getComputedStyle(el, '::after').animationName : 'none');
      await page.waitForFunction(() => window.__zangtiRadio().status === 'playing');
      const nextBtn = page.getByRole('button', { name: /Next track/ }).first();
      const before = (await page.evaluate(() => window.__zangtiRadio())).piece;
      await nextBtn.click();
      const slide = await page.locator('.radio-next').first().evaluate(el => getComputedStyle(el.querySelector('svg')).animationName);
      await page.waitForFunction(p => window.__zangtiRadio().piece !== p, before);
      if (reduce) expect(ring === 'none' && slide === 'none', `radio controls animate under reduced motion: ${ring} / ${slide}`);
      else expect(ring === 'ring-out' && slide === 'next-slide', `missing radio feedback: ${ring} / ${slide}`);
      await page.getByRole('button', { name: 'Pause valley radio' }).first().click();
    });

    await step('booking/payment success shows the prayer-flag burst (none when reduced)', async () => {
      await go('/history');
      const row = page.locator('.order', { has: page.locator('.pay-btn') }).first();
      await row.locator('.pay-btn').click();
      await page.waitForURL(/\/pay\//);
      await page.getByLabel('Card number').fill('4242 4242 4242 4242');
      await page.getByLabel('Expiry').fill('12/30');
      await page.getByLabel('CVC').fill('123');
      await page.getByLabel('Name on card').fill('Ankita Sharma');
      await page.getByRole('button', { name: /Pay ₹.*\(test\)/ }).click();
      await page.getByTestId('pay-done').waitFor();
      const bursts = await page.locator('.burst').count();
      if (reduce || label === 'phone') expect(bursts === 0, 'burst on phone or under reduced motion');
      else {
        expect(bursts === 1, 'no burst on payment success');
        expect((await page.locator('.burst').evaluate(el => getComputedStyle(el).pointerEvents)) === 'none', 'burst could block taps');
        await page.screenshot({ path: `${OUT}/burst-1280.png` });
        await page.waitForTimeout(1300);
        expect(await page.locator('.burst').count() === 0, 'burst not cleaned up');
      }
      await page.getByRole('button', { name: 'View my bookings' }).click();
      await page.waitForURL(/\/history$/);
    });

    await ctx.close();
  }
}

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

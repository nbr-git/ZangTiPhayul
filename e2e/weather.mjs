import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'e2e/shots/weather';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); await page.screenshot({ path: `${OUT}/FAIL-${name.replace(/\W+/g, '-')}.png` }); }
}
const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const see = async (text) => { await page.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 }); };
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState('networkidle'); };
const cm = s => (s.includes('No snow') ? 0 : parseFloat(s));

await go('/');
await page.evaluate(async () => { await fetch('/api/reset', { method: 'POST' }); localStorage.clear(); }); await page.reload(); await page.waitForLoadState('networkidle');
let featured = [];
let source = '';
let ranked = [];

await step('public home shows Snow watch without login', async () => {
  await go('/');
  await see('Snow watch');
  await shot('01-public-home-banner');
  await page.getByRole('link', { name: 'Open snow weather outlook' }).click();
  await page.waitForURL(/\/weather$/);
  await see('Snow outlook');
  await see('Most snow this week');
  await shot('02-weather');
});

await step('ranking: all villages listed by predicted snow, highest first', async () => {
  const rows = page.locator('.wx-row');
  const n = await rows.count();
  if (n < 15) throw new Error('expected all villages, got ' + n);
  for (let i = 0; i < n; i++) {
    const r = rows.nth(i);
    ranked.push({ name: await r.locator('strong').innerText(), cm: cm(await r.locator('.wx-amount b').innerText()), rank: +(await r.locator('.wx-rank').innerText()), outlook: await r.locator('.grow small').innerText() });
  }
  ranked.forEach((r, i) => {
    if (r.rank !== i + 1) throw new Error('rank numbers out of order');
    if (i && r.cm > ranked[i - 1].cm) throw new Error(`${r.name} (${r.cm}) ranked below ${ranked[i - 1].name} (${ranked[i - 1].cm})`);
    if (r.outlook.length < 20) throw new Error('missing outlook for ' + r.name);
  });
  source = await page.locator('.wx-source').first().getAttribute('data-source');
  if (!['open-meteo', 'model'].includes(source)) throw new Error('forecast source not labelled: ' + source);
  if (source === 'model' && ranked[0].cm <= 0) throw new Error('top village has no snow in the model');
  console.log('Source:', source);
  console.log('Ranking:', ranked.map(r => `${r.rank}. ${r.name} ${r.cm}cm`).join(', '));
});

await step('featured cards follow the ranking with amount, chance and outlook', async () => {
  const cards = page.locator('.snow-card');
  const n = await cards.count();
  if (n < 3) throw new Error('expected at least 3 featured villages, got ' + n);
  for (let i = 0; i < n; i++) {
    const c = cards.nth(i);
    featured.push({ name: await c.locator('h3').innerText(), cm: cm(await c.locator('.snow-stat b').innerText()) });
    if (!(await c.locator('.snow-stat').innerText()).includes('% chance')) throw new Error('missing chance on card');
    if ((await c.locator('p').innerText()).length < 20) throw new Error('missing outlook on card');
  }
  if (featured[0].name !== ranked[0].name) throw new Error(`lead card ${featured[0].name} is not #1 ${ranked[0].name}`);
  const listOrder = ranked.map(r => r.name);
  featured.forEach((f, i) => { if (i && listOrder.indexOf(f.name) < listOrder.indexOf(featured[i - 1].name)) throw new Error('featured order differs from ranking'); });
  console.log('Featured:', featured.map(f => `${f.name} ${f.cm}cm`).join(', '));
});

const SECTIONS = ['What to expect', 'Things to do', 'Viewpoints', 'Activities', 'Cafés', 'Events', 'Simple itinerary'];

await step('each featured village page has full guide and itinerary', async () => {
  for (const [i, f] of featured.entries()) {
    await go('/weather');
    await page.locator('.snow-card', { hasText: f.name }).click();
    await page.waitForURL(/\/weather\/.+/);
    await page.getByRole('heading', { name: f.name, level: 1 }).waitFor();
    for (const s of SECTIONS) await page.getByRole('heading', { name: s }).waitFor({ timeout: 3000 }).catch(() => { throw new Error(`${f.name}: missing "${s}"`); });
    for (const id of ['todo', 'views', 'acts', 'cafes', 'events']) {
      const items = await page.locator(`#${id} > ul > li`).count();
      const live = await page.locator(`#${id} .mini-row`).count();
      if (items + live === 0) throw new Error(`${f.name}: section ${id} is empty`);
    }
    const expectCount = await page.getByText('What to expect:').count();
    if (expectCount < 5) throw new Error(`${f.name}: only ${expectCount} "what to expect" notes`);
    if (await page.locator('.itinerary > li').count() < 1) throw new Error(`${f.name}: no itinerary days`);
    if (await page.locator('.itinerary li li').count() < 3) throw new Error(`${f.name}: itinerary too thin`);
    if (await page.locator('.day-strip .day').count() !== 7) throw new Error(`${f.name}: 7-day strip missing`);
    await see('#' + (ranked.findIndex(r => r.name === f.name) + 1) + ' for snow');
    if (i < 3) { await shot(`1${i}-village-${f.name}`); await shot(`1${i}-village-${f.name}-full`, true); }
  }
});

await step('section jump chips scroll to itinerary', async () => {
  await go('/weather/' + encodeURIComponent(featured[0].name));
  await page.getByRole('link', { name: 'Itinerary' }).click();
  await page.waitForFunction(() => { const r = document.getElementById('plan').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  await shot('20-jump-itinerary');
});

await step('village page links live bookable events/activities and stays', async () => {
  await go('/weather/Chitkul');
  await see('Chitkul Snow Trail Run');
  await see('Last Village Homestay');
  await page.locator('#events .mini-row', { hasText: 'Chitkul Snow Trail Run' }).click();
  await page.waitForURL(/\/events#/);
});

await step('logged-in user sees Weather on home and Explore', async () => {
  await go('/login');
  await page.getByLabel('Username').fill('ankita');
  await page.getByLabel('Password').fill('demo123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(BASE + '/');
  await see('Snow watch');
  await see(ranked[0].cm > 0 ? `${ranked[0].name} leads` : 'No snow forecast at village level');
  await shot('30-user-home-banner');
  await go('/explore');
  await page.getByRole('link', { name: /Snow & Weather/ }).click();
  await page.waitForURL(/\/weather$/);
  await see('Most snow this week');
  await page.locator('.wx-row', { hasText: featured[1].name }).click();
  await page.getByRole('heading', { name: featured[1].name, level: 1 }).waitFor();
});

await step('village without a guide is listed but not linked', async () => {
  await go('/weather');
  const tapri = page.locator('.wx-row', { hasText: 'Tapri' });
  if (await tapri.locator('a').count()) throw new Error('Tapri should not link to a guide');
  await go('/weather/Tapri');
  await see('No snow guide for this village yet');
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('\nErrors:', errors.length ? errors.join('\n') : 'none');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} passed`);

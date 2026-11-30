import { chromium } from 'playwright-core';
const [path, ...ys] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true })).newPage();
await p.goto('http://localhost:5173' + path); await p.waitForLoadState('networkidle');
for (const y of ys) { await p.evaluate(v => window.scrollTo(0, +v), y); await p.waitForTimeout(200); await p.screenshot({ path: `/tmp/scroll-${y}.png` }); }
await b.close();

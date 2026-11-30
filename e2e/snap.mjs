import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true })).newPage();
for (const [path, n] of process.argv.slice(2).map(a => a.split('='))) {
  await p.goto('http://localhost:5173' + path); await p.waitForLoadState('networkidle'); await p.waitForTimeout(300);
  await p.screenshot({ path: `/tmp/${n}.png` });
}
await b.close();

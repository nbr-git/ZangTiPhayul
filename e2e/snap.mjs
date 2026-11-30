// node e2e/snap.mjs [--as=user:pass] /path=name[@scrollY] ...
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true })).newPage();
const args = process.argv.slice(2);
const as = args.find(a => a.startsWith('--as='));
if (as) {
  const [u, pw] = as.slice(5).split(':');
  await p.goto('http://localhost:5173/login');
  await p.getByLabel('Username').fill(u); await p.getByLabel('Password').fill(pw);
  await p.getByRole('button', { name: 'Log in', exact: true }).click();
  await p.waitForTimeout(500);
}
for (const [path, spec] of args.filter(a => !a.startsWith('--')).map(a => a.split('='))) {
  const [n, y] = spec.split('@');
  await p.goto('http://localhost:5173' + path); await p.waitForLoadState('networkidle'); await p.waitForTimeout(300);
  if (y) { await p.evaluate(v => window.scrollTo(0, v), Number(y)); await p.waitForTimeout(250); }
  await p.screenshot({ path: `/tmp/${n}.png` });
}
await b.close();

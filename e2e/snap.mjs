// node e2e/snap.mjs [--as=user:pass] [--size=1280x800] [--full] /path=name[@scrollY] ...
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox'] });
const args = process.argv.slice(2);
const size = args.find(a => a.startsWith('--size='));
const full = args.includes('--full');
const [w, h] = size ? size.slice(7).split('x').map(Number) : [390, 844];
const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: size ? 1 : 2, isMobile: !size })).newPage();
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
  await p.screenshot({ path: `/tmp/${n}.png`, fullPage: full });
}
await b.close();

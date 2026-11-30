// Runs the API server (port 8787, auto-restart) and the Vite dev server (5173, proxies /api) together.
import { spawn } from 'node:child_process';

const procs = [
  spawn('npx', ['tsx', 'watch', 'server/index.ts'], { stdio: 'inherit', env: { ...process.env, ZANGTI_DEV_RESET: process.env.ZANGTI_DEV_RESET ?? '1' } }),
  spawn('npx', ['vite', '--host', '0.0.0.0'], { stdio: 'inherit' }),
];
const stop = () => { for (const p of procs) p.kill('SIGTERM'); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', code => { if (code) { console.error('a dev process exited with', code); stop(); } });

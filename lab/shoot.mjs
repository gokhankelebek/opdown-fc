import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 6100 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 5000));
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 420 } });
  p.on('pageerror', (e) => console.log('err', e.message));
  for (const arg of process.argv.slice(2)) {
    const [set, front] = arg.split(':');
    await p.goto(`http://localhost:${port}/lab/poselab.html?set=${set}${front ? '&front=1' : ''}`);
    await p.waitForFunction(() => window.done, null, { timeout: 20000 });
    await p.screenshot({ path: `/tmp/pose-${set}${front ? '-front' : ''}.png` });
  }
  await b.close();
} finally { try { process.kill(-vite.pid); } catch {} }

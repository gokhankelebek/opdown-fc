// The selection markers: where a high ball lands, and who your switch button would give you.
//   node tools/selmarks.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? '/tmp/selmarks';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 7000 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1');  });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await page.click('.mm-item[data-key="quick"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape').catch(() => {});
  // a high clearance from their half: the landing ring, and the next man's broken ring
  await page.evaluate(() => { const w = window.world; w.setPiece = null; w.throwIn = null; w.restart = null; w.resetT = 0; w.oppCarrier = null;
    const b = w.ball; b.x = 4; b.y = 20; b.z = 0.4; b.vx = -2; b.vy = -16; b.vz = 13; b.struck = false; w.lastTouch = 'them'; });
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => ({ drop: window.world.dropAt, next: window.world.nextMan?.num ?? null, me: window.world.player.num }));
  check(!!st.drop, `a high ball: where it lands is marked (${st.drop ? st.drop.x.toFixed(1) + ', ' + st.drop.y.toFixed(1) : '-'})`);
  check(st.next !== null && st.next !== st.me, `the next man is marked (#${st.next}, you're on #${st.me})`);
  await page.screenshot({ path: `${out}/highball.png` });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/highball-2.png` });
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await b.close();
} finally { process.kill(-vite.pid); }
process.exit(bad ? 1 : 0);


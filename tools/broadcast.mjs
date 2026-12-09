// Broadcast-style pictures of the game for comparing with real TV: open play, a corner, a free
// kick near goal and the kick-off, in the camera you choose (default: the broadcast camera).
//   node tools/broadcast.mjs [outdir] [camera]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? '/tmp/bc';
const cam = process.argv[3] ?? 'broadcast';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 6400 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('page error', e.message));
  await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', 'high'); });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await page.click('.mm-item[data-key="quick"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(1500);
  await page.evaluate((c) => { window.scene.camMode = c; }, cam);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  // kick-off picture: before anyone moves
  await page.screenshot({ path: `${out}/kickoff.png` });
  await page.keyboard.press('c'); // CPU vs CPU
  await page.waitForTimeout(9000);
  await page.screenshot({ path: `${out}/openplay.png` });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/openplay2.png` });
  const setp = async (name, r) => {
    await page.evaluate((r) => { const w = window.world; w.restart = r; w.resetT = 0.02; w.throwIn = null; w.setPiece = null; }, r);
    await page.waitForTimeout(400);
    // everyone straight to his spot, and the taker waits: a still picture of the shape
    await page.evaluate(() => { const sp = window.world.setPiece; if (!sp) return; sp.decideT = 999; for (const [p, s] of sp.spots) { p.x = s.x; p.y = s.y; p.vx = p.vy = 0; } const gy = sp.team === 'us' ? 52.5 : -52.5; for (const [d, m] of sp.marks) { const vx = -m.x, vy = gy - m.y, l = Math.hypot(vx, vy) || 1; d.x = m.x + vx / l * 1.1; d.y = m.y + vy / l * 1.1; } });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const HL = await page.evaluate(() => 52.5), HW = 34;
  await setp('corner', { kind: 'corner', team: 'them', x: HW - 0.5, y: -(HL - 0.5) });
  await setp('freekick', { kind: 'free', team: 'them', x: 3, y: -(HL - 25) });
  await setp('corner-us', { kind: 'corner', team: 'us', x: -(HW - 0.5), y: HL - 0.5 });
  await b.close();
} finally { try { process.kill(-vite.pid); } catch {} }
console.log('saved', out);

// The set-piece camera: behind the taker at your penalty and your free kick at goal, behind your goal
// at theirs, and back afterwards. In the side-on broadcast camera the stick still lines up (up raises
// the penalty target). Y turns it off.   node tools/spcam.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? '/tmp/spcam';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 6800 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.cam', 'broadcast'); });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await page.click('.mm-item[data-key="quick"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape').catch(() => {});
  const restart = (r) => page.evaluate((r) => { const w = window.world; w.restart = r; w.resetT = 0.02; w.throwIn = null; w.setPiece = null; w.oppCarrier = null; }, r);
  // the camera in the game's terms: where it stands (x, y on the pitch, height) and which way it faces
  const cam = () => page.evaluate(() => { const c = window.scene.camera; const d = c.getWorldDirection(new c.position.constructor()); return { x: c.position.x, y: -c.position.z, h: c.position.y, dx: d.x, dy: -d.z }; });
  check(await page.evaluate(() => window.scene.camMode) === 'broadcast', 'the broadcast camera is on (side-on)');
  const before = await cam();

  // 1. your penalty
  await restart({ kind: 'penalty', team: 'us', x: 0, y: 41.5 });
  await page.waitForTimeout(2500);
  let c = await cam();
  check(c.y < 41.5 && c.y > 20 && c.dy > 0.9 && c.h < 8, `your penalty: behind the taker, looking at the goal (at y ${c.y.toFixed(1)}, ${c.h.toFixed(1)} m up, facing ${c.dy.toFixed(2)} up the pitch)`);
  const z0 = await page.evaluate(() => window.world.penAim.z);
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(500); await page.keyboard.up('ArrowUp');
  const z1 = await page.evaluate(() => window.world.penAim.z);
  check(z1 > z0 + 0.3, `up on the stick raises the target, even with the broadcast camera chosen (${z0.toFixed(2)} → ${z1.toFixed(2)} m)`);
  await page.screenshot({ path: `${out}/penalty.png` });
  await page.keyboard.down('Space'); await page.waitForTimeout(500); await page.keyboard.up('Space');
  await page.waitForTimeout(700);
  c = await cam();
  check(c.dy > 0.5, 'struck: it stays behind for the flight');
  await page.screenshot({ path: `${out}/penalty-flight.png` });
  await page.evaluate(() => { const w = window.world; w.setPiece = null; w.restart = null; w.resetT = 0; w.ball.struck = false; });
  await page.waitForTimeout(3500);
  c = await cam();
  check(Math.abs(c.x - before.x) < 3 && Math.abs(c.dy) < 0.6, `then back to the broadcast camera (at x ${c.x.toFixed(0)})`);

  // 2. their penalty: behind your goal
  await restart({ kind: 'penalty', team: 'them', x: 0, y: -41.5 });
  await page.waitForTimeout(400);
  await page.evaluate(() => { if (window.world.setPiece) window.world.setPiece.decideT = 99; });
  await page.waitForTimeout(2200);
  c = await cam();
  check(c.y < -52.5 && c.dy > 0.8, `their penalty: behind your goal, looking out (at y ${c.y.toFixed(1)})`);
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(300);
  const dive = await page.evaluate(() => window.world.penDive);
  check(!!dive && dive.side === -1, 'left on the stick is a dive to the left of the picture');
  await page.keyboard.up('ArrowLeft');
  await page.screenshot({ path: `${out}/save.png` });

  // 3. your free kick at goal: behind the ball
  await restart({ kind: 'free', team: 'us', x: -9, y: 30 });
  await page.waitForTimeout(3500);
  c = await cam();
  const gx = 0 - -9, gy = 52.5 - 30, gl = Math.hypot(gx, gy);
  const along = (c.dx * gx + c.dy * gy) / gl;
  check(c.y < 30 && along > 0.9, `your free kick: behind the ball, facing the goal (${along.toFixed(2)} along the line)`);
  await page.screenshot({ path: `${out}/freekick.png` });

  // 4. Y turns it off
  await page.keyboard.press('y');
  await page.waitForTimeout(2500);
  c = await cam();
  check(Math.abs(c.x - before.x) < 3, 'Y: off, the free kick from the broadcast camera');
  check(await page.evaluate(() => localStorage.getItem('tfc.spCam')) === 'off', 'and remembered');
  await page.keyboard.press('y');
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await b.close();
} finally { process.kill(-vite.pid); }
process.exit(bad ? 1 : 0);

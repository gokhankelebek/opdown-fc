// Passing while running diagonally, from the keyboard, in the browser: each of the eight directions
// with the arrows and with WASD, then a tap of the kick key. Does the pass go the way you're running?
//   node tools/diagpass.mjs
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 7200 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await page.click('.mm-item[data-key="quick"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(2500);
  const dirs = [['N', ['Up'], 90], ['NE', ['Up', 'Right'], 45], ['E', ['Right'], 0], ['SE', ['Down', 'Right'], -45], ['S', ['Down'], -90], ['SW', ['Down', 'Left'], -135], ['W', ['Left'], 180], ['NW', ['Up', 'Left'], 135]];
  const wasd = { Up: 'w', Down: 's', Left: 'a', Right: 'd' };
  for (const keys of ['arrows', 'wasd']) {
    for (const [name, ks, deg] of dirs) {
      // him in midfield with the ball, his team in a ring round him, Rovers out of the way
      await page.evaluate(() => {
        const w = window.world; w.setPiece = null; w.restart = null; w.throwIn = null; w.resetT = 0; w.oppCarrier = null; w.passTarget = null;
        const p = w.player; p.x = 0; p.y = 0; p.vx = p.vy = 0;
        // (a man every 45°, 16 m out, turned the way the camera is: one in each direction you can run)
        const yaw = window.scene.stickYaw;
        const others = w.team.filter((t) => t !== p && t !== w.homeKeeper);
        others.forEach((t, i) => { const a = (i % 8) * Math.PI / 4 - yaw, r = i < 8 ? 16 : 30; t.x = Math.cos(a) * r; t.y = Math.sin(a) * r; t.vx = t.vy = 0; });
        w.opp.forEach((o, i) => { o.x = -30 + i * 6; o.y = 48; o.vx = o.vy = 0; });
        const bl = w.ball; bl.x = 0; bl.y = 0.4; bl.z = 0; bl.vx = bl.vy = bl.vz = 0; bl.struck = false; w.lastTouch = 'us';
      });
      const names = ks.map((k) => (keys === 'arrows' ? `Arrow${k}` : wasd[k]));
      for (const k of names) await page.keyboard.down(k);
      await page.waitForTimeout(700);
      const kick = keys === 'arrows' ? 'Space' : 'k';
      await page.keyboard.down(kick); await page.waitForTimeout(40); await page.keyboard.up(kick);
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => { const w = window.world, bl = w.ball; return { vx: bl.vx, vy: bl.vy, yaw: window.scene.stickYaw, kick: w.lastKick, fx: w.player.fx, fy: w.player.fy }; });
      for (const k of names) await page.keyboard.up(k);
      const sp = Math.hypot(r.vx, r.vy);
      // (the arrows turn with the camera: what was asked for, in the pitch's terms)
      const want = deg - (r.yaw * 180) / Math.PI;
      const got = (Math.atan2(r.vy, r.vx) * 180) / Math.PI;
      const off = Math.abs(((got - want + 540) % 360) - 180);
      check(sp > 5 && off < 40, `${keys} ${name.padEnd(2)}: the pass goes ${sp > 5 ? got.toFixed(0) + '°' : 'nowhere'} (wanted about ${want.toFixed(0)}°)`);
      await page.waitForTimeout(300);
    }
  }
  // the help screen's key check shows what the keyboard sends
  await page.keyboard.press('h');
  await page.keyboard.down('ArrowUp'); await page.keyboard.down('ArrowLeft'); await page.keyboard.down('Space');
  await page.waitForTimeout(200);
  const held = await page.textContent('.help .held');
  check(/↑/.test(held) && /←/.test(held) && /Space/.test(held), `the help screen shows the keys you're holding (${held})`);
  await page.keyboard.up('Space'); await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowUp');
  await b.close();
} finally { process.kill(-vite.pid); }
process.exit(bad ? 1 : 0);

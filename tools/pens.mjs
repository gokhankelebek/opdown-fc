// Pictures of the new set pieces in the browser: your penalty (the target and the power bar), their
// penalty (the dive hint), a free kick (the dotted line), and a shootout (the board).
//   node tools/pens.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? '/tmp/pens';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 6600 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('page error', e.message); });
  await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await page.click('.mm-item[data-key="quick"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape').catch(() => {});
  const restart = (r) => page.evaluate((r) => { const w = window.world; w.restart = r; w.resetT = 0.02; w.throwIn = null; w.setPiece = null; w.oppCarrier = null; }, r);

  // 1. your penalty: move the target up and right, hold for power
  await restart({ kind: 'penalty', team: 'us', x: 0, y: 41.5 });
  await page.waitForTimeout(800);
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight'); await page.keyboard.up('ArrowUp');
  const aim = await page.evaluate(() => ({ ...window.world.penAim }));
  check(aim.x > 1 && aim.z > 1.2, `the arrows move the target (${aim.x.toFixed(2)}, ${aim.z.toFixed(2)})`);
  await page.keyboard.down('Space');
  await page.waitForTimeout(650);
  await page.screenshot({ path: `${out}/penalty.png` });
  const label = await page.textContent('.power span');
  check(/PLACED|HARD/.test(label ?? ''), `the power bar says what it'll be (${label})`);
  check(await page.evaluate(() => document.querySelector('.power').classList.contains('pen')), 'the penalty bar has its red line');
  await page.keyboard.up('Space');
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => !window.world.setPiece || window.world.setPiece.kind !== 'penalty'), 'let go: it\'s taken');

  // 2. their penalty: the dive
  await restart({ kind: 'penalty', team: 'them', x: 0, y: -41.5 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { if (window.world.setPiece) window.world.setPiece.decideT = 99; });
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/save.png` });
  const hint = await page.textContent('.throwhint');
  check(/SAVE IT/.test(hint ?? '') && /DIVE (LEFT|RIGHT) LOW/.test(hint ?? ''), `the hint shows the dive you're holding (${(hint ?? '').slice(0, 90)}…)`);
  await page.keyboard.up('ArrowLeft');

  // 3. a free kick: the dotted line
  await restart({ kind: 'free', team: 'us', x: -7, y: 31 });
  await page.waitForTimeout(3500);
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(250);
  await page.keyboard.up('ArrowRight'); await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  const dots = await page.evaluate(() => window.world.fkLine?.length ?? 0);
  check(dots > 5, `the dotted line (${dots} dots)`);
  check(/FREE KICK · CURL IT/.test((await page.textContent('.throwhint')) ?? ''), 'the hint names the kick');
  await page.screenshot({ path: `${out}/freekick.png` });

  // 4. a cup draw at full time: the shootout and its board
  await page.evaluate(() => { const w = window.world; w.setPiece = null; w.restart = null; w.pensIfLevel = true; w.goals = 1; w.against = 1; w.half = 2; w.clock = w.halfLen * 2 + 400; });
  await page.waitForTimeout(6000);
  const ph = await page.evaluate(() => window.world.phase);
  check(ph === 'pens', `level at full time in the cup: penalties (${ph})`);
  await page.screenshot({ path: `${out}/shootout.png` });
  check(await page.evaluate(() => !!document.querySelector('.score .pens')), 'the scoreboard shows the kicks');
  check(errors.length === 0, `no page errors (${errors.length})`);
  await b.close();
} finally { process.kill(-vite.pid); }
process.exit(bad ? 1 : 0);

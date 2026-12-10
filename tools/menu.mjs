// The title screen, end to end in a browser: the game opens on it (no match running behind it);
// the keys move and change the settings; Quick match starts a match with them (opponent, length,
// weather, time of day) through the line-up; Esc in the match brings it back with Resume, the match
// paused behind it; Resume carries on. Screenshots of the menu and of the match.
//   node tools/menu.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const out = process.argv[2] ?? '/tmp/menu';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
let bad = 0;
const check = (ok, what) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
const port = 5700 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
try {
  const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { console.log('  page error:', e.message); bad++; });
  await page.addInitScript(() => {
    localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', 'low');
    localStorage.removeItem('tfc.settings');
    localStorage.setItem('tfc.results', JSON.stringify([{ r: 'w', score: '3–1' }, { r: 'd', score: '1–1' }, { r: 'l', score: '0–2' }]));
  });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 20000 });
  check(true, 'the game opens on the title screen');
  check(!(await page.isVisible('.teamsheet.on')), 'no line-up sheet or match before you choose');
  const t0 = await page.evaluate(() => window.world.t);
  await page.waitForTimeout(800);
  check((await page.evaluate(() => window.world.t)) === t0, 'nothing plays behind it');
  const rows = await page.$$eval('.mm-item span:first-child', (els) => els.map((e) => e.textContent));
  console.log('  rows:', rows.join(' · '));
  check(rows[0] === 'QUICK MATCH' && rows.includes('DIFFICULTY') && rows.includes('OPPONENT') && rows.includes('TACTICS') && rows.includes('MATCH LENGTH') && rows.includes('WEATHER') && rows.includes('TIME OF DAY'), 'quick match and the four settings are there (no Resume yet)');
  await page.screenshot({ path: `${out}/menu.png` });

  // keys: down to OPPONENT and change it twice, down to MATCH LENGTH +1, WEATHER +1, TIME +2
  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(60); } };
  await press('ArrowDown'); // (past CUP)
  await press('ArrowDown'); await press('ArrowRight'); // difficulty: Normal → Hard
  await press('ArrowDown'); await press('ArrowRight'); // opponent: Rovers → the next club
  await press('ArrowDown'); await press('ArrowRight', 3); // tactics: their usual → positional → press → mid-block
  await press('ArrowDown'); await press('ArrowRight');
  await press('ArrowDown'); await press('ArrowRight');
  await press('ArrowDown'); await press('ArrowRight', 2);
  const vals = await page.$$eval('.mm-item .mm-val em', (els) => els.map((e) => e.textContent));
  console.log('  values:', vals.join(' · '));
  await page.screenshot({ path: `${out}/menu-changed.png` });
  const want = await page.evaluate(() => JSON.parse(JSON.stringify(window.__mm?.settings ?? null)));
  // back up to QUICK MATCH, Enter
  await press('ArrowUp', 7); await press('Enter');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 15000 });
  check(true, 'Quick match goes to the line-up');
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({ level: window.world.difficulty, sys: window.world.oppSystem, half: window.world.halfLen, look: localStorage.getItem('tfc.look'), saved: localStorage.getItem('tfc.settings') }));
  console.log('  match:', JSON.stringify(st));
  const saved = JSON.parse(st.saved);
  check(st.sys === saved.opp && st.half === saved.halfLen && st.look === `${saved.time},${saved.weather}`, 'the match has the settings you chose (and they are remembered)');
  check(st.level === 'hard' && saved.level === 'hard', `the difficulty you chose is the match's (${st.level})`);
  const club = await page.evaluate(() => ({ id: window.world.oppClub, name: window.world.oppName, kit: window.world.oppKit.shirt }));
  check(saved.club && saved.club !== 'rovers' && club.id === saved.club, `the opponent you chose is the one you play (${club.name})`);
  check(saved.opp === 'midblock' && saved.halfLen === 240 && saved.weather === 'rain' && saved.time === 'night', `the keys changed what they should (${saved.opp}, ${saved.halfLen}, ${saved.weather}, ${saved.time})`);

  // play a little, then Esc: the menu with Resume, the match paused
  await page.keyboard.press('Space'); // skip the intro
  await page.waitForTimeout(400);
  await page.keyboard.press('Space'); // kick off
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.mainmenu.on', { timeout: 5000 });
  const r2 = await page.$$eval('.mm-item span:first-child', (els) => els.map((e) => e.textContent));
  await page.screenshot({ path: `${out}/menu-resume.png` });
  check(r2[0] === 'RESUME', 'Esc in the match: the title screen, with Resume on top');
  const c1 = await page.evaluate(() => window.world.clock);
  await page.waitForTimeout(1000);
  check((await page.evaluate(() => window.world.clock)) === c1, 'the match is paused behind it');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  check(!(await page.isVisible('.mainmenu.on')) && (await page.evaluate(() => window.world.clock)) > c1, 'Resume: back to the match, and it carries on');
  await page.screenshot({ path: `${out}/match.png` });

  // B: every camera from the other end; your stick turns with it (up the screen is now down the pitch)
  await page.keyboard.press('b');
  await page.waitForTimeout(1500);
  const yaw = await page.evaluate(() => window.scene.camYaw);
  check(Math.abs(Math.abs(yaw) - Math.PI) < 0.15, `B turns the camera round (${(yaw * 180 / Math.PI).toFixed(0)}°)`);
  check(await page.evaluate(() => document.querySelector('.flipchip').classList.contains('on')), 'the ⇅ chip shows it');
  await page.screenshot({ path: `${out}/flipped.png` });
  await page.waitForFunction(() => { const w = window.world; return !w.setPiece && !w.throwIn && w.phase === 'play' && w.resetT <= 0; }, null, { timeout: 30000, polling: 50 }).catch(() => {});
  await page.keyboard.down('w');
  await page.waitForTimeout(700);
  const vy = await page.evaluate(() => window.world.player.vy);
  await page.keyboard.up('w');
  check(vy < -2, `with it turned, up on the stick runs your man up the screen: towards your own goal (vy ${vy.toFixed(1)})`);
  check(await page.evaluate(() => localStorage.getItem('tfc.camFlip') === '1'), 'remembered');
  await page.keyboard.press('b');
  await page.waitForTimeout(1500);

  // smooth keyboard steering (on by default): hold W, tap D: your man runs a little right of straight
  await page.waitForFunction(() => { const w = window.world; return !w.setPiece && !w.throwIn && w.phase === 'play' && w.resetT <= 0; }, null, { timeout: 30000, polling: 50 }).catch(() => {});
  const runAngle = () => page.evaluate(() => { const p = window.world.player, c = window.scene.camYaw; const x = p.vx * Math.cos(-c) - p.vy * Math.sin(-c), y = p.vx * Math.sin(-c) + p.vy * Math.cos(-c); return Math.atan2(x, y) * 180 / Math.PI; });
  // (up to three goes: a tackle, a switch to another man or a stoppage in the middle spoils one)
  let a1 = 999;
  for (let go = 0; go < 3 && !(Math.abs(a1) > 5 && Math.abs(a1) < 35); go++) {
    await page.waitForFunction(() => { const w = window.world; return !w.setPiece && !w.throwIn && w.phase === 'play' && w.resetT <= 0; }, null, { timeout: 30000, polling: 50 }).catch(() => {});
    // (this is about steering, not who you're on: the game isn't to switch you to another man meanwhile)
    const who = await page.evaluate(() => { window.world.switchCool = 3; return window.world.player.num; });
    await page.keyboard.down('w');
    await page.waitForTimeout(500);
    await page.keyboard.down('d'); await page.waitForTimeout(70); await page.keyboard.up('d');
    await page.waitForTimeout(700);
    const same = await page.evaluate((n) => window.world.player.num === n && !window.world.setPiece && !window.world.throwIn, who);
    a1 = same ? await runAngle() : 999;
    await page.keyboard.up('w');
    await page.waitForTimeout(300);
  }
  check(Math.abs(a1) > 5 && Math.abs(a1) < 35, `smooth turns: a tap of D while running up turns him part of the way, and he keeps it (${a1.toFixed(0)}°)`);
  check(await page.evaluate(() => [...document.querySelectorAll('.mm-item span:first-child')].some((e) => e.textContent === 'KEYBOARD')), 'the title screen has the KEYBOARD row');
  await browser.close();
} finally { try { process.kill(-vite.pid); } catch {} }
process.exit(bad ? 1 : 0);

// Online play, end to end: two headless browsers. One hosts (gets a code), the other joins with the
// code and plays Rovers; checks that the guest's screen follows the host's match, that the guest's
// stick moves his man on the host, and takes a screenshot of each side. The public matchmaking
// server isn't reachable from a test machine, so this runs its own (npm i peer in PEER_DIR).
//   node tools/online.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const out = process.argv[2] ?? '/tmp/online';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const peerDir = process.env.PEER_DIR ?? '/tmp/peersrv';
const { PeerServer } = require(`${peerDir}/node_modules/peer`);

let bad = 0;
const check = (ok, what) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

const peerPort = 9300 + Math.floor(Math.random() * 300);
const srv = PeerServer({ port: peerPort, path: '/', host: '127.0.0.1' });
const port = 5200 + Math.floor(Math.random() * 300);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
const url = `http://localhost:${port}/?peer=127.0.0.1:${peerPort}`;
try {
  const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
    page.on('pageerror', (e) => console.log('  page error:', e.message, (e.stack ?? '').split('\n').slice(1, 4).join(' / ')));
    await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', 'low'); });
    await page.goto(url, { waitUntil: 'networkidle' });
    // (the title screen first: Quick match, then the line-up)
    await page.waitForSelector('.mainmenu.on', { timeout: 30000 }).then(() => page.click('.mm-item[data-key="quick"]')).catch(() => {});
    await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 }).then(() => page.click('.teamsheet.on .kickoff')).catch(() => {});
    await page.waitForTimeout(1000);
    await page.keyboard.press('Escape');
    return page;
  };
  const host = await open();
  await host.click('.playchip');
  await host.click('button[data-m="host"]');
  await host.waitForFunction(() => /code/i.test(document.querySelector('.pm-status')?.textContent ?? '') && /[A-Z0-9]{4}/.test(document.querySelector('.playchip')?.textContent ?? ''), null, { timeout: 20000 });
  const code = (await host.textContent('.playchip')).replace(/[^A-Z0-9]/g, '').slice(-4);
  check(code.length === 4, `the host got a code (${code})`);
  await host.click('.pm-close');

  const guest = await open();
  await guest.click('.playchip');
  await guest.fill('.pm-join input', code);
  await guest.click('button[data-m="guest"]');
  await guest.waitForFunction(() => document.querySelector('.playchip')?.textContent?.includes('Rovers'), null, { timeout: 20000 });
  check(true, 'the guest joined');
  await host.waitForFunction(() => document.querySelector('.playchip')?.textContent?.includes('Online'), null, { timeout: 10000 });
  check(true, 'the host saw him arrive');
  // kick off (the host's button), then let it run
  await host.keyboard.press('Space');
  await host.waitForTimeout(4000);

  // the guest's copy follows the host's match
  const snap = (p) => p.evaluate(() => ({ t: window.world.t, bx: window.world.ball.x, by: window.world.ball.y, clock: window.world.clock, p2: !!window.world.p2, man: window.world.p2Man ? window.world.p2Man.num : null }));
  if (process.env.DEBUG) console.log(await guest.evaluate(() => { const p = window.world.player; return JSON.stringify({ k: Object.keys(p).join(' '), keys: Object.keys(p).length, ph: typeof p.ph, prof: !!p.profile, attrs: !!p.profile?.attrs, inTeam: window.world.team.includes(p), team: window.world.team.map((t) => typeof t.ph) }); }));
  const [h1, g1] = [await snap(host), await snap(guest)];
  console.log('  host', JSON.stringify(h1), '\n  guest', JSON.stringify(g1));
  check(Math.abs(h1.t - g1.t) < 1.5, 'the guest\'s match time is the host\'s (within a second and a half)');
  check(h1.p2 && h1.man !== null, 'on the host, player 2 is on a Rovers man');

  // the guest holds right on his stick: his man runs right on the host
  // (in open play: the computer plays TFC on the host so the game flows)
  await host.keyboard.press('c');
  const openPlay = () => host.waitForFunction(() => { const w = window.world; return !w.setPiece && !w.throwIn && w.resetT <= 0 && w.phase === 'play' && !w.oppCarrier; }, null, { timeout: 30000, polling: 50 });
  let moved = 0, tries = 0;
  for (; tries < 4 && moved < 3; tries++) {
    await openPlay();
    await guest.keyboard.down('ArrowRight');
    await guest.waitForTimeout(700);
    // while the stick is held: his man (whoever it is now) is running right
    const vs = [];
    for (let i = 0; i < 6; i++) { vs.push(await host.evaluate(() => { const w = window.world, m = w.p2Man; return m && !w.setPiece && !w.throwIn && w.resetT <= 0 && !w.oppCarrier ? m.vx : null; })); await host.waitForTimeout(100); }
    await guest.keyboard.up('ArrowRight');
    const ok = vs.filter((v) => v !== null);
    moved = ok.length >= 4 ? ok.sort((a, b) => a - b)[Math.floor(ok.length / 2)] : 0;
    console.log('  p2 man vx while holding right:', vs.map((v) => (v === null ? '-' : v.toFixed(1))).join(' '));
  }
  check(moved > 3, "the guest's stick moves his man on the host's computer (his man switches as the ball moves: the middle reading)");

  await host.screenshot({ path: `${out}/host.png` });
  await guest.screenshot({ path: `${out}/guest.png` });

  // the guest leaves: the host goes on, Rovers back to the computer
  await guest.close();
  await host.waitForTimeout(6000);
  const left = await host.evaluate(() => ({ chip: document.querySelector('.playchip')?.textContent, p2: !!window.world.p2 }));
  check(!left.p2, `after the guest left, the computer plays Rovers again (chip: ${left.chip})`);
  await browser.close();
} finally {
  try { process.kill(-vite.pid); } catch {}
  srv.close?.();
}
process.exit(bad ? 1 : 0);

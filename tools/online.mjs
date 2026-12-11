// Online play, end to end: two headless browsers. One hosts (gets a code), the other joins with the
// code and plays Rovers. Both run the match (rollback): checks that the two copies agree, that the
// guest's stick moves his man on both computers, and takes a screenshot of each side. DELAY=ms puts
// that much (± a third, at random) on every input packet each way, as a far-away line would. The
// public matchmaking server isn't reachable from a test machine, so this runs its own (npm i peer in
// PEER_DIR).
//   [DELAY=60] node tools/online.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const out = process.argv[2] ?? '/tmp/online';
const DELAY = Number(process.env.DELAY ?? 0);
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
  const newPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
    page.on('pageerror', (e) => { console.log('  page error:', e.message, (e.stack ?? '').split('\n').slice(1, 4).join(' / ')); bad++; });
    await page.addInitScript((DELAY) => {
      localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', 'low'); localStorage.removeItem('tfc.settings');
      // (keep hold of the browser-to-browser links, so the test can cut one as a bad Wi-Fi would)
      const O = window.RTCPeerConnection; window.__pcs = [];
      window.RTCPeerConnection = function (...a) { const pc = new O(...a); window.__pcs.push(pc); return pc; };
      window.RTCPeerConnection.prototype = O.prototype;
      // a slow line: each input packet held back a while (the orderly channel is left alone)
      const d = DELAY;
      if (d > 0) {
        const send = RTCDataChannel.prototype.send;
        RTCDataChannel.prototype.send = function (x) { if (this.label !== 'in') return send.call(this, x); setTimeout(() => { try { send.call(this, x); } catch {} }, d * (0.67 + Math.random() * 0.67)); };
      }
    }, DELAY);
    return page;
  };
  // the host: the title screen, Players, host a match: a code and a link
  const host = await newPage();
  await host.goto(url, { waitUntil: 'networkidle' });
  await host.waitForSelector('.mainmenu.on', { timeout: 30000 });
  await host.click('.mm-item[data-key="players"]');
  await host.click('button[data-m="host"]');
  await host.waitForSelector('.pm-host.on', { timeout: 20000 });
  const code = (await host.textContent('.pm-code')).trim();
  const link = await host.inputValue('.pm-link input');
  console.log(`  code ${code}, link ${link}`);
  check(/^[A-Z0-9]{4}$/.test(code) && link.includes(`join=${code}`), 'the host gets a code and a link with it in');
  await host.click('.pm-close');
  check(await host.isVisible('.mainmenu.on'), 'the host waits on the title screen (the lobby)');

  // the guest opens the link: straight in, nothing to type
  const guest = await newPage();
  await guest.goto(link, { waitUntil: 'networkidle' });
  await guest.waitForFunction(() => document.querySelector('.playchip')?.textContent?.includes('Rovers'), null, { timeout: 25000 });
  check(!(await guest.isVisible('.mainmenu.on')) && !(await guest.isVisible('.playmenu.on')), 'the link joins straight away (no menus left on his screen)');
  await guest.waitForTimeout(1500);
  check(Math.abs(Math.abs(await guest.evaluate(() => window.scene.camYaw)) - Math.PI) < 0.2, 'his camera turns round by itself: he attacks up his screen');
  check(!(await guest.evaluate(() => location.search.includes('join='))), 'the join code is gone from his address bar (a reload won\'t try again)');
  await guest.waitForTimeout(1500);
  const waitNote = await guest.textContent('.netnote');
  check(/waiting for the host/i.test(waitNote ?? ''), `while the host is on the title screen, he's told (${waitNote})`);
  await host.waitForFunction(() => /player 2 is in/i.test(document.querySelector('.mm-item[data-key="players"]')?.textContent ?? ''), null, { timeout: 10000 });
  check(true, "the host's title screen says player 2 is in");

  // the host kicks off: Quick match, line-up, kick-off
  await host.click('.mm-item[data-key="quick"]');
  await host.waitForSelector('.teamsheet.on .kickoff', { timeout: 15000 });
  await guest.waitForTimeout(800);
  check(/picking his team/i.test((await guest.textContent('.netnote')) ?? ''), 'while the host picks his team, the guest is told');
  await host.click('.teamsheet.on .kickoff');
  await host.waitForTimeout(800);
  await host.keyboard.press('Space');
  await host.waitForTimeout(600);
  await host.keyboard.press('Space');
  await host.waitForTimeout(3500);
  check(!(await guest.isVisible('.netnote.on')), 'the match is on: no message on his screen');
  const chips = [await host.textContent('.playchip'), await guest.textContent('.playchip')];
  console.log('  chips:', chips.join(' | '));
  check(/ms/.test(chips[0]) && /ms/.test(chips[1]), 'both see how quick the line is (ms)');

  // the match runs at full speed on both (rollback's saving and putting right isn't slowing it)
  {
    const t0 = await Promise.all([host, guest].map((p) => p.evaluate(() => [window.world.t, performance.now()])));
    await host.waitForTimeout(4000);
    const t1 = await Promise.all([host, guest].map((p) => p.evaluate(() => [window.world.t, performance.now()])));
    const rate = t1.map((t, k) => (t[0] - t0[k][0]) / ((t[1] - t0[k][1]) / 1000));
    const fps = await Promise.all([host, guest].map((p) => p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); }))));
    if (process.env.DEBUG) console.log(await Promise.all([host, guest].map((p) => p.evaluate(() => JSON.stringify({ shot: window.scene.shot, phase: window.world.phase, rb: window.net.rb && { f: window.net.rb.frame, ...window.net.rb.stats }, note: document.querySelector('.netnote')?.textContent })))));
    console.log(`  match seconds per second: host ${rate[0].toFixed(2)}, guest ${rate[1].toFixed(2)} · frames a second (headless, software drawing): ${fps.join('/')}`);
  }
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
    // (his camera is turned round, from Rovers' end: right on his screen is the other way on the pitch)
    for (let i = 0; i < 6; i++) { vs.push(await host.evaluate(() => { const w = window.world, m = w.p2Man; return m && !w.setPiece && !w.throwIn && w.resetT <= 0 && !w.oppCarrier ? -m.vx : null; })); await host.waitForTimeout(100); }
    await guest.keyboard.up('ArrowRight');
    const ok = vs.filter((v) => v !== null);
    moved = ok.length >= 4 ? ok.sort((a, b) => a - b)[Math.floor(ok.length / 2)] : 0;
    console.log('  p2 man vx while holding right:', vs.map((v) => (v === null ? '-' : v.toFixed(1))).join(' '));
  }
  check(moved > 3, "the guest's stick moves his man on the host's computer (his man switches as the ball moves: the middle reading)");

  // the two copies of the match: still the same, and how much putting right it took
  await host.waitForTimeout(3000);
  const rbs = await Promise.all([host, guest].map((p) => p.evaluate(() => { const r = window.net.rb; return r && { frame: r.frame, desync: r.desync, ...r.stats }; })));
  console.log('  rollback host', JSON.stringify(rbs[0]), '\n  rollback guest', JSON.stringify(rbs[1]));
  check(rbs[0] && rbs[1] && rbs[0].desync === null && rbs[1].desync === null && rbs[0].checked > 5 && rbs[1].checked > 5, `the two copies agree (fingerprints compared: ${rbs[0]?.checked}/${rbs[1]?.checked})`);
  check(Math.abs(rbs[0].frame - rbs[1].frame) < 30, `and they're at the same moment (steps ${rbs[0].frame}/${rbs[1].frame})`);

  // a rematch started by the guest: the host ends the match, then the guest presses
  // (behind the guest's back: the two copies differ now, and the fingerprints must catch it)
  await host.evaluate(() => { window.world.clock = window.world.halfLen * 2 + 600; window.world.half = 2; });
  await host.waitForFunction(() => window.world.phase === 'full', null, { timeout: 20000 });
  // (a moment after the whistle before a press counts, so nobody restarts it by accident)
  const tFull = await host.evaluate(() => window.world.t);
  await host.waitForFunction((t0) => window.world.t > t0 + 1.6, tFull, { timeout: 20000 });
  await guest.waitForTimeout(2000);
  check(await guest.evaluate(() => window.world.phase === 'full'), "the difference was caught and the guest's copy put right (full time on his screen too)");
  check(/rematch/i.test((await guest.textContent('.netnote')) ?? ''), 'at full time the guest is told either of them can start the rematch');
  await guest.keyboard.down('Enter'); await guest.waitForTimeout(300); await guest.keyboard.up('Enter');
  await host.waitForSelector('.teamsheet.on', { timeout: 8000 }).then(() => check(true, "the guest's button starts the rematch (the host's line-up sheet opens)")).catch(() => check(false, "the guest's button starts the rematch"));
  await host.click('.teamsheet.on .kickoff').catch(() => {});
  await host.waitForTimeout(1500);

  // his line drops for a few seconds: his game reconnects by itself, the match comes back
  await guest.evaluate(() => { for (const pc of window.__pcs ?? []) pc.close(); });
  await guest.waitForFunction(() => /reconnect/i.test(document.querySelector('.netnote')?.textContent ?? '') || /Reconnecting/.test(document.querySelector('.playchip')?.textContent ?? ''), null, { timeout: 10000 })
    .then(() => check(true, 'the line cut: his screen says it is reconnecting')).catch(() => check(false, 'the line cut: his screen says it is reconnecting'));
  const back = await guest.waitForFunction(() => /Rovers/.test(document.querySelector('.playchip')?.textContent ?? ''), null, { timeout: 25000 }).then(() => true).catch(() => false);
  check(back, 'his game reconnected by itself');
  await host.waitForTimeout(2500);
  const [h2, g2] = [await host.evaluate(() => ({ t: window.world.t, p2: !!window.world.p2 })), await guest.evaluate(() => ({ t: window.world.t }))];
  check(h2.p2 && Math.abs(h2.t - g2.t) < 1.5, `and the match is back on his screen, in step (host ${h2.t.toFixed(1)} s, guest ${g2.t.toFixed(1)} s)`);
  await host.screenshot({ path: `${out}/host.png` });
  await guest.screenshot({ path: `${out}/guest.png` });

  // the guest leaves: the host goes on, Rovers back to the computer
  await guest.close();
  await host.waitForTimeout(8000);
  const left = await host.evaluate(() => ({ chip: document.querySelector('.playchip')?.textContent, p2: !!window.world.p2 }));
  check(!left.p2, `after the guest left, the computer plays Rovers again (chip: ${left.chip})`);
  await browser.close();
} finally {
  try { process.kill(-vite.pid); } catch {}
  srv.close?.();
}
process.exit(bad ? 1 : 0);

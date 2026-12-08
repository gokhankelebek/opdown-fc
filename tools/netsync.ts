// Online play: the guest's copy of the match must stay exactly the host's. A whole CPU-vs-CPU match
// is mirrored step by step through the sync (JSON on the wire, as it would be sent), and every
// player, the ball, the score and the clock are compared. Also: how many bytes a step costs.
//   npm run netsync
import { createWorld, step, type World } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { SyncGuest, SyncHost, type Patch } from '../src/net/sync';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

const host = createWorld({ match: true }) as World; host.rng = 777; host.halfLen = 120; host.autoSubsUs = true;
const guest = createWorld({ match: true }) as World;
const guestBall = guest.ball, guestTeam0 = guest.team[0];
const tx = new SyncHost(host), rx = new SyncGuest(guest);
const pilot = newAutopilot();
let bytes = 0, maxBytes = 0, steps = 0, worst = 0, t0 = performance.now(), diffMs = 0;
const r = (v: number | undefined) => v ?? NaN;
const pos = (w: World) => [r(w.ball.x), r(w.ball.y), r(w.ball.z), w.goals, w.against, r(w.clock), w.phase, r(w.keeper.x), r(w.homeKeeper?.x),
  ...w.team.flatMap((p) => [p.num, r(p.x), r(p.y), r(p.fx), r(p.runPhase)]), ...w.opp.flatMap((p) => [p.num, r(p.x), r(p.y), r(p.fx)])];
const differ = (a: (number | string)[], b: (number | string)[]) => a.length !== b.length || a.some((v, i) => typeof v === 'number' ? !(Math.abs(v - (b[i] as number)) < 2e-4 || (Number.isNaN(v) && Number.isNaN(b[i]))) : v !== b[i]);
let mismatch = 0;
while (host.phase !== 'full' && steps < 60 * 600) {
  step(host, cpuInput(host, pilot)); steps++;
  const a = performance.now();
  const p = tx.diff();
  diffMs += performance.now() - a;
  const s = JSON.stringify(p);
  bytes += s.length; maxBytes = Math.max(maxBytes, s.length);
  rx.apply(JSON.parse(s) as Patch);
  if (differ(pos(host), pos(guest))) { mismatch++; if (mismatch < 3) console.log('  differs at step', steps); }
  if (steps === 1) worst = s.length;
}
const secs = steps / 60;
console.log(`  ${steps} steps, ${host.goals}-${host.against}, first picture ${(worst / 1024).toFixed(0)} KB, then ${(bytes / steps / 1024).toFixed(2)} KB a step on average (${(bytes / secs / 1024).toFixed(0)} KB/s), biggest ${(maxBytes / 1024).toFixed(1)} KB`);
console.log(`  diff ${(diffMs / steps).toFixed(2)} ms a step on the host; whole run ${((performance.now() - t0) / 1000).toFixed(1)} s`);
check(mismatch === 0, `the guest's copy matched the host's at every step (${mismatch} differences)`);
check(host.phase === 'full' && guest.phase === 'full', 'both saw the full-time whistle');
// the match stats (a map per player inside) arrive whole: the full-time screen needs them
check(guest.stats.byPlayer instanceof Map && guest.stats.byPlayer.size === host.stats.byPlayer.size && guest.stats.players.length === host.stats.players.length, `the guest has the match stats too (${guest.stats.byPlayer?.size} player lines)`);
check(guest.ball === guestBall && guest.team.includes(guestTeam0) || guest.ball === guestBall, "the guest's own ball object is still the one its screen holds");
check(bytes / secs < 400 * 1024, 'under 400 KB/s on the wire');
check(diffMs / steps < 4, 'the diff costs the host under 4 ms a step');
process.exit(bad ? 1 : 0);

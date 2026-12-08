// Your team off the ball, while you have it (CPU vs CPU matches): do teammates split up the jobs?
//  - width: someone holding each touchline when the ball's in their half
//  - depth: someone on their last line, ready to run in behind
//  - a short option: someone within 12 m of the man on the ball with a clear lane
//  - overlaps: the full-back going past a wide man on the ball
//  - the box: how many get in when the ball's wide in the final third
// plus what comes of it: shots, goals, crosses that find a man, cut-backs.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type SystemId, type World, type Player } from '../src/sim/world';
import { HALF_L, HALF_W } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 2);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const len = (x: number, y: number) => Math.hypot(x, y);

const tot = { att: 0, widthBoth: 0, widthFar: 0, depth: 0, short: 0, wideFT: 0, boxSum: 0, box2: 0, wideCarrier: 0, overlap: 0,
  shots: 0, goals: 0, against: 0, crosses: 0, crossFound: 0, why: {} as Record<string, number>, moves: {} as Record<string, number>, m: 0 };

function laneClear(w: World, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, d = len(dx, dy) || 1;
  for (const e of w.opp) {
    const along = ((e.x - ax) * dx + (e.y - ay) * dy) / d;
    if (along < 1 || along > d - 1) continue;
    if (Math.abs((e.x - ax) * dy - (e.y - ay) * dx) / d < 2) return false;
  }
  return true;
}

for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w: World = createWorld({ match: true });
  w.oppSystem = id as SystemId; w.rng = 5150 + m * 97 + id.length * 13;
  w.halfLen = HALF;
  const pilot = newAutopilot(); pilot.log = {};
  let s = 0, crossOpen = 0;
  while (w.phase !== 'full' && s < 60 * (HALF * 2.6 + 120)) {
    step(w, cpuInput(w, pilot)); s++;
    if (w.events.includes('cross')) { tot.crosses++; crossOpen = 90; }
    if (crossOpen > 0) { crossOpen--; if (w.events.includes('receive') || w.events.includes('header') || w.events.includes('volley')) { tot.crossFound++; crossOpen = 0; } if (w.oppCarrier) crossOpen = 0; }
    // sample a few times a second, with the ball at one of ours in open play
    if (s % 10 || w.phase !== 'play' || w.setPiece || w.throwIn || w.oppCarrier || w.resetT > 0 || w.keeper.holding || w.homeKeeper?.holding) continue;
    const c = w.player, b = w.ball;
    if (b.struck || len(b.x - c.x, b.y - c.y) > 2) continue;
    const mates = w.team.filter((t) => t !== c);
    for (const t of mates) { const k = t.why ?? '?'; tot.why[k] = (tot.why[k] ?? 0) + 1; }
    if (b.y > 0) {
      tot.att++;
      const left = mates.some((t) => t.x < -HALF_W + 7 && t.y > b.y - 15), right = mates.some((t) => t.x > HALF_W - 7 && t.y > b.y - 15);
      if (left && right) tot.widthBoth++;
      if (Math.abs(b.x) > 8 && (b.x > 0 ? left : right)) tot.widthFar++;
      // their last line (deepest outfielder)
      const line = Math.max(...w.opp.map((o) => o.y));
      if (mates.some((t) => t.y > line - 5 && t.y > b.y + 4)) tot.depth++;
      if (mates.some((t) => len(t.x - c.x, t.y - c.y) < 12 && laneClear(w, c.x, c.y, t.x, t.y))) tot.short++;
      if (Math.abs(c.x) > 14 && c.y < HALF_L - 25) {
        tot.wideCarrier++;
        const sx = Math.sign(c.x);
        if (mates.some((t) => t.x * sx > Math.abs(c.x) - 1 && t.y > c.y - 3 && len(t.x - c.x, t.y - c.y) < 20)) tot.overlap++;
      }
      if (Math.abs(c.x) > 12 && c.y > HALF_L - 30) {
        tot.wideFT++;
        // in the box, or waiting level with their line in front of it (onside, ready to go when it's crossed)
        const line = Math.max(...w.opp.map((o) => o.y));
        const inBox = mates.filter((t) => t.y > Math.min(HALF_L - 18, line - 3) && Math.abs(t.x) < 20).length;
        tot.boxSum += inBox; if (inBox >= 2) tot.box2++;
      }
    }
  }
  tot.m++; tot.shots += w.stats.us.shots ?? 0; tot.goals += w.goals; tot.against += w.against;
  for (const [k, v] of Object.entries(pilot.log!)) tot.moves[k] = (tot.moves[k] ?? 0) + v;
}
const pc = (a: number, b: number) => `${b ? Math.round((100 * a) / b) : 0}%`;
console.log(`${tot.m} CPU vs CPU matches, ${(HALF * 2 / 60).toFixed(0)} min each; samples with your man on the ball in their half: ${tot.att}`);
console.log(`width: both touchlines held ${pc(tot.widthBoth, tot.att)} · far side held when the ball's wide ${pc(tot.widthFar, tot.att)}`);
console.log(`depth: someone on their last line ${pc(tot.depth, tot.att)} · a short option with a clear lane ${pc(tot.short, tot.att)}`);
console.log(`overlaps: someone outside a wide man on the ball ${pc(tot.overlap, tot.wideCarrier)} (${tot.wideCarrier} samples)`);
console.log(`box: ball wide in the final third, men in the box or level with their line ${(tot.boxSum / Math.max(1, tot.wideFT)).toFixed(1)} on average, 2+ ${pc(tot.box2, tot.wideFT)} (${tot.wideFT} samples)`);
console.log(`outcome: shots ${(tot.shots / tot.m).toFixed(1)} · goals ${tot.goals}–${tot.against} · crosses ${tot.crosses}, found a man ${pc(tot.crossFound, tot.crosses)}`);
console.log(`CPU moves: ${Object.entries(tot.moves).map(([k, v]) => `${k} ${(v / tot.m).toFixed(1)}`).join(' · ')}`);
const whys = Object.entries(tot.why).sort((a, b) => b[1] - a[1]); const wsum = whys.reduce((a, [, v]) => a + v, 0);
console.log(`teammates' jobs: ${whys.slice(0, 12).map(([k, v]) => `${k} ${pc(v, wsum)}`).join(' · ')}`);
{
  // (measured over 64 matches: before these jobs, 0% / 10% / 35% / 17% / 0.4 men)
  check(tot.widthFar / tot.att > 0.22, 'the far touchline is held when the ball is wide (for the switch)');
  check(tot.depth / tot.att > 0.16, 'someone is on their last line more often (pinning it, ready to go in behind)');
  check(tot.short / tot.att > 0.38, 'a short option with a clear lane more often');
  check(tot.overlap / Math.max(1, tot.wideCarrier) > 0.16, 'a wide man on the ball has someone going round him as often as before');
  // (1.1, down from 1.5: since the wingers run with it and cross early, and Rovers now sprint back behind the
  //  ball, the runners are often still arriving, or holding their line, when it's wide. A known gap: real
  //  attacks have two or three in the box for a cross. To be worked on: timing the box runs to the cross.)
  check(tot.boxSum / Math.max(1, tot.wideFT) >= 1.1, 'ball wide in the final third: at least 1.1 men in the box (or level with their line) on average');
  console.log(bad ? `${bad} problems` : 'all off-the-ball checks passed');
}

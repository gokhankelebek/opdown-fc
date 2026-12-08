// Fatigue: tired players lose technique and concentration, not just pace. Over CPU vs CPU matches:
//  - when the goals come: the last sixth of the match should have the most (real: ~22% of goals in
//    the last 15 minutes against ~14% in the first 15, Opta / big-five leagues)
//  - pass completion in the first and last quarter of the match: it should drop late (real: a couple
//    of points)
//  - the effect is there: average fitness at the end, and how hard the tired wide men track back
//   npm run fatigue            (MATCHES, default 16; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 16);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const bins = [0, 0, 0, 0, 0, 0];
let early = { p: 0, d: 0 }, late = { p: 0, d: 0 }, fitEnd = 0, fitN = 0, goals = 0;
// every pass of yours, by how tired the passer was: fresh (above 90% fit) or tired (below 78%)
const byFit = { fresh: { p: 0, d: 0 }, tired: { p: 0, d: 0 } };
for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = 9100 + m * 7; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length];
  const pilot = newAutopilot();
  const total = HALF * 2;
  let snap1: { p: number; d: number } | null = null, snap3: { p: number; d: number } | null = null, g = 0;
  const pd = () => ({ p: w.stats.us.passes + w.stats.them.passes, d: w.stats.us.passesDone + w.stats.them.passesDone });
  let open: { k: 'fresh' | 'tired' } | null = null;
  while (w.phase !== 'full') {
    const passer = w.player;
    step(w, cpuInput(w, pilot));
    // (a pass of yours: did one of yours get it next, or did they?)
    if (w.events.includes('pass') && w.passTarget) open = passer.fit > 0.9 ? { k: 'fresh' } : passer.fit < 0.78 ? { k: 'tired' } : null;
    else if (open) {
      const b = w.ball;
      if (w.oppCarrier || w.keeper.holding || w.phase !== 'play') { byFit[open.k].p++; open = null; }
      else if (!b.struck && w.lastTouch === 'us' && Math.hypot(w.player.x - b.x, w.player.y - b.y) < 1.2) { byFit[open.k].p++; byFit[open.k].d++; open = null; }
    }
    // match time so far (0..1), from the clock (stoppage time counts as the end of its half)
    const played = Math.min(1, (w.half === 1 ? Math.min(w.clock, HALF) : HALF + Math.min(Math.max(0, w.clock - HALF), HALF)) / total);
    if (!snap1 && played >= 0.25) snap1 = pd();
    if (!snap3 && played >= 0.75) snap3 = pd();
    const gg = w.goals + w.against;
    if (gg > g) { bins[Math.min(5, Math.floor(played * 6 - 1e-9))] += gg - g; g = gg; }
  }
  const end = pd();
  if (snap1) { early.p += snap1.p; early.d += snap1.d; }
  if (snap3) { late.p += end.p - snap3.p; late.d += end.d - snap3.d; }
  for (const p of [...w.team, ...w.opp]) { fitEnd += p.fit; fitN++; }
  goals += g;
}
const pc = (x: { p: number; d: number }) => (100 * x.d) / Math.max(1, x.p);
console.log(`${N} matches, ${goals} goals. By sixth of the match: ${bins.map((b) => `${Math.round((100 * b) / Math.max(1, goals))}%`).join(' · ')}`);
console.log(`pass completion: first quarter ${pc(early).toFixed(1)}%, last quarter ${pc(late).toFixed(1)}% · average fitness at the end ${(fitEnd / fitN).toFixed(2)}`);
check(bins[5] >= bins[0], 'at least as many goals in the last sixth as in the first');
console.log(`your passes: fresh passers ${pc(byFit.fresh).toFixed(1)}% of ${byFit.fresh.p}, tired passers ${pc(byFit.tired).toFixed(1)}% of ${byFit.tired.p}`);
check(pc(byFit.tired) < pc(byFit.fresh), 'a tired passer finds his man less often than a fresh one');
check(pc(byFit.fresh) - pc(byFit.tired) < 12, 'but not wildly (under 12 points)');
check(pc(early) - pc(late) < 8, 'the last quarter is not wildly worse than the first (under 8 points)');
process.exit(bad ? 1 : 0);

// Easy / Normal / Hard: only Rovers change (their passing and shooting accuracy, pace, tackling, their
// keeper's reactions, how quickly their defenders read a ball in behind). Your side, played here by the
// CPU, is the same at every level. The same matches (same seeds, every Rovers system) at each level:
// your side should do clearly better on Easy and clearly worse on Hard.
//   npm run difficulty            (MATCHES per level, default 12; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, DIFFICULTIES, type World, type Difficulty } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 12);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const res: Record<string, { gf: number; ga: number; sf: number; sa: number; w: number; d: number; l: number }> = {};
for (const lv of DIFFICULTIES) {
  const r = (res[lv] = { gf: 0, ga: 0, sf: 0, sa: 0, w: 0, d: 0, l: 0 });
  for (let m = 0; m < N; m++) {
    const w = createWorld({ match: true }) as World;
    w.rng = 6200 + m * 13; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length]; w.difficulty = lv as Difficulty;
    const pilot = newAutopilot();
    while (w.phase !== 'full') step(w, cpuInput(w, pilot));
    r.gf += w.goals; r.ga += w.against; r.sf += w.stats.us.shots; r.sa += w.stats.them.shots;
    if (w.goals > w.against) r.w++; else if (w.goals < w.against) r.l++; else r.d++;
  }
  console.log(`${lv.padEnd(7)} you ${(r.gf / N).toFixed(1)} – ${(r.ga / N).toFixed(1)} Rovers a match · shots ${(r.sf / N).toFixed(1)} – ${(r.sa / N).toFixed(1)} · won ${r.w} drawn ${r.d} lost ${r.l}`);
}
const gd = (lv: string) => (res[lv].gf - res[lv].ga) / N;
check(gd('easy') > gd('normal') + 0.5, `Easy is clearly easier than Normal (goal difference a match ${gd('easy').toFixed(1)} vs ${gd('normal').toFixed(1)})`);
check(gd('hard') < gd('normal') - 0.5, `Hard is clearly harder than Normal (${gd('hard').toFixed(1)} vs ${gd('normal').toFixed(1)})`);
check(res.easy.w > res.easy.l, `on Easy the CPU wins more than it loses for you (${res.easy.w}–${res.easy.l})`);
process.exit(bad ? 1 : 0);

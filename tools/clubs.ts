// Every cup club in a match: it plays through, their men are theirs, and strength shows
// (the CPU plays your side; same seeds for each club, Normal).
//   npm run clubs            (MATCHES per club, default 6; HALF seconds a half, default 180)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { CLUBS } from '../src/sim/clubs';
import { applyOpponent, createWorld, restartMatch, step, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 6), HALF = Number(process.env.HALF ?? 180);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const gd: Record<string, number> = {};
let crashed = 0, wrongMen = 0;
for (const c of CLUBS) {
  let f = 0, a = 0;
  for (let m = 0; m < N; m++) {
    const w = createWorld({ match: true }) as World;
    w.rng = 900 + m * 37; w.halfLen = HALF;
    applyOpponent(w, c);
    restartMatch(w);
    if (w.opp.some((o) => !Object.values(c.xi).includes(o.profile)) || w.keeper.profile !== c.keeper) wrongMen++;
    const pilot = newAutopilot();
    try { let s = 0; while (w.phase !== 'full' && s++ < 60 * HALF * 3) step(w, cpuInput(w, pilot)); } catch (e) { crashed++; console.log(e); }
    f += w.goals; a += w.against;
  }
  gd[c.id] = (f - a) / N;
  console.log(`${c.name.padEnd(20)} strength ${c.rating >= 0 ? '+' : ''}${c.rating} · ${c.system.padEnd(10)} you ${(f / N).toFixed(1)} – ${(a / N).toFixed(1)}`);
}
check(crashed === 0, 'every match plays through');
check(wrongMen === 0, 'their XI and keeper are the club\'s own');
const strong = CLUBS.filter((c) => c.rating >= 1).map((c) => gd[c.id]), weak = CLUBS.filter((c) => c.rating <= -1).map((c) => gd[c.id]);
const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
check(mean(weak) > mean(strong) + 0.5, `the weaker clubs are easier to beat (goal difference ${mean(weak).toFixed(1)} vs ${mean(strong).toFixed(1)} against the strong ones)`);
process.exit(bad ? 1 : 0);

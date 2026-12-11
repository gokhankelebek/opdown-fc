// Ganging up on the ball: when you have it in open play, how many Rovers go at you at once? A
// good side sends one man to the ball and one to cover him (two on a press trigger); the rest hold
// their shape and mark. Three or more round your man leaves someone free a pass away.
// CPU plays your side, the four systems, same seeds each run. With the ball, half the matches it
// plays as a dribbler would (a person holding the stick at goal, weaving, rarely passing), since
// that's when they crowd round most.
//   npm run crowd            (MATCHES, default 8; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, ourCarrier, step, SYSTEM_ORDER, type World, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 8);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };

/** going at him: within 4 m and closing (or right on him) */
const atHim = (d: Player, c: Player) => {
  const dx = c.x - d.x, dy = c.y - d.y, r = Math.hypot(dx, dy);
  if (r > 4) return false;
  if (r < 1.6) return true;
  return (d.vx * dx + d.vy * dy) / r > 1.5;
};
let goalsFor = 0, goalsAgainst = 0, tackles = 0, shots = 0, frames = 0, three = 0, threeLong = 0, runs = 0, won = 0, keptWhenThree = 0;
const counts = [0, 0, 0, 0, 0, 0];
const whys = new Map<string, number>();
for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = 9100 + m * 31; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length]; w.difficulty = 'normal';
  const pilot = newAutopilot();
  let run = 0;
  const dribbler = m % 2 === 1;
  let held = 0;
  while (w.phase !== 'full') {
    let inp = cpuInput(w, pilot);
    const mine = ourCarrier(w);
    if (dribbler && mine && !w.setPiece && !w.throwIn) {
      // at their goal, weaving; a pass now and then (a tap), a shot in range (a hold)
      const gx = -mine.x * 0.6 + Math.sin(w.t * 1.3 + m) * 6, gy = HALF_L - mine.y, gl = Math.hypot(gx, gy) || 1;
      const near = Math.hypot(mine.x, HALF_L - mine.y) < 20;
      held = near ? held + 1 : 0;
      inp = { x: gx / gl, y: gy / gl, button: near ? held < 20 : (Math.floor(w.t * 60) % 240) < 2 };
    }
    step(w, inp);
    for (const e of w.events) { if (e === 'tackle') tackles++; if (e === 'shot') shots++; if (e === 'goal') goalsFor++; if (e === 'conceded') goalsAgainst++; }
    const c = ourCarrier(w);
    const open = c && w.phase === 'play' && !w.setPiece && !w.throwIn && w.resetT <= 0 && !w.oppCarrier;
    if (!open) { run = 0; continue; }
    frames++;
    const men = w.opp.filter((d) => d.stunT <= 0 && atHim(d, c!));
    counts[Math.min(5, men.length)]++;
    if (men.length >= 3) {
      three++; run++;
      if (run === 12) {
        runs++; // three on him for a fifth of a second or more
        if (process.env.DEBUG && runs <= 12) console.log(`  t ${w.t.toFixed(1)} carrier (${c!.x.toFixed(0)},${c!.y.toFixed(0)}) v(${c!.vx.toFixed(1)},${c!.vy.toFixed(1)}) press ${w.oppPressT > 0 ? w.pressWhy : '-'}: ` + w.opp.map((d) => ({ d, r: Math.hypot(d.x - c!.x, d.y - c!.y) })).filter((o) => o.r < 7).sort((a, b) => a.r - b.r).map(({ d, r }) => `${d.why}[${(d.x - c!.x).toFixed(1)},${(d.y - c!.y).toFixed(1)} r${r.toFixed(1)}${atHim(d, c!) ? '*' : ''}]`).join(' '));
      }
      if (run >= 12) threeLong++;
      // (the third and further men: what they thought they were doing)
      const sorted = men.sort((a, b) => Math.hypot(a.x - c!.x, a.y - c!.y) - Math.hypot(b.x - c!.x, b.y - c!.y));
      for (const d of sorted.slice(2)) whys.set(d.why ?? '?', (whys.get(d.why ?? '?') ?? 0) + 1);
    } else run = 0;
  }
}
const pc = (n: number) => `${((100 * n) / Math.max(1, frames)).toFixed(1)}%`;
console.log(`  ${N} matches · you on the ball in open play ${(frames / 60).toFixed(0)} s`);
console.log(`  going at your man: 0 ${pc(counts[0])} · 1 ${pc(counts[1])} · 2 ${pc(counts[2])} · 3 ${pc(counts[3])} · 4+ ${pc(counts[4] + counts[5])}`);
console.log(`  three or more for a fifth of a second or longer: ${runs} times (${(runs / N).toFixed(1)} a match)`);
console.log(`  you: ${(shots / N).toFixed(1)} shots, ${(goalsFor / N).toFixed(2)} goals a match; they scored ${(goalsAgainst / N).toFixed(2)} · tackles ${(tackles / N).toFixed(1)} a match`);
console.log(`  the third man and beyond were: ${[...whys].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')}`);
check(three / Math.max(1, frames) < 0.03, `three or more go at your man rarely (${pc(three)} of the time, under 3%)`);
check(runs / N < 3, `and hardly ever for long (${(runs / N).toFixed(1)} times a match, under 3)`);
if (!bad) console.log('\nall crowding checks passed');
process.exit(bad ? 1 : 0);

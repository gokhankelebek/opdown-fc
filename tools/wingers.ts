// Wingers in the final third, both sides (CPU vs CPU): do they cross, cut inside and shoot?
//  - crosses a match (open play), and how many of the side's shots and goals come from them
//  - the wingers' share of their side's shots (real: wingers and inside forwards take about a quarter
//    of a side's shots; Salah, Saka, Vinícius 2.5–4 a game)
//  - of the wingers' shots, how many after cutting inside (from inside the width of the box)
//  - goals from crosses (real: about 15–20% of open-play goals)
//   npm run wingers             (MATCHES, default 12; HALF seconds a half, default 240; MIN=key=value checks)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, zoneOf, SYSTEM_ORDER, type World, type Side } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 12);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const MIN = Object.fromEntries((process.env.MIN ?? '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]));
type Acc = { crosses: number; shots: number; goals: number; wShots: number; wInside: number; wGoals: number; crossShots: number; crossGoals: number; wFT: number; wAll: number };
const acc: Record<Side, Acc> = { us: blank(), them: blank() };
function blank(): Acc { return { crosses: 0, shots: 0, goals: 0, wShots: 0, wInside: 0, wGoals: 0, crossShots: 0, crossGoals: 0, wFT: 0, wAll: 0 }; }

for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = 8100 + m * 17; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length];
  const pilot = newAutopilot();
  // who took each shot (role at the time), and whether a cross came just before it
  const shotRole = new Map<object, string>();
  let lastCross: Record<Side, number> = { us: -99, them: -99 };
  let nShots = 0, prevCrossBalls = 0;
  let prevCarrier: object | null = null;
  while (w.phase !== 'full') {
    step(w, cpuInput(w, pilot));
    if (w.events.includes('cross')) { acc.us.crosses++; lastCross.us = w.t; }
    const cb = w.moveCounts.crossBall ?? 0;
    if (cb > prevCrossBalls) { acc.them.crosses += cb - prevCrossBalls; lastCross.them = w.t; prevCrossBalls = cb; }
    // the wingers' touches: where they get it
    const b = w.ball;
    const car = w.oppCarrier ?? (w.lastTouch === 'us' && !b.struck && Math.hypot(w.player.x - b.x, w.player.y - b.y) < 1.1 ? w.player : null);
    if (car && car !== prevCarrier && w.phase === 'play' && !w.setPiece && !w.throwIn) {
      const side: Side = car === w.oppCarrier ? 'them' : 'us';
      if (zoneOf(w, side, car)?.role === 'W') { acc[side].wAll++; if (car.y * (side === 'us' ? 1 : -1) > HALF_L - 35) acc[side].wFT++; }
    }
    if (car) prevCarrier = car;
    const shots = w.stats.shots as unknown as { side: Side; num: number; x: number; y: number; result: string | null; t: number }[];
    while (nShots < shots.length) {
      const s = shots[nShots++];
      const team = s.side === 'us' ? w.team : w.opp;
      const p = team.find((q) => q.num === s.num);
      const role = p ? zoneOf(w, s.side, p)?.role ?? '?' : '?';
      shotRole.set(s, role + (w.t - lastCross[s.side] < 2.5 ? '+cross' : ''));
    }
  }
  for (const s of w.stats.shots as unknown as { side: Side; x: number; result: string | null }[]) {
    const a = acc[s.side], r = shotRole.get(s) ?? '?';
    a.shots++;
    if (s.result === 'goal') a.goals++;
    if (r.endsWith('+cross')) { a.crossShots++; if (s.result === 'goal') a.crossGoals++; }
    if (r.startsWith('W')) { a.wShots++; if (Math.abs(s.x) < 11) a.wInside++; if (s.result === 'goal') a.wGoals++; }
  }
}
const pct = (a: number, b: number) => Math.round((100 * a) / Math.max(1, b));
const pm = (v: number) => (v / N).toFixed(1);
console.log(`${N} CPU vs CPU matches, ${(HALF * 2) / 60} minutes each`);
for (const side of ['us', 'them'] as const) {
  const a = acc[side];
  console.log(`\n${side === 'us' ? 'TFC (you, CPU)' : 'Rovers'}:`);
  console.log(`  crosses ${pm(a.crosses)}/match · shots off a cross ${pct(a.crossShots, a.shots)}% of shots, goals off a cross ${a.crossGoals} of ${a.goals} (${pct(a.crossGoals, a.goals)}%)`);
  console.log(`  wingers: ${pct(a.wShots, a.shots)}% of the shots (${pm(a.wShots)}/match), ${pct(a.wInside, a.wShots)}% of them from the middle (inside the posts-ish, |x| < 11 m), ${a.wGoals} goals`);
  console.log(`  wingers' touches in the attacking third: ${pct(a.wFT, a.wAll)}% of ${a.wAll}`);
}
const v: Record<string, number> = {
  crosses: Math.min(acc.us.crosses, acc.them.crosses) / N,
  wShare: Math.min(pct(acc.us.wShots, acc.us.shots), pct(acc.them.wShots, acc.them.shots)),
  wFT: Math.min(pct(acc.us.wFT, acc.us.wAll), pct(acc.them.wFT, acc.them.wAll)),
  crossGoals: Math.min(pct(acc.us.crossGoals, acc.us.goals), pct(acc.them.crossGoals, acc.them.goals)),
  inside: Math.min(pct(acc.us.wInside, acc.us.wShots), pct(acc.them.wInside, acc.them.wShots)),
};
for (const [k, mn] of Object.entries(MIN)) check(v[k] >= mn, `${k} ${v[k].toFixed(1)} (at least ${mn})`);
process.exit(bad ? 1 : 0);

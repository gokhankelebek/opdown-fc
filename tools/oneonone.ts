// Rovers one-on-one with your keeper: how often (a Rovers man on the ball within 35 m of your goal
// with none of your outfield men between him and it), how it came about, and how it ends: where he
// shoots from, how close the keeper was, and how many go in.
//   MATCHES=12 npx tsx tools/oneonone.ts
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, type Player, type World } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

const N = Number(process.env.MATCHES ?? 12);
const HALF = 240;
let bad = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };

/** nobody of yours goal-side of him in the cone to the goal (keeper aside) */
function oneOnOne(w: World, c: Player) {
  const gd = Math.hypot(c.x, c.y + HALF_L);
  if (gd > 35 || Math.abs(c.x) > 20) return false; // (out wide by the byline isn't through on goal)
  for (const t of w.team) {
    if (t === w.homeKeeper) continue;
    // (one right on him, or level and within a stride or two, is still in it)
    if (Math.hypot(t.x - c.x, t.y - c.y) < 3.5) return false;
    if (t.y > c.y - 0.3) continue; // (behind him: chasing)
    const ahead = c.y - t.y; // how far goal-side
    // goal-side and near enough the line from him to the goal to step across
    const lane = Math.abs(t.x - c.x * ((t.y + HALF_L) / (c.y + HALF_L)));
    if (lane < 7 + ahead * 0.3) return false;
  }
  return true;
}

const how = new Map<string, number>(), end = new Map<string, number>();
let episodes = 0, shots = 0, goals = 0, sumD = 0, sumK = 0, close = 0, mins = 0, allShots = 0, conceded = 0;
const dists: number[] = [], startD: number[] = [];
for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = Number(process.env.SEED ?? 9100) + m * 31; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length]; w.difficulty = 'normal';
  const pilot = newAutopilot();
  let ep: { c: Player; via: string; g0: number } | null = null;
  let lastEv = 'dribble';
  while (w.phase !== 'full') {
    step(w, cpuInput(w, pilot));
    if (w.events.includes('oppPass')) lastEv = 'a pass through';
    if (w.events.includes('beaten') || w.events.includes('tackle')) lastEv = 'beat his man';
    if (w.events.includes('intercept') || w.events.includes('steal')) lastEv = 'won it high';
    if (w.events.includes('oppBall')) lastEv = lastEv === 'a pass through' ? 'a pass through' : 'a loose ball';
    if (w.events.includes('oppShot')) allShots++;
    const c = w.oppCarrier;
    if (!ep && c && w.opp.includes(c) && !w.setPiece && !w.throwIn && w.resetT <= 0 && oneOnOne(w, c)) {
      ep = { c, via: lastEv, g0: w.against };
      startD.push(Math.hypot(c.x, c.y + HALF_L));
      episodes++; how.set(lastEv, (how.get(lastEv) ?? 0) + 1);
    }
    if (ep) {
      if (w.events.includes('oppShot')) {
        const s = ep.c, hk = w.homeKeeper!;
        const d = Math.hypot(s.x, s.y + HALF_L);
        shots++; sumD += d; dists.push(d); sumK += Math.hypot(hk.x - s.x, hk.y - s.y);
        if (d < 12) close++;
        // follow it in
        const g0 = w.against;
        for (let i = 0; i < 120 && w.against === g0; i++) step(w, cpuInput(w, pilot));
        if (w.against > g0) goals++;
        end.set('shot', (end.get('shot') ?? 0) + 1);
        ep = null;
      } else if (w.oppCarrier !== ep.c) {
        const k = w.oppCarrier && w.opp.includes(w.oppCarrier) ? 'passed' : w.setPiece || w.throwIn || w.restart ? 'out / foul' : 'lost it';
        end.set(k, (end.get(k) ?? 0) + 1);
        ep = null;
      }
    }
  }
  mins += 90; conceded += w.against;
}
const per = (x: number) => (x / N).toFixed(1);
console.log(`${N} matches (normal, every Rovers system), your side played by the computer`);
console.log(`one-on-ones with your keeper: ${per(episodes)} a match · Rovers shots in all ${per(allShots)} · goals against ${per(conceded)}`);
console.log(`  how they came: ${[...how].map(([k, v]) => `${k} ${v}`).join(' · ')}`);
console.log(`  how they ended: ${[...end].map(([k, v]) => `${k} ${v}`).join(' · ')}`);
dists.sort((a, b) => a - b); startD.sort((a, b) => a - b);
console.log(`  they start ${(startD[startD.length >> 1] ?? 0).toFixed(1)} m out (median)`);
console.log(`  shots: from ${(sumD / Math.max(1, shots)).toFixed(1)} m on average (median ${(dists[dists.length >> 1] ?? 0).toFixed(1)}), keeper ${(sumK / Math.max(1, shots)).toFixed(1)} m from him · ${close} of ${shots} from inside 12 m · ${goals} scored (${((goals / Math.max(1, shots)) * 100).toFixed(0)}%)`);
check(episodes / N <= 2.5, `one-on-ones are rare: no more than about two a match (${per(episodes)})`);
check(shots === 0 || close / shots >= 0.5, `one-on-one, he takes it close before he shoots: half or more from inside 12 m (${close}/${shots})`);
check(shots === 0 || goals / shots >= 0.3, `and a one-on-one is a good chance: three in ten or more go in (${goals}/${shots})`);
process.exit(bad ? 1 : 0);

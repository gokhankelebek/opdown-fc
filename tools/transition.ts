// Losing the ball (CPU vs CPU, both sides): what the side that lost it does in the next eight seconds.
//  - how many of its 10 outfield men are goal-side of the ball (between it and their own goal) at
//    0, 2, 4, 6 and 8 s, and how long until 8 of 10 are
//  - the men caught on the wrong side (ball-side): how fast they run back, and how many of them
//    are sprinting back facing their own goal (turned, running) or facing the ball (backpedalling)
//  - over the whole match: time spent running towards your own goal faster than a real backpedal
//    (about 4 m/s) while still facing the ball: a real player can't do that
//   npx tsx tools/transition.ts       (MATCHES, default 6; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type World, type Side, type Player } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 6);
const HALF = Number(process.env.HALF ?? 240);
const DT = 1 / 60;
const len = (x: number, y: number) => Math.hypot(x, y);
type Acc = { losses: number; gs: number[]; n: number[]; to8: number[]; wrongSp: number[]; turned: number; backpedal: number; wrongN: number; fakeBack: number; backT: number };
const blank = (): Acc => ({ losses: 0, gs: [0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0], to8: [], wrongSp: [], turned: 0, backpedal: 0, wrongN: 0, fakeBack: 0, backT: 0 });
const acc: Record<Side, Acc> = { us: blank(), them: blank() };

for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = 5300 + m * 11; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length];
  const pilot = newAutopilot();
  let owner: Side | null = null;
  // open transitions: the side that lost it, when, and whether it's still on
  const open: { side: Side; t0: number; done8: boolean }[] = [];
  while (w.phase !== 'full') {
    step(w, cpuInput(w, pilot));
    const b = w.ball;
    const now: Side | null = w.oppCarrier ? 'them' : (w.lastTouch === 'us' && !b.struck && len(w.player.x - b.x, w.player.y - b.y) < 1.1 ? 'us' : null);
    const live = w.phase === 'play' && !w.setPiece && !w.throwIn && w.resetT <= 0;
    if (now && owner && now !== owner && live) { open.push({ side: owner, t0: w.t, done8: false }); acc[owner].losses++; }
    if (now) owner = now;
    if (!live) open.length = 0;
    for (let i = open.length - 1; i >= 0; i--) {
      const o = open[i];
      const el = w.t - o.t0;
      // the side that lost it got it back, or eight seconds are up: stop following it
      if (el > 8.05 || now === o.side) { if (!o.done8 && el > 8.05) acc[o.side].to8.push(9); open.splice(i, 1); continue; }
      const men = o.side === 'us' ? w.team : w.opp;
      const dir = o.side === 'us' ? 1 : -1; // which way this side attacks
      const gs = men.filter((p) => p.y * dir < b.y * dir - 0.5).length;
      const k = Math.round(el / 2);
      if (Math.abs(el - k * 2) < DT / 2 + 1e-6 && k <= 4) { acc[o.side].gs[k] += gs; acc[o.side].n[k]++; }
      if (!o.done8 && gs >= 8) { o.done8 = true; acc[o.side].to8.push(el); }
      // the men on the wrong side, 1-4 s in: how they're getting back
      if (el > 1 && el < 4) for (const p of men) {
        if (p.y * dir < b.y * dir) continue;
        const back = -p.vy * dir; // speed towards their own goal
        acc[o.side].wrongSp.push(back);
        if (back > 4) { acc[o.side].wrongN++; if (p.fy * dir < -0.3) acc[o.side].turned++; else if (p.fy * dir > 0.3) acc[o.side].backpedal++; }
      }
    }
    // the whole match: running back faster than a backpedal while facing the ball
    for (const [side, men] of [['us', w.team], ['them', w.opp]] as [Side, Player[]][]) {
      const dir = side === 'us' ? 1 : -1;
      for (const p of men) {
        const back = -p.vy * dir;
        if (back > 4) { acc[side].backT++; if ((p.fx * p.vx + p.fy * p.vy) / (len(p.vx, p.vy) || 1) < -0.3) acc[side].fakeBack++; }
      }
    }
  }
}
const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
console.log(`${N} CPU vs CPU matches, ${(HALF * 2) / 60} minutes each`);
for (const side of ['us', 'them'] as const) {
  const a = acc[side];
  console.log(`\n${side === 'us' ? 'TFC' : 'Rovers'} losing the ball (${a.losses} times):`);
  console.log(`  men goal-side of the ball at 0/2/4/6/8 s: ${a.gs.map((g, i) => (g / Math.max(1, a.n[i])).toFixed(1)).join(' / ')} of 10`);
  console.log(`  8 of 10 goal-side after: median ${med(a.to8).toFixed(1)} s (${a.to8.filter((v) => v > 8).length} of ${a.to8.length} never within 8 s)`);
  console.log(`  men on the wrong side, 1-4 s in: running back at ${avg(a.wrongSp).toFixed(1)} m/s on average; of those going back faster than 4 m/s, ${Math.round((100 * a.turned) / Math.max(1, a.wrongN))}% turned and running, ${Math.round((100 * a.backpedal) / Math.max(1, a.wrongN))}% facing the ball (backpedalling at sprint speed)`);
  console.log(`  whole match: ${Math.round((100 * a.fakeBack) / Math.max(1, a.backT))}% of the time a man runs back faster than 4 m/s, he's doing it facing the ball`);
}

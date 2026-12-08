// Your keeper's kicks out of his hands (and goal kicks): where do they end up? Different aims
// (straight up, angled, wide) and holds (a tap to a full hold), from a match situation each time.
// Each kick is followed until someone touches it or it goes out: yours / theirs / out of play.
//   npm run gkkicks
import { createWorld, step, type World } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const idle = { x: 0, y: 0, button: false };

type R = { ours: number; theirs: number; out: number; n: number; dist: number };
const tally = (): R => ({ ours: 0, theirs: 0, out: 0, n: 0, dist: 0 });
const byHold: Record<string, R> = {};
const byAim: Record<string, R> = {};
const all = tally();

const aims: [string, number, number][] = [['straight', 0, 1], ['angled', 0.5, 0.87], ['wide', 0.85, 0.53]];
const holds: [string, number][] = [['quick', 0.25], ['medium', 0.36], ['full', 0.5]];

for (let seed = 0; seed < 12; seed++) {
  for (const [an, ax0, ay] of aims) {
    for (const [hn, hold] of holds) {
      const w = createWorld({ match: true }) as World;
      w.rng = 500 + seed * 7;
      // play a little so both shapes are set, then give your keeper the ball
      for (let i = 0; i < 60 * (8 + (seed % 5)); i++) step(w, idle);
      w.throwIn = null; w.setPiece = null; w.restart = null; w.oppCarrier = null; w.passTarget = null;
      const hk = w.homeKeeper!;
      hk.x = (seed % 3 - 1) * 4; hk.y = -HALF_L + 6;
      hk.holding = true; hk.holdT = 4;
      Object.assign(w.ball, { x: hk.x, y: hk.y + 0.5, z: 1, vx: 0, vy: 0, vz: 0, struck: false });
      const ax = seed % 2 ? ax0 : -ax0; // both sides
      const frames = Math.round(hold * 60);
      let k = 0;
      for (; k < frames && hk.holding; k++) step(w, { x: ax, y: ay, button: true });
      step(w, { x: ax, y: ay, button: false });
      if (hk.holding) continue;
      const id = w.kickId;
      const sx = w.ball.x, sy = w.ball.y;
      let res: 'ours' | 'theirs' | 'out' | null = null;
      for (let i = 0; i < 60 * 8 && !res; i++) {
        step(w, idle);
        if (w.throwIn || w.setPiece || w.restart || w.events.includes('out')) res = 'out';
        else if (w.oppCarrier || (w.kickId !== id && w.lastTouch === 'them') || w.keeper.holding) res = 'theirs';
        else if (w.kickId !== id && w.lastTouch === 'us') res = 'ours';
        else if (!w.ball.struck && Math.hypot(w.ball.x - w.player.x, w.ball.y - w.player.y) < 1.2) res = 'ours';
      }
      if (process.env.DBG) console.log(an, hn, res, "t", w.t.toFixed(1), "ball", w.ball.x.toFixed(1), w.ball.y.toFixed(1), "pt", w.passTarget?.num, "pl", w.player.num, "lt", w.lastTouch, "oc", w.oppCarrier?.num);
      if (!res) res = "ours";
      const d = Math.hypot(w.ball.x - sx, w.ball.y - sy);
      for (const r of [all, (byHold[hn] ??= tally()), (byAim[an] ??= tally())]) { r[res]++; r.n++; r.dist += d; }
    }
  }
}
const line = (name: string, r: R) =>
  console.log(`${name.padEnd(10)} ${r.n} kicks · to your man ${((100 * r.ours) / r.n).toFixed(0)}% · to Rovers ${((100 * r.theirs) / r.n).toFixed(0)}% · out of play ${((100 * r.out) / r.n).toFixed(0)}%`);
line('all', all);
for (const [n] of holds) line(n + ' hold', byHold[n]);
for (const [n] of aims) line(n, byAim[n]);
check(all.out / all.n < 0.12, `few of his kicks go out of play (${((100 * all.out) / all.n).toFixed(0)}%)`);
check(byAim.wide.out / byAim.wide.n < 0.2, `aimed wide, it goes to the man out there, not into the crowd (${((100 * byAim.wide.out) / byAim.wide.n).toFixed(0)}% out)`);
check(all.ours >= all.theirs, `more of them reach your men than theirs (${all.ours} vs ${all.theirs})`);
process.exit(bad ? 1 : 0);

// Striker close to goal with the ball, a SHORT press towards goal. How many go in?
import { HALF_L } from '../src/sim/constants';
import { createWorld, step } from '../src/sim/world';
const byDist: Record<string, Record<string, number>> = {};
for (const dist of [3, 4, 6, 8, 11, 14, 17]) for (const px of [-6, -3, 0, 3, 6]) for (const holdF of [3, 6, 9]) for (const runIn of [true, false]) {
  const w = createWorld();
  const p = w.team[3]; w.player = p;
  p.x = px; p.y = HALF_L - dist;
  // stick: towards the goal (roughly), as you would
  const dx = -px * 0.6, dy = dist, l = Math.hypot(dx, dy);
  const sx = dx / l, sy = dy / l;
  p.fx = sx; p.fy = sy; w.ball.x = p.x + sx * 0.6; w.ball.y = p.y + sy * 0.6;
  // keeper settles; you either stand or run in
  for (let i = 0; i < 40; i++) {
    step(w, runIn ? { x: sx, y: sy, button: false } : { x: 0, y: 0, button: false });
    if (!runIn) { w.ball.x = p.x + sx * 0.6; w.ball.y = p.y + sy * 0.6; w.ball.vx = w.ball.vy = 0; }
    if (w.keeper.holding || w.resetT > 0) break;
  }
  if (w.keeper.holding || w.resetT > 0 || w.player !== p) continue;
  for (let i = 0; i < holdF; i++) step(w, { x: sx, y: sy, button: true });
  let res = 'nothing';
  step(w, { x: sx, y: sy, button: false });
  const kind = w.lastKick ?? 'no kick';
  for (let i = 0; i < 180; i++) {
    step(w, { x: 0, y: 0, button: false });
    const e = w.events.find((e) => ['goal', 'save', 'out', 'post', 'claim'].includes(e));
    if (e) { res = e; break; }
  }
  const key = `${dist} m out, ${runIn ? 'after running in' : 'set'}`;
  byDist[key] ??= {};
  byDist[key][res] = (byDist[key][res] ?? 0) + 1;
  byDist[key]['kick:' + kind] = (byDist[key]['kick:' + kind] ?? 0) + 1;
}
for (const [k, v] of Object.entries(byDist)) {
  const n = (v.goal ?? 0) + (v.save ?? 0) + (v.out ?? 0) + (v.post ?? 0) + (v.claim ?? 0) + (v.nothing ?? 0);
  console.log(k.padEnd(28), `${(((v.goal ?? 0) / n) * 100).toFixed(0).padStart(3)}% scored`, JSON.stringify(v));
}

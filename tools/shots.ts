// Fires many shots from different spots/angles and reports how often they score.
import { tuning } from '../src/sim/constants';
import { createWorld, step, type InputState } from '../src/sim/world';

type Res = { goal: number; save: number; out: number; post: number };
function shoot(px: number, py: number, aimX: number, hold: number, steer: number): keyof Res {
  const w = createWorld();
  w.player.x = px; w.player.y = py;
  const dx = aimX - px, dy = 52.5 - py, l = Math.hypot(dx, dy);
  w.player.fx = dx / l; w.player.fy = dy / l;
  w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5;
  // let the keeper settle
  const idle: InputState = { x: 0, y: 0, button: false };
  for (let i = 0; i < 90; i++) step(w, idle);
  w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5; w.ball.vx = w.ball.vy = 0;
  const holdSteps = Math.round(hold * 60);
  for (let i = 0; i < holdSteps; i++) step(w, { x: w.player.fx * 0.01, y: w.player.fy * 0.01, button: true });
  step(w, { x: 0, y: 0, button: false });
  for (let i = 0; i < 180; i++) {
    const s = i < 30 ? steer : 0;
    // steer sideways relative to the kick
    step(w, { x: w.kickDy * s, y: -w.kickDx * s, button: false });
    for (const e of w.events) if (e === 'goal' || e === 'save' || e === 'out' || e === 'post') return e;
  }
  return 'out';
}
const r: Res = { goal: 0, save: 0, out: 0, post: 0 };
const byKind: Record<string, Res> = {};
for (const py of [30, 36, 40]) for (const px of [-10, -4, 0, 4, 10]) for (const aim of [-3, -1.5, 0, 1.5, 3]) for (const hold of [0.2, 0.3, 0.42]) for (const steer of [-1, 0, 1]) {
  const k = shoot(px, py, aim, hold, steer);
  r[k]++;
  const keys = [`aim ${Math.abs(aim) >= 3 ? 'corner' : Math.abs(aim) > 0 ? 'mid' : 'centre'}`, `dist ${(52.5 - py).toFixed(0)}m`, `curl ${steer === 0 ? 'none' : (Math.sign(steer) === -Math.sign(aim || 1) ? 'towards centre' : 'away from centre')}`, `hold ${hold}`];
  for (const key of keys) {
  byKind[key] ??= { goal: 0, save: 0, out: 0, post: 0 };
  byKind[key][k]++;
  }
}
const n = r.goal + r.save + r.out + r.post;
console.log('all', r, `goal rate ${(100 * r.goal / n).toFixed(0)}%`);
for (const [k, v] of Object.entries(byKind)) {
  const m = v.goal + v.save + v.out + v.post;
  console.log(k, v, `${(100 * v.goal / m).toFixed(0)}%`);
}
void tuning;

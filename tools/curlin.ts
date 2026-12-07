import { createWorld, step, type InputState } from '../src/sim/world';
function shoot(px: number, py: number, aimX: number, hold: number, steer: number, steerSteps: number) {
  const w = createWorld();
  w.player.x = px; w.player.y = py;
  const dx = aimX - px, dy = 52.5 - py, l = Math.hypot(dx, dy);
  w.player.fx = dx / l; w.player.fy = dy / l; w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5;
  const idle: InputState = { x: 0, y: 0, button: false };
  for (let i = 0; i < 90; i++) step(w, idle);
  w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5; w.ball.vx = w.ball.vy = 0;
  for (let i = 0; i < Math.round(hold * 60); i++) step(w, { x: w.player.fx * 0.01, y: w.player.fy * 0.01, button: true });
  step(w, idle);
  for (let i = 0; i < 180; i++) {
    const s = i < steerSteps ? steer : 0;
    step(w, { x: w.kickDy * s, y: -w.kickDx * s, button: false });
    for (const e of w.events) if (['goal', 'save', 'out', 'post'].includes(e)) return e;
  }
  return 'out';
}
for (const steps of [10, 18, 26]) {
  const r: Record<string, number> = {};
  for (const py of [30, 34, 38]) for (const px of [-8, -3, 0, 3, 8]) for (const side of [-1, 1]) for (const hold of [0.2, 0.3]) {
    // aim 1.5 m outside the post, curl it back in
    const e = shoot(px, py, side * 5.2, hold, side * 1, steps); // steering towards +side curls towards... test both signs
    const e2 = shoot(px, py, side * 5.2, hold, -side * 1, steps);
    r['in:' + e2] = (r['in:' + e2] ?? 0) + 1;
    void e;
  }
  console.log(`steer ${steps} frames`, r);
}

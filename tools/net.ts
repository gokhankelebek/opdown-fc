// Fires shots into an empty net and checks the ball stays inside the goal.
import { HALF_L, NET_DEPTH, PITCH } from '../src/sim/constants';
import { createWorld, step } from '../src/sim/world';
let bad = 0, n = 0;
for (const aim of [-3, -1, 0, 2, 3.3]) for (const hold of [0.17, 0.3, 0.45]) {
  const w = createWorld();
  w.player.x = 0; w.player.y = 36; const dx = aim, dy = 16.5, l = Math.hypot(dx, dy);
  w.player.fx = dx / l; w.player.fy = dy / l; w.ball.x = w.player.fx * 0.5; w.ball.y = 36.5;
  w.keeper.x = 40;
  for (let i = 0; i < Math.round(hold * 60); i++) { step(w, { x: w.player.fx * 0.01, y: w.player.fy * 0.01, button: true }); w.keeper.x = 40; }
  let maxY = 0, goal = false;
  for (let i = 0; i < 130; i++) {
    step(w, { x: 0, y: 0, button: false }); w.keeper.x = 40;
    if (w.events.includes('goal')) goal = true;
    if (goal) maxY = Math.max(maxY, w.ball.y);
  }
  if (goal) { n++; const ok = maxY <= HALF_L + NET_DEPTH + 0.01; if (!ok) bad++; console.log(`aim ${aim} hold ${hold}: deepest ${(maxY - HALF_L).toFixed(2)} m behind line ${ok ? 'OK' : 'THROUGH THE NET'}`); }
}
console.log(`${n} goals, ${bad} went through the net; goal is ${PITCH.goalWidth} wide`);

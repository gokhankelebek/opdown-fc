import { createWorld, step, type InputState } from '../src/sim/world';
function shot(hold: number, after: 'none' | 'forward' | 'back') {
  const w = createWorld();
  w.player.x = 0; w.player.y = 25; w.player.fx = 0; w.player.fy = 1;
  w.keeper.x = 30; // keep him out of the way
  w.ball.x = 0; w.ball.y = 25.5;
  for (let i = 0; i < Math.round(hold * 60); i++) step(w, { x: 0, y: 0.01, button: true });
  step(w, { x: 0, y: 0.01, button: false }); // release with the stick neutral
  let maxZ = 0, zAtGoal = -1;
  for (let i = 0; i < 120; i++) {
    const y = after === 'forward' ? 1 : after === 'back' ? -1 : 0;
    step(w, { x: 0, y, button: false } as InputState);
    w.keeper.x = 30;
    maxZ = Math.max(maxZ, w.ball.z);
    if (zAtGoal < 0 && w.ball.y > 52.4) zAtGoal = w.ball.z;
  }
  return `peak ${maxZ.toFixed(2)} m, at goal line ${zAtGoal.toFixed(2)} m`;
}
for (const h of [0.2, 0.35, 0.5]) for (const a of ['none', 'forward', 'back'] as const) console.log(`hold ${h}s, stick ${a}:`.padEnd(30), shot(h, a));

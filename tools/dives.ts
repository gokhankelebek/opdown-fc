import { createWorld, step } from '../src/sim/world';
// 1) dribble straight at the keeper: he should not dive
let dribbleDives = 0;
for (const px of [-3, -1, 0, 1, 3]) {
  const w = createWorld();
  w.player.x = px; w.player.y = 40; w.ball.x = px; w.ball.y = 40.6;
  for (let i = 0; i < 120; i++) { step(w, { x: (Math.sin(i / 9) * 0.6), y: 1, button: false }); if (w.keeper.dive) { dribbleDives++; break; } }
}
console.log(`dribbling at the keeper: ${dribbleDives} dives in 5 runs (want 0)`);
// 2) shots: when does he leave his feet?
const leads: number[] = [];
for (const py of [30, 36, 40]) for (const px of [-8, 0, 8]) for (const aim of [-3, -2, 2, 3]) {
  const w = createWorld();
  w.player.x = px; w.player.y = py; const dx = aim - px, dy = 52.5 - py, l = Math.hypot(dx, dy);
  w.player.fx = dx / l; w.player.fy = dy / l; w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5;
  for (let i = 0; i < 90; i++) step(w, { x: 0, y: 0, button: false });
  w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5; w.ball.vx = w.ball.vy = 0;
  for (let i = 0; i < 15; i++) step(w, { x: w.player.fx * 0.01, y: w.player.fy * 0.01, button: true });
  for (let i = 0; i < 120; i++) step(w, { x: 0, y: 0, button: false });
  leads.push(...w.diveLog);
}
leads.sort((a, b) => a - b);
const avg = leads.reduce((a, b) => a + b, 0) / leads.length;
console.log(`${leads.length} dives; left his feet ${leads[0]?.toFixed(2)}–${leads.at(-1)?.toFixed(2)} s before the ball arrived (avg ${avg.toFixed(2)} s)`);

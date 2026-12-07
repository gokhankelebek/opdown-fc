import { createWorld, step } from '../src/sim/world';
let saves = 0, catches = 0;
for (const py of [30, 36, 40]) for (const px of [-8, -3, 0, 3, 8]) for (const aim of [-3, -1.5, 0, 1.5, 3]) for (const hold of [0.2, 0.3, 0.42]) {
  const w = createWorld();
  w.player.x = px; w.player.y = py; const dx = aim - px, dy = 52.5 - py, l = Math.hypot(dx, dy);
  w.player.fx = dx / l; w.player.fy = dy / l; w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5;
  for (let i = 0; i < 90; i++) step(w, { x: 0, y: 0, button: false });
  w.ball.x = px + w.player.fx * 0.5; w.ball.y = py + w.player.fy * 0.5; w.ball.vx = w.ball.vy = 0;
  for (let i = 0; i < Math.round(hold * 60); i++) step(w, { x: w.player.fx * 0.01, y: w.player.fy * 0.01, button: true });
  for (let i = 0; i < 150; i++) step(w, { x: 0, y: 0, button: false });
  saves += w.saves; catches += w.catches;
}
console.log(`keeper saves ${saves}: held ${catches} (${(100 * catches / saves).toFixed(0)}%), parried ${saves - catches}`);

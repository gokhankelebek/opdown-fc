// Every direction, every press length, from several places: does the ball stay in play?
import { createWorld, step } from '../src/sim/world';
let total = 0, outs = 0, toMate = 0, shots = 0;
const bad: string[] = [];
for (const [px, py] of [[0, 0], [20, 10], [-25, -20], [28, 30], [0, -30]]) for (let a = 0; a < 8; a++) for (const holdMs of [80, 200, 350]) {
  const dx = Math.cos(a * Math.PI / 4), dy = Math.sin(a * Math.PI / 4);
  const w = createWorld();
  const p = w.player; p.x = px; p.y = py; p.fx = dx; p.fy = dy; w.ball.x = px + dx * 0.6; w.ball.y = py + dy * 0.6;
  for (let i = 0; i < 20; i++) step(w, { x: dx * 0.5, y: dy * 0.5, button: false });
  if (w.player !== p) continue;
  for (let i = 0; i < Math.round(holdMs * 0.06); i++) step(w, { x: dx, y: dy, button: true });
  step(w, { x: dx, y: dy, button: false });
  total++;
  if (w.lastKick === 'shot') shots++;
  if (w.passTarget) toMate++;
  for (let i = 0; i < 240; i++) {
    step(w, { x: 0, y: 0, button: false });
    if (w.events.includes('out')) { outs++; bad.push(`from (${px},${py}) dir ${a * 45}° hold ${holdMs}ms: ${w.lastKick} ${w.passTarget ? 'to #' + w.passTarget.num : 'into space'}`); break; }
    if (w.events.includes('goal') || w.events.includes('save')) break;
  }
}
console.log(`${total} kicks: ${outs} went out, ${toMate} found a teammate, ${shots} were shots`);
console.log(bad.slice(0, 10).join('\n'));

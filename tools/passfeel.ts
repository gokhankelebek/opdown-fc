// Realistic passes: dribbling, turn the stick towards a teammate, tap within a few frames.
// Reports how far the ball goes off your stick direction and how fast it leaves.
import { createWorld, step } from '../src/sim/world';
let n = 0, sideways = 0, fast = 0, noTarget = 0, wrongMan = 0;
const offs: number[] = [], speeds: number[] = [], details: string[] = [];
for (const start of [[0, -5], [-12, 10], [12, 20], [0, 25], [-20, 30]]) for (const runDir of [[0, 1], [1, 0.3], [-1, 0.3]]) for (const who of [1, 2, 3]) for (const tapDelay of [2, 6, 12]) {
  const w = createWorld();
  const p = w.player;
  p.x = start[0]; p.y = start[1]; w.ball.x = p.x; w.ball.y = p.y + 0.6;
  // dribble for 1.5 s in runDir
  const rl = Math.hypot(runDir[0], runDir[1]);
  for (let i = 0; i < 90; i++) step(w, { x: runDir[0] / rl, y: runDir[1] / rl, button: false });
  if (w.player !== p) continue;
  const t = w.team[who];
  if (t === p) continue;
  const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
  if (d < 6 || d > 40) continue;
  const sx = dx / d, sy = dy / d;
  // turn the stick to him and tap a few frames later
  for (let i = 0; i < tapDelay; i++) step(w, { x: sx, y: sy, button: false });
  step(w, { x: sx, y: sy, button: true });
  let kicked = false;
  for (let i = 0; i < 4 && !kicked; i++) { step(w, { x: sx, y: sy, button: false }); kicked = w.lastKick === 'pass'; }
  if (!kicked) continue;
  n++;
  const b = w.ball;
  const bs = Math.hypot(b.vx, b.vy);
  const off = Math.abs(Math.atan2(sx * b.vy - sy * b.vx, sx * b.vx + sy * b.vy)) * 180 / Math.PI;
  offs.push(off); speeds.push(bs);
  if (!w.passTarget) noTarget++;
  else if (w.passTarget !== t) wrongMan++;
  if (off > 25) { sideways++; details.push(`off ${off.toFixed(0)}° speed ${bs.toFixed(1)} d=${d.toFixed(0)} tgt ${w.passTarget ? '#' + w.passTarget.num : 'none'} wanted #${t.num} tap after ${tapDelay}f, facing-vs-stick ${(Math.acos(Math.max(-1, Math.min(1, p.fx * sx + p.fy * sy))) * 180 / Math.PI).toFixed(0)}°`); }
  if (bs > 20) fast++;
}
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log(`${n} passes: median ${med(offs).toFixed(0)}° off the stick, ${sideways} more than 25° off; median speed ${med(speeds).toFixed(1)} m/s, ${fast} over 20 m/s`);
console.log(`no target ${noTarget}, went to a different teammate ${wrongMan}`);
console.log(details.slice(0, 12).join('\n'));

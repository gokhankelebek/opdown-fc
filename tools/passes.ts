// From many spots and facings, tap-pass towards a teammate and see if it arrives.
import { createWorld, step, type World } from '../src/sim/world';
let tries = 0, done = 0, noTarget = 0, picked = 0;
const arrive: number[] = [];
const fails: string[] = [];
for (const by of [-10, 5, 20]) for (const bx of [-15, 0, 15]) for (const who of [1, 2, 3]) {
  const w: World = createWorld();
  w.ball.x = bx; w.ball.y = by;
  const p = w.player; p.x = bx; p.y = by - 0.6;
  // let everyone take up position
  for (let i = 0; i < 150; i++) { step(w, { x: 0, y: 0, button: false }); w.ball.x = bx; w.ball.y = by; w.ball.vx = w.ball.vy = 0; p.x = bx; p.y = by - 0.6; }
  const t = w.team[who];
  const dx = t.x - p.x, dy = t.y - p.y, l = Math.hypot(dx, dy);
  // stick roughly towards him, 15° off to test the assist
  const a = Math.atan2(dy, dx) + 0.26;
  const sx = Math.cos(a), sy = Math.sin(a);
  p.fx = sx; p.fy = sy;
  tries++;
  step(w, { x: sx, y: sy, button: true });
  step(w, { x: sx, y: sy, button: false });
  const chosen = w.passTarget;
  if (chosen === t) picked++;
  if (!w.passTarget) { noTarget++; fails.push(`no target ${t.num} from (${bx},${by}) d=${l.toFixed(0)}`); continue; }
  let got = false;
  for (let i = 0; i < 300; i++) {
    const before = w.passesDone;
    const bs = Math.hypot(w.ball.vx, w.ball.vy);
    step(w, { x: sx, y: sy, button: false });
    if (w.passesDone > before) { got = true; arrive.push(bs); break; }
    if (w.resetT > 0) break;
  }
  if (got && w.player === chosen) done++;
  else fails.push(`missed #${t.num} from (${bx},${by}) d=${l.toFixed(0)}`);
}
arrive.sort((a, b) => a - b);
console.log(`${done}/${tries} passes reached the man they were aimed at; ${picked}/${tries} picked the teammate the stick pointed at (15° off); ${noTarget} found no target`);
console.log(`arrival speed ${arrive[0]?.toFixed(1)}–${arrive.at(-1)?.toFixed(1)} m/s, median ${arrive[arrive.length >> 1]?.toFixed(1)}`);
console.log(fails.slice(0, 10).join('\n'));

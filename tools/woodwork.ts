// Posts and crossbar: a shot at the woodwork bounces off it at any pace (it can't pass through a
// post and count as a goal, or as out), one just inside goes in, one just wide goes out.
//   npm run woodwork
import { HALF_L, PITCH } from '../src/sim/constants';
import { createWorld, step, type World } from '../src/sim/world';

const idle = { x: 0, y: 0, button: false };
let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
const gw = PITCH.goalWidth / 2;

/** a shot from 14 m out at (tx, height tz) on one goal line; what happened */
function shoot(end: 1 | -1, tx: number, tz: number, speed: number) {
  const w = createWorld({ match: true }) as World;
  w.setPiece = null; w.restart = null; w.resetT = 0; w.throwIn = null; w.kickNoTouch = null; w.goalKick = null; w.offside = null;
  (w as any).intro = 0;
  // everyone well out of the way
  for (const p of [...w.team, ...w.opp]) { p.x = 30; p.y = 0; }
  w.keeper.x = 30; w.keeper.y = HALF_L - 1;
  if (w.homeKeeper) { w.homeKeeper.x = 30; w.homeKeeper.y = -HALF_L + 1; }
  const b = w.ball;
  const sy = end * (HALF_L - 14), sx = tx * 0.4;
  const dx = tx - sx, dy = end * HALF_L - sy, d = Math.hypot(dx, dy);
  b.x = sx; b.y = sy; b.z = tz; b.vx = (dx / d) * speed; b.vy = (dy / d) * speed; b.vz = 0; b.spin = 0;
  (b as any).struck = true;
  w.lastTouch = end > 0 ? 'us' : 'them';
  const goals0 = w.goals + w.against;
  let post = false, out = false, after = 0;
  for (let i = 0; i < 120; i++) {
    b.z = tz; b.vz = 0; // (held at the height, to test the frame, not the flight)
    step(w, idle);
    if (w.events.includes('post')) post = true;
    if (w.events.includes('out')) out = true;
    if (w.goals + w.against > goals0 || out) break;
    // (after it comes off the woodwork, a few more steps: it mustn't then be given as a goal or out)
    if (post && ++after > 12) break;
  }
  return { goal: w.goals + w.against > goals0, post, out };
}

for (const end of [1, -1] as const) {
  const name = end > 0 ? "their goal" : 'your goal';
  let throughPost = 0, missedPost = 0, n = 0, inOff = 0;
  for (const speed of [12, 20, 28, 34, 40]) for (const side of [-1, 1]) for (const off of [-0.12, -0.05, 0, 0.05, 0.12]) {
    const r = shoot(end, side * (gw + off), 0.5, speed);
    n++;
    // (a square hit, at the middle of the post, comes back out: not a goal, not out of play;
    //  one that catches the inside of the post can go in off it, the outside out of play)
    if (Math.abs(off) <= 0.05 && (r.goal || r.out)) throughPost++;
    if (off < -0.1 && r.goal) inOff++;
    if (!r.post) missedPost++;
  }
  check(throughPost === 0 && missedPost === 0, `${name}: shots at the post bounce off it at any pace (${n} shots: ${throughPost} then given as a goal or out, ${n - missedPost} hit the post, ${inOff} went in off the inside of it)`);
  let ins = 0, wides = 0, m = 0;
  for (const speed of [15, 30, 40]) for (const side of [-1, 1]) {
    m++;
    if (shoot(end, side * (gw - 0.3), 0.5, speed).goal) ins++;
    const r = shoot(end, side * (gw + 0.3), 0.5, speed);
    if (r.out && !r.post && !r.goal) wides++;
  }
  check(ins === m && wides === m, `${name}: just inside the post is a goal (${ins}/${m}), just wide is out (${wides}/${m})`);
  let bar = 0, k = 0;
  for (const speed of [15, 30, 40]) for (const x of [-2, 0, 2]) { k++; const r = shoot(end, x, PITCH.goalHeight + 0.05, speed); if (r.post && !r.goal) bar++; }
  check(bar === k, `${name}: shots at the crossbar come off it (${bar}/${k})`);
}
console.log(bad ? `${bad} problems` : 'all woodwork checks passed');
process.exit(bad ? 1 : 0);

// Winning the ball back: when Rovers have it, is the man you're put on the one who can get in the
// way (goal-side, on the carrier's path), not just the nearest one who's often behind him? And do
// the challenges you make win it often enough? CPU plays your side (it presses with whoever it's
// given, like you would), same seeds and systems at each level.
//   npm run winback            (MATCHES, default 8; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type World, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 8);
const HALF = Number(process.env.HALF ?? 240);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };

// (a local copy of the cut-off measure, so the same yardstick can be run on older builds)
const SPEED = 7;
function cut(t: Player, c: Player) {
  const gx = -c.x, gy = -HALF_L - c.y, gl = Math.hypot(gx, gy) || 1;
  let hx = gx / gl, hy = gy / gl;
  const v = Math.hypot(c.vx, c.vy);
  if (v > 1) { hx = hx * 0.5 + (c.vx / v) * 0.5; hy = hy * 0.5 + (c.vy / v) * 0.5; const hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl; }
  const cs = Math.max(v, 4.5);
  for (let s = 0; s <= 3; s += 0.1) {
    const sx = c.x + hx * cs * s, sy = c.y + hy * cs * s;
    if (Math.abs(sy) > HALF_L) break;
    if (Math.hypot(sx + hx * 0.8 - t.x, sy + hy * 0.8 - t.y) / SPEED <= s + 0.1) return s;
  }
  return 3 + Math.hypot(c.x - t.x, c.y - t.y) / SPEED;
}

let frames = 0, goalSide = 0, bestish = 0, dist = 0, won = 0, tackles = 0, sa = 0, ga = 0, switches = 0, poss = 0;
for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.rng = 7300 + m * 17; w.halfLen = HALF; w.oppSystem = SYSTEM_ORDER[m % SYSTEM_ORDER.length]; w.difficulty = 'normal';
  const pilot = newAutopilot();
  let hadIt = false;
  while (w.phase !== 'full') {
    step(w, cpuInput(w, pilot));
    for (const e of w.events) { if (e === 'tackle') tackles++; if (e === 'switch' && w.oppCarrier) switches++; }
    const c = w.oppCarrier;
    if (c && w.opp.includes(c) && !w.throwIn && !w.setPiece) {
      if (!hadIt) poss++;
      frames++;
      const p = w.player;
      if (p.y < c.y - 0.3) goalSide++;
      dist += Math.hypot(p.x - c.x, p.y - c.y);
      let mn = Infinity;
      for (const t of w.team) mn = Math.min(mn, cut(t, c));
      if (cut(p, c) <= mn + 0.3) bestish++;
    }
    hadIt = !!c;
  }
  won += w.wonBack; sa += w.stats.them.shots; ga += w.against;
}
const pc = (a: number) => `${((a / frames) * 100).toFixed(0)}%`;
console.log(`Rovers on the ball ${(frames / 60 / N).toFixed(0)} s a match (${(poss / N).toFixed(0)} spells)`);
console.log(`  you're on a man goal-side of the carrier ${pc(goalSide)} of the time; the best-placed man (or near enough) ${pc(bestish)}`);
console.log(`  your man is ${(dist / frames).toFixed(1)} m from the carrier on average · switches while they have it ${(switches / N).toFixed(0)} a match`);
console.log(`  challenges ${(tackles / N).toFixed(0)} a match · won back ${(won / N).toFixed(1)} a match · Rovers shots ${(sa / N).toFixed(1)}, goals ${(ga / N).toFixed(1)}`);
check(bestish / frames > 0.75, `you're on the man best placed to win it back most of the time (${pc(bestish)})`);
check(goalSide / frames > 0.5, `you're usually goal-side of their carrier (${pc(goalSide)})`);
check(switches / N < 120, `control doesn't flick between men (${(switches / N).toFixed(0)} switches a match while they have it)`);

// the switch button: with their man on the ball, E puts you on someone else (the best placed if you weren't)
{
  const w = createWorld({ match: true }) as World; w.setPiece = null;
  const c = w.opp.find((o) => o.num === 8)!;
  c.x = 0; c.y = 0; c.vx = 0; c.vy = 0;
  w.ball.x = 0; w.ball.y = -0.5; w.ball.struck = false; w.oppCarrier = c; w.lastTouch = 'them';
  // you're on a forward well behind him; a centre-back stands between him and goal
  const fwd = w.team.find((t) => t.num === 9)!, cb = w.team.find((t) => t.num === 5)!;
  fwd.x = 2; fwd.y = 12; cb.x = 1; cb.y = -14;
  w.player = fwd; w.switchCool = 5;
  step(w, { x: 0, y: 0, button: false, swap: true });
  const first = w.player;
  step(w, { x: 0, y: 0, button: false, swap: true }); // held: no second switch
  const held = w.player === first;
  step(w, { x: 0, y: 0, button: false }); step(w, { x: 0, y: 0, button: false, swap: true });
  check(first !== fwd && first.y < c.y, `E takes you off the man behind the ball to one goal-side (#${fwd.num} → #${first.num})`);
  check(held && w.player !== first, 'holding it switches once; pressing again moves on to the next');
}
process.exit(bad ? 1 : 0);

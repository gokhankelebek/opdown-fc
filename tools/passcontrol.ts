// After a pass the stick belongs to the receiver: control switches at once, there's no aftertouch
// on the pass, and the receiver gets to the ball whether you leave the stick, keep holding it the
// way you passed, or steer him towards it yourself.
import { createWorld, step, type InputState, type World } from '../src/sim/world';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };

/** you (#8) at the centre with the ball, a teammate somewhere; pass to him and play it out */
function trial(tx: number, ty: number, after: (w: World, recv: { x: number; y: number }) => InputState) {
  const w = createWorld();
  const p = w.player, b = w.ball;
  const mate = w.team.find((t) => t !== p)!;
  for (const t of w.team) if (t !== p && t !== mate) { t.x = -30; t.y = -40; }
  for (const o of w.opp) { o.x = 30; o.y = -40; }
  p.x = 0; p.y = 0; p.fx = tx; p.fy = ty; mate.x = tx * 16; mate.y = ty * 16;
  const l = Math.hypot(tx, ty); const dir = { x: tx / l, y: ty / l };
  b.x = p.x + dir.x * 0.5; b.y = p.y + dir.y * 0.5; b.vx = b.vy = 0;
  for (let i = 0; i < 20; i++) step(w, { x: 0, y: 0, button: false });
  b.x = p.x + dir.x * 0.5; b.y = p.y + dir.y * 0.5;
  step(w, { x: dir.x, y: dir.y, button: true });
  step(w, { x: dir.x, y: dir.y, button: false });
  const switched = w.player === mate;
  const spin0 = b.spin;
  let got = false, maxSpin = 0;
  for (let i = 0; i < 180; i++) {
    step(w, after(w, mate));
    maxSpin = Math.max(maxSpin, Math.abs(b.spin - spin0));
    if (!b.struck && Math.hypot(b.x - mate.x, b.y - mate.y) < 1.2 && w.player === mate) { got = true; break; }
  }
  return { switched, got, maxSpin };
}

const dirs = [[0, 1], [1, 0.3], [-1, 0.5], [0.4, -1]];
const modes: [string, (dir: number[]) => (w: World, r: { x: number; y: number }) => InputState][] = [
  ['stick left alone', () => () => ({ x: 0, y: 0, button: false })],
  ['stick still held the way you passed', (d) => () => ({ x: d[0], y: d[1], button: false })],
  ['you steer him towards the ball', () => (w, r) => { const dx = w.ball.x - r.x, dy = w.ball.y - r.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l, button: false }; }],
  ['stick waggled sideways (used to bend it)', (d) => (w) => ({ x: -d[1] * Math.sin(w.t * 9), y: d[0] * Math.sin(w.t * 9), button: false })],
];
for (const [name, mk] of modes) {
  let sw = 0, got = 0, bend = 0;
  for (const d of dirs) {
    const r = trial(d[0], d[1], mk(d));
    if (r.switched) sw++;
    if (r.got) got++;
    bend = Math.max(bend, r.maxSpin);
  }
  check(sw === dirs.length, `${name}: control goes to the receiver at once (${sw}/${dirs.length})`);
  // waggling steers him off line on purpose, so only the bend is checked there
  if (!name.startsWith('stick waggled')) check(got === dirs.length, `${name}: he gets the ball (${got}/${dirs.length})`);
  check(bend < 0.01, `${name}: the stick doesn't bend the pass (spin ${bend.toFixed(3)})`);
}
console.log(failures ? `\n${failures} problems` : '\nall pass-control checks passed');
process.exit(failures ? 1 : 0);

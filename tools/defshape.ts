// The back line's shape out of possession (npm run defshape). CPU vs CPU matches against every
// Rovers system; twice a second, while one side has the ball in open play, the other side's back
// line (centre-backs and full-backs) is measured in its own frame (own goal at the bottom):
// (the back line: the men whose defensive slot is the deepest band: the back four, or three
//  centre-backs and two wing-backs)
//   step     how uneven the line is front to back (the deepest to the highest, leaving out the
//            one man who has stepped out to the ball)      target: under ~5 m
//   width    touchline to touchline it covers                target: about the box (35-42 m)
//   gap      the biggest hole between neighbours across     target: under ~15 m
//   shift    how far the line's middle moves with the ball  target: about half the ball's x
//   tuck     the far full-back's distance from the middle   target: under ~18 m (inside the box)
//   corner   a full-back down by the corner flag while the ball is nowhere near
//   ahead    back-line men higher up the pitch than the ball (out of the play)
// Only once the defending side has had 3 s to get back into shape after losing the ball.
// Principles (FIFA Training Centre, coachbetter): the back four moves as a unit, shifts to the
// ball's side, the far side tucks in, distances 12-15 m, the line about the width of the box.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, playerRole, backLineOf, SYSTEM_ORDER, type World, type Side, type Player } from '../src/sim/world';
import { HALF_L, HALF_W } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 3);
type Acc = { n: number; step: number; width: number; gap: number; shiftNum: number; shiftDen: number; tuck: number; tuckN: number; corner: number; ahead: number; gapBig: number; stepBig: number };
const acc = (): Acc => ({ n: 0, step: 0, width: 0, gap: 0, shiftNum: 0, shiftDen: 0, tuck: 0, tuckN: 0, corner: 0, ahead: 0, gapBig: 0, stepBig: 0 });
const res: Record<string, Record<string, Acc>> = { us: {}, them: {} };
const bucket = (bx: number, by: number) => `${by < -HALF_L / 3 ? 'own third' : by < HALF_L / 3 ? 'middle   ' : 'far third'} ${Math.abs(bx) > 15 ? 'wide   ' : 'central'}`;

function measure(w: World, side: Side) {
  const s = side === 'us' ? 1 : -1;
  const line = backLineOf(w, side);
  if (line.length < 3) return;
  const bx = w.ball.x * s, by = w.ball.y * s;
  // (the outer two of the line are the full-backs, whatever the system calls them)
  const pts = line.map((p, i) => ({ p, x: p.x * s, y: p.y * s, fb: i === 0 || i === line.length - 1 }));
  // the one who has gone to the ball (nearest it, within 7 m) is allowed out of the line
  let out: (typeof pts)[number] | null = null, od = 7;
  for (const q of pts) { const d = Math.hypot(q.x - bx, q.y - by); if (d < od) { od = d; out = q; } }
  const rest = pts.filter((q) => q !== out);
  const ys = rest.map((q) => q.y), xs = pts.map((q) => q.x).sort((a, b) => a - b);
  const a = (res[side][bucket(bx, by)] ??= acc());
  a.n++;
  const st = Math.max(...ys) - Math.min(...ys);
  a.step += st; if (st > 8) a.stepBig++;
  a.width += xs[xs.length - 1] - xs[0];
  let g = 0; for (let i = 1; i < xs.length; i++) g = Math.max(g, xs[i] - xs[i - 1]);
  a.gap += g; if (g > 18) a.gapBig++;
  const mx = xs.reduce((u, v) => u + v, 0) / xs.length;
  a.shiftNum += mx * bx; a.shiftDen += bx * bx;
  // the full-back on the far side from the ball
  if (Math.abs(bx) > 12) {
    const far = pts.filter((q) => q.fb && Math.sign(q.x) === -Math.sign(bx));
    for (const f of far) { a.tuck += Math.abs(f.x); a.tuckN++; }
  }
  for (const q of pts) {
    if (q.fb && Math.abs(q.x) > HALF_W - 10 && q.y < -HALF_L + 14 && Math.hypot(q.x - bx, q.y - by) > 15) a.corner++;
    if (q !== out && q.y > by + 2) a.ahead++;
  }
}

for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true });
  w.oppSystem = id; w.rng = 7100 + m * 37 + id.length * 3; w.halfLen = 180;
  const pilot = newAutopilot();
  let s = 0, owner = '', since = 0;
  while (w.phase !== 'full' && s < 60 * 800) {
    step(w, cpuInput(w, pilot)); s++;
    // (only once the defending side has had 3 s to get organised after losing it)
    const o = w.oppCarrier ? 'them' : w.lastTouch;
    if (o !== owner) { owner = o; since = w.t; }
    if (w.t - since < 3) continue;
    if (s % 30 || w.restart || w.setPiece || w.throwIn || w.resetT > 0 || w.phase !== 'play') continue;
    if (w.keeper.holding || w.homeKeeper?.holding) continue;
    if (w.oppCarrier) measure(w, 'us');
    else if (w.lastTouch === 'us' && !w.ball.struck && Math.hypot(w.ball.x - w.player.x, w.ball.y - w.player.y) < 1.5) measure(w, 'them');
  }
}

const f = (v: number, d = 1) => v.toFixed(d).padStart(5);
for (const side of ['us', 'them'] as const) {
  console.log(`\n${side === 'us' ? 'YOUR back line (Rovers on the ball)' : 'ROVERS back line (you on the ball)'}`);
  console.log('ball                 samples  step  >8m%  width   gap >18m%  shift  tuck  corner%  ahead/sample');
  const tot = acc();
  for (const [k, a] of Object.entries(res[side]).sort()) {
    console.log(`${k}  ${String(a.n).padStart(6)}  ${f(a.step / a.n)} ${f((100 * a.stepBig) / a.n, 0)}  ${f(a.width / a.n)} ${f(a.gap / a.n)} ${f((100 * a.gapBig) / a.n, 0)}  ${a.shiftDen ? f(a.shiftNum / a.shiftDen, 2) : '   - '} ${a.tuckN ? f(a.tuck / a.tuckN) : '   - '}  ${f((100 * a.corner) / a.n, 1)}     ${f(a.ahead / a.n, 2)}`);
    for (const key of Object.keys(tot) as (keyof Acc)[]) tot[key] += a[key];
  }
  const a = tot;
  console.log(`ALL                  ${String(a.n).padStart(6)}  ${f(a.step / a.n)} ${f((100 * a.stepBig) / a.n, 0)}  ${f(a.width / a.n)} ${f(a.gap / a.n)} ${f((100 * a.gapBig) / a.n, 0)}  ${f(a.shiftNum / a.shiftDen, 2)} ${f(a.tuck / a.tuckN)}  ${f((100 * a.corner) / a.n, 1)}     ${f(a.ahead / a.n, 2)}`);
}

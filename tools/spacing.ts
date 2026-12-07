// Spacing / area control: are players spread over the pitch like a real team, or do they
// bunch up on top of each other? Measured over full matches for both teams.
import { createWorld, step, SYSTEM_ORDER, type Player, type SystemId, type World } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 3);
/** "bunched": three teammates all within this of one of them */
const R = Number(process.env.R ?? 3);
function bot(w: World, s: number) {
  // your free kick / corner / penalty / kick-off: give them a second to set up, then tap it (kick-off back to a midfielder, a cross from a corner; a penalty is always a shot)
  if (w.setPiece) {
    const sp = w.setPiece;
    if (sp.team !== 'us' || sp.t < 1.2) return { x: 0, y: 0, button: false };
    // in range of goal (a penalty, or a free kick within 28 m): hold to shoot for a corner
    const gd = Math.hypot(w.ball.x, HALF_L - w.ball.y);
    if (sp.kind === 'penalty' || (sp.kind === 'free' && gd < 28 && Math.abs(w.ball.x) < 16)) {
      const gx = (w.ball.x > 0 ? -2.6 : 2.6) - w.ball.x, gy = HALF_L - w.ball.y, gl = Math.hypot(gx, gy);
      return { x: gx / gl, y: gy / gl, button: (s % 40) < 22 };
    }
    return { x: sp.kind === 'corner' ? -Math.sign(w.ball.x) * 0.95 : sp.kind === 'kickoff' ? 0.5 : 0.1, y: sp.kind === 'corner' ? -0.3 : sp.kind === 'kickoff' ? -1 : 1, button: (s % 20) < 3 };
  }
  // your throw-in: give the runners a second, then tap it to the man up the line
  if (w.throwIn) return w.throwIn.team === 'us' && w.throwIn.t > 1.2 ? { x: 0, y: 1, button: (s % 20) < 3 } : { x: 0, y: 0, button: false };
  // your pass on its way: leave the stick, the receiver goes to meet it
  if (w.passTarget === w.player && w.ball.struck) return { x: 0, y: 0, button: false };
  const p = w.player, b = w.ball;
  const toBall = Math.hypot(b.x - p.x, b.y - p.y);
  const ours = !b.struck && !w.oppCarrier && toBall < 1.3;
  if (ours) {
    // dribble at goal, dodging the nearest defender; shoot from 20 m; pass when closed down
    let gx = -p.x * 0.6, gy = HALF_L - p.y;
    let near = 99;
    for (const d of w.opp) {
      const dx = p.x - d.x, dy = p.y - d.y, dd = Math.hypot(dx, dy);
      near = Math.min(near, dd);
      if (dd < 5 && d.y > p.y) { gx += (dx / dd) * 12; }
    }
    const gl = Math.hypot(gx, gy) || 1;
    const dist = Math.hypot(p.x, HALF_L - p.y);
    let button = false;
    if (dist < 20) { button = (s % 40) < 24; return { x: gx / gl, y: gy / gl, button }; } // hold ~0.4 s → shot
    // closed down: look for a free teammate (not behind you) and tap a pass at him
    if (near < 3) {
      let best = null as null | { x: number; y: number }, bs = -1e9;
      for (const t of w.team) {
        if (t === p) continue;
        let open = 99;
        for (const d of w.opp) open = Math.min(open, Math.hypot(d.x - t.x, d.y - t.y));
        const sc = open + (t.y - p.y) * 0.2;
        if (open > 3.5 && t.y > p.y - 8 && sc > bs) { bs = sc; best = { x: t.x - p.x, y: t.y - p.y }; }
      }
      if (best) { const l = Math.hypot(best.x, best.y) || 1; return { x: best.x / l, y: best.y / l, button: (s % 24) < 4 }; }
    }
    return { x: gx / gl, y: gy / gl, button };
  }
  // otherwise go for the ball (and tackle when close)
  const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1;
  const button = !!w.oppCarrier && toBall < 1.6 && (s % 45) === 0; // a human doesn't hammer the button
  return { x: dx / l, y: dy / l, button };
}


const why = new Map<string, number>();
export interface Spacing { clumpPct: number; pairs: number; nearBall: number; minGap: number }
function measure(): Record<'us' | 'them', Spacing> {
  const acc = { us: { clump: 0, pairs: 0, near: 0, gap: 0 }, them: { clump: 0, pairs: 0, near: 0, gap: 0 } };
  let frames = 0;
  for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
    const w: World = createWorld({ match: true });
    w.oppSystem = id as SystemId; w.rng = 2024 + m * 17;
    let s = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      step(w, bot(w, s)); s++;
      if (w.phase !== 'play' || w.resetT > 0 || w.throwIn || w.restart) continue;
      if (s % 6) continue;
      frames++;
      const b = w.ball;
      for (const [side, list] of [['us', w.team], ['them', w.opp]] as const) {
        let clump = false, pairs = 0, near = 0, gapSum = 0;
        for (const p of list) {
          let close = 0, nearest = Infinity;
          for (const q of list) {
            if (q === p) continue;
            const d = Math.hypot(p.x - q.x, p.y - q.y);
            nearest = Math.min(nearest, d);
            if (d < R) close++;
            if (d < 2 && p.num < q.num) pairs++;
          }
          if (close >= 2 && !clump) {
            clump = true; // 3 of them inside a few metres
            const grp = list.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4);
            const tag = (q: Player) => (q === w.player ? 'YOU' : q === w.oppCarrier ? 'CARRIER' : q.why || '?');
            const key = `${side} ${Math.hypot(p.x - b.x, p.y - b.y) < 6 ? 'near ball' : 'off ball'}${(side === 'us' ? -1 : 1) * p.y > HALF_L - 18 ? ' (own box)' : ''}: ` + grp.map(tag).sort().join(' + ');
            why.set(key, (why.get(key) ?? 0) + 1);
          }
          gapSum += nearest;
          if (Math.hypot(p.x - b.x, p.y - b.y) < 6) near++;
        }
        const a = acc[side];
        if (clump) a.clump++;
        a.pairs += pairs; a.near += near; a.gap += gapSum / list.length;
      }
    }
  }
  const f = (a: typeof acc.us): Spacing => ({ clumpPct: (100 * a.clump) / frames, pairs: a.pairs / frames, nearBall: a.near / frames, minGap: a.gap / frames });
  return { us: f(acc.us), them: f(acc.them) };
}
const r = measure();
if (process.env.WHY) for (const [k, v] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(v).padStart(4), k);
for (const side of ['us', 'them'] as const) {
  const x = r[side];
  console.log(`${side === 'us' ? 'TFC   ' : 'Rovers'}  3+ bunched within ${R} m: ${x.clumpPct.toFixed(1)}% of the time · pairs closer than 2 m: ${x.pairs.toFixed(2)} · players within 6 m of the ball: ${x.nearBall.toFixed(2)} · average gap to nearest teammate: ${x.minGap.toFixed(1)} m`);
}
let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
for (const side of ['us', 'them'] as const) {
  const x = r[side], who = side === 'us' ? 'your team' : 'Rovers';
  check(x.clumpPct < 3, `${who}: three bunched within ${R} m under 3% of the time (${x.clumpPct.toFixed(1)}%)`);
  check(x.pairs < 0.1, `${who}: two on top of each other rarely (${x.pairs.toFixed(2)} pairs at a time)`);
  check(x.nearBall < 3, `${who}: fewer than 3 near the ball on average (${x.nearBall.toFixed(2)})`);
  check(x.minGap > 7, `${who}: average gap to the nearest teammate over 7 m (${x.minGap.toFixed(1)} m)`);
}
console.log(failures ? `\n${failures} problems` : '\nall spacing checks passed');
process.exit(failures ? 1 : 0);

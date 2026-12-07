// Rovers' attacking moves (counter, blind-side run + through ball, false-9 rotation, flank overload + cutback,
// switch + 1v1 isolation, crosses): how often each system uses each, and the shots and goals they make.
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, systemInfo, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 12); // (5, and then 8, left the crosses-by-system comparison too noisy: 3 crosses either way flipped it)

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

const KINDS = ['counter', 'blind', 'through', 'rotation', 'overload', 'cutback', 'switch', 'isolation', 'crossBall'];
const SHOT_KINDS = ['counter', 'blind', 'rotation', 'overload', 'cutback', 'switch', 'isolation', 'cross'];
const score: Record<string, string> = {};
const per: Record<string, { counts: Record<string, number>; shots: Record<string, number>; goals: Record<string, number>; totalShots: number; totalGoals: number }> = {};
for (const id of SYSTEM_ORDER) {
  const acc = { counts: {} as Record<string, number>, shots: {} as Record<string, number>, goals: {} as Record<string, number>, totalShots: 0, totalGoals: 0 };
  for (let m = 0; m < N; m++) {
    const w: World = createWorld({ match: true });
    w.oppSystem = id as SystemId;
    w.rng = 777 + m * 59;
    let s = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) { step(w, bot(w, s)); s++; }
    for (const [k, v] of Object.entries(w.moveCounts)) acc.counts[k] = (acc.counts[k] ?? 0) + v;
    for (const [k, v] of Object.entries(w.moveShots)) acc.shots[k] = (acc.shots[k] ?? 0) + v;
    for (const [k, v] of Object.entries(w.moveGoals)) acc.goals[k] = (acc.goals[k] ?? 0) + v;
    acc.totalShots += w.oppShots; acc.totalGoals += w.against;
  }
  per[id] = acc;
  score[id] = `${acc.totalGoals}`;
}
const f = (v: number | undefined) => ((v ?? 0) / N).toFixed(1).padStart(9);
console.log(`Rovers' attacking moves started, per match (${N} matches per system)\n`);
console.log('system'.padEnd(24) + KINDS.map((k) => k.padStart(9)).join(''));
for (const id of SYSTEM_ORDER) console.log(systemInfo(id).name.padEnd(24) + KINDS.map((k) => f(per[id].counts[k])).join('') + `   Rovers goals ${per[id].totalGoals}, shots ${per[id].totalShots}`);
console.log(`\nShots (goals) by move, all systems together; the rest of their shots came from ordinary play and set pieces`);
const allShots: Record<string, number> = {}, allGoals: Record<string, number> = {};
let ts = 0, tg = 0;
for (const id of SYSTEM_ORDER) {
  for (const [k, v] of Object.entries(per[id].shots)) allShots[k] = (allShots[k] ?? 0) + v;
  for (const [k, v] of Object.entries(per[id].goals)) allGoals[k] = (allGoals[k] ?? 0) + v;
  ts += per[id].totalShots; tg += per[id].totalGoals;
}
console.log(SHOT_KINDS.map((k) => `${k} ${allShots[k] ?? 0} (${allGoals[k] ?? 0})`).join(' · ') + `   — of ${ts} shots, ${tg} goals`);

let failures = 0;
const check = (ok: boolean, what: string) => { if (!ok) failures++; console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); };
const all: Record<string, number> = {};
for (const id of SYSTEM_ORDER) for (const [k, v] of Object.entries(per[id].counts)) all[k] = (all[k] ?? 0) + v;
const missing = KINDS.filter((k) => !all[k]);
check(missing.length === 0, `every move happens${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
check(Object.values(allShots).filter((v) => v > 0).length >= 5, 'shots come from at least five different moves');
const c = (id: string, k: string) => per[id].counts[k] ?? 0;
check(c('press', 'counter') + c('midblock', 'counter') > 2 * c('positional', 'counter'), 'the press and the mid-block counter far more than positional play');
const share = (id: string) => (c(id, 'rotation') + c(id, 'overload')) / Math.max(1, ['counter', 'blind', 'rotation', 'overload', 'switch', 'crossBall'].reduce((a, k) => a + c(id, k), 0));
check(share('positional') >= Math.max(share('press'), share('midblock'), share('direct')), `rotations and overloads make up the biggest share of positional play's moves (${(100 * share('positional')).toFixed(0)}% vs ${['press', 'midblock', 'direct'].map((id) => (100 * share(id)).toFixed(0) + '%').join(', ')})`);
check(c('direct', 'crossBall') + c('midblock', 'crossBall') >= c('positional', 'crossBall') + c('press', 'crossBall'), 'the direct side and the wing-back side put the most crosses in');
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');

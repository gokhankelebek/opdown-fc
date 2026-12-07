// The final third (npm run finalthird): where shots come from, whether the attack gets into the
// box, cut-backs, and whether the defending side keeps its lines apart. CPU vs CPU against every
// Rovers system, each side in its own attacking frame (up the pitch).
//   in box        share of shots from inside the box (real: about 60-65%, Opta)
//   dist          average shot distance (real: about 16-17 m)
//   rushed        shots from outside the box with nobody of theirs (outfield) goal side within 6 m
//                 of the line to goal: he could have run on and gone one-on-one
//   cut-backs     passes from near the byline (last 12 m, out wide of the posts) back to a man in the box
//   crosses       balls into the box from wide in the air
//   final third   share of possession time with the ball in the final third
//   box touches   receptions in the other side's box, per match
//   mixing        while defending outside its box: midfielders and forwards level with or behind
//                 their own back line (the lines aren't lines), per sample
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, playerRole, backLineOf, SYSTEM_ORDER, type World, type Side, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 2);
type A = { shots: number; inBox: number; dist: number; rushed: number; cut: number; cross: number; poss: number; ft: number; box: number; mixN: number; mix: number; goals: number; byline: number };
const mk = (): A => ({ shots: 0, inBox: 0, dist: 0, rushed: 0, cut: 0, cross: 0, poss: 0, ft: 0, box: 0, mixN: 0, mix: 0, goals: 0, byline: 0 });
const R: Record<Side, A> = { us: mk(), them: mk() };
const other = (s: Side): Side => (s === 'us' ? 'them' : 'us');
const inBox = (x: number, d: number) => d > HALF_L - 16.5 && Math.abs(x) < 20.16;

function shotAt(w: World, side: Side, p: Player | null) {
  if (!p) return;
  const s = side === 'us' ? 1 : -1, x = p.x * s, d = p.y * s;
  const r = R[side]; r.shots++;
  const dist = Math.hypot(x, HALF_L - d); r.dist += dist;
  if (inBox(x, d)) { r.inBox++; return; }
  // anyone of theirs (outfield) goal side of him, near the line to goal?
  const defs = side === 'us' ? w.opp : w.team;
  let blocked = false;
  for (const o of defs) {
    const ox = o.x * s, oy = o.y * s;
    if (oy <= d) continue;
    const t = Math.max(0, Math.min(1, ((ox - x) * (0 - x) + (oy - d) * (HALF_L - d)) / (dist * dist)));
    if (Math.hypot(ox - (x + (0 - x) * t), oy - (d + (HALF_L - d) * t)) < 6) { blocked = true; break; }
  }
  if (!blocked) r.rushed++;
}

const SYS = process.env.SYS ? SYSTEM_ORDER.filter((x) => x === process.env.SYS) : SYSTEM_ORDER;
for (const id of SYS) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }); w.oppSystem = id; w.rng = 6300 + m * 29 + id.length; w.halfLen = 180;
  const pilot = newAutopilot();
  let s = 0, pend: { side: Side; x: number; d: number; z: boolean } | null = null, holder: Player | null = null;
  while (w.phase !== 'full' && s < 60 * 800) {
    step(w, cpuInput(w, pilot)); s++;
    for (const e of w.events) {
      if (e === 'shot' || e === 'volley' || e === 'header') { if (w.lastKick === 'shot' || e !== 'header') shotAt(w, 'us', w.kicker ?? w.player); }
      if (e === 'oppShot') shotAt(w, 'them', w.lastOppShooter);
      if (e === 'pass' || e === 'oppPass') {
        const side: Side = e === 'pass' ? 'us' : 'them', sg = side === 'us' ? 1 : -1;
        pend = { side, x: w.prevBallX * sg, d: w.prevBallY * sg, z: w.ball.vz > 3 };
      }
      if (pend && (e === 'receive' || e === 'oppBall')) {
        const side: Side = e === 'receive' ? 'us' : 'them', sg = side === 'us' ? 1 : -1;
        const r = side === 'us' ? w.player : w.oppCarrier;
        if (r && side === pend.side) {
          const rx = r.x * sg, rd = r.y * sg;
          if (pend.d > HALF_L - 12 && Math.abs(pend.x) > 5 && rd < pend.d && inBox(rx, rd)) R[side].cut++;
          if (pend.z && Math.abs(pend.x) > 18 && pend.d > HALF_L - 35 && inBox(rx, rd)) R[side].cross++;
          if (inBox(rx, rd)) R[side].box++;
        }
        pend = null;
      }
    }
    if (w.restart || w.setPiece || w.throwIn || w.resetT > 0 || w.phase !== 'play') continue;
    // possession and where the ball is
    const h = w.oppCarrier ?? (!w.ball.struck && w.lastTouch === 'us' && Math.hypot(w.ball.x - w.player.x, w.ball.y - w.player.y) < 1.3 ? w.player : null);
    if (h) {
      const side: Side = w.team.includes(h) ? 'us' : 'them', sg = side === 'us' ? 1 : -1;
      R[side].poss++;
      const bd = w.ball.y * sg;
      if (bd > HALF_L / 3) R[side].ft++;
      if (h !== holder && bd > HALF_L - 8 && Math.abs(w.ball.x) > 10) R[side].byline++;
      holder = h;
      // the side without it: midfielders and forwards mixed into its back line?
      if (s % 30 === 0) {
        const def = other(side), dg = def === 'us' ? 1 : -1;
        const line = backLineOf(w, def);
        const ballOwnDepth = w.ball.y * dg;
        if (line.length && !(ballOwnDepth < -HALF_L + 18 && Math.abs(w.ball.x) < 22)) {
          const L = line.map((p) => p.y * dg).sort((a, b) => a - b)[Math.floor(line.length / 2)];
          const others = (def === 'us' ? w.team : w.opp).filter((p) => !line.includes(p) && !w.sentOff.includes(p) && /^(DM|CM|AM|W|ST)$/.test(playerRole(w, def, p)));
          R[def].mixN++;
          R[def].mix += others.filter((p) => p.y * dg < L + 3).length;
        }
      }
    }
  }
  R.us.goals += w.goals; R.them.goals += w.against;
}
const M = SYS.length * N;
const f = (v: number, d = 1) => v.toFixed(d).padStart(6);
console.log(`${M} matches (6-minute halves), CPU vs CPU`);
console.log('        shots/m  in box   dist  rushed/m  byline/m  cut-backs/m  crosses/m  final third  box touches/m  mixing  goals/m');
for (const side of ['us', 'them'] as const) {
  const r = R[side];
  console.log(`${side === 'us' ? 'YOU   ' : 'ROVERS'}  ${f(r.shots / M)}  ${f((100 * r.inBox) / Math.max(1, r.shots), 0)}%  ${f(r.dist / Math.max(1, r.shots))}  ${f(r.rushed / M)}    ${f(r.byline / M)}     ${f(r.cut / M, 2)}      ${f(r.cross / M, 2)}     ${f((100 * r.ft) / Math.max(1, r.poss), 0)}%       ${f(r.box / M)}     ${f(r.mix / Math.max(1, r.mixN), 2)}  ${f(r.goals / M, 2)}`);
}

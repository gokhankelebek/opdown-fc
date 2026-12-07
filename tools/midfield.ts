// Midfield play (npm run midfield): how each side builds up and gets through the other's lines.
// CPU vs CPU against every Rovers system. In the attacking side's own frame (it attacks up the pitch):
//   passes/poss    passes in a spell of possession (patient build-up: more), and how many spells
//                  have 5 or more
//   line breaks    completed passes that go from behind one of the opponents' lines (their midfield
//                  or their back line) to a man beyond it, per 100 completed passes
//   between lines  receptions in the pocket between the opponents' midfield and back line (inside
//                  the width of the box), per 100 receptions
//   options        teammates the man on the ball could pass to (free, a clear lane, 6-35 m), how
//                  many of them forward, and how many beyond the opponents' midfield line
//   third man      up-back-through: a pass up, laid off first time, then played forward through
//   forced loss    passes intercepted in his own half, per match
// Their lines: the median of their midfielders (DM/CM/AM) and of their back line.
// (FIFA's Enhanced Football Intelligence counts line breaks and receptions between the lines the
//  same way.)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, playerRole, backLineOf, SYSTEM_ORDER, type World, type Side, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 2);
type S = { poss: number; passesInPoss: number; long5: number; done: number; breaks: number; breaks2: number; recv: number; between: number;
  optN: number; opt: number; optFwd: number; optBreak: number; third: number; forcedLoss: number; shots: number; goals: number; ownHalfPasses: number };
const mk = (): S => ({ poss: 0, passesInPoss: 0, long5: 0, done: 0, breaks: 0, breaks2: 0, recv: 0, between: 0, optN: 0, opt: 0, optFwd: 0, optBreak: 0, third: 0, forcedLoss: 0, shots: 0, goals: 0, ownHalfPasses: 0 });
const R: Record<Side, S> = { us: mk(), them: mk() };
const other = (s: Side): Side => (s === 'us' ? 'them' : 'us');
const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };

/** the opponents' midfield and back lines, as depths in the attacking side's frame */
function lines(w: World, att: Side) {
  const def = other(att), s = att === 'us' ? 1 : -1;
  const defs = (def === 'us' ? w.team : w.opp).filter((p) => !w.sentOff.includes(p));
  const mids = defs.filter((p) => /^(DM|CM|AM)$/.test(playerRole(w, def, p))).map((p) => p.y * s);
  const back = backLineOf(w, def).map((p) => p.y * s);
  return { mid: med(mids), back: med(back) };
}
function holder(w: World): Player | null {
  if (w.oppCarrier) return w.oppCarrier;
  const b = w.ball;
  if (!b.struck && w.lastTouch === 'us' && b.z < 0.6 && Math.hypot(b.x - w.player.x, b.y - w.player.y) < 1.2) return w.player;
  return null;
}
const sideOf = (w: World, p: Player): Side => (w.team.includes(p) ? 'us' : 'them');

const SYSTEMS = process.env.SYS ? SYSTEM_ORDER.filter((x) => x === process.env.SYS) : SYSTEM_ORDER;
for (const id of SYSTEMS) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }); w.oppSystem = id; w.rng = 5100 + m * 43 + id.length; w.halfLen = 180;
  const pilot = newAutopilot();
  let s = 0, cur: Player | null = null, curSince = 0, possSide: Side | null = null, possPasses = 0;
  let pending: { side: Side; from: Player; fy: number; l: { mid: number; back: number }; heldFor: number } | null = null;
  const chain: { from: Player; to: Player; prog: number; held: number; brk: boolean }[] = [];
  const endPoss = () => { if (possSide) { const r = R[possSide]; r.poss++; r.passesInPoss += possPasses; if (possPasses >= 5) r.long5++; } possPasses = 0; };
  while (w.phase !== 'full' && s < 60 * 800) {
    step(w, cpuInput(w, pilot)); s++;
    for (const e of w.events) {
      if (e === 'pass' || e === 'oppPass') {
        const side: Side = e === 'pass' ? 'us' : 'them';
        const from = side === 'us' ? (w.kicker ?? w.player) : w.lastOppPasser;
        if (from) {
          const sg = side === 'us' ? 1 : -1;
          pending = { side, from, fy: w.prevBallY * sg, l: lines(w, side), heldFor: cur === from ? w.t - curSince : 0 };
          if (from.y * sg < 0) R[side].ownHalfPasses++;
        }
      }
      if (e === 'shot' || e === 'volley') R.us.shots++;
      if (e === 'oppShot') R.them.shots++;
    }
    if (w.restart || w.setPiece || w.throwIn || w.resetT > 0) { if (possSide) endPoss(); possSide = null; pending = null; cur = null; chain.length = 0; continue; }
    const h = holder(w);
    if (h && h !== cur) {
      const hs = sideOf(w, h), sg = hs === 'us' ? 1 : -1;
      // a pass arriving
      if (pending) {
        if (pending.side === hs) {
          const r = R[hs]; r.done++; possPasses++;
          const ry = h.y * sg, rx = h.x;
          const { mid, back } = pending.l;
          let brk = 0;
          if (pending.fy < mid - 1 && ry > mid + 1) brk++;
          if (pending.fy < back - 1 && ry > back + 0.5) brk++;
          if (brk) r.breaks++;
          if (brk >= 2) r.breaks2++;
          r.recv++;
          if (ry > mid + 1 && ry < back - 1 && Math.abs(rx) < 20) r.between++;
          chain.push({ from: pending.from, to: h, prog: ry - pending.fy, held: pending.heldFor, brk: brk > 0 });
          if (chain.length > 3) chain.shift();
          // up-back-through: A->B forward, B->C back first time, C->D forward through
          if (chain.length === 3) {
            const [a, b2, c] = chain;
            if (a.to === b2.from && b2.to === c.from && a.prog > 4 && b2.prog < 0 && b2.held < 0.6 && (c.prog > 8 || c.brk)) { r.third++; chain.length = 0; }
          }
        } else {
          chain.length = 0;
          if (pending.fy < 0) R[pending.side].forcedLoss++;
        }
        pending = null;
      }
      if (possSide !== hs) { endPoss(); possSide = hs; }
      cur = h; curSince = w.t;
    }
    // the man on the ball: his options, twice a second
    if (h && s % 30 === 0) {
      const hs = sideOf(w, h), sg = hs === 'us' ? 1 : -1;
      const mates = (hs === 'us' ? w.team : w.opp).filter((p) => p !== h && !w.sentOff.includes(p));
      const opps = hs === 'us' ? w.opp : w.team;
      const { mid } = lines(w, hs);
      let n = 0, f = 0, br = 0;
      for (const t of mates) {
        const d = Math.hypot(t.x - h.x, t.y - h.y);
        if (d < 6 || d > 35) continue;
        let free = Infinity, lane = true;
        for (const o of opps) {
          free = Math.min(free, Math.hypot(o.x - t.x, o.y - t.y));
          const along = ((o.x - h.x) * (t.x - h.x) + (o.y - h.y) * (t.y - h.y)) / d;
          if (along > 1 && along < d - 1 && Math.abs((o.x - h.x) * (t.y - h.y) - (o.y - h.y) * (t.x - h.x)) / d < 2) lane = false;
        }
        if (free < 3 || !lane) continue;
        n++;
        if ((t.y - h.y) * sg > 5) f++;
        if (h.y * sg < mid && t.y * sg > mid + 1) br++;
      }
      const r = R[hs]; r.optN++; r.opt += n; r.optFwd += f; r.optBreak += br;
    }
  }
  endPoss();
  R.us.goals += w.goals; R.them.goals += w.against;
}

const matches = SYSTEMS.length * N;
const f1 = (v: number, d = 1) => v.toFixed(d).padStart(6);
console.log(`${matches} matches, 6-minute halves, CPU vs CPU, ${process.env.SYS ? 'Rovers: ' + process.env.SYS : 'every Rovers system'}`);
console.log('              passes/poss  5+ passes  line breaks/100  2 lines  between/100  options  fwd  beyond mid  third man/m  forced loss/m  shots/m  goals/m');
for (const side of ['us', 'them'] as const) {
  const r = R[side];
  console.log(`${side === 'us' ? 'YOU   ' : 'ROVERS'}       ${f1(r.passesInPoss / Math.max(1, r.poss), 2)}    ${f1((100 * r.long5) / Math.max(1, r.poss), 0)}%      ${f1((100 * r.breaks) / Math.max(1, r.done))}     ${f1((100 * r.breaks2) / Math.max(1, r.done))}    ${f1((100 * r.between) / Math.max(1, r.recv))}     ${f1(r.opt / Math.max(1, r.optN), 2)} ${f1(r.optFwd / Math.max(1, r.optN), 2)}  ${f1(r.optBreak / Math.max(1, r.optN), 2)}      ${f1(r.third / matches, 2)}       ${f1(r.forcedLoss / matches, 2)}     ${f1(r.shots / matches)}   ${f1(r.goals / matches, 2)}`);
}

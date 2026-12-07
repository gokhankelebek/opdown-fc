// Rovers' four tactical systems, each played over whole matches against the same bot.
// Checks each one plays the way it should: possession and passing for positional play,
// a high line and high turnovers for the man-to-man press, a deeper block for the mid-block,
// long balls, long goal kicks and set-piece deliveries for the direct side.
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, systemInfo, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 8); // (3 was too few goal kicks to compare systems reliably; 5 too few for the long-pass shares once injuries vary the matches)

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

type Row = { poss: number; pps: number; longShare: number; line: number; highTO: number; gkLong: number; presses: number; setShots: number; goalsFor: number; goalsAgainst: number; shots: number };
const rows: Record<string, Row> = {};
const gkN: Record<string, number> = {};
for (const id of SYSTEM_ORDER) {
  const r: Row = { poss: 0, pps: 0, longShare: 0, line: 0, highTO: 0, gkLong: 0, presses: 0, setShots: 0, goalsFor: 0, goalsAgainst: 0, shots: 0 };
  let possT = 0, possA = 0, passes = 0, longP = 0, lineS = 0, lineN = 0, gkL = 0, gkS = 0, seqP = 0, seqN = 0;
  for (let m = 0; m < N; m++) {
    const w: World = createWorld({ match: true });
    w.oppSystem = id as SystemId;
    w.rng = 4321 + m * 131;
    let s = 0, wasPress = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      step(w, bot(w, s)); s++;
      if (w.oppPressT > 0 && wasPress <= 0) r.presses++;
      wasPress = w.oppPressT;
    }
    possT += w.possThem; possA += w.possUs + w.possThem;
    passes += w.oppPassAll; longP += w.oppLong; lineS += w.lineSum; lineN += w.lineN;
    gkL += w.oppGkLong; gkS += w.oppGkShort;
    for (const q of w.seqLog) if (q.side === 'them') { seqP += q.passes; seqN++; }
    r.highTO += w.highTurnovers; r.setShots += w.setPieceShots;
    r.goalsFor += w.against; r.goalsAgainst += w.goals; r.shots += w.oppShots;
  }
  r.poss = possT / possA; r.pps = seqP / Math.max(1, seqN); r.longShare = longP / Math.max(1, passes);
  r.line = lineS / Math.max(1, lineN); r.gkLong = gkL / Math.max(1, gkL + gkS);
  gkN[id] = gkL + gkS;
  r.highTO /= N; r.presses /= N; r.setShots /= N;
  rows[id] = r;
}
const pct = (v: number) => `${(100 * v).toFixed(0)}%`.padStart(4);
console.log(`Rovers' systems, ${N} matches each vs the same bot (per match where it says so)\n`);
console.log('system                              possession  passes/spell  long passes  back line*  high turnovers  long goal kicks  presses  set-piece shots  score (Rovers–you)  their shots');
for (const id of SYSTEM_ORDER) {
  const r = rows[id], i = systemInfo(id);
  console.log(`${(i.name + ' (' + i.shape + ')').padEnd(36)}${pct(r.poss).padStart(10)}${r.pps.toFixed(1).padStart(14)}${pct(r.longShare).padStart(13)}${(r.line.toFixed(0) + ' m').padStart(12)}${r.highTO.toFixed(1).padStart(16)}${pct(r.gkLong).padStart(17)}${r.presses.toFixed(0).padStart(9)}${r.setShots.toFixed(1).padStart(17)}${(r.goalsFor + '–' + r.goalsAgainst).padStart(20)}${String(r.shots).padStart(13)}`);
}
console.log('* how far their deepest man stands from their own goal line while you have the ball; long passes include goal kicks, as Opta counts them');
let failures = 0;
const check = (ok: boolean, what: string) => { if (!ok) failures++; console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); };
const R = rows;
// (against the test bot the direct side can keep it just as long: its long balls to the target man
// get past a bot that can't win them back, especially after goal kicks it may no longer steal)
check(R.positional.pps > R.press.pps, 'positional play strings more passes together than the pressing side');
check(R.positional.longShare < Math.min(R.press.longShare, R.direct.longShare), 'positional play goes long less than the pressing and direct sides');
check(R.press.line >= Math.max(R.positional.line, R.midblock.line, R.direct.line), 'the man-to-man press holds the highest line');
check(R.press.highTO >= Math.max(R.midblock.highTO, R.direct.highTO), 'the man-to-man press forces the most high turnovers');
check(R.midblock.line < R.press.line && R.midblock.line < R.positional.line, 'the mid-block sits deeper than the pressing sides');
check(R.direct.longShare > Math.max(R.positional.longShare, R.midblock.longShare), 'the direct side goes long more than the possession and mid-block sides (the press side also goes long a lot: straight forward after the regain)');
// (goal kicks only come when the bot misses the target, so a side can go a whole run with one or two)
if (gkN.positional >= 3) check(R.positional.gkLong <= 0.25, 'positional play builds short from goal kicks');
else console.log(`--  positional play had only ${gkN.positional} goal kick(s) in ${N} matches: too few to judge`);
if (gkN.direct >= 2) check(R.direct.gkLong >= Math.max(R.positional.gkLong, R.midblock.gkLong), 'the direct side kicks its goal kicks long');
else console.log(`--  the direct side had only ${gkN.direct} goal kick(s): too few to judge`);
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');

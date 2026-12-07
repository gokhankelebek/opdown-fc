// Full-time statistics: plays matches against the test bot and checks the stat sheet adds up
// (goals, shots, passes, possession, xG, scorers, player ratings), then prints one full sheet.
import { HALF_L } from '../src/sim/constants';
import { tally } from '../src/sim/stats';
import { createWorld, step, SYSTEM_ORDER, systemInfo, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 2);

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


let failures = 0;
const bad: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) { failures++; bad.push(what); } };
let sample: World | null = null;
let xgUs = 0, xgThem = 0, gUs = 0, gThem = 0, shotsAll = 0, unresolved = 0, matches = 0;
for (const id of SYSTEM_ORDER) {
  for (let m = 0; m < N; m++) {
    const w: World = createWorld({ match: true });
    w.oppSystem = id as SystemId;
    w.rng = 4242 + m * 31;
    let s = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) { step(w, bot(w, s)); s++; }
    step(w, bot(w, s));
    const st = w.stats;
    tally(st);
    const tag = `${systemInfo(id).name} #${m + 1}`;
    matches++;
    check(st.players.length >= 22, `${tag}: ratings for everyone (${st.players.length})`);
    check(st.us.goals === w.goals && st.them.goals === w.against, `${tag}: goals ${st.us.goals}-${st.them.goals} vs score ${w.goals}-${w.against}`);
    check(st.goals.length === w.goals + w.against, `${tag}: a goal record for every goal`);
    check(st.us.shots === w.shots && st.them.shots === w.oppShots, `${tag}: shots ${st.us.shots}/${st.them.shots} vs ${w.shots}/${w.oppShots}`);
    check(st.us.passes === w.passes && st.us.passesDone === w.passesDone, `${tag}: your passes ${st.us.passesDone}/${st.us.passes} vs ${w.passesDone}/${w.passes}`);
    check(st.them.passesDone <= st.them.passes && st.them.passesDone > st.them.passes * 0.4, `${tag}: Rovers passes ${st.them.passesDone}/${st.them.passes}`);
    check(Math.abs(st.us.poss + st.them.poss - (w.possUs + w.possThem)) < 0.1, `${tag}: possession adds up`);
    for (const t of [st.us, st.them]) check(t.onTarget >= t.goals && t.onTarget + t.blocked <= t.shots, `${tag}: on target ${t.onTarget}, blocked ${t.blocked}, goals ${t.goals}, shots ${t.shots}`);
    const un = st.shots.filter((x) => !x.result).length;
    unresolved += un;
    check(un === 0, `${tag}: ${un} shots without a result`);
    for (const side of ['us', 'them'] as const) {
      const scored = st.players.filter((p) => p.side === side).reduce((a, p) => a + p.goals, 0);
      const ogs = st.goals.filter((g) => g.side === side && g.scorer === 'Own goal').length;
      check(scored + ogs === (side === 'us' ? w.goals : w.against), `${tag}: ${side} scorers add up (${scored} + ${ogs} own goals)`);
    }
    check(st.players.every((p) => p.rating >= 3 && p.rating <= 10), `${tag}: ratings 3-10`);
    xgUs += st.us.xg; xgThem += st.them.xg; gUs += w.goals; gThem += w.against; shotsAll += st.shots.length;
    if (!sample) sample = w;
  }
}
console.log(`${matches} matches: you ${gUs} goals from ${xgUs.toFixed(1)} xG, Rovers ${gThem} from ${xgThem.toFixed(1)} xG; ${shotsAll} shots, ${((xgUs + xgThem) / shotsAll).toFixed(2)} xG per shot`);
const ratio = (gUs + gThem) / Math.max(0.1, xgUs + xgThem);
check(ratio > 0.4 && ratio < 2.5, `goals / xG = ${ratio.toFixed(2)} (should be roughly 1)`);
const per = (xgUs + xgThem) / shotsAll;
check(per > 0.05 && per < 0.4, `xG per shot ${per.toFixed(2)} (real football ~0.1)`);

// one full sheet
const w = sample!, st = w.stats;
const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1e-9, a + b))}%`;
console.log(`\nSample: TFC ${w.goals}-${w.against} Rovers (${systemInfo(w.oppSystem).name})`);
const rows: [string, string | number, string | number][] = [
  ['xG', st.us.xg.toFixed(2), st.them.xg.toFixed(2)],
  ['Possession', pct(st.us.poss, st.them.poss), pct(st.them.poss, st.us.poss)],
  ['Shots', st.us.shots, st.them.shots], ['On target', st.us.onTarget, st.them.onTarget], ['Blocked', st.us.blocked, st.them.blocked],
  ['Big chances', st.us.bigChances, st.them.bigChances],
  ['Passes', `${st.us.passesDone}/${st.us.passes}`, `${st.them.passesDone}/${st.them.passes}`],
  ['Longest move', st.us.longestMove, st.them.longestMove], ['Corners', st.us.corners, st.them.corners],
  ['Tackles won', st.us.tacklesWon, st.them.tacklesWon], ['Interceptions', st.us.interceptions, st.them.interceptions],
  ['Saves', st.us.saves, st.them.saves], ['Fouls', st.us.fouls, st.them.fouls],
];
for (const [k, a, b] of rows) console.log(`${String(a).padStart(8)}  ${k.padEnd(14)}${String(b).padEnd(8)}`);
console.log('goals: ' + st.goals.map((g) => `${g.minute}' ${g.side === 'us' ? 'TFC' : 'ROV'} ${g.scorer}${g.assist ? ' (' + g.assist + ')' : ''}${g.move ? ' [' + g.move + ']' : ''} xG ${g.xg.toFixed(2)}`).join(' · '));
console.log('top 5: ' + st.players.slice(0, 5).map((p) => `${p.name} ${p.rating}`).join(' · '));
const res: Record<string, number> = {};
for (const sh of st.shots) res[sh.result ?? '?'] = (res[sh.result ?? '?'] ?? 0) + 1;
console.log('shot results: ' + JSON.stringify(res));

if (bad.length) for (const b of bad.slice(0, 20)) console.log('BAD ' + b);
console.log(failures ? `\n${failures} problems` : '\nall stats checks OK');
process.exit(failures ? 1 : 0);

// Penalties you take (a target in the goal, a power bar, the chip, a keeper who learns your side),
// penalties you save (your dive), free kicks (the dotted line, the types, the wall jumping) and the
// cup shootout.
import { HALF_L, PITCH } from '../src/sim/constants';
import { createWorld, FK_FULL, PEN_FULL, shootoutWinner, startShootout, step, type InputState, type Restart, type World } from '../src/sim/world';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
const idle: InputState = { x: 0, y: 0, button: false };
const run = (w: World, n: number, inp: InputState = idle) => { for (let i = 0; i < n; i++) step(w, inp); };
const gw = PITCH.goalWidth / 2;

function fresh(seed = 7) {
  const w = createWorld({ match: true });
  w.rng = seed; w.setPiece = null;
  run(w, 20);
  return w;
}
function restart(w: World, r: Restart) {
  w.setPiece = null; w.throwIn = null; w.oppCarrier = null;
  w.restart = r; w.resetT = 1 / 60;
  step(w, idle);
  return w.setPiece;
}
/** move the target to (x, z) in the goal mouth, then hold for `hold` seconds and let go */
function takePen(w: World, x: number, z: number, hold: number) {
  run(w, 30);
  for (let i = 0; i < 240; i++) {
    const dx = x - w.penAim.x, dz = z - w.penAim.z;
    if (Math.abs(dx) < 0.06 && Math.abs(dz) < 0.06) break;
    step(w, { x: Math.max(-1, Math.min(1, dx * 4)), y: Math.max(-1, Math.min(1, dz * 4)), button: false });
  }
  const n = Math.max(1, Math.round(hold * 60));
  for (let i = 0; i < n && w.setPiece; i++) step(w, { x: 0, y: 0, button: true });
  if (w.setPiece) step(w, idle);
}
/** follow your penalty to the line: where it crossed (x, z), and whether it went in */
function follow(w: World) {
  const g0 = w.goals, s0 = w.saves;
  let at: { x: number; z: number } | null = null, dive = 0;
  for (let i = 0; i < 150; i++) {
    const py = w.ball.y;
    step(w, idle);
    if (!dive && w.keeper.dive) dive = w.keeper.dive;
    if (!at && py <= HALF_L && w.ball.y > HALF_L) at = { x: w.ball.x, z: w.ball.z };
    if (w.goals > g0) break;
  }
  return { at, goal: w.goals > g0, dive, saved: w.saves > s0 };
}

// ---- 1. your penalty: the target ----
{
  const w = fresh();
  const sp = restart(w, { kind: 'penalty', team: 'us', x: 0, y: HALF_L - 11 })!;
  check(!!sp && sp.kind === 'penalty', 'a penalty to you');
  check(Math.abs(w.penAim.x) < 0.01 && w.penAim.z > 0.5 && w.penAim.z < 1.1, 'the target starts in the middle of the goal');
  run(w, 120, { x: 1, y: 1, button: false });
  check(w.penAim.x > gw && w.penAim.x <= gw + 0.95 && w.penAim.z > 2.44 && w.penAim.z <= 2.9, `the stick moves it, as far as just outside the frame (${w.penAim.x.toFixed(2)}, ${w.penAim.z.toFixed(2)})`);
  check(!!w.setPiece && w.ball.x === 0, 'moving the target doesn\'t take the kick');
  check(sp.aimX > 0.2, 'the taker turns to face where you\'re aiming');
}

// ---- 2. placed, hard, too hard, chipped ----
{
  const go = (x: number, z: number, hold: number, seed: number) => {
    const w = fresh(seed);
    restart(w, { kind: 'penalty', team: 'us', x: 0, y: HALF_L - 11 });
    takePen(w, x, z, hold);
    const v = Math.hypot(w.ball.vx, w.ball.vy);
    return { ...follow(w), v };
  };
  let onT = 0, over = 0, err = 0, seen = 0, goals = 0;
  const N = 30;
  for (let s = 0; s < N; s++) {
    const r = go(-2.6, 0.5, PEN_FULL * 0.7, 100 + s);
    if (r.goal) goals++;
    if (r.goal || r.saved || (r.at && Math.abs(r.at.x) < gw && r.at.z < PITCH.goalHeight)) onT++;
    if (r.at) { err += Math.hypot(r.at.x + 2.6, r.at.z - 0.5); seen++; }
  }
  check(onT >= N * 0.8, `70% power at the low corner: on target ${onT}/${N}, ${goals} in (off by ${(err / Math.max(1, seen)).toFixed(2)} m on average)`);
  for (let s = 0; s < N; s++) { const r = go(-2.6, 1.6, PEN_FULL * 1.25, 200 + s); if (!r.at || r.at.z > PITCH.goalHeight || Math.abs(r.at.x) > gw) over++; }
  check(over >= N * 0.5, `held right through the red: it flies (${over}/${N} over or wide)`);
  const soft = go(-2.6, 0.5, PEN_FULL * 0.3, 300), hard = go(-2.6, 0.5, PEN_FULL * 0.95, 301);
  check(hard.v > soft.v + 6, `harder is quicker (${soft.v.toFixed(1)} → ${hard.v.toFixed(1)} m/s)`);
  const chip = go(0, 1.8, 1 / 60, 302);
  check(chip.v < 13 && !!chip.at && chip.at.z > 0.8, `a tap chips it (${chip.v.toFixed(1)} m/s, ${chip.at?.z.toFixed(2)} m high at the line)`);
  // against a keeper who's dived: the Panenka goes in
  let pk = 0, pkN = 0;
  for (let s = 0; s < 30; s++) { const r = go(0, 1.4, 1 / 60, 400 + s); if (r.dive !== 0) { pkN++; if (r.goal) pk++; } }
  check(pkN > 10 && pk >= pkN * 0.8, `a Panenka beats a keeper who dives (${pk}/${pkN})`);
}

// ---- 3. the keeper learns where you put them ----
{
  const w = fresh(11);
  let early = 0, late = 0;
  for (let k = 0; k < 12; k++) {
    restart(w, { kind: 'penalty', team: 'us', x: 0, y: HALF_L - 11 });
    takePen(w, -2.7, 0.4, PEN_FULL * 0.7);
    const r = follow(w);
    if (k < 2 && r.dive === -1) early++;
    if (k >= 6 && r.dive === -1) late++;
    w.setPiece = null; w.restart = null; w.resetT = 0;
  }
  check(w.penHist.length === 12 && w.penHist.every((h) => h === -1), 'each of your penalties remembered (all left)');
  check(late >= 4, `after five to the left he goes left most times (${late}/6, ${early}/2 at first)`);
}

// ---- 4. saving theirs: your dive ----
{
  const tryIt = (pick: (habit: number) => InputState, seed: number) => {
    const w = fresh(seed);
    const sp = restart(w, { kind: 'penalty', team: 'them', x: 0, y: -HALF_L + 11 })!;
    const habit = w.penHabit!.side;
    const inp = pick(habit);
    const a0 = w.against;
    for (let i = 0; i < 400 && w.setPiece; i++) step(w, inp);
    // where it's going (from the strike: the line, and the height at the line)
    const b = w.ball, t = (-HALF_L - b.y) / b.vy;
    const crossed = b.vy < -5 ? { x: b.x + b.vx * t, z: b.z + b.vz * t - 4.9 * t * t } : null;
    for (let i = 0; i < 90; i++) { step(w, inp); if (w.against > a0 || w.homeKeeper!.holding) break; }
    return { goal: w.against > a0, hk: w.homeKeeper!, sp, habit, crossed };
  };
  const first = tryIt(() => idle, 50);
  check(!!first.sp && !!first.habit, `their taker's habit is known (${first.habit < 0 ? 'left' : 'right'})`);
  let sameSide = 0, n = 0;
  for (let s = 0; s < 60; s++) { const r = tryIt(() => idle, 500 + s); if (r.crossed && Math.abs(r.crossed.x) > 0.8) { n++; if (Math.sign(r.crossed.x) === r.habit) sameSide++; } }
  check(n > 30 && sameSide >= n * 0.52 && sameSide <= n * 0.85, `he goes to his side more often than not (${sameSide}/${n})`);
  // dive with him (right side, right height) or the wrong way
  let right = 0, wrong = 0, N = 0;
  for (let s = 0; s < 80; s++) {
    const probe = tryIt(() => idle, 700 + s);
    if (!probe.crossed || Math.abs(probe.crossed.x) < 1 || Math.abs(probe.crossed.x) > gw) continue;
    N++;
    const side = Math.sign(probe.crossed.x), high = probe.crossed.z > 1.2;
    const good = tryIt(() => ({ x: side, y: 0, button: high }), 700 + s);
    const bad = tryIt(() => ({ x: -side, y: 0, button: high }), 700 + s);
    if (!good.goal) right++;
    if (!bad.goal) wrong++;
  }
  check(N > 20 && right >= N * 0.45, `the right way and height: you save plenty (${right}/${N})`);
  check(wrong <= N * 0.1, `the wrong way: you don't (${wrong}/${N})`);
  // high or low matters
  let hiLo = 0, M = 0;
  for (let s = 0; s < 80; s++) {
    const probe = tryIt(() => idle, 900 + s);
    if (!probe.crossed || Math.abs(probe.crossed.x) < 1.6 || Math.abs(probe.crossed.x) > gw || probe.crossed.z > 0.45) continue;
    M++;
    if (!tryIt(() => ({ x: Math.sign(probe.crossed!.x), y: 0, button: true }), 900 + s).goal) hiLo++;
  }
  check(M > 8 && hiLo <= M * 0.25, `a high dive to a low one along the floor: under you (${hiLo}/${M} saved)`);
  const stay = tryIt(() => ({ x: 0, y: 0, button: true }), 60);
  check(stay.hk.dive === 0, 'the button alone: he stands tall');
}

// ---- 5. free kicks: the line, the types, the wall ----
{
  const w = fresh(21);
  const sp = restart(w, { kind: 'free', team: 'us', x: -6, y: HALF_L - 22 })!;
  check(w.fkType === 'curl', 'a free kick in range: it starts as a curler');
  run(w, 200);
  const aim = { x: 0.42, y: 0.91 };
  run(w, 20, { ...aim, button: false });
  const line = w.fkLine;
  check(!!line && line.length > 8, `the dotted line is there (${line?.length} dots)`);
  if (line) {
    const L = line[line.length - 1];
    const straightX = sp.x + aim.x / Math.hypot(aim.x, aim.y) * (L.y - sp.y) / (aim.y / Math.hypot(aim.x, aim.y));
    check(Math.abs(L.x - straightX) > 1, `it bends (${(L.x - straightX).toFixed(1)} m off the straight line)`);
    check(Math.max(...line.map((p) => p.z)) > 2.4, 'and it goes up over the wall\'s heads');
  }
  // holding changes the line; what you strike follows it
  step(w, { ...aim, button: true });
  for (let i = 0; i < Math.round(FK_FULL * 0.5 * 60); i++) step(w, { ...aim, button: true });
  const line2 = w.fkLine!;
  check(line2 !== line && Math.max(...line2.map((p) => p.z)) < Math.max(...line!.map((p) => p.z)), 'held for less: the line comes down');
  step(w, { ...aim, button: false });
  check(!w.setPiece && w.lastKick === 'shot', 'let go: it\'s struck');
  const jumped = (w.wallJump ?? []).filter(Boolean).length;
  check(jumped >= 1, `the wall jumps (${jumped} of ${w.wall.length})`);
  const tgt = line2[line2.length - 1];
  let best = 99;
  for (let i = 0; i < 120; i++) { step(w, idle); best = Math.min(best, Math.hypot(w.ball.x - tgt.x, w.ball.y - tgt.y)); if (w.events.includes('wall')) break; }
  check(best < 2.5 || w.events.includes('wall'), `the ball follows the line (${best.toFixed(2)} m from where it said)`);
  // the switch button: curl → driven → cross → short
  const w2 = fresh(22);
  restart(w2, { kind: 'free', team: 'us', x: -6, y: HALF_L - 22 });
  run(w2, 240); // (your men get into the box)
  const seen = [w2.fkType];
  for (let k = 0; k < 4; k++) { step(w2, { x: 0, y: 0, button: false, swap: true }); step(w2, idle); seen.push(w2.fkType); }
  check(seen.join(',') === 'curl,driven,cross,short,curl', `the switch button goes round them (${seen.join(' → ')})`);
  // a cross to a man
  for (let k = 0; k < 2; k++) { step(w2, { x: 0, y: 0, button: false, swap: true }); step(w2, idle); }
  const man = w2.team.filter((t) => t !== w2.player).reduce((a, t) => (t.y > a.y ? t : a));
  const ml = Math.hypot(man.x - w2.ball.x, man.y - w2.ball.y), ax = (man.x - w2.ball.x) / ml, ay = (man.y - w2.ball.y) / ml;
  run(w2, 10, { x: ax, y: ay, button: false });
  check(w2.fkType === 'cross' && !!w2.fkLine, 'a cross: the arc to the man you\'re on');
  for (let i = 0; i < 4; i++) step(w2, { x: ax, y: ay, button: true });
  step(w2, { x: ax, y: ay, button: false });
  check(!w2.setPiece && w2.lastKick === 'pass' && w2.ball.vz > 3, `lofted to him (up at ${w2.ball.vz.toFixed(1)} m/s)`);
  check(!(w2.wallJump ?? []).some(Boolean), 'a cross: the wall doesn\'t jump');
  // a long way out: it starts as a cross, or short
  const w3 = fresh(23);
  restart(w3, { kind: 'free', team: 'us', x: 10, y: 0 });
  check(w3.fkType === 'cross' || w3.fkType === 'short', `a free kick in your own half isn't a shot (${w3.fkType})`);
}

// ---- 6. the shootout ----
{
  check(shootoutWinner({ us: [true, true, true], them: [false, false, false] }) === 'us', 'three up with two to take: over');
  check(shootoutWinner({ us: [true, true, true, true, true], them: [true, true, true, true] }) === null, '5–4 with one of theirs to come: not yet');
  check(shootoutWinner({ us: [true, true, true, true, true, false], them: [true, true, true, true, true, true] }) === 'them', 'sudden death: they score, you miss');
  check(shootoutWinner({ us: [true, true, true, true, true, true], them: [true, true, true, true, true] }) === null, 'sudden death: wait for their reply');
  let decided = 0, ok = true, early = 0;
  for (let s = 0; s < 8; s++) {
    const w = fresh(600 + s);
    w.goals = 1; w.against = 1;
    startShootout(w);
    check(w.phase === 'pens' && !!w.shootout, `shootout ${s + 1}: underway`);
    const takers = new Set<string>();
    let lastTurn = '';
    for (let i = 0; i < 60 * 120 && w.phase === 'pens'; i++) {
      const so = w.shootout!;
      const sp = w.setPiece;
      if (sp && sp.team === 'us' && sp.t > 0.5) {
        takers.add(sp.taker.profile.name);
        // aim for a low corner (alternating sides), then 70% power
        const tx = (so.us.length % 2 ? 2.4 : -2.4), dx = tx - w.penAim.x, dz = 0.5 - w.penAim.z;
        if (!w.charging && (Math.abs(dx) > 0.08 || Math.abs(dz) > 0.08)) step(w, { x: Math.max(-1, Math.min(1, dx * 4)), y: Math.max(-1, Math.min(1, dz * 4)), button: false });
        else step(w, { x: 0, y: 0, button: w.charge < PEN_FULL * 0.7 });
        continue;
      }
      if (sp && sp.team === 'them' && so.turn !== lastTurn) takers.add('R' + sp.taker.profile.name);
      if (sp) lastTurn = so.turn;
      step(w, idle);
    }
    const so = w.shootout!;
    if (w.phase === 'full' && so.winner) decided++;
    const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
    if (w.goals !== 1 || w.against !== 1) { ok = false; console.log('     score changed', w.goals, w.against); }
    if (Math.abs(so.us.length - so.them.length) > 1) { ok = false; console.log('     not alternating'); }
    if (so.us.length < 5 || so.them.length < 5) early++;
    if (so.winner && (so.winner === 'us') !== (a > b)) { ok = false; console.log('     wrong winner'); }
    console.log(`     ${so.us.map((x) => (x ? '●' : '○')).join('')} TFC ${a}–${b} ${w.oppShort} ${so.them.map((x) => (x ? '●' : '○')).join('')}  (${takers.size} takers)`);
  }
  check(decided === 8, `every shootout finishes with a winner (${decided}/8)`);
  check(ok, 'the match score stays level; kicks alternate; the winner scored more');
  // a cup tie level at full time goes to penalties; a friendly doesn't
  for (const cup of [true, false]) {
    const w = createWorld({ match: true });
    w.pensIfLevel = cup;
    w.clock = w.halfLen * 2 + 600; w.half = 2;
    w.goals = 0; w.against = 0;
    run(w, 600);
    check(cup ? w.phase === 'pens' || !!w.shootout : w.phase === 'full' && !w.shootout, cup ? 'a cup tie level at full time: penalties' : 'a friendly level at full time: just full time');
  }
}

console.log(failures ? `\n${failures} problems` : '\nall penalty and free-kick checks passed');
process.exit(failures ? 1 : 0);

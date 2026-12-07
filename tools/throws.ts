// Throw-ins, rule by rule (Laws of the Game, Law 15), plus full matches.
// Sets up throw-ins on purpose, takes them (yours with the stick and button, Rovers' by themselves)
// and checks what happens.
import { HALF_L, HALF_W } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, type InputState, type SystemId, type World } from '../src/sim/world';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
const idle: InputState = { x: 0, y: 0, button: false };
const run = (w: World, n: number, inp: InputState = idle) => { for (let i = 0; i < n; i++) step(w, inp); };
const role = (n: number) => ({ 2: 'FB', 3: 'FB', 7: 'W', 11: 'W' } as Record<number, string>)[n] ?? 'other';

/** knock it out over a touchline at (side*HALF_W, y), last touched by `by`; returns the world once the throw is set */
function throwAt(w: World, side: 1 | -1, y: number, by: 'us' | 'them', vy = 2) {
  const b = w.ball;
  w.throwIn = null; w.oppCarrier = null;
  b.x = side * (HALF_W + 0.3); b.y = y; b.z = 0; b.vx = side * 5; b.vy = vy; b.vz = 0; b.struck = true;
  w.lastTouch = by;
  let i = 0;
  while (!w.throwIn && i++ < 300) step(w, idle);
  return w.throwIn;
}

function fresh(sys: SystemId = 'positional') {
  const w = createWorld({ match: true });
  w.oppSystem = sys;
  w.setPiece = null; // scenario tests start from open play, not the kick-off
  run(w, 30);
  return w;
}

// ---- 1. where it's taken, who takes it, how he stands ----
{
  const w = fresh();
  const tw = throwAt(w, 1, 12, 'them', 2);
  check(!!tw && tw.team === 'us', 'Rovers knocked it out: your throw');
  const crossY = 12 - 2 * (0.3 / 5);
  check(!!tw && Math.abs(tw.y - crossY) < 0.05 && tw.x === HALF_W, `taken where it crossed the line (y ${tw?.y.toFixed(2)} vs ${crossY.toFixed(2)})`);
  check(!!tw && ['FB', 'W'].includes(role(tw.taker.num)), `a full-back or winger takes it (#${tw?.taker.num})`);
  check(!!tw && tw.taker.x > HALF_W, 'feet behind the touchline');
  check(!!tw && tw.taker.throwHold && w.ball.z > 2, 'ball held over his head');
  check(!!tw && w.player === tw.taker, 'you control the taker');
  // own half → full-back
  const w2 = fresh();
  const tw2 = throwAt(w2, -1, -30, 'them');
  check(!!tw2 && role(tw2.taker.num) === 'FB', `in your own half the full-back takes it (#${tw2?.taker.num})`);
  // their throw
  const w3 = fresh();
  const tw3 = throwAt(w3, 1, 5, 'us');
  check(!!tw3 && tw3.team === 'them' && tw3.taker.x > HALF_W, 'you knocked it out: Rovers throw, from behind the line');
}

// ---- 2. 2 m rule, runners, markers ----
{
  const w = fresh();
  const tw = throwAt(w, 1, 0, 'them')!;
  let minOpp = Infinity, maxOptions = 0;
  for (let i = 0; i < 200; i++) {
    step(w, idle);
    for (const o of w.opp) minOpp = Math.min(minOpp, Math.hypot(o.x - tw.x, o.y - tw.y));
    maxOptions = Math.max(maxOptions, w.team.filter((t) => t !== tw.taker && Math.hypot(t.x - tw.x, t.y - tw.y) < 14).length);
  }
  check(minOpp >= 2.0, `no opponent within 2 m of the throw (closest ${minOpp.toFixed(2)} m)`);
  check(maxOptions >= 3, `teammates come to offer options (${maxOptions} within 14 m)`);
  const marked = [...tw.runners.keys()].filter((r) => w.opp.some((o) => Math.hypot(o.x - r.x, o.y - r.y) < 2.5)).length;
  check(marked >= 2, `Rovers pick up the runners (${marked} of ${tw.runners.size} marked tight)`);
}

// ---- 3. your short throw: to the man you aim at, to his feet; not counted as a pass ----
{
  const w = fresh();
  const tw = throwAt(w, 1, 0, 'them')!;
  run(w, 200);
  // aim down the line (the runner going there)
  const passes0 = w.passes, done0 = w.passesDone;
  step(w, { x: -0.3, y: 1, button: true });
  step(w, { x: -0.3, y: 1, button: false });
  check(!w.throwIn && w.ball.struck && w.throwNoTouch === 'us', 'tap: thrown');
  const target = w.passTarget;
  check(!!target, `it goes to a teammate (#${target?.num})`);
  run(w, 8);
  check(w.ball.x < HALF_W, 'it goes into the pitch');
  let got = false, maxZ = 0;
  for (let i = 0; i < 120 && !got; i++) { step(w, idle); maxZ = Math.max(maxZ, w.ball.z); if (!w.throwNoTouch) got = true; }
  check(got && w.throwsKept.us === 1, 'your man collects it (throw kept)');
  check(maxZ < 3.6, `a short throw stays low (top ${maxZ.toFixed(1)} m)`);
  check(w.passes === passes0 && w.passesDone === done0, 'a throw-in is not counted as a pass');
  check(tw.taker !== w.player, 'you now control the receiver, not the thrower');
}

// ---- 4. your long throw into the box ----
const pushUp = (list: { y: number }[], dy: number) => { for (const p of list) p.y = Math.max(-HALF_L + 3, Math.min(HALF_L - 3, p.y + dy)); };
{
  const w = fresh();
  pushUp(w.team, 38); // you've been attacking

  const tw = throwAt(w, -1, HALF_L - 14, 'them')!;
  check(tw.longZone, 'near their box: long-throw zone, your big men go up');
  run(w, 420);
  const inBox = w.team.filter((t) => t.y > HALF_L - 16.5 && Math.abs(t.x) < 20.2).length;
  check(inBox >= 2, `${inBox} of yours in the box for it`);
  const x0 = w.ball.x, y0 = w.ball.y;
  const aim = { x: 1, y: 0.3 };
  step(w, { ...aim, button: true });
  for (let i = 0; i < 40; i++) step(w, { ...aim, button: true }); // hold
  step(w, { ...aim, button: false });
  check(!!w.passTarget && w.passTarget.y > HALF_L - 16 && w.loftedToYou, `to your man in the box, in the air for a header (#${w.passTarget?.num})`);
  let far = 0, zAt = 0;
  for (let i = 0; i < 150; i++) {
    step(w, idle);
    far = Math.max(far, Math.hypot(w.ball.x - x0, w.ball.y - y0));
    if (!w.throwNoTouch) break;
    zAt = w.ball.z;
  }
  check(far > 15, `held: a long throw (${far.toFixed(1)} m)`);
  check(w.throwsTaken.us === 1, 'counted as a throw-in');
  void zAt;
}

// ---- 5. Rovers take theirs: quickly, and mostly keep it ----
{
  let taken = 0, kept = 0, slow = 0;
  for (let k = 0; k < 12; k++) {
    const w = fresh(SYSTEM_ORDER[k % 4] as SystemId);
    w.rng = 1000 + k * 77;
    const tw = throwAt(w, k % 2 ? 1 : -1, -30 + k * 5, 'us');
    if (!tw) continue;
    let t = 0;
    while (w.throwIn && t < 600) { step(w, idle); t++; }
    if (!w.throwIn) taken++;
    if (t > 60 * 5.5) slow++;
    for (let i = 0; i < 240 && w.throwNoTouch; i++) step(w, idle);
    if (w.throwsKept.them) kept++;
  }
  check(taken === 12 && slow === 0, `Rovers take every throw within 5.5 s (${taken}/12)`);
  check(kept >= 8, `Rovers keep the ball from most of their throws (${kept}/12)`);
}

// ---- 6. long throws: the direct side into your box ----
{
  const w = fresh('direct');
  pushUp(w.opp, -38); // they've been attacking
  const tw = throwAt(w, 1, -HALF_L + 18, 'us')!;
  check(tw.longZone, 'direct side near your box: long throw on');
  let maxZ = 0;
  while (w.throwIn) step(w, idle);
  check(!!w.oppPassTarget && w.oppPassTarget.y < -HALF_L + 16, `to their header in your box (#${w.oppPassTarget?.num})`);
  const x0 = w.ball.x, y0 = w.ball.y;
  let landY = 0;
  for (let i = 0; i < 120 && w.throwNoTouch; i++) { step(w, idle); maxZ = Math.max(maxZ, w.ball.z); landY = w.ball.y; }
  check(maxZ > 3, `it goes in the air (${maxZ.toFixed(1)} m)`);
  check(landY < -HALF_L + 16 || Math.hypot(w.ball.x - x0, w.ball.y - y0) > 12, 'into your box');
}

// ---- 7. no goal straight from a throw-in ----
{
  const w = fresh();
  const tw = throwAt(w, 1, HALF_L - 3, 'them')!;
  run(w, 30);
  // throw it straight at the goal mouth
  const g0 = w.goals;
  w.throwIn!.taker.profile.attrs.strength = 20;
  step(w, { x: -1, y: 0.35, button: true });
  for (let i = 0; i < 6; i++) step(w, { x: -1, y: 0.35, button: true });
  step(w, { x: -1, y: 0.35, button: false });
  // help it in: nobody touches it, it rolls over the line between the posts
  const b = w.ball;
  w.passTarget = null;
  b.x = 0.5; b.y = HALF_L - 0.1; b.z = 0.5; b.vx = 0; b.vy = 6; b.vz = 0;
  for (const t of [...w.team, ...w.opp]) if (Math.hypot(t.x - b.x, t.y - b.y) < 4) { t.x += 6; }
  w.keeper.x = 3.5;
  let i = 0; while (!w.restart && i++ < 30) step(w, idle);
  check(w.goals === g0, 'straight in from a throw: no goal');
  check(w.restart?.kind === 'goalkick' && w.restart.team === 'them', `goal kick to Rovers (${w.restart?.kind})`);
  void tw;
}
{
  const w = fresh();
  throwAt(w, -1, -HALF_L + 3, 'them');
  run(w, 30);
  step(w, { x: 1, y: -0.3, button: true });
  step(w, { x: 1, y: -0.3, button: false });
  const b = w.ball;
  w.passTarget = null;
  b.x = -0.5; b.y = -HALF_L + 0.1; b.z = 0.5; b.vx = 0; b.vy = -6; b.vz = 0;
  for (const t of [...w.team, ...w.opp]) if (Math.hypot(t.x - b.x, t.y - b.y) < 4) { t.x += 6; }
  if (w.homeKeeper) w.homeKeeper.x = -4;
  const a0 = w.against;
  let i = 0; while (!w.restart && i++ < 30) step(w, idle);
  check(w.against === a0 && w.restart?.kind === 'corner' && w.restart.team === 'them', `thrown into your own net: no goal, corner to Rovers (${w.restart?.kind})`);
}

// ---- 8. the thrower can't touch it again first ----
{
  const w = fresh();
  const tw = throwAt(w, 1, 0, 'them')!;
  run(w, 30);
  const taker = tw.taker;
  // clear everyone away, throw it short and let it drop near him
  for (const t of [...w.team, ...w.opp]) if (t !== taker) { t.x = -20; t.y = t.y > 0 ? 30 : -30; t.vx = t.vy = 0; }
  step(w, { x: -1, y: 0, button: true });
  step(w, { x: -1, y: 0, button: false });
  let touchedByTaker = false;
  for (let i = 0; i < 180; i++) {
    const near = Math.hypot(w.ball.x - taker.x, w.ball.y - taker.y) < 0.6 && w.ball.z < 0.5;
    step(w, w.player === taker ? { x: (w.ball.x - taker.x), y: (w.ball.y - taker.y), button: false } : idle);
    if (near && w.throwNoTouch === null && w.lastTouch === 'us' && w.events.includes('touch') && w.player === taker) touchedByTaker = true;
  }
  check(w.player !== taker, 'control moves off the thrower');
  check(!touchedByTaker, 'the thrower never takes the next touch');
}

// ---- 9. your keeper can't pick up your own throw ----
{
  const w = fresh();
  throwAt(w, -1, -HALF_L + 8, 'them');
  run(w, 20);
  for (const t of [...w.team, ...w.opp]) if (t !== w.throwIn!.taker) { t.x = 20; }
  // throw it towards your keeper
  const hk = w.homeKeeper!;
  hk.x = -8; hk.y = -HALF_L + 4;
  step(w, { x: 0.9, y: -0.4, button: true });
  step(w, { x: 0.9, y: -0.4, button: false });
  let picked = false;
  for (let i = 0; i < 200; i++) { step(w, idle); if (hk.holding && w.throwNoTouch === 'us') picked = true; if (hk.holding) break; }
  check(!picked, "your keeper doesn't handle your own team's throw");
}

// ---- 10. the referee hurries you ----
{
  const w = fresh();
  throwAt(w, 1, 10, 'them');
  let i = 0; while (w.throwIn && i++ < 60 * 14) step(w, idle);
  check(!w.throwIn && i > 60 * 11 && i < 60 * 13, `wait too long and it's taken for you (${(i / 60).toFixed(1)} s)`);
}

// ---- 11. full matches ----
{
  let tUs = 0, tThem = 0, kUs = 0, kThem = 0, stuck = 0;
  for (let m = 0; m < 8; m++) {
    const w = createWorld({ match: true });
    w.oppSystem = SYSTEM_ORDER[m % 4] as SystemId;
    w.rng = 555 + m;
    let s = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      // a simple bot: chase, and throw your throw-ins after a second
      const p = w.player, b = w.ball;
      let inp: InputState;
      if (w.throwIn && w.throwIn.team === 'us') inp = { x: 0, y: 1, button: w.throwIn.t > 1 && (s % 20) < 3 };
      else if (w.setPiece) inp = w.setPiece.team === 'us' && w.setPiece.t > 1.2 ? { x: 0.1, y: 1, button: (s % 20) < 3 } : { x: 0, y: 0, button: false };
      else if (w.passTarget === p && b.struck) inp = { x: 0, y: 0, button: false };
      else { const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1; inp = { x: dx / l, y: dy / l, button: !b.struck && l < 1.3 && s % 50 < 3 }; }
      step(w, inp); s++;
      if (w.throwIn && w.throwIn.t > 15) stuck++;
    }
    tUs += w.throwsTaken.us; tThem += w.throwsTaken.them; kUs += w.throwsKept.us; kThem += w.throwsKept.them;
  }
  console.log(`8 matches: throw-ins you ${tUs} (kept ${kUs}), Rovers ${tThem} (kept ${kThem})`);
  // matches are 5 minutes, so a couple per match (a real 90 minutes has about 40)
  check(tUs + tThem >= 3, 'throw-ins happen in matches');
  check(stuck === 0, 'no throw ever hangs');
  check(tThem === 0 || kThem / tThem > 0.55, `Rovers keep most of theirs (${tThem ? Math.round((100 * kThem) / tThem) : 0}%)`);
}

console.log(failures ? `\n${failures} problems` : '\nall throw-in checks passed');
process.exit(failures ? 1 : 0);

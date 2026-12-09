// Free kicks, penalties, corners, goal kicks and kick-offs, rule by rule (Laws 8, 13, 14, 16, 17),
// for both teams, plus advantage (Law 5) and full matches.
import { HALF_L, HALF_W } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, type InputState, type Restart, type SystemId, type World } from '../src/sim/world';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
const idle: InputState = { x: 0, y: 0, button: false };
const run = (w: World, n: number, inp: InputState = idle) => { for (let i = 0; i < n; i++) step(w, inp); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function fresh(sys: SystemId = 'positional', seed = 7) {
  const w = createWorld({ match: true });
  w.oppSystem = sys; w.rng = seed;
  w.setPiece = null; // open play, not the kick-off
  run(w, 20);
  return w;
}
/** blow the whistle for a restart and set it up */
function restart(w: World, r: Restart) {
  w.setPiece = null; w.throwIn = null; w.oppCarrier = null;
  w.restart = r; w.resetT = 1 / 60;
  step(w, idle);
  return w.setPiece;
}
/** tap (or hold for `hold` frames) the button with the stick at (x, y) */
function kickIt(w: World, x: number, y: number, hold = 1) {
  for (let i = 0; i < hold; i++) step(w, { x, y, button: true });
  step(w, { x, y, button: false });
}

// ---- 1. your free kick ----
{
  const w = fresh();
  const sp = restart(w, { kind: 'free', team: 'us', x: 6, y: 20 })!;
  check(!!sp && sp.kind === 'free' && sp.team === 'us', 'a free kick to you');
  check(w.ball.x === 6 && w.ball.y === 20 && w.ball.z === 0, 'the ball sits still on the spot');
  run(w, 150);
  const near = Math.min(...w.opp.map((o) => dist(o, w.ball)));
  check(near >= 9.0, `Rovers stay 9.15 m away while you wait (closest ${near.toFixed(2)} m)`);
  check(sp.wall.length >= 2, `a free kick 33 m out in front of goal: Rovers build a wall (${sp.wall.length})`);
  // you can't dribble off with it
  const bx = w.ball.x, by = w.ball.y;
  run(w, 90, { x: 1, y: 0, button: false });
  check(w.ball.x === bx && w.ball.y === by && dist(sp.taker, w.ball) < 0.7, "the stick aims, it doesn't dribble: the ball stays put until you kick it");
  // tap: a pass; the taker can't play it again until someone else has
  kickIt(w, 0, 1);
  check(!w.setPiece && w.ball.struck, 'tap: it\'s taken');
  check(w.throwBan === sp.taker && !!w.kickNoTouch, "the kicker can't touch it again until another player has");
  let cleared = false;
  for (let i = 0; i < 240 && !cleared; i++) { step(w, idle); if (!w.kickNoTouch) cleared = true; }
  check(cleared && w.throwBan === null, 'and once someone else touches it, he can');
}

// ---- 2. the wall: where it stands, and it blocks a low one ----
{
  const w = fresh();
  const sp = restart(w, { kind: 'free', team: 'us', x: 2, y: HALF_L - 21 })!;
  // (the wall gets set before the kick, as a referee would see to: up to 7 s if they have to come
  //  back round the ball)
  for (let i = 0; i < 420; i++) {
    step(w, idle);
    if (i > 120 && sp.wall.every((p) => { const s2 = sp.spots.get(p)!; return dist(p, s2) < 0.6; })) break;
  }
  const wall = sp.wall;
  // (as on TV: four or five on the edge of the area)
  check(wall.length === 4 || wall.length === 5, `21 m out: a wall of ${wall.length}`);
  const wd = wall.map((p) => dist(p, w.ball));
  check(wd.every((d) => d >= 8.9 && d <= 9.6), `the wall at 9.15 m (${wd.map((d) => d.toFixed(1)).join(', ')})`);
  const between = wall.every((p) => p.y > w.ball.y + 7);
  check(between, 'between the ball and the goal');
  const att = w.team.filter((t) => t !== sp.taker);
  const tooClose = att.some((t) => wall.some((m) => dist(t, m) < 1));
  check(!tooClose, 'no attacker within 1 m of a wall of three or more');
  // a low shot at goal through the wall (it covers the near post)
  const cx = wall.reduce((a, p) => a + p.x, 0) / wall.length, cy = wall.reduce((a, p) => a + p.y, 0) / wall.length;
  const dx = cx - w.ball.x, dy = cy - w.ball.y, l = Math.hypot(dx, dy);
  w.fkType = 'driven'; // (a low drive: no curl round it)
  const snap = structuredClone(w);
  kickIt(w, dx / l, dy / l, 12);
  w.ball.vz = 1; // keep it low
  w.wallJump = w.wall.map(() => false); // (a wall that stays down)
  let hit = false;
  for (let i = 0; i < 60 && !hit; i++) { step(w, idle); if (w.events.includes('wall')) hit = true; }
  check(hit, 'a low shot hits a wall that stays down');
  // the same along the floor with the wall in the air: under it
  const w2 = snap;
  w2.fkType = 'driven';
  kickIt(w2, dx / l, dy / l, 12);
  w2.ball.vz = 0; w2.ball.z = 0;
  w2.wallJump = w2.wall.map(() => true);
  let hit2 = false;
  for (let i = 0; i < 60 && !hit2; i++) { step(w2, idle); if (w2.events.includes('wall')) hit2 = true; }
  check(!hit2, 'driven along the floor as the wall jumps: it goes under them');
}

// ---- 3. no own goal straight from a free kick: corner instead ----
{
  const w = fresh();
  restart(w, { kind: 'free', team: 'us', x: 0, y: -HALF_L + 14 });
  run(w, 30);
  kickIt(w, 1, 0);
  const b = w.ball;
  for (const p of [...w.team, ...w.opp]) p.x = p.x > 0 ? 25 : -25;
  if (w.homeKeeper) w.homeKeeper.x = 6;
  w.passTarget = null;
  b.x = 0; b.y = -HALF_L + 2; b.z = 0.3; b.vx = 0; b.vy = -10; b.vz = 0; b.struck = true;
  const a0 = w.against;
  let i = 0; while (!w.restart && i++ < 60) step(w, idle);
  check(w.against === a0 && w.restart?.kind === 'corner' && w.restart.team === 'them', `straight into your own net from your free kick: no goal, corner to Rovers (${w.restart?.kind})`);
}

// ---- 4. Rovers' free kicks ----
{
  let shots = 0, wallHits = 0, onFrame = 0, offFrame = 0, taken = 0, maxWait = 0, minGap = Infinity, ourWall = 0;
  const KICKS = 48; // (enough that the odd one hitting the wall isn't luck)
  for (let k = 0; k < KICKS; k++) {
    const w = fresh(SYSTEM_ORDER[k % 4] as SystemId, 100 + k);
    const sp = restart(w, { kind: 'free', team: 'them', x: (k % 3 - 1) * 4, y: -HALF_L + 22 + (k % 4) })!;
    ourWall = Math.max(ourWall, sp.wall.length);
    let t = 0;
    while (w.setPiece && t < 600) {
      step(w, idle); t++;
      for (const p of w.team) if (!sp.wall.includes(p)) minGap = Math.min(minGap, dist(p, w.ball));
    }
    maxWait = Math.max(maxWait, t / 60);
    if (!w.setPiece) taken++;
    if (w.events.includes('oppShot') || w.oppShots > 0) {
      shots++;
      for (let i = 0; i < 120; i++) {
        step(w, idle);
        if (w.events.includes('wall')) { wallHits++; break; }
        if (w.ball.y < -HALF_L) { if (Math.abs(w.ball.x) < 3.66 && w.ball.z < 2.44) onFrame++; else offFrame++; break; }
        if (w.events.includes('hsave')) { onFrame++; break; }
      }
    }
  }
  check(ourWall >= 3, `your side builds a wall for their free kick (${ourWall})`);
  check(minGap >= 9.0, `your players keep 9.15 m (closest ${minGap.toFixed(2)} m)`);
  // going for goal they wait for your wall (the referee does), otherwise they take it after a look up
  check(taken === KICKS && maxWait <= 7.1, `Rovers take every free kick, waiting for the wall when they shoot (longest wait ${maxWait.toFixed(1)} s)`);
  console.log(`     ${KICKS} Rovers free kicks 22–25 m out: ${shots} shots at goal, ${wallHits} hit the wall, ${onFrame} on target, ${offFrame} wide or over`);
  check(shots >= 8 && shots <= 40, 'they shoot from some, play others short or into the box');
  check(wallHits >= 1 && onFrame >= 1, 'some hit the wall, some test your keeper');
}

// ---- 5. penalties ----
{
  // yours
  const w = fresh();
  const sp = restart(w, { kind: 'penalty', team: 'us', x: 0, y: HALF_L - 11 })!;
  run(w, 150);
  const others = [...w.team, ...w.opp].filter((p) => p !== sp.taker);
  const inArea = others.filter((p) => Math.abs(p.x) < 20.16 && p.y > HALF_L - 16.5).length;
  const inArc = others.filter((p) => dist(p, w.ball) < 9.15).length;
  const ahead = others.filter((p) => p.y > w.ball.y).length;
  check(inArea === 0 && inArc === 0 && ahead === 0, `everyone else outside the area and the arc, behind the ball (${inArea} in the area, ${inArc} in the arc, ${ahead} ahead)`);
  check(Math.abs(w.keeper.y - (HALF_L - 0.8)) < 0.3 && Math.abs(w.keeper.x) < 0.5, 'their keeper on his line, between the posts');
  check(w.player === sp.taker, 'you take it');
  const s0 = w.shots;
  kickIt(w, 0.25, 1);
  check(w.shots === s0 + 1, 'a tap on a penalty is a shot, not a pass');
  // theirs
  let scored = 0, taken = 0;
  for (let k = 0; k < 16; k++) {
    const w2 = fresh('positional', 300 + k);
    restart(w2, { kind: 'penalty', team: 'them', x: 0, y: -HALF_L + 11 });
    let t = 0; while (w2.setPiece && t < 400) { step(w2, idle); t++; }
    if (!w2.setPiece) taken++;
    const a0 = w2.against;
    for (let i = 0; i < 120; i++) step(w2, idle);
    if (w2.against > a0) scored++;
  }
  console.log(`     16 Rovers penalties: ${scored} scored`);
  check(taken === 16, 'Rovers take their penalties');
  check(scored >= 7 && scored <= 15, `and score most, not all (${scored}/16; real football ~75%)`);
}

// ---- 6. corners ----
{
  const w = fresh();
  for (const t of w.team) t.y += 30; // you've been attacking
  const sp = restart(w, { kind: 'corner', team: 'us', x: HALF_W - 0.5, y: HALF_L - 0.5 })!;
  check(!!sp && Math.hypot(w.ball.x - HALF_W, w.ball.y - HALF_L) < 1, 'the corner is taken from the corner arc');
  run(w, 360);
  const inBox = w.team.filter((t) => Math.abs(t.x) < 9 && t.y > HALF_L - 12).length;
  check(inBox >= 3, `your big men attack the box (${inBox} of yours in front of goal)`);
  const near = Math.min(...w.opp.map((o) => dist(o, w.ball)));
  check(near >= 9.0, `Rovers 9.15 m from the corner (closest ${near.toFixed(1)} m)`);
  const marked = w.team.filter((t) => t.y > HALF_L - 12 && Math.abs(t.x) < 9 && w.opp.some((o) => dist(o, t) < 2.5)).length;
  check(marked >= 2, `Rovers mark them (${marked} marked)`);
  // tap towards the box: a cross to one of yours
  kickIt(w, -0.95, -0.3);
  check(!!w.passTarget && w.loftedToYou, `tap: a cross into the box to #${w.passTarget?.num}`);
  // theirs
  const w2 = fresh();
  const sp2 = restart(w2, { kind: 'corner', team: 'them', x: -(HALF_W - 0.5), y: -(HALF_L - 0.5) })!;
  let t = 0; while (w2.setPiece && t < 400) { step(w2, idle); t++; }
  check(t / 60 > 1.4, `Rovers take time to set up before delivering (${(t / 60).toFixed(1)} s)`);
  let maxZ = 0;
  for (let i = 0; i < 60; i++) { step(w2, idle); maxZ = Math.max(maxZ, w2.ball.z); }
  check(maxZ > 2, `their corner comes into the box in the air (${maxZ.toFixed(1)} m)`);
  void sp2;
}

// ---- 7. goal kicks ----
{
  const w = fresh();
  restart(w, { kind: 'goalkick', team: 'us', x: 5, y: -HALF_L + 5.5 });
  const hk = w.homeKeeper!;
  run(w, 30);
  check(w.goalKick === 'us' && hk.holding, 'your goal kick: the keeper takes it');
  check(w.ball.z < 0.2, `the ball's on the ground, not in his hands (z ${w.ball.z.toFixed(2)})`);
  check(Math.abs(w.ball.x) < 9.16 && w.ball.y < -HALF_L + 6.8, 'from the goal area');
  const inside = w.opp.filter((o) => Math.abs(o.x) < 20.16 && o.y < -HALF_L + 16.5).length;
  check(inside === 0, `Rovers out of the penalty area until it's taken (${inside} inside)`);
  run(w, 300);
  check(!hk.holding && w.goalKick === null, 'he plays it (by himself if you don\'t)');
  const w2 = fresh();
  restart(w2, { kind: 'goalkick', team: 'them', x: -5, y: HALF_L - 5.5 });
  run(w2, 60);
  const ours = w2.team.filter((t) => Math.abs(t.x) < 20.16 && t.y > HALF_L - 16.5).length;
  check(ours === 0 && w2.ball.z < 0.2, `their goal kick: on the ground, your players out of the area (${ours} inside)`);
}

// ---- 8. kick-offs ----
{
  const w = createWorld({ match: true });
  check(w.setPiece?.kind === 'kickoff' && w.setPiece.team === 'us', 'the match starts with your kick-off');
  run(w, 90, { x: 0, y: 1, button: false });
  const wrongHalf = w.team.filter((t) => t.y > 0.01).length + w.opp.filter((o) => o.y < -0.01).length;
  const inCircle = w.opp.filter((o) => Math.hypot(o.x, o.y) < 9.15).length;
  check(wrongHalf === 0 && inCircle === 0, `everyone in his own half, Rovers outside the circle (${wrongHalf}, ${inCircle})`);
  check(w.ball.x === 0 && w.ball.y === 0, "you can't dribble off from the kick-off: it has to be kicked");
  kickIt(w, 0.5, -1);
  check(!w.setPiece && w.ball.struck, 'tap: kicked off (back to a midfielder)');
  // Rovers come out once it's kicked (they start in their shape through their half, as on TV, not
  // stood round the circle: five seconds to get to it)
  let closest = Infinity;
  for (let i = 0; i < 300; i++) { step(w, idle); closest = Math.min(closest, ...w.opp.map((o) => dist(o, w.ball))); }
  // (they come in from outside the circle, 9.6 m at least, towards the ball)
  check(closest < 9, `then Rovers come out to it (closest ${closest.toFixed(1)} m)`);
  // their kick-off
  const w2 = fresh();
  restart(w2, { kind: 'kickoff', team: 'them', x: 0, y: 0 });
  let t = 0; while (w2.setPiece && t < 300) { step(w2, idle); t++; }
  check(!w2.setPiece && t < 120, `Rovers kick off within 2 s (${(t / 60).toFixed(1)} s)`);
}

// ---- 9. advantage ----
{
  let adv = 0, stopped = 0;
  for (let k = 0; k < 10; k++) {
    const w = fresh('positional', 500 + k);
    const p = w.player;
    // you're through in their half, a defender lunges from behind
    p.x = 2; p.y = 12; p.vx = 0; p.vy = 6; p.fx = 0; p.fy = 1;
    w.ball.x = 2; w.ball.y = 12.6; w.ball.vx = 0; w.ball.vy = 6; w.ball.z = 0; w.ball.struck = false; w.lastTouch = 'us';
    for (const o of w.opp) { o.x = o.num * 3 - 15; o.y = -10; }
    const d = w.opp[2]; d.x = 2.4; d.y = 11.2; d.fx = 0; d.fy = 1;
    // try many lunges until one is a foul
    for (let i = 0; i < 400; i++) {
      d.x = p.x + 0.4; d.y = p.y - 0.8; d.tackleCool = 0; d.stunT = 0;
      step(w, { x: 0, y: 1, button: false });
      if (w.events.includes('advantage')) { adv++; break; }
      if (w.events.includes('foul') || w.events.includes('penalty')) { stopped++; break; }
      if (w.oppCarrier) break;
    }
  }
  console.log(`     10 fouls on you when you're through: ${adv} advantage, ${stopped} stopped for a free kick`);
  check(adv >= 1, 'the referee plays advantage when you\'re through');
}

// ---- 10. full matches ----
{
  let fk = 0, corners = 0, pens = 0, stuck = 0, longest = 0;
  for (let m = 0; m < 4; m++) {
    const w = createWorld({ match: true });
    w.oppSystem = SYSTEM_ORDER[m] as SystemId; w.rng = 777 + m;
    let s = 0, spT = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      const p = w.player, b = w.ball;
      let inp: InputState;
      if (w.throwIn) inp = w.throwIn.team === 'us' && w.throwIn.t > 1.2 ? { x: 0, y: 1, button: (s % 20) < 3 } : idle;
      else if (w.setPiece) inp = w.setPiece.team === 'us' && w.setPiece.t > 1.2 ? { x: w.setPiece.kind === 'kickoff' ? 0.5 : 0.1, y: w.setPiece.kind === 'kickoff' ? -1 : 1, button: (s % 20) < 3 } : idle;
      else if (w.passTarget === p && b.struck) inp = idle;
      else { const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1; inp = { x: dx / l, y: dy / l, button: (!b.struck && l < 1.3 && s % 50 < 3) || (!!w.oppCarrier && l < 1.6 && s % 40 === 0) }; }
      const had = w.setPiece;
      step(w, inp); s++;
      if (w.setPiece && !had) { if (w.setPiece.kind === 'free') fk++; if (w.setPiece.kind === 'corner') corners++; if (w.setPiece.kind === 'penalty') pens++; }
      if (w.setPiece) { spT += 1 / 60; longest = Math.max(longest, spT); } else spT = 0;
      if (w.setPiece && w.setPiece.t > 16) stuck++;
    }
  }
  console.log(`     4 matches: ${fk} free kicks, ${corners} corners, ${pens} penalties; longest set piece ${longest.toFixed(1)} s`);
  check(fk >= 2, 'free kicks happen in matches');
  check(stuck === 0, 'no set piece ever hangs');
}

console.log(failures ? `\n${failures} problems` : '\nall set-piece checks passed');
process.exit(failures ? 1 : 0);

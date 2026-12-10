// Who you're on: the ball's real path (air, bounce, roll), each man's time to it (turning, getting
// going), a high ball going to the man under it, respect for the man you're steering, the switch
// button going down the order, and the markers (next man, where a high ball lands).
import { HALF_L } from '../src/sim/constants';
import { ballPath, createWorld, interceptTime, step, type InputState, type Player, type World } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
const idle: InputState = { x: 0, y: 0, button: false };

/** an empty-ish pitch: everyone well out of the way except the men a test places */
function stage() {
  const w = createWorld({ match: true }) as World;
  w.setPiece = null; w.restart = null; w.throwIn = null; w.resetT = 0; w.switchCool = 0;
  w.team.forEach((t, i) => { t.x = -30 + i * 2; t.y = -HALF_L + 8; t.vx = t.vy = 0; });
  w.opp.forEach((o, i) => { o.x = -30 + i * 2; o.y = HALF_L - 8; o.vx = o.vy = 0; });
  w.oppCarrier = null; w.passTarget = null; w.lastTouch = 'us';
  const b = w.ball; b.z = 0; b.vz = 0; b.spin = 0; b.struck = false;
  return w;
}
const man = (w: World, n: number) => w.team.find((t) => t.num === n)!;
const put = (p: Player, x: number, y: number, vx = 0, vy = 0) => { p.x = x; p.y = y; p.vx = vx; p.vy = vy; };

// 1. the path: a rolled ball slows and stops; a lofted one comes down and bounces
{
  const w = stage();
  const b = w.ball; b.x = 0; b.y = 0; b.vx = 8; b.vy = 0;
  const p = ballPath(b, 6);
  const end = p[p.length - 1];
  check(end.x > 6 && end.x < 30 && Math.abs(end.t - 6) > 0.01, `a rolled pass slows and stops (${end.x.toFixed(1)} m on, after ${end.t.toFixed(1)} s)`);
  b.x = 0; b.y = 0; b.vx = 0; b.vy = 18; b.vz = 12;
  const q = ballPath(b, 4);
  const top = Math.max(...q.map((r) => r.z)), land = q.find((r) => r.t > 0.5 && r.z < 0.6);
  check(top > 5 && !!land && land.y > 25 && land.y < 45, `a lofted ball goes up ${top.toFixed(1)} m and lands ${land?.y.toFixed(1)} m on`);
}

// 2. a ball rolling away from the nearest man, towards another: the other one gets it
{
  const w = stage();
  const near = man(w, 6), far = man(w, 8);
  put(near, -3, 0); put(far, 14, 1);
  const b = w.ball; b.x = 0; b.y = 0; b.vx = 9; b.vy = 0; w.lastTouch = 'them'; // (a loose ball)
  w.player = near;
  for (let i = 0; i < 6; i++) step(w, idle);
  check(w.player === far, `rolling away from #${near.num} towards #${far.num}: you're on #${w.player.num} (the one it's going to)`);
}

// 3. a running man going the wrong way is slower to it than one standing as far away
{
  const w = stage();
  const runner = man(w, 6), still = man(w, 8);
  put(runner, -6, 0, -7, 0); put(still, 6, 0);
  const b = w.ball; b.x = 0; b.y = 0; b.vx = 0; b.vy = 0;
  const path = ballPath(b);
  const tr = interceptTime(runner, path), ts = interceptTime(still, path);
  check(ts < tr, `the same distance away, running the other way costs a turn (${tr.toFixed(2)} s vs ${ts.toFixed(2)} s)`);
}

// 4. a high ball: you're on the man who'll be under it, not the one nearest it now; the landing spot is marked
{
  const w = stage();
  const near = man(w, 6), under = man(w, 9);
  const b = w.ball; b.x = 0; b.y = -10; b.vx = 0; b.vy = 17; b.vz = 13; b.z = 0.3; w.lastTouch = 'them';
  const land = ballPath(b).find((q) => q.t > 0.3 && q.z < 1.9)!;
  put(near, 1, -8); put(under, land.x + 1, land.y + 2);
  w.player = near;
  for (let i = 0; i < 6; i++) step(w, idle);
  check(w.player === under, `a high clearance: you're on #${w.player.num}, the man under where it drops (not #${near.num} beside it now)`);
  check(!!w.dropAt && Math.hypot(w.dropAt.x - land.x, w.dropAt.y - land.y) < 1.5, `where it comes down is marked (${w.dropAt?.x.toFixed(1)}, ${w.dropAt?.y.toFixed(1)})`);
  for (let i = 0; i < 200 && b.z > 0.5; i++) step(w, idle);
  for (let i = 0; i < 60 && w.dropAt; i++) step(w, idle);
  check(!w.dropAt, 'and the mark goes once it\'s down');
}

// 4a. the mark stays put while the ball's in the air (with curl on it too): no shimmer
{
  for (const spin of [0, 3]) {
    const w = stage();
    const b = w.ball; b.x = -10; b.y = -20; b.z = 0.2; b.vx = 4; b.vy = 20; b.vz = 14; b.spin = spin; b.struck = true; w.lastTouch = 'them';
    let prev: { x: number; y: number } | null = null, worst = 0, frames = 0, gone = false, back = false;
    for (let i = 0; i < 240; i++) {
      step(w, idle);
      const d = w.dropAt;
      if (d) { frames++; if (gone) back = true; if (prev) worst = Math.max(worst, Math.hypot(d.x - prev.x, d.y - prev.y)); prev = { ...d }; }
      else if (frames) gone = true;
    }
    check(frames > 60 && worst < 0.01 && !back, `${spin ? 'a curling' : 'a'} long ball: the mark shows ${frames} frames and never moves (${worst.toFixed(3)} m) or blinks`);
    if (prev) { const land = { x: b.x, y: b.y }; void land; }
  }
}

// 4b. a pass along the floor, a little chip, a bounce: no landing mark (only a ball really in the air)
{
  for (const [name, vy, vz] of [['along the floor', 14, 0], ['a little chip', 14, 3.5], ['a bounce', 9, 2.5]] as const) {
    const w = stage();
    const r = man(w, 9); put(r, 0, 20); w.player = r;
    const b = w.ball; b.x = 0; b.y = 0; b.z = 0.1; b.vx = 0; b.vy = vy; b.vz = vz; b.struck = true; w.lastKick = 'pass'; w.passTarget = r;
    let shown = 0;
    for (let i = 0; i < 60; i++) { step(w, idle); if (w.dropAt) shown++; }
    check(shown === 0, `${name}: no landing mark`);
  }
}

// 5. your lofted pass to a man who can't get there: you go to the one who can, and it's his
{
  const w = stage();
  const recv = man(w, 9), other = man(w, 10);
  const b = w.ball; b.x = 0; b.y = -10; b.vx = 0; b.vy = 18; b.vz = 12; b.z = 0.3; b.struck = true; w.lastKick = 'pass';
  const land = ballPath(b).find((q) => q.t > 0.3 && q.z < 1.9)!;
  put(recv, land.x + 28, land.y - 14); put(other, land.x - 1, land.y + 1);
  w.passTarget = recv; w.player = recv; w.switchCool = 0;
  for (let i = 0; i < 20; i++) step(w, idle);
  check(w.player === other && w.passTarget === other, `a long ball the receiver can't reach: you're on #${w.player.num}, who's under it (not #${recv.num})`);
  // and an ordinary ground pass: you stay on the man it's for
  const w2 = stage();
  const r2 = man(w2, 9), o2 = man(w2, 10);
  const b2 = w2.ball; b2.x = 0; b2.y = 0; b2.vx = 0; b2.vy = 14; b2.struck = true; w2.lastKick = 'pass';
  put(r2, 0, 15); put(o2, 1, 6);
  w2.passTarget = r2; w2.player = r2;
  for (let i = 0; i < 20; i++) step(w2, idle);
  check(w2.player === r2, `a pass along the floor: you stay on the man it's for (#${w2.player.num})`);
}

// 6. you're steering your man onto a loose ball: he keeps it, unless someone's a lot closer
{
  const run = (steer: boolean) => {
    const w = stage();
    const mine = man(w, 6), other = man(w, 8);
    put(mine, -8, 0); put(other, 4.5, 0);
    const b = w.ball; b.x = 0; b.y = 0; b.vx = 0; b.vy = 0; w.lastTouch = 'them';
    w.player = mine; w.switchCool = steer ? 0.5 : 0; // (steering: he's been at it a moment already)
    for (let i = 0; i < 40; i++) step(w, steer ? { x: 1, y: 0, button: false } : idle);
    return { w, mine };
  };
  const s = run(true), n = run(false);
  check(s.w.player === s.mine, 'steering your man at it (the other man a bit nearer): you keep him');
  check(n.w.player !== n.mine, 'not steering: you go to the nearer man');
}

// 7. the switch button: down the order with each quick press, from the top again after a pause; the next man marked
{
  const w = stage();
  const c = w.opp.find((o) => o.num === 8)!;
  put(c, 0, 0); w.ball.x = 0; w.ball.y = -0.5; w.oppCarrier = c; w.lastTouch = 'them';
  const a = man(w, 5), b2 = man(w, 4), d = man(w, 6), fwd = man(w, 9);
  put(a, 0.5, -8); put(b2, -4, -11); put(d, 5, -6); put(fwd, 2, 15);
  w.player = fwd; w.switchCool = 5;
  step(w, idle);
  const marked = w.nextMan;
  const seen: number[] = [];
  for (let k = 0; k < 3; k++) { step(w, { ...idle, swap: true }); step(w, idle); seen.push(w.player.num); }
  check(new Set(seen).size === 3 && !seen.includes(fwd.num), `three quick presses: three different men, best first (#${seen.join(' → #')})`);
  check(marked?.num === seen[0], `the next man was marked before you pressed (#${marked?.num})`);
  w.t += 1.5; // (a pause)
  w.switchCool = 0;
  step(w, { ...idle, swap: true });
  check(!!w.switchCycle && w.switchCycle.i === 0, `after a pause it starts from the top of the order again (#${w.player.num})`);
}

// 8. in a match: control doesn't flick back and forth
{
  const w = createWorld({ match: true }) as World;
  w.rng = 4100; w.halfLen = 120;
  const pilot = newAutopilot();
  let sw = 0, flick = 0, steps = 0;
  const last: number[] = [];
  while (w.phase !== 'full' && steps++ < 60 * 600) {
    const before = w.player;
    step(w, cpuInput(w, pilot));
    if (w.player !== before && w.events.includes('switch')) {
      sw++;
      if (last.length && last[last.length - 1] === w.player.num && steps - (last as any).at < 30) flick++;
      last.push(before.num); (last as any).at = steps;
    }
  }
  const mins = w.clock / (w.halfLen / 45);
  check(flick <= sw * 0.05, `in a match: ${sw} switches, ${flick} straight back to the man you'd just left (within half a second)`);
  console.log(`     (${(sw / (mins / 90)).toFixed(0)} switches a 90 minutes)`);
}

console.log(bad ? `\n${bad} problems` : '\nall selection checks passed');
process.exit(bad ? 1 : 0);

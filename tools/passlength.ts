// Holding the button for a pass now sets how long it is. A tap is the short pass (the assist picks
// the man you're facing, usually the nearest). Held, it's a longer ball: 18 m at the start of the
// hold up to 48 m just before it fires, to the teammate nearest that length in the direction you're
// facing (a man much closer than you asked for is skipped). Nobody that far that way: a lofted ball
// into space, that long. Near goal and facing it, holding is still a shot.
import { createWorld, step, passLengthFor, type World, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };

/** our man at (0, y) facing up; three teammates ahead at 8, 30 and 45 m (or none); hold for `frames` */
function scene(frames: number, mates: boolean, y = -25) {
  const w = createWorld({ match: true }) as World;
  w.setPiece = null; w.resetT = 0;
  step(w, { x: 0, y: 0, button: false });
  const p = w.player;
  for (const o of w.opp) { o.x = o.x > 0 ? 32 : -32; o.y = 48; }
  const others = w.team.filter((t) => t !== p);
  for (const t of others) { t.x = t.x > 0 ? 31 : -31; t.y = -48; t.vx = 0; t.vy = 0; }
  const near = others[0], mid = others[1], far = others[2];
  if (mates) { near.x = 1; near.y = y + 8; mid.x = -3; mid.y = y + 30; far.x = 2; far.y = y + 45; }
  p.x = 0; p.y = y; p.vx = 0; p.vy = 0; p.fx = 0; p.fy = 1;
  const b = w.ball; b.x = 0; b.y = y + 0.4; b.z = 0; b.vx = 0; b.vy = 0; b.struck = false; w.lastTouch = 'us'; w.oppCarrier = null; w.noTouchT = 0;
  const start = { x: b.x, y: b.y };
  let kind = '', target: Player | null = null, landed: number | null = null, got = false, kickAt = start, prevVz = 0;
  for (let i = 0; i < 400; i++) {
    const bx = b.x, by = b.y;
    // (stick up while pressing, then let go: otherwise he runs onto his own ball into space and dribbles it on)
    step(w, i < frames + 2 ? { x: 0, y: 1, button: i < frames } : { x: 0, y: 0, button: false });
    if (!kind && (w.events.includes('pass') || w.events.includes('shot'))) kickAt = { x: bx, y: by };
    if (!kind && (w.events.includes('pass') || w.events.includes('shot'))) { kind = w.events.includes('shot') ? 'shot' : 'pass'; target = w.passTarget; }
    // first time it comes down: it bounces in the same step, so look for vz turning from down to up
    if (kind && landed === null && i > frames + 3 && prevVz < -0.5 && (b.vz >= 0 || b.z <= 0.05)) landed = Math.hypot(b.x - kickAt.x, b.y - kickAt.y);
    prevVz = b.vz;
    if (kind && target && w.events.includes('receive') && w.player === target) got = true;
    if (kind && Math.hypot(b.vx, b.vy) < 0.3 && b.z < 0.05) break;
    if (w.oppCarrier || w.restart) break;
  }
  const who = !target ? (kind ? 'into space' : 'nothing') : target === near ? 'the man 8 m away' : target === mid ? 'the man 30 m away' : target === far ? 'the man 45 m away' : 'someone else';
  return { kind, who, got, landed: landed ?? 0, travel: Math.hypot(b.x - start.x, b.y - start.y), want: passLengthFor(frames / 60) };
}

console.log('your man in his own half, facing up; teammates ahead at 8, 30 and 45 m:\n');
const rows: [string, number][] = [['tap', 4], ['hold 0.25 s', 15], ['hold 0.32 s', 19], ['hold 0.40 s', 24], ['hold 0.47 s', 28]];
const res: Record<string, ReturnType<typeof scene>> = {};
for (const [name, f] of rows) {
  const r = scene(f, true); res[name] = r;
  console.log(`  ${name.padEnd(12)} ${r.kind.padEnd(5)} to ${r.who.padEnd(20)} ${r.got ? 'he has it ' : 'NOT reached'} (asked for ${r.want ? Math.round(r.want) + ' m' : 'a short pass'}; first bounce ${r.landed.toFixed(0)} m)`);
}
check(res['tap'].who === 'the man 8 m away', 'a tap is still the short pass to the man close by');
check(res['hold 0.25 s'].who !== 'the man 8 m away' && res['hold 0.32 s'].who !== 'the man 8 m away', 'holding it never gives you the short pass to the man close by');
check(res['hold 0.47 s'].who === 'the man 45 m away', 'holding it nearly all the way finds the man 45 m away');
check(rows.every(([n]) => res[n].got), 'every one of those passes reaches the man it was for');
check(res['hold 0.32 s'].who === 'the man 30 m away', 'a middling hold finds the man 30 m away');

console.log('\nnobody ahead:');
const space = rows.slice(1).map(([name, f]) => { const r = scene(f, false); console.log(`  ${name.padEnd(12)} ${r.kind.padEnd(5)} ${r.who} (asked for ${Math.round(r.want ?? 0)} m; first bounce ${r.landed.toFixed(0)} m, stopped at ${r.travel.toFixed(0)} m)`); return r; });
check(space.every((r) => r.who === 'into space') && space[space.length - 1].travel > space[0].travel + 10, 'with nobody there, the longer you hold the further it goes into space');
check(space.every((r) => Math.abs(r.landed - (r.want ?? 0)) < 6), 'into space it comes down about where you asked (within 6 m)');
check(space.every((r) => r.travel - r.landed < 13), 'and it checks up when it lands: backspin, so it runs on less than 13 m');

const shot = scene(20, true, HALF_L - 20);
console.log(`\n20 m out facing goal, held: ${shot.kind}`);
check(shot.kind === 'shot', 'near goal and facing it, holding is still a shot');
console.log(bad ? `${bad} problems` : 'all pass-length checks passed');

// Two players: the second human plays for Rovers. He's always on one of theirs (the man on the ball,
// the man a pass is for, or the nearest); his man goes where his stick says; with the ball the
// computer never passes or shoots for him (tap passes the way he points, hold shoots); his button
// near your man on the ball is a tackle. The computer still runs the rest of Rovers and the keeper.
//   npm run twoplayer
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, type World, type InputState } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
const len = (x: number, y: number) => Math.hypot(x, y);

// 1. a stick left alone: their man on the ball keeps it (nobody passes or shoots for him)
{
  const w = createWorld({ match: true }) as World; w.rng = 4242;
  const pilot = newAutopilot();
  let auto = 0, held = 0, notOpp = 0;
  for (let s = 0; s < 60 * 120; s++) {
    const before = w.oppCarrier && w.oppCarrier === w.p2Man && !w.setPiece && !w.throwIn ? w.oppCarrier : null;
    step(w, cpuInput(w, pilot), { x: 0, y: 0, button: false });
    if (w.p2Man && !w.opp.includes(w.p2Man)) notOpp++;
    if (before) { held++; if (w.events.some((e) => e === 'oppPass' || e === 'oppShot' || e === 'clear')) auto++; }
  }
  check(held > 60, `Rovers had the ball under the second player (${held} steps)`);
  check(auto === 0, `the computer never passed or shot for him (${auto} times)`);
  check(notOpp === 0, 'he was always on one of the Rovers');
}

// 2. a simple second player: runs at goal, passes now and then, shoots from 25 m, tackles
function bot(w: World, s: number): InputState {
  const m = w.p2Man;
  if (!m) return { x: 0, y: 0, button: false };
  const b = w.ball;
  if (w.oppCarrier === m) {
    const toGoal = len(m.x, m.y + HALF_L);
    const dx = -m.x, dy = -HALF_L - m.y, l = len(dx, dy) || 1;
    if (toGoal < 25) return { x: dx / l, y: dy / l, button: (s % 40) < 25 };
    // a pass every couple of seconds, sideways-forwards
    if (s % 150 < 3) return { x: Math.sign(-m.x || 1) * 0.7, y: -0.7, button: true };
    return { x: dx / l * 0.4, y: -1, button: false };
  }
  const dx = b.x - m.x, dy = b.y - m.y, l = len(dx, dy) || 1;
  return { x: dx / l, y: dy / l, button: l < 2.2 && s % 20 < 2 };
}
let shots = 0, passes = 0, tackles = 0, goals = 0, against = 0, fullTimes = 0;
for (let m = 0; m < 3; m++) {
  const w = createWorld({ match: true }) as World; w.rng = 900 + m * 31; w.halfLen = 150;
  const pilot = newAutopilot();
  let s = 0;
  while (w.phase !== 'full' && s < 60 * 900) {
    const pm = w.p2Man, carrier = w.oppCarrier === pm && !!pm;
    step(w, cpuInput(w, pilot), bot(w, s)); s++;
    if (carrier && w.events.includes('oppShot')) shots++;
    if (carrier && w.events.includes('oppPass')) passes++;
    if (!carrier && pm && w.events.includes('tackle') && w.p2Press) tackles++;
  }
  if (w.phase === 'full') fullTimes++;
  goals += w.against; against += w.goals;
}
console.log(`  three matches: the second player shot ${shots} times, passed ${passes}, went in for ${tackles} tackles; Rovers ${goals}, TFC ${against}`);
check(fullTimes === 3, 'every match ran to full time');
check(shots >= 3, 'he got shots away');
check(passes >= 20, 'he passed');
check(tackles >= 5, 'his presses near your man were tackles');
process.exit(bad ? 1 : 0);

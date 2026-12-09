// The end of each half, as a referee runs it (Law 7): added time goes up at 45 and 90 minutes; a
// penalty awarded is completed before he blows; he doesn't blow mid-attack (only when the ball is
// dead or back in midfield, or half a minute after the added time at most), never with a shot in
// the air.   npm run fulltime
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, type World } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

// 1. CPU matches: where the ball was at each whistle, how much was added, and how far past it
let excusedN = 0, whistles = 0, inAttack = 0, shotAir = 0, added: number[] = [], late: number[] = [];
for (let m = 0; m < Number(process.env.MATCHES ?? 8); m++) {
  const w = createWorld({ match: true }) as World; w.rng = 3100 + m * 53; w.halfLen = 150;
  const pilot = newAutopilot();
  let s = 0, half = 1, excused = false;
  while (w.phase !== 'full' && s < 60 * 900) {
    // (a shot that's gone out of play isn't "in the air" any more)
    const before = { phase: w.phase, struck: !w.restart && w.ball.struck && w.lastKick === 'shot' && w.ball.inFlightT < 2 && Math.hypot(w.ball.vx, w.ball.vy) > 6, y: w.ball.y, dead: !!w.restart || !!w.setPiece || !!w.throwIn || w.keeper.holding || !!w.homeKeeper?.holding };
    step(w, cpuInput(w, pilot)); s++;
    // (a penalty or a goal after the added time is up keeps the half going: that's allowed)
    if (w.addedMin > 0 && w.clock > half * w.halfLen + (w.addedMin * w.halfLen) / 45 && w.events.some((e) => e === 'penalty' || e === 'goal' || e === 'conceded')) excused = true;
    // (nor a penalty still being taken when the time's up: it's completed first, Law 14)
    if (w.addedMin > 0 && (w.penLive || w.setPiece?.kind === 'penalty') && w.clock > half * w.halfLen + (w.addedMin * w.halfLen) / 45) excused = true;
    // (nor does a shot still on its way when the half-minute's up: he waits for it to land)
    if (w.addedMin > 0 && before.struck && w.clock > half * w.halfLen + ((w.addedMin + 0.5) * w.halfLen) / 45) excused = true;
    if (before.phase === 'play' && w.phase !== 'play') {
      whistles++;
      added.push(w.addedMin);
      const perMin = w.halfLen / 45;
      late.push(excused ? 0 : (w.clock - half * w.halfLen) / perMin - w.addedMin);
      if (excused) excusedN++;
      excused = false;
      if (before.struck) shotAir++;
      if (!before.dead && Math.abs(before.y) > HALF_L / 3 && (w.clock - half * w.halfLen) / perMin - w.addedMin < 0.45) inAttack++;
      half++;
    }
  }
}
console.log(`${whistles} whistles · added ${added.join(', ')} min · blown ${late.map((x) => x.toFixed(2)).join(', ')} min after the added time (${excusedN} kept going for a penalty, a goal or a shot on its way)`);
check(added.every((a) => a >= 1 && a <= 8), 'added time goes up every half (1 to 8 minutes)');
check(late.every((x) => x >= 0 && x <= 0.55), 'he blows once the added time is up, half a minute later at most');
check(shotAir === 0, `never with a shot in the air (${shotAir})`);
check(inAttack === 0, `not in the middle of an attack (${inAttack} times in a final third with the ball live)`);

// 2. a penalty awarded as time runs out: it is taken, and the half ends after it
for (const team of ['us', 'them'] as const) {
  const w = createWorld({ match: true }) as World; w.rng = 77;
  w.halfLen = 150;
  w.clock = w.halfLen - 0.05; w.addedMin = 1; w.clock = w.halfLen + (w.halfLen / 45) * 1 - 0.05;
  w.setPiece = null; w.throwIn = null; w.resetT = 0.5;
  w.restart = { kind: 'penalty', team, x: 0, y: team === 'us' ? HALF_L - 11 : -HALF_L + 11 };
  const pilot = newAutopilot();
  let kicked = false, s = 0, goalsBefore = w.goals + w.against;
  while (w.phase === 'play' && s < 60 * 40) {
    step(w, cpuInput(w, pilot)); s++;
    if (w.events.includes('shot') || w.events.includes('oppShot')) kicked = true;
  }
  const scored = w.goals + w.against > goalsBefore;
  check(kicked && w.phase === 'break', `${team === 'us' ? 'your' : "Rovers'"} penalty in the last second is taken before half time (${kicked ? 'kicked' : 'not kicked'}, ${scored ? 'scored' : 'no goal'}, then ${w.phase})`);
}
console.log(bad ? `${bad} problems` : 'all full-time checks passed');
process.exit(bad ? 1 : 0);

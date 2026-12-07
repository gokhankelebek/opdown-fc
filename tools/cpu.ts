// CPU vs CPU: the autopilot plays your team against each Rovers system. Every match should finish,
// nothing should hang, both sides should make chances, and every set piece should get taken.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, systemInfo, type SystemId } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 4); // (fewer and the shot counts are mostly luck)
let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
let gUs = 0, gThem = 0, sUs = 0, sThem = 0, hung = 0, unfinished = 0, matches = 0, passes = 0, done = 0;
for (const id of SYSTEM_ORDER) {
  for (let m = 0; m < N; m++) {
    const w = createWorld({ match: true });
    w.oppSystem = id as SystemId; w.rng = 9000 + m * 31;
    const pilot = newAutopilot();
    let s = 0, still = 0, sx = 0, sy = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      step(w, cpuInput(w, pilot)); s++;
      const b = w.ball;
      if (Math.hypot(b.x - sx, b.y - sy) < 0.3 && w.phase === 'play' && w.resetT <= 0) { still += 1 / 60; if (still > 16) { hung++; still = -1e9; } }
      else { still = 0; sx = b.x; sy = b.y; }
    }
    matches++;
    if (w.phase !== 'full') unfinished++;
    gUs += w.goals; gThem += w.against; sUs += w.shots; sThem += w.oppShots; passes += w.passes; done += w.passesDone;
    console.log(`${systemInfo(id).name.padEnd(30)} TFC ${w.goals}–${w.against} Rovers   shots ${w.shots}–${w.oppShots}   your passes ${w.passesDone}/${w.passes}   ${w.phase === 'full' ? '' : 'DID NOT FINISH'}`);
  }
}
console.log(`\n${matches} matches: TFC ${gUs}–${gThem} Rovers, shots ${sUs}–${sThem}, your pass completion ${Math.round((100 * done) / Math.max(1, passes))}%`);
check(unfinished === 0, 'every match reaches full time');
check(hung === 0, 'the ball never sits still for long (every restart gets taken)');
// (defenders now cut out passes that go near them, so the CPU makes fewer chances than it used to)
check(sUs >= matches * 1 && sThem >= matches * 2, 'both sides make chances (the CPU playing for you 1+ shot a match against the tougher defending and the offside line, Rovers 2+)');
check(gUs > 0, 'the CPU scores for you');
check(passes >= matches * 15 && done / passes > 0.55, 'the CPU passes the ball (not just dribbles)');
console.log(failures ? `\n${failures} problems` : '\nall CPU vs CPU checks passed');
process.exit(failures ? 1 : 0);

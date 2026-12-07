// A replay must not change the match: play a match with replays shown at every goal, and the same
// match without them, and check they come out identical (npm run replaycheck).
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, setMatchLength, type World } from '../src/sim/world';
import { Recorder, capture, apply } from '../src/replay';

function play(withReplays: boolean, seed: number) {
  const w: World = createWorld({ match: true }); w.rng = seed; setMatchLength(w, 150);
  const pilot = newAutopilot(); const rec = new Recorder(8);
  let n = 0, shown = 0, goals = 0;
  while (w.phase !== 'full' && n < 60 * 600) {
    const before = w.goals + w.against;
    step(w, cpuInput(w, pilot)); n++;
    rec.record(w, n);
    if (withReplays && w.goals + w.against > before) {
      goals++;
      const frames = rec.range(n - 270, n);
      const saved = capture(w);
      for (const f of frames) apply(f); // (drawn, in the game)
      apply(saved);
      shown++;
    }
  }
  return { sig: JSON.stringify([w.goals, w.against, w.t, w.ball.x, w.ball.y, w.team.map((p) => [p.x, p.y]), w.opp.map((p) => [p.x, p.y])]), shown, goals };
}
let bad = 0, total = 0;
for (const seed of [11, 222, 3333, 4444]) {
  const a = play(false, seed), b = play(true, seed);
  const ok = a.sig === b.sig; total += b.shown;
  console.log(`${ok ? 'OK ' : 'BAD'} seed ${seed}: ${b.shown} replays shown, match identical: ${a.sig === b.sig}`);
  if (!ok) bad++;
}
if (!total) { console.log('BAD no goals, so no replays were tested'); bad++; }
console.log(bad ? 'replay checks FAILED' : 'all replay checks passed');
if (bad) process.exit(1);

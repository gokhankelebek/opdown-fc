// "I go for the ball to stop one of theirs and it flies off like a shot." Over CPU vs CPU matches,
// every strike your side makes in the first second after the ball was theirs: what kind of touch
// it was, how hard, how far. A knee-high bouncing ball used to be volleyed at shot pace (25 m/s,
// 40-48 m) from anywhere, your own box included. Now only a volley at goal is struck like a shot
// (a strike at goal is left out of the counts: that's a shot, not an intervention).
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type World } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 3);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const tally: Record<string, { n: number; far: number; v: number }> = {};
let all = 0, far = 0, shotLikeAway = 0;

for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World & Record<string, any>;
  w.oppSystem = id; w.rng = 300 + m * 17 + id.length; w.halfLen = 240;
  const pilot = newAutopilot();
  let s = 0, theirsT = 99;
  let track: { k: string; x: number; y: number; v: number } | null = null;
  while (w.phase !== 'full' && s < 60 * 700) {
    const prevV = Math.hypot(w.ball.vx, w.ball.vy), bz = w.ball.z, me = w.player;
    step(w, cpuInput(w, pilot)); s++;
    theirsT = w.oppCarrier || w.lastTouch === 'them' ? 0 : theirsT + 1 / 60;
    const v = Math.hypot(w.ball.vx, w.ball.vy);
    const kinds = w.events.filter((e) => ['pass', 'shot', 'volley', 'header', 'touch', 'clear', 'loose', 'won', 'receive'].includes(e));
    if (!track && theirsT < 1 && w.lastTouch === 'us' && v > prevV + 3 && kinds.length) {
      track = { k: kinds.join('+') + (bz > 0.45 ? ' (ball in the air)' : ''), x: w.ball.x, y: w.ball.y, v };
      // struck at shot pace, but not at goal: from beyond his volley range (30 m, a Volley Specialist
      // 36 m), or not going towards their goal
      const atGoal = (w.events.includes('shot') || w.events.includes('volley')) && w.ball.vy > 0 && HALF_L - w.ball.y <= me.ph.volleyRange;
      // (a headed clearance is meant to be firm, and a whipped cross to a teammate is a pass, not an accident)
      if (v > 20 && !atGoal && !w.events.includes('header') && !w.events.includes('cross')) shotLikeAway++;
      if (atGoal) { track = null; theirsT = 99; continue; } // a strike at goal isn't what this is about
    }
    if (track && ((v < 0.3 && w.ball.z < 0.05) || w.oppCarrier || w.restart)) {
      const d = Math.hypot(w.ball.x - track.x, w.ball.y - track.y);
      const t = (tally[track.k] ??= { n: 0, far: 0, v: 0 }); t.n++; t.v += track.v; all++;
      // (a headed clearance is meant to go a long way: it's kicks this is about)
      if (d > 25 && !track.k.startsWith('header')) { t.far++; far++; }
      track = null;
    }
  }
}
console.log(`your side's touches in the first second after winning the ball (${SYSTEM_ORDER.length * N} matches)\n`);
for (const [k, t] of Object.entries(tally).sort((a, b) => b[1].n - a[1].n))
  console.log(`${k.padEnd(30)} ${String(t.n).padStart(4)}   over 25 m ${String(t.far).padStart(3)}   average speed ${(t.v / t.n).toFixed(1)} m/s`);
console.log('');
check(shotLikeAway === 0, `nothing is struck at shot pace (over 20 m/s) except at goal (${shotLikeAway})`);
check(far / Math.max(1, all) < 0.04, `hardly anything goes more than 25 m (${far} of ${all})`);
console.log(bad ? `${bad} problems` : 'all intervention checks passed');

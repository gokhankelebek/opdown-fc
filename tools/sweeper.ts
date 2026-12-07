// Loose and dropping balls around the box: does the keeper come and collect the ones he should?
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, type World } from '../src/sim/world';
function scene(setup: (w: World) => void, frames = 180) {
  const w = createWorld();
  // park your team well away unless the scenario moves someone
  w.team.forEach((t, i) => { t.x = -20 + i * 12; t.y = 10; });
  w.player = w.team[0];
  setup(w);
  for (let i = 0; i < frames; i++) {
    step(w, { x: 0, y: 0, button: false });
    if (w.keeper.holding) return `keeper collected it after ${(i / 60).toFixed(2)} s (came ${(HALF_L - w.keeper.y).toFixed(1)} m off his line)`;
    if (w.events.includes('goal')) return 'GOAL';
  }
  const near = Math.min(...w.team.map((t) => Math.hypot(t.x - w.ball.x, t.y - w.ball.y)));
  return `keeper stayed (ball now ${near < 1.2 ? 'with your player' : 'still loose'})`;
}
const want = (s: string, ok: boolean) => console.log((ok ? 'OK  ' : 'BAD ') + s);

let r = scene((w) => { w.ball.x = 3; w.ball.y = 44; });
want(`loose ball 8.5 m out, attackers far away       -> ${r}`, r.startsWith('keeper collected'));
r = scene((w) => { w.ball.x = -10; w.ball.y = 38; w.ball.vx = 1; w.ball.vy = 1; });
want(`slow ball rolling at the edge of the box       -> ${r}`, r.startsWith('keeper collected'));
r = scene((w) => { w.ball.x = 1; w.ball.y = 40; w.ball.z = 5; w.ball.vx = 0.3; w.ball.vy = 3; w.ball.vz = 2; w.ball.struck = true; w.lastKick = 'pass'; });
want(`high ball dropping into the six-yard box       -> ${r}`, r.startsWith('keeper collected'));
r = scene((w) => { w.ball.x = -4; w.ball.y = 40; w.team[3].x = -4; w.team[3].y = 34; w.player = w.team[3]; });
want(`loose ball, your striker 6 m away from it      -> ${r}`, !r.startsWith('keeper collected'));
r = scene((w) => { const p = w.team[3]; w.player = p; p.x = 0; p.y = 36; p.fx = 0; p.fy = 1; w.ball.x = 0; w.ball.y = 36.6; }, 40);
want(`your striker dribbling into the box             -> ${r}`, !r.startsWith('keeper collected'));
r = scene((w) => { w.ball.x = 15; w.ball.y = 20; });
want(`loose ball 32 m out (outside his area)          -> ${r}`, !r.startsWith('keeper collected'));

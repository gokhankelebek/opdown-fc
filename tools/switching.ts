// Loose-ball situations: does control go to the teammate nearest the ball, and how fast?
import { createWorld, step, type World } from '../src/sim/world';
let lastW: World;
function waitSwitch(w: World, near: number, maxF = 120) {
  lastW = w;
  for (let i = 0; i < maxF; i++) {
    step(w, { x: 0, y: 0, button: false });
    if (w.player === w.team[near]) return i;
  }
  return -1;
}
function reach(w: World) {
  for (let i = 0; i < 240; i++) {
    if (Math.hypot(w.ball.x - w.player.x, w.ball.y - w.player.y) < 1.0) return i;
    step(w, { x: 0, y: 0, button: false });
  }
  return -1;
}
const report = (name: string, f: number) => {
  const r = f < 0 ? -1 : reach(lastW);
  console.log(name.padEnd(46), f < 0 ? 'NEVER switched (2 s)' : `switched after ${(f / 60).toFixed(2)} s`, '|', r < 0 ? 'never got to the ball' : `on the ball ${(r / 60).toFixed(2)} s later (stick untouched)`);
};

// 1. plain loose ball rolling slowly near #11, you are #8 far away
{ const w = createWorld(); w.player = w.team[0]; w.team[0].x = -15; w.team[0].y = 0;
  w.ball.x = w.team[2].x - 2; w.ball.y = w.team[2].y; w.ball.vx = 1; w.ball.vy = 0;
  report('loose ball next to #11, you far away', waitSwitch(w, 2)); }

// 2. a pass that misses its man and rolls on near another teammate
{ const w = createWorld(); w.player = w.team[0];
  w.passTarget = w.team[3]; w.lastKick = 'pass'; w.ball.struck = true;
  w.ball.x = w.team[2].x - 3; w.ball.y = w.team[2].y; w.ball.vx = 2; w.ball.vy = 0;
  report('missed pass, now rolling slowly next to #11', waitSwitch(w, 2)); }

// 3. a shot that came back off the post / was blocked, still flagged as a shot
{ const w = createWorld(); w.player = w.team[0]; w.team[0].x = -10; w.team[0].y = 10;
  w.lastKick = 'shot'; w.ball.struck = true;
  w.ball.x = w.team[3].x + 1.5; w.ball.y = w.team[3].y; w.ball.vx = -1; w.ball.vy = -2;
  report('rebound off the post, dropping near #9', waitSwitch(w, 3)); }

// 4. keeper rolls it out while you're far away
{ const w = createWorld(); w.player = w.team[0]; w.team[0].x = -20; w.team[0].y = 0;
  w.keeper.holding = true; w.keeper.holdT = 0.05; w.team[3].x = 2; w.team[3].y = 38;
  report('keeper rolls it out, #9 nearest', waitSwitch(w, 3)); }

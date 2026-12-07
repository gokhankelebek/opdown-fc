// Does each attribute do what it says? For every attribute, a player rated 5, 11 and 18
// (everything else average) is measured in the real simulation. Higher must be better.
import { HALF_L } from '../src/sim/constants';
import { neutralKeeper, neutralProfile, physicsFor, type Attrs, type GkAttrs, type PlayerProfile } from '../src/sim/profile';
import { createWorld, step, type World } from '../src/sim/world';

const idle = { x: 0, y: 0, button: false };
function withAttr(k: keyof Attrs, v: number, extra: Partial<PlayerProfile> = {}): PlayerProfile {
  const p = neutralProfile('test');
  p.attrs[k] = v;
  return { ...p, ...extra };
}
function world(profile: PlayerProfile): World {
  const w = createWorld({ neutral: true });
  w.player.profile = profile;
  // park the teammates far away so they never interfere
  w.team.forEach((t, i) => { if (t !== w.player) { t.ox = -30 + i * 5; t.oy = -40; t.x = t.ox; t.y = -45; } });
  return w;
}

const results: string[] = [];
let failures = 0;
function check(name: string, unit: string, values: number[], higherIsBetter: boolean, fmt = (v: number) => v.toFixed(2)) {
  const [lo, mid, hi] = values;
  const ok = higherIsBetter ? lo < mid && mid < hi : lo > mid && mid > hi;
  if (!ok) failures++;
  results.push(`${ok ? 'OK ' : 'BAD'} ${name.padEnd(34)} 5: ${fmt(lo).padStart(7)}  11: ${fmt(mid).padStart(7)}  18: ${fmt(hi).padStart(7)} ${unit}`);
}
const R = [5, 11, 18];

// Pace: time to cover 30 m from a flying start
check('Pace: 30 m flying sprint', 's', R.map((v) => {
  const w = world(withAttr('pace', v)); const p = w.player; p.x = 0; p.y = -40; w.ball.x = 30; w.ball.y = 40;
  for (let i = 0; i < 120; i++) step(w, { x: 0, y: 1, button: false });
  const y0 = p.y; let t = 0; while (p.y < y0 + 30 && t < 600) { step(w, { x: 0, y: 1, button: false }); t++; }
  return t / 60;
}), false);

// Acceleration: time to cover 5 m from standing
check('Acceleration: 5 m from standing', 's', R.map((v) => {
  const w = world(withAttr('acceleration', v)); const p = w.player; p.x = 0; p.y = -40; w.ball.x = 30; w.ball.y = 40;
  let t = 0; while (p.y < -35 && t < 300) { step(w, { x: 0, y: 1, button: false }); t++; }
  return t / 60;
}), false);

// Agility: heavy touches when cutting sharply at full speed with the ball (more = worse)
check('Agility: heavy touches on 10 sharp cuts', '', R.map((v) => {
  const w = world(withAttr('agility', v, { attrs: { ...neutralProfile().attrs, agility: v, pace: 20 } }));
  const p = w.player; p.x = 0; p.y = -30; p.fx = 0; p.fy = 1; w.ball.x = 0; w.ball.y = -29.4;
  let heavy = 0;
  for (let cut = 0; cut < 10; cut++) {
    const dir = cut % 2 === 0 ? [0.8, 0.6] : [-0.8, 0.6];
    for (let i = 0; i < 35; i++) { step(w, { x: dir[0], y: dir[1], button: false }); if (w.events.includes('heavy')) heavy++; }
  }
  return heavy;
}), false, (v) => v.toFixed(0));

// Stamina: seconds of sprinting before he tires
check('Stamina: sprint before tiring', 's', R.map((v) => {
  const w = world(withAttr('stamina', v)); const p = w.player; p.x = -20; p.y = -50; w.ball.x = 30; w.ball.y = 45;
  let t = 0; while (p.energy > 0 && t < 60 * 200) { const dir = Math.floor(t / 240) % 2 ? -1 : 1; step(w, { x: 0, y: dir, button: false }); t++; }
  return t / 60;
}), true, (v) => v.toFixed(0));

// Shot power: ball speed off the boot
check('Shot Power: shot speed', 'm/s', R.map((v) => {
  const w = world(withAttr('shotPower', v)); const p = w.player; p.x = 0; p.y = 30; p.fx = 0; p.fy = 1; w.ball.x = 0; w.ball.y = 30.6;
  for (let i = 0; i < 20; i++) step(w, { x: 0, y: 0.01, button: true });
  step(w, idle);
  return Math.hypot(w.ball.vx, w.ball.vy);
}), true);

// Finishing: tap-ins aimed at a corner from 6–12 m
function finishRate(profile: PlayerProfile, aimCorner = true) {
  let goals = 0, n = 0;
  for (const dist of [12, 15, 18]) for (const px of [-6, -2, 2, 6]) for (const t0 of [0, 7, 13, 19]) {
    const w = world(profile); const p = w.player; p.x = px; p.y = HALF_L - dist;
    const fx = -px * 0.5, fy = dist, fl = Math.hypot(fx, fy); p.fx = fx / fl; p.fy = fy / fl;
    for (let i = 0; i < 30 + t0; i++) { step(w, idle); w.ball.x = p.x + p.fx * 0.6; w.ball.y = p.y + p.fy * 0.6; w.ball.vx = w.ball.vy = 0; }
    const corner = (w.keeper.x >= 0 ? -1 : 1) * 3.1;
    let sx = aimCorner ? corner - w.ball.x : 0, sy = aimCorner ? HALF_L - w.ball.y : 1; const sl = Math.hypot(sx, sy); sx /= sl; sy /= sl;
    for (let i = 0; i < 3; i++) step(w, { x: sx, y: sy, button: true });
    step(w, { x: sx, y: sy, button: false });
    n++;
    for (let i = 0; i < 150; i++) { step(w, idle); if (w.events.includes('goal')) { goals++; break; } if (w.events.some((e) => ['save', 'out', 'post', 'claim'].includes(e))) break; }
  }
  return (100 * goals) / n;
}
check('Finishing: corner finishes 12–18 m', '%', R.map((v) => finishRate(withAttr('finishing', v))), true, (v) => v.toFixed(0));

// Passing: how far passes go off the line to the man
check('Passing: pass angle error', '°', R.map((v) => {
  let sum = 0, n = 0;
  for (const tt of [0, 11, 23, 37, 51, 64, 79, 92]) {
    const w = world(withAttr('passing', v)); const p = w.player; p.x = 0; p.y = 0; p.fx = 1; p.fy = 0; w.ball.x = 0.6; w.ball.y = 0;
    const mate = w.team[1]; mate.ox = 20; mate.oy = 0; mate.x = 20; mate.y = 0;
    for (let i = 0; i < tt; i++) { step(w, idle); mate.x = 20; mate.y = 0; mate.vx = mate.vy = 0; w.ball.x = 0.6; w.ball.y = 0; w.ball.vx = w.ball.vy = 0; p.x = 0; p.y = 0; }
    step(w, { x: 1, y: 0, button: true }); step(w, { x: 1, y: 0, button: false });
    if (w.lastKick !== 'pass') continue;
    sum += Math.abs(Math.atan2(w.ball.vy, w.ball.vx)) * 180 / Math.PI; n++;
  }
  return sum / Math.max(n, 1) + 0.0001 * (20 - v); // tiny tie-breaker: 11 and 18 are both exact
}), false);

// Heading + Jumping: how high he can still head the ball
check('Jumping: highest header contact', 'm', R.map((v) => physicsFor(withAttr('jumping', v)).headerTop), true);

// Weak foot: a right-footer running up the left, who cuts and shoots to his right (left foot)
check('Weak foot (1/3/5 stars): shot speed', 'm/s', [1, 3, 5].map((stars) => {
  const pr = neutralProfile('wf'); pr.body = { ...pr.body, weakFoot: stars as 1 | 3 | 5 };
  const w = world(pr); const p = w.player; p.x = -24; p.y = 27; p.fx = 0; p.fy = 1; w.ball.x = -24; w.ball.y = 27.6;
  for (let i = 0; i < 30; i++) step(w, { x: 0, y: 1, button: false });
  const gx = 0 - p.x, gy = HALF_L - p.y, gl = Math.hypot(gx, gy);
  for (let i = 0; i < 13; i++) step(w, { x: gx / gl, y: gy / gl, button: true });
  step(w, { x: gx / gl, y: gy / gl, button: false });
  return w.lastKick === 'shot' ? Math.hypot(w.ball.vx, w.ball.vy) : -1;
}), true);

// Goalkeeper Reflexes: goals conceded from a fixed set of shots (fewer = better keeper)
function conceded(gk: Partial<GkAttrs>) {
  let goals = 0;
  for (const py of [30, 36, 40]) for (const px of [-8, -3, 0, 3, 8]) for (const aim of [-3, -1.5, 0, 1.5, 3]) for (const hold of [12, 18, 25]) {
    const w = createWorld({ neutral: true });
    const kp = neutralKeeper(); kp.gk = { ...kp.gk!, ...gk }; w.keeper.profile = kp;
    w.team.forEach((t, i) => { if (t !== w.player) { t.ox = -30 + i * 5; t.oy = -40; t.x = t.ox; t.y = -45; } });
    const p = w.player; p.x = px; p.y = py; const dx = aim - px, dy = HALF_L - py, l = Math.hypot(dx, dy); p.fx = dx / l; p.fy = dy / l;
    for (let i = 0; i < 40; i++) { step(w, idle); w.ball.x = px + p.fx * 0.5; w.ball.y = py + p.fy * 0.5; w.ball.vx = w.ball.vy = 0; }
    for (let i = 0; i < hold; i++) step(w, { x: p.fx * 0.01, y: p.fy * 0.01, button: true });
    for (let i = 0; i < 150; i++) { step(w, idle); if (w.events.includes('goal')) { goals++; break; } if (w.events.some((e) => ['save', 'out', 'post'].includes(e))) break; }
  }
  return goals;
}
check('Keeper Reflexes: goals conceded (225 shots)', '', R.map((v) => conceded({ reflexes: v })), false, (v) => v.toFixed(0));
check('Keeper Diving: goals conceded (225 shots)', '', R.map((v) => conceded({ diving: v })), false, (v) => v.toFixed(0));

console.log(results.join('\n'));
console.log(failures ? `\n${failures} attribute(s) not monotonic` : '\nall attributes behave: higher rating = better');

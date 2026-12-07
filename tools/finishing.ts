// Close-range finishes with different aims: does WHERE YOU AIM decide it?
import { HALF_L, PITCH } from '../src/sim/constants';
import { createWorld, step } from '../src/sim/world';
type Aim = 'open corner' | 'at the keeper' | 'covered corner' | 'just wide' | 'stick untouched';
const res: Record<string, Record<string, number>> = {};
for (const aim of ['open corner', 'covered corner', 'at the keeper', 'just wide', 'stick untouched'] as Aim[])
for (const dist of [5, 8, 12]) for (const px of [-5, -2, 0, 2, 5]) for (const holdF of [3, 7]) {
  const w = createWorld(); const p = w.team[3]; w.player = p; p.x = px; p.y = HALF_L - dist;
  const fx0 = -px * 0.5, fy0 = dist, fl = Math.hypot(fx0, fy0);
  p.fx = fx0 / fl; p.fy = fy0 / fl;
  for (let i = 0; i < 40; i++) { step(w, { x: 0, y: 0, button: false }); w.ball.x = p.x + p.fx * 0.6; w.ball.y = p.y + p.fy * 0.6; w.ball.vx = w.ball.vy = 0; }
  if (w.keeper.holding || w.player !== p) continue;
  const k = w.keeper, gw = PITCH.goalWidth / 2 - 0.5;
  // which corner is open (keeper further from it)?
  const open = k.x >= 0 ? -gw : gw, covered = -open;
  const tx = aim === 'open corner' ? open : aim === 'covered corner' ? covered : aim === 'at the keeper' ? k.x : aim === 'just wide' ? Math.sign(open) * (gw + 1.6) : 0;
  let sx = tx - w.ball.x, sy = HALF_L - w.ball.y; const sl = Math.hypot(sx, sy); sx /= sl; sy /= sl;
  if (aim === 'stick untouched') { sx = 0; sy = 0; }
  for (let i = 0; i < holdF; i++) step(w, { x: sx, y: sy, button: true });
  step(w, { x: sx, y: sy, button: false });
  let r = 'nothing';
  for (let i = 0; i < 150; i++) { step(w, { x: 0, y: 0, button: false }); const e = w.events.find((e) => ['goal', 'save', 'out', 'post', 'claim'].includes(e)); if (e) { r = e; break; } }
  res[aim] ??= {}; res[aim][r] = (res[aim][r] ?? 0) + 1;
  const dk = `${aim} @${dist}m`; res[dk] ??= {}; res[dk][r] = (res[dk][r] ?? 0) + 1;
}
for (const [k, v] of Object.entries(res)) {
  if (k.includes('@')) continue;
  const n = Object.values(v).reduce((a, b) => a + b, 0);
  console.log(k.padEnd(18), `${(100 * (v.goal ?? 0) / n).toFixed(0).padStart(3)}% scored`, JSON.stringify(v));
}

// Smooth keyboard steering (input.ts KeySteer): taps give in-between angles that stay, holds give
// the diagonal, big turns are instant. 60 reads a second, as in the game.
//   npm run steer
import { KeySteer } from '../src/input';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const S2 = Math.SQRT1_2;
const deg = (v: { x: number; y: number }) => Math.round((Math.atan2(v.x, v.y) * 180) / Math.PI); // 0 = up, + = right
function run(s: KeySteer, frames: number, x: number, y: number, n: number) { let v = { x, y }; for (let i = 0; i < frames; i++) v = s.apply(x, y, n, 1 / 60); return v; }

{ const s = new KeySteer();
  const a = deg(run(s, 30, 0, 1, 1));
  const b = deg(run(s, 4, S2, S2, 2));   // a 4-frame tap of right
  const c = deg(run(s, 60, 0, 1, 1));    // let go of right, keep up
  check(a === 0, `holding up: straight up (${a}°)`);
  check(b > 5 && b < 25, `a quick tap of right turns you part way (${b}°)`);
  check(c === b, `you keep that angle after letting go (${c}°)`);
  const d = deg(run(s, 4, S2, S2, 2)); run(s, 30, 0, 1, 1);
  check(d > b + 5 && d <= 45, `a second tap turns you further (${d}°)`);
  const e = deg(run(s, 60, S2, S2, 2));
  check(e === 45, `holding right too: the full diagonal (${e}°)`);
  const f = deg(run(s, 1, 0, 1, 1));
  check(f === 0, `let go after the full diagonal: straight up again at once (${f}°)`);
  const g = deg(run(s, 1, 0, -1, 1));
  check(Math.abs(g) === 180, `turning round is instant (${g}°)`);
  const h = deg(run(s, 1, 1, 0, 1));
  check(h === 90, `a right-angle turn is instant (${h}°)`);
}
{ const s = new KeySteer();
  run(s, 10, 0, 1, 1); run(s, 5, S2, S2, 2); run(s, 10, 0, 1, 1);
  run(s, 1, 0, 0, 0);
  const a = deg(run(s, 1, 0, 1, 1));
  check(a === 0, `letting go of every key starts afresh (${a}°)`);
}
process.exit(bad ? 1 : 0);

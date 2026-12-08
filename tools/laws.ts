// The Laws (npm run laws): offside (Law 11) and cards / sending off (Law 12), in set-up scenes.
import { HALF_L } from '../src/sim/constants';
import { createWorld, restartMatch, step, type Player, type World } from '../src/sim/world';

const idle = { x: 0, y: 0, button: false };
let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

// ---- offside ----
function passScene(mateY: number, mateX: number) {
  const w = createWorld({ match: true }); w.setPiece = null;
  const p = w.player, mate = w.team.find((t) => t !== p && t.num === 9)!;
  for (const o of w.opp) { o.y = 20; o.x = (o.num % 2 ? 1 : -1) * (8 + o.num); }
  p.x = 0; p.y = 0; p.fx = 0; p.fy = 1; w.ball.x = 0; w.ball.y = 0.5; w.ball.struck = false; w.lastTouch = 'us';
  mate.x = mateX; mate.y = mateY;
  const dx = mateX, dy = mateY, l = Math.hypot(dx, dy);
  step(w, { x: dx / l, y: dy / l, button: true }); step(w, { x: dx / l, y: dy / l, button: false });
  for (let i = 0; i < 220; i++) { step(w, idle); if (w.events.includes('offside')) return w; }
  return w;
}
{
  const w = passScene(30, 0);
  check(w.offsides.us === 1 && w.restart?.kind === 'free' && w.restart.team === 'them', 'a pass to a man beyond their last defender: offside, free kick to Rovers');
  const w2 = passScene(18, 3);
  check(w2.offsides.us === 0, 'a pass to a man level with or behind their line: play on');
}
{
  const w = createWorld({ match: true }); w.setPiece = null;
  for (const t of w.team) { t.y = -15; t.x = (t.num % 2 ? 1 : -1) * (16 + t.num); } // wide: nobody near enough to cut the pass out
  const c = w.opp.find((o) => o.num === 8)!, st = w.opp.find((o) => o.num === 9)!;
  c.x = 0; c.y = 5; st.x = 2; st.y = -30;
  w.ball.x = c.x; w.ball.y = c.y - 0.5; w.ball.struck = false; w.oppCarrier = c; w.lastTouch = 'them';
  for (let i = 0; i < 400 && !w.offsides.them; i++) step(w, idle);
  check(w.offsides.them === 1, 'Rovers pass to a man beyond your line: offside, free kick to you');
}

// ---- cards ----
/** you're through on goal with the ball, one of theirs right behind you: wait for the foul */
function through(y: number, booked: boolean, seed: number) {
  const w = createWorld({ match: true }); w.setPiece = null; w.rng = seed;
  for (const o of w.opp) { o.x = o.x > 0 ? 30 : -30; o.y = -30; }
  for (const t of w.team) { t.x = t.x > 0 ? 30 : -30; t.y = -35; }
  const p = w.player, d = w.opp.find((o) => o.num === 4)!;
  p.x = 0; p.y = y; p.fx = 0; p.fy = 1; p.vx = 0; p.vy = 6.5;
  w.ball.x = 0; w.ball.y = y + 0.4; w.ball.vx = 0; w.ball.vy = 0; w.ball.struck = false; w.lastTouch = 'us';
  d.x = 0.8; d.y = y + 0.1; d.vy = 6.5; d.yellow = booked; d.stunT = 0;
  for (let i = 0; i < 90; i++) {
    step(w, { x: 0, y: 1, button: false });
    if (w.events.includes('foul') || w.events.includes('penalty') || w.events.includes('advantage')) return { w, d, fouled: true };
  }
  return { w, d, fouled: false };
}
{
  let reds = 0, n = 0;
  for (let s = 1; s < 60 && n < 6; s++) { const r = through(28, false, s); if (!r.fouled) continue; n++; if (r.w.stats.them.reds) reds++; }
  check(n > 0 && reds === n, `a foul on a man through on goal outside the box is a red card (${reds}/${n})`);
  let second = 0, m = 0, off = false, hidden = false, restored = false;
  for (let s = 1; s < 80 && m < 4; s++) {
    const r = through(36.8, true, s); if (!r.fouled) continue; m++;
    if (r.w.stats.them.reds) second++;
    if (!r.w.opp.includes(r.d) && r.w.sentOff.includes(r.d)) off = true;
    if (r.w.opp.length === 9) hidden = true;
    restartMatch(r.w as World); if (r.w.opp.includes(r.d as Player) && r.w.opp.length === 10 && !r.d.yellow) restored = true;
  }
  check(m > 0 && second === m, `the same in the box (a genuine attempt) is a yellow, and a booked man's second yellow sends him off (${second}/${m})`);
  check(off && hidden, 'a sent-off man leaves the pitch and his side plays with ten');
  check(restored, 'the next match he is back, and nobody is on a booking');
}
console.log(bad ? `${bad} problems` : 'all Laws checks passed');

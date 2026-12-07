// A pass to a teammate 16 m away with one Rovers man standing near the line: how often does he get something on it?
import { createWorld, step } from '../src/sim/world';
const offs = [0, 0.3, 0.6, 0.9, 1.2, 1.6, 2.0];
const rows: string[] = [];
const rate: Record<number, number> = {};
for (const off of offs) {
  let touched = 0, won = 0, n = 0;
  for (let seed = 0; seed < 48; seed++) for (const along of [5, 8, 11]) {
    const w = createWorld({ match: true });
    w.setPiece = null; w.rng = 1000 + seed * 17 + Math.round(off * 10);
    const p = w.player, mate = w.team.find((t: any) => t !== p)!;
    p.x = 0; p.y = -10; p.fx = 0; p.fy = 1; p.vx = p.vy = 0;
    mate.x = 0; mate.y = 6; mate.vx = mate.vy = 0;
    for (const t of w.team) if (t !== p && t !== mate) { t.x = t.x > 0 ? 30 : -30; t.y = -30; }
    const b = w.ball; b.x = 0; b.y = -9.5; b.vx = b.vy = b.vz = 0; b.z = 0; b.struck = false; w.lastTouch = 'us'; w.oppCarrier = null;
    const [d, ...rest] = w.opp;
    for (const o of rest) { o.x = o.x > 0 ? 30 : -30; o.y = 35; o.vx = o.vy = 0; }
    const side = seed % 2 ? 1 : -1;
    d.x = side * off; d.y = -10 + along; d.vx = d.vy = 0; d.stunT = 0;
    // tap pass towards the teammate
    step(w, { x: 0, y: 1, button: true }); step(w, { x: 0, y: 1, button: false });
    let gotIt = false, hit = false;
    for (let i = 0; i < 90; i++) {
      step(w, { x: 0, y: 0, button: false });
      if (w.events.includes('intercept')) hit = true;
      if (w.oppCarrier) gotIt = true;
      if (!w.ball.struck && !w.oppCarrier) break;
    }
    n++; if (hit || gotIt) touched++; if (gotIt) won++;
  }
  rate[off] = touched / n;
  rows.push(`defender ${off.toFixed(1)} m off the line: touched ${Math.round(100 * touched / n)}%  won it ${Math.round(100 * won / n)}%`);
}
console.log(rows.join('\n'));
let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
check(rate[0] >= 0.85 && rate[0.3] >= 0.85, 'a pass straight through a defender is almost always cut out (85%+)');
check(rate[0.9] >= 0.7, 'a pass a metre from him: he usually gets a foot to it (70%+)');
check(rate[2] <= 0.75, 'two metres off the line a pass gets past him a good part of the time (he has to react and step across)');
console.log(bad ? `${bad} problems` : 'all interception checks passed');

// Defending fundamentals (npm run defending): 1v1 contain, cover, marking by type, showing onto the weaker foot.
// Each scene puts one or two Rovers defenders against you and measures what a coach would look at.
import { HALF_L } from '../src/sim/constants';
import { createWorld, step } from '../src/sim/world';
const idle = { x: 0, y: 0, button: false };
const out: Record<string, string> = {};
const num: Record<string, number> = {};

function scene(seed: number) {
  const w = createWorld({ match: true });
  w.setPiece = null; w.rng = 500 + seed; w.oppPressT = 0;
  for (const t of w.team) { t.x = t.x > 0 ? 33 : -33; t.y = -40; t.vx = t.vy = 0; }
  for (const o of w.opp) { o.x = o.x > 0 ? 33 : -33; o.y = 50; o.vx = o.vy = 0; }
  return w;
}
function giveBall(w: any, p: any, x: number, y: number) {
  p.x = x; p.y = y; p.fx = 0; p.fy = 1; p.vx = 0; p.vy = 4;
  w.ball.x = x; w.ball.y = y + 0.5; w.ball.vx = 0; w.ball.vy = 4; w.ball.z = 0; w.ball.struck = false; w.lastTouch = 'us'; w.oppCarrier = null;
}
function setType(p: any, type: string) {
  const a = p.profile.attrs;
  if (type === 'quick') { a.pace = 19; a.acceleration = 18; a.agility = 17; }
  if (type === 'slow') { a.pace = 7; a.acceleration = 7; a.agility = 8; }
  p.profile.traits = type === 'quick' ? [{ name: 'Rapid' }] : [];
}

// 1. 1v1: you run at a lone centre-back from 30 m; does he contain (goal side, holding a distance) or dive in?
for (const type of ['slow', 'quick']) {
  let dClose = 0, dCloseN = 0;
  let goalSideF = 0, frames = 0, distSum = 0, distN = 0, earlyTackles = 0, beaten = 0, won = 0, runs = 0;
  for (let seed = 0; seed < 16; seed++) {
    const w = scene(seed);
    const p = w.player; setType(p, type);
    const d = w.opp.find((o: any) => o.num === 4) ?? w.opp[1];
    d.x = (seed % 5) - 2; d.y = HALF_L - 22; d.stunT = 0;
    giveBall(w, p, 0, HALF_L - 36);
    let gone = false;
    for (let i = 0; i < 200; i++) {
      // dribble at goal, a feint sideways when he's close
      const dd = Math.hypot(d.x - p.x, d.y - p.y);
      const side = seed % 2 ? 1 : -1;
      const inp = dd < 2.2 && i % 40 < 20 ? { x: side * 0.8, y: 0.6, button: false } : { x: 0, y: 1, button: false };
      const before = w.tackles;
      step(w, inp);
      if (w.oppCarrier) { won++; gone = true; break; }
      if (w.tackles > before && Math.hypot(p.x, HALF_L - p.y) > 22 && Math.hypot(w.ball.x - p.x, w.ball.y - p.y) < 0.55) earlyTackles++;
      if (w.resetT > 0) { gone = true; break; }
      if (p.y > d.y + 1.5) { beaten++; gone = true; break; }
      frames++; if (d.y > p.y) goalSideF++;
      if (dd < 6) { distSum += Math.hypot(d.x - w.ball.x, d.y - w.ball.y); distN++; }
      if (d.why === 'jockey') { dClose += Math.hypot(d.x - w.ball.x, d.y - w.ball.y); dCloseN++; }
      if (p.y > HALF_L - 14) break;
    }
    runs++;
  }
  num[`jockey-${type}`] = dClose / Math.max(1, dCloseN); num[`goalside-${type}`] = goalSideF / frames; num[`early-${type}`] = earlyTackles;
  out[`1v1 vs ${type} attacker`] = `jockeying ${(dClose / Math.max(1, dCloseN)).toFixed(1)} m off the ball · goal side ${Math.round(100 * goalSideF / frames)}% of frames · distance off the ball when close ${(distSum / Math.max(1, distN)).toFixed(1)} m · dived in early ${earlyTackles} · beaten ${beaten}/${runs} · won it ${won}/${runs}`;
}

// 2. cover: two defenders; when the first goes to the ball, where is the second?
{
  let covered = 0, n = 0, ds: number[] = [];
  for (let seed = 0; seed < 16; seed++) {
    const w = scene(seed);
    const p = w.player;
    const a = w.opp.find((o: any) => o.num === 6), b2 = w.opp.find((o: any) => o.num === 4);
    a.x = -3; a.y = HALF_L - 26; b2.x = 6; b2.y = HALF_L - 24;
    giveBall(w, p, -4 + (seed % 4), HALF_L - 36);
    for (let i = 0; i < 100; i++) {
      step(w, { x: 0, y: 0.7, button: false });
      if (w.oppCarrier || w.resetT > 0) break;
      if (i > 50) {
        const ws = [a, b2].sort((u: any, v: any) => Math.hypot(u.x - p.x, u.y - p.y) - Math.hypot(v.x - p.x, v.y - p.y));
        const [first, second] = ws;
        const d12 = Math.hypot(second.x - first.x, second.y - first.y);
        n++; ds.push(d12);
        if (second.y > first.y + 1 && d12 > 3 && d12 < 9) covered++;
      }
    }
  }
  num.cover = covered / Math.max(1, n);
  out['cover'] = `second defender behind the first at 3–9 m: ${Math.round(100 * covered / Math.max(1, n))}% of frames (median gap ${ds.sort((x, y) => x - y)[ds.length >> 1]?.toFixed(1)} m)`;
}

// 3. marking by type: your striker in their zone, the ball with a midfielder 20 m back; then a pass to him
for (const type of ['aerial', 'runner']) {
  let dist = 0, n = 0, atRecv = 0, recvN = 0;
  for (let seed = 0; seed < 12; seed++) {
    const w = scene(seed);
    const p = w.player;
    const st = w.team.find((t: any) => t !== p && t.num === 9) ?? w.team.find((t: any) => t !== p)!;
    const a = st.profile.attrs;
    if (type === 'aerial') { st.profile.style = 'Target Man'; st.profile.body.height = 1.93; a.pace = 9; st.profile.traits = []; }
    else { st.profile.style = 'Speedster'; st.profile.body.height = 1.75; a.pace = 19; a.heading = 9; a.strength = 9; st.profile.traits = [{ name: 'Rapid' }]; }
    const cb = w.opp.find((o: any) => o.num === 4) ?? w.opp[1];
    // the whole back line in place, the ball with a midfielder 25 m out; the striker on their line
    for (const o of w.opp) { o.y = HALF_L - 30; }
    giveBall(w, p, -4 + seed % 3, HALF_L - 48); p.vy = 0; w.ball.vy = 0;
    let lost = false; // (if they win it off the idle carrier the scene is gone: skip that seed)
    for (let i = 0; i < 240; i++) { step(w, idle); if (w.oppCarrier) lost = true; }
    // the striker holds his spot on their line (pinned, so we measure the marker, not our runner)
    const sx = cb.x + (seed % 3) - 1, sy = cb.y - 3;
    const pin = () => { st.x = sx; st.y = sy; st.vx = st.vy = 0; st.fx = 0; st.fy = -1; };
    const near = () => Math.min(...w.opp.map((o: any) => Math.hypot(o.x - st.x, o.y - st.y)));
    let dd = 0, dn = 0;
    for (let i = 0; i < 90; i++) { pin(); step(w, idle); if (w.oppCarrier) lost = true; if (i > 60) { dd += near(); dn++; } }
    if (lost) continue;
    dist += dd; n += dn;
    // pass to him
    const dx = st.x - p.x, dy = st.y - p.y, l = Math.hypot(dx, dy);
    step(w, { x: dx / l, y: dy / l, button: true }); step(w, { x: dx / l, y: dy / l, button: false });
    for (let i = 0; i < 120; i++) {
      pin(); step(w, idle);
      if (!w.ball.struck || Math.hypot(w.ball.x - st.x, w.ball.y - st.y) < 1.2) { atRecv += near(); recvN++; break; }
    }
  }
  num[`mark-${type}`] = dist / n;
  out[`marking a ${type}`] = `marker's distance while the ball's away ${(dist / n).toFixed(1)} m · when the pass arrives ${(atRecv / Math.max(1, recvN)).toFixed(1)} m`;
}

// 4. showing onto the weaker foot: right-footed carrier in the middle; which side does the defender stand?
{
  let toRight = 0, n = 0;
  for (let seed = 0; seed < 12; seed++) {
    const w = scene(seed);
    const p = w.player; p.profile.body.foot = 'R'; p.profile.body.weakFoot = 2;
    const d = w.opp.find((o: any) => o.num === 6) ?? w.opp[1];
    d.x = 0; d.y = HALF_L - 25;
    giveBall(w, p, 0, HALF_L - 34);
    for (let i = 0; i < 80; i++) { step(w, { x: 0, y: 0.5, button: false }); if (w.oppCarrier || w.resetT > 0) break; if (i > 40) { n++; if (d.x > w.ball.x + 0.15) toRight++; } }
  }
  num.weak = toRight / Math.max(1, n);
  out['showing onto the weaker foot'] = `stands across his right (stronger) foot ${Math.round(100 * toRight / Math.max(1, n))}% of frames`;
}
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(28), v);
let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
check(num['goalside-slow'] > 0.85 && num['goalside-quick'] > 0.85, 'the first defender stays goal side');
check(num['early-slow'] + num['early-quick'] === 0, "he doesn't dive in on a man who's facing him up");
check(num['jockey-quick'] > num['jockey-slow'] + 0.5, 'he stands off a quick, tricky man more than a slow one');
check(num.cover > 0.6, 'the second defender covers him (behind, at an angle, 3–9 m)');
check(num['mark-aerial'] < 1.3, 'touch tight on a target man');
check(num['mark-runner'] > num['mark-aerial'] + 0.8, 'a yard off (goal side) a quick runner');
check(num.weak > 0.6, 'shows a right-footer onto his left foot');
console.log(bad ? `${bad} problems` : 'all defending checks passed');

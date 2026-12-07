// Volley Specialists (Bellini #9 and Moretti #10 for you; Costa #10 and Mori #8 for Rovers):
// they strike volleys at goal from further out (36 m, not 30), more side-on, off lower bounces
// (0.25 m, not 0.45) and with more forgiving timing. Scenes compare a specialist with an ordinary
// player in the same spot; CPU vs CPU matches count who volleys and how many go in.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type World, type Player } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };

/** put `num` on the ball's drop point and press as it arrives: what does he do with it? */
function scene(num: number, y: number, x: number, z: number, vz: number) {
  const w = createWorld({ match: true }) as World;
  w.setPiece = null; w.resetT = 0;
  step(w, { x: 0, y: 0, button: false });
  const p = w.team.find((t) => t.num === num)!;
  w.player = p;
  for (const o of w.opp) { o.x = o.x > 0 ? 30 : -30; o.y = -45; }
  for (const t of w.team) if (t !== p) { t.x = t.x > 0 ? 30 : -30; t.y = -40; }
  p.x = x; p.y = y; p.vx = 0; p.vy = 0;
  const gl = Math.hypot(-x, HALF_L - y); p.fx = -x / gl; p.fy = (HALF_L - y) / gl;
  const b = w.ball;
  b.x = x + 0.3; b.y = y + 0.5; b.z = z; b.vx = 0; b.vy = -0.5; b.vz = vz; b.spin = 0;
  b.struck = false; w.lastTouch = 'them'; w.lastKick = null; w.oppCarrier = null; w.passTarget = null; w.noTouchT = 0;
  let out = 'nothing';
  for (let i = 0; i < 20; i++) {
    step(w, { x: 0, y: 0, button: i === 0 });
    if (w.events.includes('volley')) { out = 'volley'; break; }
    if (w.events.includes('pass')) { out = 'pass'; break; }
    if (w.events.includes('receive') || w.events.includes('touch')) { out = 'control'; break; }
  }
  if (out === 'nothing' && w.charging) out = 'ordinary kick';
  return { out, speed: Math.hypot(w.ball.vx, w.ball.vy) };
}

console.log('the same ball, a specialist (Bellini #9) and an ordinary player (Ferrand #7):');
const cases: [string, number, number, number, number][] = [
  ['33 m out, facing goal, knee high', HALF_L - 33, 0, 0.75, 0],
  ['20 m out, a low bounce (0.35 m)', HALF_L - 20, 3, 0.35, 0.5],
  ['8 m out, wide and side-on (x 22)', HALF_L - 8, 22, 0.75, 0],
  ['your own half, knee high', -20, 0, 0.75, 0],
];
const res: Record<string, { spec: string; norm: string }> = {};
for (const [name, y, x, z, vz] of cases) {
  const s = scene(9, y, x, z, vz), n = scene(7, y, x, z, vz);
  res[name] = { spec: s.out, norm: n.out };
  console.log(`  ${name.padEnd(36)} Bellini: ${s.out} (${s.speed.toFixed(0)} m/s)   Ferrand: ${n.out} (${n.speed.toFixed(0)} m/s)`);
}
check(res['33 m out, facing goal, knee high'].spec === 'volley' && res['33 m out, facing goal, knee high'].norm !== 'volley', 'from 33 m only the specialist volleys it at goal');
check(res['20 m out, a low bounce (0.35 m)'].spec === 'volley' && res['20 m out, a low bounce (0.35 m)'].norm !== 'volley', 'a low bounce: the specialist half-volleys it, the other just plays it');
check(res['8 m out, wide and side-on (x 22)'].spec === 'volley' && res['8 m out, wide and side-on (x 22)'].norm !== 'volley', 'side-on from wide: only the specialist goes for goal');
check(res['your own half, knee high'].spec !== 'volley' && res['your own half, knee high'].norm !== 'volley', 'in your own half nobody volleys it like a shot, specialist or not');

// matches: who volleys
const N = Number(process.env.MATCHES ?? 2);
const by: Record<string, { v: number; g: number; spec: boolean; side: string }> = {};
let ourV = 0, theirV = 0;
for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.oppSystem = id as any; w.rng = 9100 + m * 37 + id.length; w.halfLen = 240;
  const pilot = newAutopilot();
  let s = 0, lastV: Player | null = null, lastVSide = '', lastOppV = 0;
  while (w.phase !== 'full' && s < 60 * 700) {
    const shooter = w.player;
    step(w, cpuInput(w, pilot)); s++;
    const rec = (p: Player, side: string) => { const k = `${p.profile.name} (${side})`; return (by[k] ??= { v: 0, g: 0, spec: p.profile.traits.some((t) => t.name === 'Volley Specialist'), side }); };
    if (w.events.includes('volley')) { rec(shooter, 'you').v++; ourV++; lastV = shooter; lastVSide = 'you'; }
    let theirVolleyNow = false;
    if (w.oppVolleys > lastOppV) { theirVolleyNow = true; lastOppV = w.oppVolleys; const c = w.lastOppShooter; if (c) { rec(c, 'Rovers').v++; theirV++; lastV = c; lastVSide = 'Rovers'; } }
    if ((w.events.includes('goal') || w.events.includes('conceded')) && lastV && w.lastKick === 'shot') {
      const scored = w.events.includes('goal') ? 'you' : 'Rovers';
      if (scored === lastVSide) rec(lastV, lastVSide).g++;
    }
    if (w.events.some((e) => ['pass', 'oppPass', 'shot', 'oppShot', 'oppBall', 'won'].includes(e)) && !w.events.includes('volley') && !theirVolleyNow) lastV = null;
  }
}
console.log(`\nvolleys over ${SYSTEM_ORDER.length * N} CPU vs CPU matches (8 min): you ${ourV}, Rovers ${theirV}`);
for (const [k, r] of Object.entries(by).sort((a, b) => b[1].v - a[1].v)) console.log(`  ${k.padEnd(28)} ${String(r.v).padStart(3)} volleys, ${r.g} goals${r.spec ? '   ← Volley Specialist' : ''}`);
const specV = Object.values(by).filter((r) => r.spec).reduce((a, r) => a + r.v, 0);
const allV = Object.values(by).reduce((a, r) => a + r.v, 0);
check(allV > 0 && specV / allV > 0.6, `most volleys come from the specialists (${specV} of ${allV})`);
check(theirV > 0, 'Rovers\' specialists volley too');
console.log(bad ? `${bad} problems` : 'all volley checks passed');

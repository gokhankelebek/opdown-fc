// The Rovers defenders: do their styles show, and do the ratings matter?
//  1. One-on-one dribbles at each defender: tackles won, fouls, times you get past.
//  2. Ratings: a defender's Tackling up → he wins more; your Ball Control up → he wins less.
//  3. Passes near each defender: who intercepts (the Interceptor should).
//  4. Shots through each defender: who blocks (the Blocker should).
//  5. Shape during play: who presses, who sits deepest.
import { HALF_L } from '../src/sim/constants';
import { neutralProfile, OPPONENTS, SQUAD, type PlayerProfile } from '../src/sim/profile';
import { createWorld, step, type GameEvent, type Player, type World } from '../src/sim/world';

let failures = 0;
const out: string[] = [];
function check(ok: boolean, line: string) {
  if (!ok) failures++;
  out.push(`${ok ? 'OK ' : 'BAD'} ${line}`);
}
const pct = (a: number, n: number) => `${((100 * a) / Math.max(1, n)).toFixed(0)}%`.padStart(4);
const clone = (p: PlayerProfile): PlayerProfile => JSON.parse(JSON.stringify(p));

/** you (only you) against one defender */
function duelWorld(def: PlayerProfile, me: PlayerProfile, seed: number): { w: World; d: Player } {
  const w = createWorld({ opponents: true });
  w.rng = seed * 7919 + 13;
  w.team = [w.player];
  w.player.profile = me;
  const d = w.opp.find((o) => o.profile.style === def.style) ?? w.opp[0];
  d.profile = def;
  w.opp = [d];
  return { w, d };
}

type DuelResult = { lost: number; fouls: number; pens: number; beaten: number; past: number; tackles: number; n: number };
function duels(def: PlayerProfile, me: PlayerProfile, n = 80, startY = 0, gap = 11): DuelResult {
  const r: DuelResult = { lost: 0, fouls: 0, pens: 0, beaten: 0, past: 0, tackles: 0, n };
  for (let i = 0; i < n; i++) {
    const { w, d } = duelWorld(def, me, i);
    const p = w.player, b = w.ball;
    const x0 = -6 + (i % 7) * 2;
    p.x = x0; p.y = startY; p.fx = 0; p.fy = 1; b.x = x0; b.y = startY + 0.6;
    d.x = x0 + ((i % 3) - 1) * 0.8; d.y = startY + gap; d.tgtX = d.x; d.tgtY = d.y; d.fx = 0; d.fy = -1;
    w.oppGrace = 0;
    const evs: GameEvent[] = [];
    let res = '';
    for (let s = 0; s < 60 * 6 && !res; s++) {
      // run at goal, weaving a little
      const weave = Math.sin(s / 20 + i) * 0.35;
      step(w, { x: weave, y: 1, button: false });
      evs.push(...w.events);
      if (w.events.includes('penalty')) res = 'pen';
      else if (w.events.includes('foul')) res = 'foul';
      else if (w.oppCarrier) res = 'lost';
      // past him, or into shooting range with the ball still yours
      else if ((p.y > d.y + 2 || (startY < HALF_L - 20 && p.y > HALF_L - 20 && Math.hypot(d.x - p.x, d.y - p.y) > 2.5)) && Math.hypot(b.x - p.x, b.y - p.y) < 2) res = 'past';
    }
    r.tackles += evs.filter((e) => e === 'tackle').length;
    r.beaten += evs.filter((e) => e === 'beaten').length;
    if (res === 'lost') r.lost++;
    if (res === 'foul') r.fouls++;
    if (res === 'pen') { r.pens++; r.fouls++; }
    if (res === 'past') r.past++;
  }
  return r;
}

// ---------- 1. styles, one-on-one ----------
out.push('1. One-on-one: Tomás Reyna (#8) dribbles at each defender from midfield, 80 runs each');
const reyna = SQUAD[8];
const res: Record<string, DuelResult> = {};
for (const num of [4, 5, 6]) {
  const def = OPPONENTS[num];
  const r = duels(def, reyna);
  res[def.style] = r;
  out.push(`    #${num} ${def.name.padEnd(14)} ${def.style.padEnd(15)} won it ${pct(r.lost, r.n)}  fouls ${pct(r.fouls, r.n)}  got past / into shooting range ${pct(r.past, r.n)}   (tackles tried ${r.tackles}, beaten ${r.beaten})`);
}
const st = res['Stopper'], cv = res['Cover Defender'], ds = res['Destroyer'];
check(st.fouls > cv.fouls && ds.fouls > cv.fouls, 'Stopper and Destroyer foul more than the Cover Defender');
check(st.lost + st.fouls > 0.3 * st.n, 'the Stopper stops you (tackle or foul) at least 30% of the time');
check(cv.past > 0.15 * cv.n && st.past > 0.15 * st.n && ds.past > 0.15 * ds.n, 'every defender can be beaten (>15%)');

// near the box the Stopper is the danger, and fouls there are penalties
const box = duels(OPPONENTS[4], reyna, 80, HALF_L - 16, 7);
out.push(`    inside the box vs Mancuso: won it ${pct(box.lost, box.n)}  fouls ${pct(box.fouls, box.n)} (penalties ${box.pens})  got past ${pct(box.past, box.n)}`);
check(box.pens > 0, 'a foul in the box gives a penalty');

// ---------- 2. ratings ----------
out.push('');
out.push('2. Ratings (average attacker vs average defender, one attribute changed), 120 runs each');
const avgDef = (): PlayerProfile => { const p = clone(OPPONENTS[6]); for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = 11; p.traits = []; p.body.mass = 75; return p; };
const avgMe = () => neutralProfile('avg');
const tk = [5, 11, 18].map((v) => { const d = avgDef(); d.attrs.tackling = v; return duels(d, avgMe(), 120); });
out.push(`    defender Tackling 5 / 11 / 18 → wins it ${tk.map((r) => pct(r.lost, r.n)).join(' /')}`);
check(tk[0].lost < tk[1].lost && tk[1].lost < tk[2].lost, 'higher Tackling wins more balls');
const bc = [5, 11, 18].map((v) => { const m = avgMe(); m.attrs.ballControl = v; return duels(avgDef(), m, 120); });
out.push(`    your Ball Control 5 / 11 / 18 → he wins it ${bc.map((r) => pct(r.lost, r.n)).join(' /')}`);
check(bc[0].lost > bc[1].lost && bc[1].lost > bc[2].lost, 'higher Ball Control keeps the ball more');
const sr = [5, 11, 18].map((v) => { const d = avgDef(); d.attrs.strength = v; return duels(d, avgMe(), 120); });
out.push(`    defender Strength 5 / 11 / 18 → wins it ${sr.map((r) => pct(r.lost, r.n)).join(' /')}`);
check(sr[0].lost < sr[2].lost, 'a stronger defender wins more');

// ---------- 3. interceptions ----------
out.push('');
out.push('3. A 20 m pass goes past each defender standing 0.5–3 m off its line, 60 passes each');
function intercepts(def: PlayerProfile, n = 60) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const w = createWorld({ opponents: true });
    w.rng = i * 31 + 7;
    const me = w.player, mate = w.team[3];
    w.team = [me, mate];
    const d = w.opp[0]; d.profile = def; w.opp = [d];
    me.x = 0; me.y = 0; me.fx = 0; me.fy = 1; w.ball.x = 0; w.ball.y = 0.6;
    mate.x = 0; mate.y = 20; mate.ox = 0; mate.oy = 20;
    const off = 0.5 + (i % 6) * 0.5;
    d.x = (i % 2 ? 1 : -1) * off; d.y = 10; d.tgtX = d.x; d.tgtY = d.y;
    w.oppGrace = 99; // no pressing: we're measuring the read only
    let hit = false;
    for (let s = 0; s < 150; s++) {
      step(w, { x: 0, y: 1, button: s < 6 });
      if (s === 7) w.oppGrace = 0;
      if (w.events.includes('intercept')) hit = true;
      // keep him from pressing the passer before the kick
      if (s < 7) { d.x = (i % 2 ? 1 : -1) * off; d.y = 10; d.vx = 0; d.vy = 0; }
    }
    if (hit) got++;
  }
  return got;
}
const ints: Record<number, number> = {};
for (const num of [4, 5, 6]) {
  ints[num] = intercepts(OPPONENTS[num]);
  out.push(`    #${num} ${OPPONENTS[num].name.padEnd(14)} ${OPPONENTS[num].style.padEnd(15)} intercepted ${pct(ints[num], 60)}`);
}
check(ints[5] > ints[4] && ints[5] > ints[6], 'the Cover Defender (Interceptor+) reads passes best');
const posInt = [5, 18].map((v) => { const d = avgDef(); d.attrs.positioning = v; return intercepts(d); });
out.push(`    average defender, Positioning 5 vs 18: ${pct(posInt[0], 60)} vs ${pct(posInt[1], 60)}`);
check(posInt[0] < posInt[1], 'better Positioning intercepts more');

// ---------- 4. blocks ----------
out.push('');
out.push('4. Shots from 22 m straight through a defender 6 m in front, 60 each');
function blocks(def: PlayerProfile, n = 60) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const w = createWorld({ opponents: true });
    w.rng = i * 17 + 3;
    w.team = [w.player];
    const d = w.opp[0]; d.profile = def; w.opp = [d];
    const me = w.player;
    const x = -3 + (i % 7);
    me.x = x; me.y = HALF_L - 22; me.fx = 0; me.fy = 1; w.ball.x = x; w.ball.y = me.y + 0.6;
    w.oppGrace = 99;
    let hit = false;
    for (let s = 0; s < 90; s++) {
      if (s < 25) { d.x = x + ((i % 3) - 1) * 0.3; d.y = me.y + 6; d.vx = 0; d.vy = 0; }
      step(w, { x: 0, y: 1, button: s < 24 });
      if (w.events.includes('block')) hit = true;
    }
    if (hit) got++;
  }
  return got;
}
const blk: Record<number, number> = {};
for (const num of [4, 5, 6]) {
  blk[num] = blocks(OPPONENTS[num]);
  out.push(`    #${num} ${OPPONENTS[num].name.padEnd(14)} blocked ${pct(blk[num], 60)}`);
}
check(blk[4] > blk[6], 'the Stopper (Blocker) blocks more shots than the Destroyer');

// ---------- 5. shape ----------
out.push('');
out.push('5. Full team vs the three of them: you keep the ball in midfield (y −5…+10) for 12 s, 40 runs');
const depth: Record<number, number[]> = { 4: [], 5: [], 6: [] };
const toBall: Record<number, number[]> = { 4: [], 5: [], 6: [] };
let lostShape = 0, wonBack = 0, clears = 0;
for (let i = 0; i < 40; i++) {
  const w = createWorld({ opponents: true });
  w.rng = i * 101 + 1;
  w.player.x = 0; w.player.y = -5; w.ball.x = 0; w.ball.y = -4.4;
  for (let s = 0; s < 60 * 12; s++) {
    const p = w.player;
    // wander in a loop around midfield
    const ang = s / 50 + i;
    const tx = Math.cos(ang) * 10, ty = 2.5 + Math.sin(ang) * 7;
    // lost it: chase their man down
    const dx = (w.oppCarrier ? w.ball.x : tx) - p.x, dy = (w.oppCarrier ? w.ball.y : ty) - p.y, l = Math.hypot(dx, dy) || 1;
    step(w, { x: dx / l, y: dy / l, button: false });
    if (w.events.includes('tackle') && w.oppCarrier) lostShape++;
    if (w.events.includes('won')) wonBack++;
    if (w.events.includes('clear')) clears++;
    if (s > 60 && !w.oppCarrier && w.resetT <= 0) for (const d of w.opp) { depth[d.num].push(d.y); toBall[d.num].push(Math.hypot(d.x - w.ball.x, d.y - w.ball.y)); }
  }
}
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
for (const num of [4, 5, 6]) out.push(`    #${num} ${OPPONENTS[num].style.padEnd(15)} average depth y=${mean(depth[num]).toFixed(1).padStart(5)}  average distance to ball ${mean(toBall[num]).toFixed(1).padStart(5)} m`);
out.push(`    tackles that won it: ${lostShape}, your challenges that won it back: ${wonBack}, their clearances: ${clears}`);
check(mean(depth[5]) > mean(depth[4]) && mean(depth[5]) > mean(depth[6]), 'the Cover Defender sits deepest');
check(mean(toBall[6]) < mean(toBall[4]) && mean(toBall[6]) < mean(toBall[5]), 'the Destroyer is closest to the ball (presses most)');
check(wonBack > 0 && clears > 0, 'they clear it once they win it, and you can win it back');

console.log(out.join('\n'));
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');

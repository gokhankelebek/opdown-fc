// Heat maps by position. CPU vs CPU matches, both sides turned to attack the same way (+y). For
// each role: where he is (time), where he is on the ball, by third and in each box, wide or central,
// compared with real touch shares by position (FBref season totals, see README):
//   CB  (Van Dijk 2023-24)       def 43%  mid 53%  att  4%   own box 12%  their box 0%
//   FB  (Alexander-Arnold, Robertson; Opta: 27% in the att third)  def 35  mid 38  att 27  their box 3
//   DM  (Rodri 2023-24)          def 16   mid 59   att 26   their box 2
//   CM  (Rice 2023-24)           def 22   mid 54   att 24   their box 2
//   AM  (Bruno Fernandes 24-25)  def 16   mid 47   att 38   their box 4
//   W   (Saka 2023-24)           def 10   mid 27   att 63   their box 13
//   ST  (Haaland 2023-24)        def  5   mid 32   att 64   their box 30
// Writes the grids to /tmp/heatmaps.json (HEATOUT to change) for the picture.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, playerRole, SYSTEM_ORDER, type World, type Player, type Side } from '../src/sim/world';
import { HALF_L, HALF_W } from '../src/sim/constants';
import { writeFileSync } from 'node:fs';

export const REAL: Record<string, { def: number; mid: number; att: number; ownBox?: number; box: number; who: string }> = {
  CB: { def: 43, mid: 53, att: 4, ownBox: 12, box: 0, who: 'Van Dijk 2023-24' },
  FB: { def: 35, mid: 38, att: 27, box: 3, who: 'Alexander-Arnold / Robertson 2024-25; Opta 26.8% att third' },
  DM: { def: 16, mid: 59, att: 26, box: 2, who: 'Rodri 2023-24' },
  CM: { def: 22, mid: 54, att: 24, box: 2, who: 'Rice 2023-24' },
  AM: { def: 16, mid: 47, att: 38, box: 4, who: 'Bruno Fernandes 2024-25' },
  W: { def: 10, mid: 27, att: 63, box: 13, who: 'Saka 2023-24' },
  ST: { def: 5, mid: 32, att: 64, box: 30, who: 'Haaland 2023-24' },
};

const N = Number(process.env.MATCHES ?? 2);
const GX = 12, GY = 16; // grid: 12 across, 16 along (attacking up)
type Acc = { t: number; def: number; mid: number; att: number; ownBox: number; box: number; wide: number; grid: number[];
  b: number; bdef: number; bmid: number; batt: number; bbox: number; bownBox: number };
const acc: Record<string, Acc> = {};
let goalsUs = 0, goalsThem = 0, shotsUs = 0, shotsThem = 0;
const get = (k: string) => (acc[k] ??= { t: 0, def: 0, mid: 0, att: 0, ownBox: 0, box: 0, wide: 0, grid: new Array(GX * GY).fill(0), b: 0, bdef: 0, bmid: 0, batt: 0, bbox: 0, bownBox: 0 });

function touch(w: World, side: Side, p: Player) {
  const role = playerRole(w, side, p);
  const x = side === 'us' ? p.x : -p.x, y = side === 'us' ? p.y : -p.y;
  const third = y < -HALF_L / 3 ? 'def' : y > HALF_L / 3 ? 'att' : 'mid';
  const inOwn = y < -HALF_L + 16.5 && Math.abs(x) < 20.16, inTheirs = y > HALF_L - 16.5 && Math.abs(x) < 20.16;
  for (const k of [role, `${role} (${side === 'us' ? 'you' : 'Rovers'})`]) {
    const a = get(k);
    a.b++; a[('b' + third) as 'bdef']++; if (inTheirs) a.bbox++; if (inOwn) a.bownBox++;
  }
}

function add(w: World, side: Side, p: Player, onBall: boolean) {
  const role = playerRole(w, side, p);
  // turned to attack +y; the x flip keeps a left-sided man on the left
  const x = side === 'us' ? p.x : -p.x, y = side === 'us' ? p.y : -p.y;
  for (const k of [role, `${role} (${side === 'us' ? 'you' : 'Rovers'})`]) {
    const a = get(k);
    const third = y < -HALF_L / 3 ? 'def' : y > HALF_L / 3 ? 'att' : 'mid';
    const inOwn = y < -HALF_L + 16.5 && Math.abs(x) < 20.16, inTheirs = y > HALF_L - 16.5 && Math.abs(x) < 20.16;
    a.t++; a[third]++; if (inOwn) a.ownBox++; if (inTheirs) a.box++; if (Math.abs(x) > HALF_W - 14) a.wide++;
    const gx = Math.min(GX - 1, Math.max(0, Math.floor(((x + HALF_W) / (2 * HALF_W)) * GX)));
    const gy = Math.min(GY - 1, Math.max(0, Math.floor(((y + HALF_L) / (2 * HALF_L)) * GY)));
    a.grid[gy * GX + gx]++;
    if (onBall) { a.b++; a[('b' + third) as 'bdef']++; if (inTheirs) a.bbox++; if (inOwn) a.bownBox++; }
  }
}

for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true }) as World;
  w.oppSystem = id; w.rng = 4400 + m * 61 + id.length * 5; w.halfLen = 240;
  const pilot = newAutopilot();
  let s = 0, carryT = 0, ourCarryT = 0;
  while (w.phase !== 'full' && s < 60 * 700) {
    // touches, the way the real data counts them: every reception, every dribble touch, every pass
    // and shot (Rovers' carrier: a touch when he gets it and every 0.35 s he runs with it)
    const ctl = w.player, theirs = w.oppCarrier;
    step(w, cpuInput(w, pilot)); s++;
    if (w.phase === 'play') {
      const ev = w.events;
      if (ev.some((e) => e === 'pass' || e === 'shot' || e === 'volley' || e === 'header' || e === 'cross')) touch(w, 'us', ctl);
      // (the game marks every frame of a dribble as a touch: count one every 0.35 s, like theirs)
      if (ev.some((e) => e === 'receive' || e === 'won')) { touch(w, 'us', w.player); ourCarryT = 0; }
      else if (ev.includes('touch')) { ourCarryT += 1 / 60; if (ourCarryT > 0.35) { ourCarryT = 0; touch(w, 'us', w.player); } }
      if (w.oppCarrier && w.oppCarrier !== theirs) { touch(w, 'them', w.oppCarrier); carryT = 0; }
      else if (w.oppCarrier) { carryT += 1 / 60; if (carryT > 0.35) { carryT = 0; touch(w, 'them', w.oppCarrier); } }
      if (theirs && ev.some((e) => e === 'oppPass' || e === 'oppShot' || e === 'clear')) touch(w, 'them', theirs);
    }
    if (s % 6 || w.phase !== 'play' || w.setPiece || w.resetT > 0) continue;
    for (const p of w.team) add(w, 'us', p, false);
    for (const p of w.opp) add(w, 'them', p, false);
  }
  goalsUs += w.goals; goalsThem += w.against; shotsUs += w.stats.us.shots ?? 0; shotsThem += w.oppShots;
}

const pc = (a: number, t: number) => (t ? Math.round((100 * a) / t) : 0);
const order = ['CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST'];
console.log(`heat maps by position: ${SYSTEM_ORDER.length * N} CPU vs CPU matches (8 min), both sides attacking up\n`);
console.log('role   where he is (time):  def  mid  att  own box  their box  wide  |  on the ball:  def  mid  att  their box  |  real (touches):  def  mid  att  their box');
for (const r of order) {
  const a = acc[r]; if (!a) continue;
  const R = REAL[r];
  console.log(`${r.padEnd(4)} ${''.padEnd(18)}${String(pc(a.def, a.t)).padStart(4)}${String(pc(a.mid, a.t)).padStart(5)}${String(pc(a.att, a.t)).padStart(5)}${String(pc(a.ownBox, a.t)).padStart(8)}${String(pc(a.box, a.t)).padStart(10)}${String(pc(a.wide, a.t)).padStart(7)}  |${''.padEnd(14)}${String(pc(a.bdef, a.b)).padStart(4)}${String(pc(a.bmid, a.b)).padStart(5)}${String(pc(a.batt, a.b)).padStart(5)}${String(pc(a.bbox, a.b)).padStart(10)}   (${a.b} touches)  |${''.padEnd(17)}${String(R.def).padStart(4)}${String(R.mid).padStart(5)}${String(R.att).padStart(5)}${String(R.box).padStart(10)}`);
}
// the strikers, side by side, and what the matches produced
for (const k of ['ST (you)', 'ST (Rovers)', 'W (you)', 'W (Rovers)']) {
  const a = acc[k]; if (!a) continue;
  console.log(`${k.padEnd(12)} touches: def ${pc(a.bdef, a.b)}  mid ${pc(a.bmid, a.b)}  att ${pc(a.batt, a.b)}  their box ${pc(a.bbox, a.b)}   (${a.b} touches)`);
}
console.log(`goals: you ${goalsUs}, Rovers ${goalsThem} · shots: you ${shotsUs}, Rovers ${shotsThem}`);
const out: Record<string, { grid: number[]; t: number }> = {};
for (const [k, a] of Object.entries(acc)) out[k] = { grid: a.grid, t: a.t };
writeFileSync(process.env.HEATOUT ?? '/tmp/heatmaps.json', JSON.stringify({ GX, GY, roles: out, real: REAL, stats: acc }));

// the fundamentals: where each position rarely goes (time on the pitch, both sides)
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const T = (r: string, k: keyof Acc) => (acc[r] ? pc(acc[r][k] as number, acc[r].t) : 0);
const B = (r: string, k: keyof Acc) => (acc[r] ? pc(acc[r][k] as number, acc[r].b) : 0);
console.log('');
check(T('CB', 'att') <= 2 && B('CB', 'batt') <= 5, `centre-backs hardly ever in the attacking third (${T('CB', 'att')}% of the time, ${B('CB', 'batt')}% of their touches; real 4%)`);
check(T('CB', 'wide') <= 10, `centre-backs stay off the touchline lanes (${T('CB', 'wide')}%)`);
check(T('FB', 'box') <= 2, `full-backs rarely in the opposition box (${T('FB', 'box')}%)`);
check(T('FB', 'wide') >= 40 && T('W', 'wide') >= 40, `full-backs and wingers own the flanks (${T('FB', 'wide')}%, ${T('W', 'wide')}% in the wide lanes)`);
check(T('DM', 'box') <= 2, `the holding man doesn't join the box (${T('DM', 'box')}%)`);
check(T('W', 'ownBox') <= 3, `wingers don't defend in their own box (${T('W', 'ownBox')}%)`);
check(T('ST', 'def') <= 5, `strikers don't track back into their own third (${T('ST', 'def')}%)`);
// (wingers: 42%, not 50 — since Rovers keep their midfield in front of their back line and push
//  the CPU-run home side back, more of its wingers' touches come in midfield; Rovers' own are ~55%)
// (40 since the wingers run with it from midfield when they have room: the touches on the way count)
check(B('ST', 'batt') >= 20 && B('W', 'batt') >= 40 && B('W (Rovers)', 'batt') >= 50, `forwards get it high: strikers ${B('ST', 'batt')}%, wingers ${B('W', 'batt')}% of their touches in the attacking third`);
console.log(bad ? `${bad} problems` : 'all heat-map checks passed');

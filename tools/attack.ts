// Attackers off the ball (CPU vs CPU, both sides): where the forwards get the ball, and what comes of it.
//  - strikers' receptions: share in the box and in the final third (Haaland: 30% / 64% of touches)
//  - receptions in behind the last defender, per match; offsides per match
//  - free men between the lines (in front of their back line, behind their midfield) while attacking
//  - two strikers (4-4-2): do they split (one short, one long) or stand flat side by side?
//  - shots, xG and box shots per match: against each Rovers system, and Rovers' own against you
//   npm run attack            (MATCHES per Rovers system, default 2; HALF seconds a half, default 240)
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, setFormation, zoneOf, SYSTEM_ORDER, type World, type Player, type Side } from '../src/sim/world';
import { HALF_L } from '../src/sim/constants';

const N = Number(process.env.MATCHES ?? 2);
const HALF = Number(process.env.HALF ?? 240);
const len = (x: number, y: number) => Math.hypot(x, y);
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const MIN = Object.fromEntries((process.env.MIN ?? '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]));

interface Side_ { tbPlayed: number; tbDone: number; tbBehind: number; recv: Record<string, number>; stBox: number; stFT: number; stAll: number; behind: number; offsides: number; shots: number; boxShots: number; xg: number; goals: number;
  attT: number; between: number; pairT: number; pairSplit: number; pairFlat: number; pairD: number }
const blank = (): Side_ => ({ tbPlayed: 0, tbDone: 0, tbBehind: 0, recv: {}, stBox: 0, stFT: 0, stAll: 0, behind: 0, offsides: 0, shots: 0, boxShots: 0, xg: 0, goals: 0, attT: 0, between: 0, pairT: 0, pairSplit: 0, pairFlat: 0, pairD: 0 });
const bySys: Record<string, { us: Side_; them: Side_; m: number }> = {};
const pair = blank(); // the 4-4-2 run (your two strikers)

function play(sysId: string | null, seed: number, formation: string | null, acc: { us: Side_; them: Side_ }) {
  const w = createWorld({ match: true }) as World;
  w.rng = seed; w.halfLen = HALF;
  if (sysId) w.oppSystem = sysId as World['oppSystem'];
  if (formation) setFormation(w, formation as Parameters<typeof setFormation>[1]);
  const pilot = newAutopilot();
  let prev: { p: Player; side: Side } | null = null;
  let tb: { side: Side; p: Player; t: number; line: number } | null = null, lastTB: unknown = null;
  let steps = 0;
  while (w.phase !== 'full' && steps < 60 * (HALF * 2 + 600)) {
    step(w, cpuInput(w, pilot)); steps++;
    if (w.events.includes('offside') && w.offsideCall) acc[w.offsideCall.side].offsides++;
    const b = w.ball;
    // who has it
    let cur: { p: Player; side: Side } | null = null;
    if (w.oppCarrier) cur = { p: w.oppCarrier, side: 'them' };
    else if (w.lastTouch === 'us' && !b.struck && b.z < 0.6 && !w.keeper.holding && !w.homeKeeper?.holding && len(w.player.x - b.x, w.player.y - b.y) < 1.1) cur = { p: w.player, side: 'us' };
    // a through ball: did it reach the runner, and was he in behind their line when he got it?
    if (w.lastThrough && w.lastThrough !== lastTB) {
      lastTB = w.lastThrough;
      const dir = w.lastThrough.side === 'us' ? 1 : -1;
      const fd = (w.lastThrough.side === 'us' ? w.opp : w.team).map((d) => d.y * dir).sort((a, c) => c - a);
      tb = { ...w.lastThrough, line: fd[0] ?? HALF_L };
      acc[tb.side].tbPlayed++;
    }
    if (tb && w.t - tb.t > 4) tb = null;
    if (cur && (!prev || prev.p !== cur.p) && w.phase === 'play' && !w.setPiece && !w.throwIn) {
      if (tb && cur.p === tb.p) { acc[tb.side].tbDone++; if (cur.p.y * (tb.side === 'us' ? 1 : -1) > tb.line) acc[tb.side].tbBehind++; tb = null; }
      else if (tb) tb = null;
      const s = acc[cur.side], dir = cur.side === 'us' ? 1 : -1;
      const role = zoneOf(w, cur.side, cur.p)?.role ?? '?';
      s.recv[role] = (s.recv[role] ?? 0) + 1;
      const depth = cur.p.y * dir;
      if (role === 'ST') { s.stAll++; if (depth > HALF_L - 35) s.stFT++; if (depth > HALF_L - 16.5 && Math.abs(cur.p.x) < 20.16) s.stBox++; }
      // in behind: past every outfield defender, in their half
      const defs = (cur.side === 'us' ? w.opp : w.team).map((d) => d.y * dir);
      if (depth > 8 && depth > Math.max(...defs) + 0.5) s.behind++;
    }
    if (cur) prev = cur;
    // attacking time: free men between their lines, and the strikers' partnership
    if (cur && w.phase === 'play' && !w.setPiece && !w.throwIn) {
      const side = cur.side, dir = side === 'us' ? 1 : -1, s = acc[side];
      const bd = b.y * dir;
      if (bd > -10 && bd < HALF_L - 22) {
        s.attT++;
        const mates = side === 'us' ? w.team : w.opp, foes = side === 'us' ? w.opp : w.team;
        const fd = foes.map((f) => f.y * dir).sort((a, c) => c - a);
        const lineD = fd[0] ?? HALF_L; // their deepest outfield man (roughly the back line)
        const midD = fd[5] ?? lineD - 15; // their midfield (the sixth deepest)
        const free = mates.some((m) => {
          if (m === cur!.p) return false;
          const md = m.y * dir;
          if (md < midD + 1 || md > lineD - 2 || Math.abs(m.x) > 22) return false;
          return Math.min(...foes.map((f) => len(f.x - m.x, f.y - m.y))) > 4;
        });
        if (free) s.between++;
        const sts = mates.filter((m) => zoneOf(w, side, m)?.role === 'ST');
        if (sts.length === 2 && bd > 0) {
          s.pairT++;
          const dy = Math.abs(sts[0].y - sts[1].y), dx = Math.abs(sts[0].x - sts[1].x);
          s.pairD += len(dx, dy);
          if (dy > 6) s.pairSplit++;
          if (dy < 3 && dx < 14) s.pairFlat++;
        }
      }
    }
  }
  for (const side of ['us', 'them'] as const) {
    const t = w.stats[side];
    acc[side].shots += t.shots; acc[side].xg += t.xg;
    acc[side].goals += side === 'us' ? w.goals : w.against;
    for (const sh of w.stats.shots as unknown as { side: Side; x: number; y: number }[]) {
      if (sh.side !== side) continue;
      const d = sh.y * (side === 'us' ? 1 : -1);
      if (d > HALF_L - 16.5 && Math.abs(sh.x) < 20.16) acc[side].boxShots++;
    }
  }
}

let seed = 4100;
for (const sysId of SYSTEM_ORDER) {
  bySys[sysId] = { us: blank(), them: blank(), m: 0 };
  for (let i = 0; i < N; i++) { play(sysId, seed++, null, bySys[sysId]); bySys[sysId].m++; }
}
// your side in a 4-4-2 (two strikers)
const pairAcc = { us: pair, them: blank() };
for (let i = 0; i < N; i++) play(null, 7300 + i, '4-4-2', pairAcc);

const all = { us: blank(), them: blank() };
let M = 0;
for (const r of Object.values(bySys)) {
  M += r.m;
  for (const side of ['us', 'them'] as const) for (const k of Object.keys(all[side]) as (keyof Side_)[]) {
    if (k === 'recv') for (const [rk, v] of Object.entries(r[side].recv)) all[side].recv[rk] = (all[side].recv[rk] ?? 0) + v;
    else (all[side][k] as number) += r[side][k] as number;
  }
}
const pct = (a: number, b: number) => Math.round((100 * a) / Math.max(1, b));
const pm = (v: number, m = M) => (v / Math.max(1, m)).toFixed(1);
console.log(`\n${M} matches (${N} against each Rovers system), ${HALF / 60}-minute halves; 4-4-2 run: ${N} matches`);
for (const side of ['us', 'them'] as const) {
  const s = all[side];
  console.log(`\n${side === 'us' ? 'TFC (you, CPU)' : 'Rovers'}:`);
  console.log(`  strikers' receptions: ${s.stAll} (${pm(s.stAll)}/match), ${pct(s.stBox, s.stAll)}% in the box, ${pct(s.stFT, s.stAll)}% in the final third`);
  console.log(`  receptions in behind the last defender: ${pm(s.behind)}/match · offsides: ${pm(s.offsides)}/match`);
  console.log(`  through balls: ${pm(s.tbPlayed)}/match played, ${pct(s.tbDone, s.tbPlayed)}% reach the runner (${pm(s.tbDone)}/match), ${pm(s.tbBehind)}/match received beyond where their line was`);
  console.log(`  a free man between their lines: ${pct(s.between, s.attT)}% of attacking time`);
  console.log(`  shots ${pm(s.shots)}/match (${pct(s.boxShots, s.shots)}% in the box), xG ${pm(s.xg)}/match, goals ${pm(s.goals)}/match`);
  console.log(`  receptions by role: ${Object.entries(s.recv).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
console.log('\nYour attack against each Rovers system (shots / xG / goals per match):');
for (const [k, r] of Object.entries(bySys)) console.log(`  ${k.padEnd(11)} ${pm(r.us.shots, r.m)} / ${pm(r.us.xg, r.m)} / ${pm(r.us.goals, r.m)}   Rovers: ${pm(r.them.shots, r.m)} / ${pm(r.them.xg, r.m)} / ${pm(r.them.goals, r.m)}`);
console.log(`\nTwo strikers (your 4-4-2): ${pct(pair.pairSplit, pair.pairT)}% of the time one short one long (>6 m apart up and down), ${pct(pair.pairFlat, pair.pairT)}% flat side by side, ${(pair.pairD / Math.max(1, pair.pairT)).toFixed(1)} m apart on average`);

// the bar (only checked when MIN names it: e.g. MIN=stBox=18,behind=2)
const sAll = { us: all.us, them: all.them };
const val: Record<string, number> = {
  stBox: Math.min(pct(sAll.us.stBox, sAll.us.stAll), pct(sAll.them.stBox, sAll.them.stAll)),
  stFT: Math.min(pct(sAll.us.stFT, sAll.us.stAll), pct(sAll.them.stFT, sAll.them.stAll)),
  behind: Math.min(sAll.us.behind, sAll.them.behind) / M,
  tbDone: Math.min(sAll.us.tbDone, sAll.them.tbDone) / M,
  between: Math.min(pct(sAll.us.between, sAll.us.attT), pct(sAll.them.between, sAll.them.attT)),
  split: pct(pair.pairSplit, pair.pairT),
  midblockShots: bySys.midblock ? bySys.midblock.us.shots / bySys.midblock.m : 0,
};
for (const [k, v] of Object.entries(MIN)) check(val[k] >= v, `${k} ${val[k].toFixed(1)} (at least ${v})`);
process.exit(bad ? 1 : 0);

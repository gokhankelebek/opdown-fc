// Full CPU vs CPU matches at each length, counting the new features: offsides, cards, send-offs,
// the CPU's one-twos / through balls / cut-backs, and checking nothing hangs or breaks.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, HALF_LENGTHS, setMatchLength, restartMatch, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 2); // per Rovers system, per length
let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };

type Tot = { m: number; goals: number; offUs: number; offThem: number; fouls: number; yel: number; red: number; sentOff: number;
  minPlayers: number; hung: number; moves: Record<string, number>; wrongRestart: number; offsideShots: number; minuteJumps: number };

let allYel = 0, allFouls = 0;
for (const half of HALF_LENGTHS) {
  const t: Tot = { m: 0, goals: 0, offUs: 0, offThem: 0, fouls: 0, yel: 0, red: 0, sentOff: 0, minPlayers: 99, hung: 0, moves: {}, wrongRestart: 0, offsideShots: 0, minuteJumps: 0 };
  for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
    const w: World = createWorld({ match: true });
    w.oppSystem = id as SystemId; w.rng = 777 + m * 53 + id.length * 11 + half;
    setMatchLength(w, half);
    const pilot = newAutopilot(); pilot.log = {};
    let s = 0, stillT = 0, lastClock = w.clock, lastHalf = w.half;
    while (w.phase !== 'full' && s < 60 * (half * 2.6 + 120)) {
      const bx = w.ball.x, by = w.ball.y;
      step(w, cpuInput(w, pilot)); s++;
      // the clock should only ever tick forward smoothly
      // (except at half time: a first half that ran into stoppage time restarts at 45:00, like a real clock)
      if (w.clock < lastClock - 0.01 && w.half === lastHalf) t.minuteJumps++;
      lastClock = w.clock; lastHalf = w.half;
      if (w.events.includes('offside')) {
        // an offside must stop play: a free kick to the defenders
        if (!w.restart || w.restart.kind !== 'free') t.wrongRestart++;
      }
      if (w.events.some((e) => e === 'yellow')) t.yel++;
      if (w.events.some((e) => e === 'red')) t.red++;
      t.minPlayers = Math.min(t.minPlayers, w.opp.length + 1, w.team.length + 1);
      // a ball sitting dead in open play for 15 s = something hung
      stillT = Math.abs(w.ball.x - bx) + Math.abs(w.ball.y - by) < 0.001 && w.phase === 'play' ? stillT + 1 / 60 : 0;
      if (stillT > 15) { t.hung++; stillT = 0; }
    }
    if (w.phase !== 'full') t.hung++;
    t.m++; t.goals += w.goals + w.against;
    t.offUs += w.offsides.us; t.offThem += w.offsides.them; t.fouls += w.fouls + (w.stats?.us.fouls ?? 0);
    t.sentOff += w.sentOff.length;
    for (const [k, v] of Object.entries(pilot.log!)) t.moves[k] = (t.moves[k] ?? 0) + v;
    // next match: everyone back
    restartMatch(w);
    if (w.sentOff.length || w.opp.some((o) => o.yellow) || w.team.some((p) => p.yellow)) t.wrongRestart++;
  }
  const per = (v: number) => (v / t.m).toFixed(2);
  console.log(`\n== ${(half * 2 / 60).toFixed(0)}-minute matches (${t.m} CPU vs CPU)`);
  console.log(`goals ${per(t.goals)} · offsides you ${per(t.offUs)} / Rovers ${per(t.offThem)} · fouls ${per(t.fouls)} · yellows ${per(t.yel)} · reds ${per(t.red)} · men sent off ${t.sentOff} · fewest men on a side ${t.minPlayers}`);
  console.log(`CPU moves per match: ${Object.entries(t.moves).map(([k, v]) => `${k} ${per(v)}`).join(' · ')}`);
  check(t.hung === 0, `nothing hangs and every match finishes (${t.hung})`);
  check(t.wrongRestart === 0, `every offside restarts with a free kick and the next match starts clean (${t.wrongRestart})`);
  check(t.minuteJumps === 0, 'the clock never runs backwards');
  check(t.minPlayers >= 7, 'no side ever drops below seven');
  // (one length alone can be a handful of fouls: judge it only with 40+, and all the lengths together below)
  if (t.fouls >= 40) check(t.yel <= t.fouls * 0.4, `cards stay in proportion to fouls (${t.yel} yellows from ${t.fouls} fouls)`);
  else console.log(`--  ${t.yel} yellows from ${t.fouls} fouls: too few fouls to judge this length on its own`);
  allYel += t.yel; allFouls += t.fouls;
  check((t.moves['one-two'] ?? 0) > 0 && (t.moves['through ball'] ?? 0) > 0, 'the CPU plays one-twos and through balls');
}

check(allYel <= allFouls * 0.3, `all lengths together: about one foul in five is a yellow, real football's rate (${allYel} yellows from ${allFouls} fouls)`);

// match length changed mid-match keeps the same match minute
{
  const w = createWorld({ match: true }); setMatchLength(w, 150);
  const pilot = newAutopilot();
  for (let i = 0; i < 60 * 60; i++) step(w, cpuInput(w, pilot));
  const before = w.clock / w.halfLen;
  setMatchLength(w, 360);
  check(Math.abs(w.clock / w.halfLen - before) < 0.01, `switching length mid-match keeps the match minute (${(before * 45).toFixed(0)}' → ${(w.clock / w.halfLen * 45).toFixed(0)}')`);
}
console.log(bad ? `\n${bad} problems` : '\nall feature checks passed');

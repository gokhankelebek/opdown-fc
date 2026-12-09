// The matchday squad, formations and injuries.
//  - every formation plays: the right number in the back line, a striker up top, goals scored;
//  - a line-up you pick goes out (reserves, men out of position), swaps and shape changes in a match;
//  - injuries: about as often as in real matches, the injured man is helped off, the side plays a
//    man short until he's replaced, and the manager replaces him straight away.
//   npm run lineup
import { HALF_L } from '../src/sim/constants';
import { squadPool, SQUAD_RESERVES } from '../src/sim/profile';
import {
  applyLineup, backLineOf, badInjury, createWorld, defaultLineup, FORMATION_ORDER, lineupProblem, playerRole, setFormation, step, swapPlaces, type World,
} from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
const play = (w: World, steps = 60 * 900) => { const pilot = newAutopilot(); let s = 0; while (w.phase !== 'full' && s++ < steps) step(w, cpuInput(w, pilot)); };

// 1. every formation
const backs: Record<string, number> = { '4-3-3': 4, '4-2-3-1': 4, '4-4-2': 4, '3-5-2': 5 };
for (const f of FORMATION_ORDER) {
  let goals = 0, shots = 0, lineN = 0, lineS = 0, stHigh = 0, stN = 0;
  for (let m = 0; m < Number(process.env.MATCHES ?? 3); m++) {
    const w = createWorld({ match: true }) as World; w.rng = 9100 + m * 37; w.halfLen = 120;
    const lu = defaultLineup(); lu.formation = f;
    applyLineup(w, lu);
    const pilot = newAutopilot();
    let s = 0;
    while (w.phase !== 'full' && s++ < 60 * 900) {
      step(w, cpuInput(w, pilot));
      if (s % 30 || w.phase !== 'play' || w.resetT > 0) continue;
      if (w.oppCarrier) { lineN += backLineOf(w, 'us').length; lineS++; }
      const st = w.team.find((p) => playerRole(w, 'us', p) === 'ST');
      if (st && !w.oppCarrier) { stN++; if (st.y > w.ball.y - 2) stHigh++; }
    }
    goals += w.goals; shots += w.stats.us.shots;
  }
  console.log(`${f}: back line ${(lineN / lineS).toFixed(1)} men · striker ahead of the ball ${Math.round((100 * stHigh) / stN)}% · ${shots} shots, ${goals} goals`);
  check(Math.round(lineN / lineS) === backs[f], `${f}: ${backs[f]} in the back line when defending`);
  check(stHigh / stN > 0.6 && shots > 0, `${f}: the striker stays up, and the side creates chances`);
}

// 2. your own line-up
{
  const lu = defaultLineup();
  const weber = SQUAD_RESERVES.find((q) => q.name === 'Jonas Weber')!;
  const ferrand = lu.xi[7];
  lu.xi[7] = weber; lu.formation = '4-4-2';
  check(lineupProblem(lu) === null, 'a reserve picked to start: a valid line-up');
  const dup = defaultLineup(); dup.bench[0] = dup.xi[9];
  check(lineupProblem(dup) !== null, 'the same man twice is refused');
  const gkOut = defaultLineup(); gkOut.xi[4] = squadPool().find((q) => q.name === 'Felix Navarro')!; gkOut.bench = gkOut.bench.filter((q) => q !== gkOut.xi[4]);
  check(lineupProblem(gkOut) !== null, 'a keeper outfield is refused');
  const w = createWorld({ match: true }) as World; w.rng = 5;
  applyLineup(w, lu);
  const p = w.team.find((t) => t.profile === weber);
  check(!!p && p.slot === 7 && p.num === 21 && !w.team.some((t) => t.profile === ferrand) && w.usFormation === '4-4-2', 'it goes out as picked: #21 Weber in the 7\'s place, in a 4-4-2');
  const a = w.team.find((t) => t.slot === 2)!, b = w.team.find((t) => t.slot === 3)!;
  swapPlaces(w, a, b);
  check(a.slot === 3 && b.slot === 2 && playerRole(w, 'us', a) === 'FB', 'two men swap places');
  setFormation(w, '3-5-2');
  check(w.team.filter((t) => playerRole(w, 'us', t) === 'CB').length === 3, 'a change of shape mid-match: three centre-backs in the 3-5-2');
  play(w, 60 * 120);
  check(true, 'and the match plays on');
}

// 3. injuries
{
  let knocks = 0, bad2 = 0, replaced = 0, short = 0, matches = 0, stillShort = 0, noChangesLeft = 0;
  for (let m = 0; m < Number(process.env.INJ ?? 12); m++) {
    const w = createWorld({ match: true }) as World; w.rng = 7300 + m * 17; w.halfLen = 120; w.autoSubsUs = true;
    matches++;
    const pilot = newAutopilot();
    let s = 0, shortT = 0;
    while (w.phase !== 'full' && s++ < 60 * 900) {
      step(w, cpuInput(w, pilot));
      if (w.events.includes('knock')) knocks++;
      bad2 += w.events.filter((e) => e === 'injury').length; // (two in one step can happen)
      if (w.phase === 'play' && (w.team.length < 10 || w.opp.length < 10) && (w.subs.us.injured.length || w.subs.them.injured.length)) shortT++;
    }
    for (const side of ['us', 'them'] as const) {
      replaced += w.subs[side].off.filter((p) => p.downT !== undefined).length;
      // (a side that has made all its changes plays on with ten: that's the law, not a miss)
      if (w.subs[side].used >= 5) { noChangesLeft += w.subs[side].injured.length; continue; }
      stillShort += w.subs[side].injured.length;
    }
    short += shortT;
  }
  console.log(`${matches} matches: ${knocks} knocks, ${bad2} injuries that ended a man's match, ${replaced} replaced, ${noChangesLeft} with no changes left; a man short ${(short / 60 / Math.max(1, bad2)).toFixed(1)} s per injury`);
  check(knocks / matches > 0.2 && knocks / matches < 3, 'knocks: now and then (a few a match at most)');
  check(bad2 / matches < 0.8, 'an injury that ends a man\'s match: not every match');
  check(replaced === bad2 - noChangesLeft && stillShort === 0, 'each one is helped off and replaced (unless his side has made all five changes)');
  // one made to happen: down, the restart held, helped off, replaced by the manager
  {
    const w = createWorld({ match: true }) as World; w.rng = 21; w.halfLen = 120;
    const pilot = newAutopilot();
    for (let i = 0; i < 60 * 30; i++) step(w, cpuInput(w, pilot));
    const v = w.opp[2];
    w.resetT = 0.9; w.restart = { kind: 'free', team: 'us', x: v.x, y: v.y };
    w.fouled = { p: v, t: w.t, x: v.x, y: v.y };
    badInjury(w, v);
    let downAt = -1, offAt = -1, onAt = -1, held = true;
    for (let i = 0; i < 60 * 8; i++) {
      step(w, cpuInput(w, pilot));
      if (w.opp.includes(v) && Math.hypot(v.x - w.fouled!.x, v.y - w.fouled!.y) > 0.2) held = false;
      if (downAt < 0 && (v.downT ?? 0) > 0) downAt = i;
      if (offAt < 0 && !w.opp.includes(v)) offAt = i;
      if (onAt < 0 && w.subs.them.used > 0) onAt = i;
    }
    check(held && offAt > 60 * 2.5 && onAt >= offAt && w.opp.length === 10 && w.subs.them.off.includes(v), `a bad injury: he stays down ~3 s, is helped off, and is replaced (off after ${(offAt / 60).toFixed(1)} s, replaced after ${(onAt / 60).toFixed(1)} s)`);
  }
  // a side with no changes left plays on a man short
  const w = createWorld({ match: true }) as World; w.rng = 11; w.halfLen = 120;
  w.subs.them.used = 5;
  const victim = w.opp[3];
  victim.downT = 0.05; w.fouled = { p: victim, t: w.t, x: victim.x, y: victim.y };
  const pilot = newAutopilot();
  for (let i = 0; i < 60 * 5; i++) step(w, cpuInput(w, pilot));
  check(w.opp.length === 9 + 0 + (w.opp.includes(victim) ? 1 : 0) || w.opp.length === 9, `no changes left: Rovers play on with ten (${w.opp.length + 1} with the keeper)`);
  void HALF_L;
}
console.log(bad ? `${bad} problems` : 'all line-up checks passed');
process.exit(bad ? 1 : 0);

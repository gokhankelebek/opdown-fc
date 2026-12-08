// Substitutions (Law 3): five changes in three stoppages (plus half time), made only when the ball
// is dead; the new man takes the old one's place in the shape; a man who's come off can't return;
// the CPU managers make sensible changes (tired legs from the hour, chasing or protecting a result).
//   npm run subs
import { HALF_W } from '../src/sim/constants';
import { createWorld, step, requestSub, canSubNow, playerRole, MAX_SUBS, MAX_WINDOWS, type World, type Player } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

// 1. CPU managers over whole matches
let made = 0, overSubs = 0, overWin = 0, live = 0, slotLost = 0, early = 0, matches = 0, fitEnd = 0, fitN = 0, crashed = 0, back = 0;
const minutes: number[] = [];
for (let m = 0; m < Number(process.env.MATCHES ?? 6); m++) {
  const w = createWorld({ match: true }) as World; w.rng = 5100 + m * 71; w.halfLen = 150; w.autoSubsUs = true;
  const pilot = newAutopilot();
  matches++;
  let s = 0;
  try {
    while (w.phase !== 'full' && s < 60 * 900) {
      const dead = canSubNow(w);
      const before = { us: w.subs.us.used, them: w.subs.them.used };
      const slots = { us: w.team.map((p) => p.slot).sort().join(), them: w.opp.map((p) => p.slot).sort().join() };
      step(w, cpuInput(w, pilot)); s++;
      for (const side of ['us', 'them'] as const) {
        const st = w.subs[side];
        // (replacing an injured man is a change too, but it's made when he's hurt, first half or not,
        //  and the side was a man short: the shape checks are for ordinary changes)
        const injurySub = st.off.slice(-1)[0]?.downT !== undefined;
        if (st.used > before[side] && injurySub) { made += st.used - before[side]; continue; }
        if (st.used > before[side]) {
          made += st.used - before[side];
          if (!dead && !canSubNow(w)) live++;
          minutes.push(Math.round((w.clock / w.halfLen) * 45));
          if ((w.clock / w.halfLen) * 45 < 45) early++;
          const now = (side === 'us' ? w.team : w.opp).map((p) => p.slot).sort().join();
          if (now !== slots[side]) slotLost++;
          if ((side === 'us' ? w.team : w.opp).some((p) => st.off.includes(p))) back++;
        }
        if (st.used > MAX_SUBS) overSubs++;
        if (st.windows > MAX_WINDOWS) overWin++;
      }
    }
  } catch (e) { crashed++; console.log(e); }
  for (const p of [...w.team, ...w.opp]) { fitEnd += p.fit; fitN++; }
}
console.log(`${matches} matches: ${made} changes (${(made / matches / 2).toFixed(1)} per team), at minutes ${minutes.join(', ')} · average fitness at the end ${(fitEnd / fitN).toFixed(2)}`);
check(crashed === 0, 'matches with changes play through');
check(made >= matches * 2, 'the managers make changes (two or more a team a match on average)');
check(overSubs === 0 && overWin === 0, `never more than ${MAX_SUBS} changes or ${MAX_WINDOWS} stoppages`);
check(live === 0, 'changes only with the ball dead');
check(slotLost === 0, 'the new man takes the old one\'s place in the shape');
check(back === 0, 'nobody who has come off comes back');
check(early === 0, 'no changes in the first half (the managers wait for the hour, or half time)');
check(fitEnd / fitN > 0.55 && fitEnd / fitN < 0.92, 'players tire over a match (but not to nothing)');

// 2. your change: asked for in open play, made at the next stoppage, and you control the new man
{
  const w = createWorld({ match: true }) as World; w.rng = 42; w.halfLen = 150;
  const pilot = newAutopilot();
  for (let i = 0; i < 60 * 20; i++) step(w, cpuInput(w, pilot));
  const off = w.player;
  const on = w.subs.us.bench.find((q) => (q.pos ?? []).includes('CM')) ?? w.subs.us.bench[1];
  const why = requestSub(w, 'us', off, on);
  let i = 0, madeAt = -1, wasDead = false;
  while (i++ < 60 * 200 && madeAt < 0) { const d = canSubNow(w); step(w, cpuInput(w, pilot)); if (w.subs.us.used) { madeAt = i; wasDead = d || canSubNow(w); } }
  const p = w.team.find((t) => t.profile === on);
  check(!why && madeAt > 0 && wasDead, `your change is made at the next stoppage (${why ?? (madeAt > 0 ? 'made' : 'never made')})`);
  // (you're on him, unless the restart it was made at is ours: then you're on whoever takes it)
  // (the restart may already have been taken by the time we look: then you're on whoever has it,
  //  but never left on the man who went off)
  check(!!p && p.slot === off.slot && w.player !== off && w.team.includes(w.player) && playerRole(w, 'us', p) === playerRole(w, 'us', off), "he takes the place of the man he replaced, and you're not left on the man who went off");
  check(!!p && Math.abs(p.x) <= HALF_W + 1, 'he comes on to the pitch');
  check(requestSub(w, 'us', p!, on) !== null, 'the same man can\'t come on twice');
  // a sixth change is refused
  let refused = '';
  for (let k = 0; k < 6; k++) { const q = w.subs.us.bench[k]; const o = w.team.filter((t) => !w.subs.us.pending.some((x) => x.off === t))[k]; if (!q || !o) break; const r = requestSub(w, 'us', o, q); if (r) { refused = r; break; } }
  check(refused.includes('changes'), `a sixth change is refused (${refused || 'not refused'})`);
}
console.log(bad ? `${bad} problems` : 'all substitution checks passed');
process.exit(bad ? 1 : 0);

// Full 5 v 5 matches with a simple bot steering your controlled player.
// Checks the match runs start to finish: both teams score and save, restarts happen,
// the ball never gets stuck, and the clock reaches full time.
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, type GameEvent, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 4);

function bot(w: World, s: number) {
  // your free kick / corner / penalty / kick-off: give them a second to set up, then tap it (kick-off back to a midfielder, a cross from a corner; a penalty is always a shot)
  if (w.setPiece) {
    const sp = w.setPiece;
    if (sp.team !== 'us' || sp.t < 1.2) return { x: 0, y: 0, button: false };
    // in range of goal (a penalty, or a free kick within 28 m): hold to shoot for a corner
    const gd = Math.hypot(w.ball.x, HALF_L - w.ball.y);
    if (sp.kind === 'penalty' || (sp.kind === 'free' && gd < 28 && Math.abs(w.ball.x) < 16)) {
      const gx = (w.ball.x > 0 ? -2.6 : 2.6) - w.ball.x, gy = HALF_L - w.ball.y, gl = Math.hypot(gx, gy);
      return { x: gx / gl, y: gy / gl, button: (s % 40) < 22 };
    }
    return { x: sp.kind === 'corner' ? -Math.sign(w.ball.x) * 0.95 : sp.kind === 'kickoff' ? 0.5 : 0.1, y: sp.kind === 'corner' ? -0.3 : sp.kind === 'kickoff' ? -1 : 1, button: (s % 20) < 3 };
  }
  // your throw-in: give the runners a second, then tap it to the man up the line
  if (w.throwIn) return w.throwIn.team === 'us' && w.throwIn.t > 1.2 ? { x: 0, y: 1, button: (s % 20) < 3 } : { x: 0, y: 0, button: false };
  // your pass on its way: leave the stick, the receiver goes to meet it
  if (w.passTarget === w.player && w.ball.struck) return { x: 0, y: 0, button: false };
  const p = w.player, b = w.ball;
  const toBall = Math.hypot(b.x - p.x, b.y - p.y);
  const ours = !b.struck && !w.oppCarrier && toBall < 1.3;
  if (ours) {
    // dribble at goal, dodging the nearest defender; shoot from 20 m; pass when closed down
    let gx = -p.x * 0.6, gy = HALF_L - p.y;
    let near = 99;
    for (const d of w.opp) {
      const dx = p.x - d.x, dy = p.y - d.y, dd = Math.hypot(dx, dy);
      near = Math.min(near, dd);
      if (dd < 5 && d.y > p.y) { gx += (dx / dd) * 12; }
    }
    const gl = Math.hypot(gx, gy) || 1;
    const dist = Math.hypot(p.x, HALF_L - p.y);
    let button = false;
    if (dist < 20) { button = (s % 40) < 24; return { x: gx / gl, y: gy / gl, button }; } // hold ~0.4 s → shot
    // closed down: look for a free teammate (not behind you) and tap a pass at him
    if (near < 3) {
      let best = null as null | { x: number; y: number }, bs = -1e9;
      for (const t of w.team) {
        if (t === p) continue;
        let open = 99;
        for (const d of w.opp) open = Math.min(open, Math.hypot(d.x - t.x, d.y - t.y));
        const sc = open + (t.y - p.y) * 0.2;
        if (open > 3.5 && t.y > p.y - 8 && sc > bs) { bs = sc; best = { x: t.x - p.x, y: t.y - p.y }; }
      }
      if (best) { const l = Math.hypot(best.x, best.y) || 1; return { x: best.x / l, y: best.y / l, button: (s % 24) < 4 }; }
    }
    return { x: gx / gl, y: gy / gl, button };
  }
  // otherwise go for the ball (and tackle when close)
  const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1;
  const button = !!w.oppCarrier && toBall < 1.6 && (s % 45) === 0; // a human doesn't hammer the button
  return { x: dx / l, y: dy / l, button };
}

const totals: Record<string, number> = {};
const modern = { seq: [] as { side: string; passes: number }[], possUs: 0, possThem: 0, gkShort: 0, gkLong: 0, gkLost: 0, why: {} as Record<string, number> };
const add = (k: string, v = 1) => { totals[k] = (totals[k] ?? 0) + v; };
let failures = 0;
const lines: string[] = [];
for (let m = 0; m < N; m++) {
  const w = createWorld({ match: true });
  w.rng = 1234 + m * 977;
  let wasPress = 0;
  const count: Partial<Record<GameEvent, number>> = {};
  const msgs = new Map<string, number>();
  let lastMsg = '';
  let stillT = 0, stuck = 0, sx = 0, sy = 0;
  let s = 0;
  while (w.phase !== 'full' && s < 60 * 60 * 10) {
    step(w, bot(w, s));
    s++;
    for (const e of w.events) count[e] = (count[e] ?? 0) + 1;
    if (w.oppPressT > 0 && wasPress <= 0) modern.why[w.pressWhy] = (modern.why[w.pressWhy] ?? 0) + 1;
    wasPress = w.oppPressT;
    if (w.messageT > 0 && w.message !== lastMsg) msgs.set(w.message, (msgs.get(w.message) ?? 0) + 1);
    lastMsg = w.messageT > 0 ? w.message : '';
    // stuck: the ball hasn't moved for 8 s while nobody holds it and play is on
    const b = w.ball;
    const heldBy = w.keeper.holding || w.homeKeeper?.holding || !!w.throwIn || !!w.setPiece;
    if (Math.hypot(b.x - sx, b.y - sy) < 0.3 && !heldBy && w.resetT <= 0 && w.phase === 'play') {
      stillT += 1 / 60;
      if (stillT > 8) { stuck++; stillT = -1e9; }
    } else { stillT = 0; sx = b.x; sy = b.y; }
  }
  const restarts = ['THROW-IN', 'THROW-IN ROVERS', 'CORNER', 'GOAL KICK'].map((k) => `${k.toLowerCase()} ${msgs.get(k) ?? 0}`).join(', ');
  lines.push(`match ${m + 1}: TFC ${w.goals}–${w.against} Rovers   shots ${w.shots}–${w.oppShots}   saves: yours ${w.homeSaves}, theirs ${w.saves}   ` +
    `their passes ${count.oppPass ?? 0}, tackles ${count.tackle ?? 0}, won back ${w.wonBack}, fouls ${(msgs.get('FOUL') ?? 0) + w.fouls}, pens ${(msgs.get('PENALTY!') ?? 0) + (msgs.get('PENALTY TO ROVERS') ?? 0)}` +
    `\n           ${restarts}   ${w.phase === 'full' ? 'full time' : 'DID NOT FINISH'} after ${(s / 60).toFixed(0)} s${stuck ? `   STUCK ${stuck}x` : ''}`);
  modern.seq.push(...w.seqLog); modern.possUs += w.possUs; modern.possThem += w.possThem;
  modern.gkShort += w.gkShort; modern.gkLong += w.gkLong; modern.gkLost += w.gkLost;
  add('us', w.goals); add('them', w.against); add('shots', w.shots); add('oppShots', w.oppShots); add('homeSaves', w.homeSaves); add('saves', w.saves);
  add('stuck', stuck); add('unfinished', w.phase === 'full' ? 0 : 1); add('oppPass', count.oppPass ?? 0);
  add('restarts', [...msgs.entries()].filter(([k]) => /THROW|CORNER|GOAL KICK/.test(k)).reduce((a, [, v]) => a + v, 0));
}
console.log(lines.join('\n'));
const pps = (side: string) => { const l = modern.seq.filter((q) => q.side === side); return l.reduce((a, q) => a + q.passes, 0) / Math.max(1, l.length); };
console.log(`\nmodern: passes per spell of possession — you ${pps('us').toFixed(1)}, Rovers ${pps('them').toFixed(1)};  possession you ${(100 * modern.possUs / Math.max(1, modern.possUs + modern.possThem)).toFixed(0)}%`);
console.log(`        keepers played it short ${modern.gkShort}x, long ${modern.gkLong}x; lost within 4 s: ${modern.gkLost} (${(100 * modern.gkLost / Math.max(1, modern.gkShort + modern.gkLong)).toFixed(0)}%)`);
console.log(`        Rovers' presses set off by: ${Object.entries(modern.why).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', ')}`);
console.log(`\ntotal over ${N}: TFC ${totals.us}–${totals.them} Rovers, shots ${totals.shots}–${totals.oppShots}, saves yours ${totals.homeSaves} / theirs ${totals.saves}`);
const check = (ok: boolean, what: string) => { if (!ok) failures++; console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); };
check(totals.unfinished === 0, 'every match reaches full time');
check(totals.stuck === 0, 'the ball never gets stuck');
check(totals.them > 0 && totals.oppShots >= N * 2.5, 'they attack: shots and goals against you');
check(totals.homeSaves > 0, 'your keeper makes saves');
// can you score? (the bot's simple dribble-and-shoot rarely beats this defence in open play; its old
// goals mostly came from standing in their area at goal kicks, which the Laws don't allow)
{
  let goals = 0;
  for (let k = 0; k < 10; k++) {
    const w = createWorld({ match: true });
    w.setPiece = null; w.rng = 50 + k;
    const p = w.player, b = w.ball;
    p.x = -6 + k * 1.3; p.y = HALF_L - 11; p.fx = 0; p.fy = 1;
    b.x = p.x; b.y = p.y + 0.5; b.vx = b.vy = 0; b.z = 0; b.struck = false; w.lastTouch = 'us';
    for (const o of w.opp) { o.x = o.x > 0 ? 25 : -25; o.y = 0; }
    const gx = (p.x > 0 ? -3.3 : 3.3) - p.x, gy = HALF_L - p.y, gl = Math.hypot(gx, gy);
    const g0 = w.goals;
    for (let i = 0; i < 18; i++) step(w, { x: gx / gl, y: gy / gl, button: true });
    step(w, { x: gx / gl, y: gy / gl, button: false });
    for (let i = 0; i < 120; i++) step(w, { x: 0, y: 0, button: false });
    if (w.goals > g0) goals++;
  }
  console.log(`       10 shots from 11 m aimed at the far corner: ${goals} goals`);
  check(goals >= 3, 'you can score (a shot from 11 m aimed at the far corner)');
}
check(totals.oppPass > N * 30, 'they pass the ball around');
check(totals.restarts > N, 'throw-ins / corners / goal kicks happen');
check(pps('them') >= 1.3, 'Rovers keep the ball: passes per spell of possession (every spell, even one-touch turnovers) ≥ 1.3');
check(modern.gkShort > modern.gkLong, 'keepers mostly play it short (build-up from the back)');
check(modern.gkLost / Math.max(1, modern.gkShort + modern.gkLong) < 0.4, 'keepers rarely hand it to the other team (lost within 4 s < 40%; passes near a defender get cut out now)');
// (back passes and touchline traps depend on how the test bot plays, so two kinds is the bar here;
// npm run systems checks each system's own triggers)
check(Object.keys(modern.why).length >= 2, 'Rovers press on more than one trigger');

// ---------- your team's shape ----------
{
  // in play: does someone stay back while you attack in their half?
  // (5 matches and spells of 0.75 s+: with 3 matches and 1.5 s spells a run could have no samples at all)
  let attackSamples = 0, anchorBack = 0, oursFor = 0;
  for (let m = 0; m < 5; m++) {
    const w = createWorld({ match: true });
    w.rng = 55 + m;
    for (let s = 0; s < 60 * 120; s++) {
      step(w, bot(w, s));
      if (w.phase !== 'play' || w.resetT > 0) continue;
      const b = w.ball;
      const mates = w.team.filter((t) => t !== w.player);
      const oursNow = !w.oppCarrier && !b.struck && Math.hypot(b.x - w.player.x, b.y - w.player.y) < 1.3;
      oursFor = oursNow ? oursFor + 1 : 0;
      if (oursNow && oursFor > 45 && b.y > 0) {
        attackSamples++;
        if (mates.some((t) => t.y < b.y - 12)) anchorBack++;
      }
    }
  }
  console.log(`\nshape: when you attack in their half, a man stays 12 m+ behind the ball ${(100 * anchorBack / Math.max(1, attackSamples)).toFixed(0)}% of the time (${attackSamples} samples)`);
  check(attackSamples > 20 && anchorBack / attackSamples > 0.8, 'someone holds back when you attack');

  // they win it in midfield while you're attacking: after 4.5 s, who's where?
  let goalSide = 0, free = 0, marked = 0, pressed = 0, whistled = 0;
  const runs = 12;
  for (let r = 0; r < runs; r++) {
    const w = createWorld({ match: true });
    w.setPiece = null; // a scripted scene, not the kick-off
    w.rng = 900 + r;
    const by = -2 + (r % 4) * 6, bx = -10 + (r % 5) * 5;
    w.ball.x = bx; w.ball.y = by;
    // your team in its attacking shape around the ball, Reyna next to it
    for (let s = 0; s < 120; s++) step(w, { x: 0, y: 0, button: false });
    const reyna = w.team.find((t) => t.num === 8)!;
    reyna.x = bx; reyna.y = by - 1; w.player = reyna;
    const roldan = w.opp.find((o) => o.num === 6)!, lund = w.opp.find((o) => o.num === 9)!;
    roldan.x = bx; roldan.y = by + 0.5; roldan.fx = 0; roldan.fy = -1;
    lund.x = bx * 0.3 + 6; lund.y = by - 14;
    w.oppGrace = 0;
    let ok = true;
    for (let s = 0; s < 270; s++) {
      if (w.oppCarrier !== roldan) { w.oppCarrier = roldan; w.ball.struck = false; w.lastTouch = 'them'; }
      w.oppHeldT = -1; // he holds it up (no pass, no run) so we see where your men go
      step(w, { x: 0, y: 0, button: false });
      if (w.resetT > 0) { ok = false; break; }
    }
    if (!ok) { whistled++; continue; }
    const b = w.ball;
    const mates = w.team.filter((t) => t !== w.player);
    free += mates.length;
    goalSide += mates.filter((t) => t.y < b.y).length;
    if (mates.some((t) => Math.hypot(t.x - lund.x, t.y - lund.y) < 4 && t.y < lund.y + 0.5)) marked++;
    if (w.team.some((t) => Math.hypot(t.x - roldan.x, t.y - roldan.y) < 4 && t.y < roldan.y)) pressed++;
  }
  console.log(`       they win it in midfield: after 4.5 s, ${(100 * goalSide / Math.max(1, free)).toFixed(0)}% of your outfield men are goal side, their striker is marked in ${marked}/${runs}, their carrier is closed down in ${pressed}/${runs}`);
  check(goalSide / Math.max(1, free) > 0.75, 'most of your men get goal side when they have it');
  check(marked >= runs * 0.5, 'their striker gets picked up (he keeps moving to find space, so not every instant)');
  // (a scene that ends in a foul by the man closing him down counts as closed down)
check(pressed + whistled >= runs * 0.75, 'someone closes down their carrier');
}

// ---------- controlling the keeper ----------
{
  // he has it: stick to the right + tap throws it to the right winger (#11)
  const w = createWorld({ match: true });
  w.setPiece = null;
  const hk = w.homeKeeper!;
  const right = w.team.find((t) => t.num === 11)!, left = w.team.find((t) => t.num === 7)!;
  right.x = 18; right.y = -38; left.x = -18; left.y = -38;
  // everyone else upfield out of the way
  for (const t of w.team) if (t !== right && t !== left) { t.x = (t.num % 5) * 6 - 12; t.y = 5; }
  hk.holding = true; hk.holdT = 4; w.oppGrace = 99;
  const seq = (frames: { x: number; y: number; button: boolean; keeper?: boolean }[]) => { for (const f of frames) step(w, f); };
  seq(Array.from({ length: 10 }, () => ({ x: 1, y: 0.3, button: false })));
  seq([{ x: 1, y: 0.3, button: true }, { x: 1, y: 0.3, button: true }, { x: 1, y: 0.3, button: false }]);
  const target = w.passTarget?.num;
  let got = false;
  for (let s = 0; s < 120 && !got; s++) { step(w, { x: 0, y: 0, button: false }); if (w.events.includes('receive')) got = w.player.num === 11; }
  check(target === 11 && got, `keeper throw goes where you aim (aimed right → #${target}, received: ${got})`);

  // hold = a long kick
  const w2 = createWorld({ match: true });
  w2.setPiece = null;
  w2.homeKeeper!.holding = true; w2.homeKeeper!.holdT = 4; w2.oppGrace = 99;
  for (let s = 0; s < 30; s++) step(w2, { x: 0, y: 1, button: s < 28 });
  let maxY = -99;
  for (let s = 0; s < 150; s++) { step(w2, { x: 0, y: 0, button: false }); maxY = Math.max(maxY, w2.ball.y); }
  check(maxY > -5, `holding the button kicks it long (reached y=${maxY.toFixed(0)})`);

  // Q takes the keeper; the stick moves him and the button dives
  const w3 = createWorld({ match: true });
  w3.setPiece = null;
  const k3 = w3.homeKeeper!;
  w3.ball.x = 10; w3.ball.y = -30; w3.player.x = 10; w3.player.y = -31;
  step(w3, { x: 0, y: 0, button: false, keeper: true });
  const active = w3.gkActive;
  const x0 = k3.x;
  for (let s = 0; s < 30; s++) step(w3, { x: 1, y: 0, button: false });
  const moved = k3.x - x0;
  step(w3, { x: -1, y: 0, button: true });
  const dived = k3.dive;
  check(active && moved > 1 && dived === -1, `Q switches to the keeper (active ${active}), stick moves him (${moved.toFixed(1)} m), button dives (${dived})`);
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');

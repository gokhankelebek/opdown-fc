// Passing in CPU vs CPU matches: how long the passes are, how many arrive, how many are hopeful
// long balls, and how many passing options the man on the ball has (teammates 6–22 m away, free,
// with a clear lane). Pass-and-move football keeps two or three options open for him all the time.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, SYSTEM_ORDER, type Player, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 2);
type Side = 'us' | 'them';
interface Pass { team: Side; d: number; ok: boolean | null }

function laneClear(w: World, a: Player, t: Player, defs: Player[]) {
  const dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1;
  for (const o of defs) {
    const along = ((o.x - a.x) * dx + (o.y - a.y) * dy) / d;
    if (along < 1 || along > d - 1) continue;
    if (Math.abs((o.x - a.x) * dy - (o.y - a.y) * dx) / d < 1.8) return false;
  }
  return true;
}
/** passing options: teammates 6–22 m away, at least 3 m from any opponent, with a clear lane */
function options(w: World, c: Player, mates: Player[], defs: Player[]) {
  let n = 0;
  for (const t of mates) {
    if (t === c) continue;
    const d = Math.hypot(t.x - c.x, t.y - c.y);
    if (d < 6 || d > 22) continue;
    let free = Infinity;
    for (const o of defs) free = Math.min(free, Math.hypot(o.x - t.x, o.y - t.y));
    if (free >= 3 && laneClear(w, c, t, defs)) n++;
  }
  return n;
}

export function measure() {
  const passes: Pass[] = [];
  const opt = { us: [0, 0], them: [0, 0] };
  let goalsUs = 0, goalsThem = 0;
  for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
    const w = createWorld({ match: true });
    w.oppSystem = id as SystemId; w.rng = 7100 + m * 53;
    const pilot = newAutopilot();
    let open: Pass | null = null;
    let s = 0;
    // how long the man on the ball has had it: options count once he's looking up (0.6 s on)
    let holder: Player | null = null, heldT = 0;
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      const bx = w.ball.x, by = w.ball.y;
      step(w, cpuInput(w, pilot)); s++;
      const b = w.ball;
      // resolve the pass in flight
      if (open) {
        if (w.events.includes('out') || w.lastTouch !== open.team) { open.ok = false; open = null; }
        else if (!b.struck || w.oppCarrier) { open.ok = w.lastTouch === open.team && !w.oppCarrier || (open.team === 'them' && !!w.oppCarrier); open = null; }
      }
      // a new pass (not keeper distribution: that's measured as goal kicks elsewhere)
      const ourPass = w.events.includes('pass') && w.passTarget && w.kicker;
      const theirPass = w.events.includes('oppPass') && w.oppPassTarget && w.lastOppPasser;
      if (ourPass || theirPass) {
        if (open && open.ok === null) open.ok = true; // one-touch on: the last one arrived
        const t = (ourPass ? w.passTarget : w.oppPassTarget)!;
        open = { team: ourPass ? 'us' : 'them', d: Math.hypot(t.x - bx, t.y - by), ok: null };
        passes.push(open);
      }
      const h = w.oppCarrier ?? (!b.struck && Math.hypot(b.x - w.player.x, b.y - w.player.y) < 1.3 ? w.player : null);
      if (h && h === holder) heldT += 1 / 60; else { holder = h; heldT = 0; }
      // options for the man on the ball as he looks up: once per touch, half a second after he's got it
      if (h && Math.abs(heldT - 0.5) < 0.5 / 60 && w.phase === 'play' && !w.setPiece && !w.throwIn) {
        if (h === w.oppCarrier) { opt.them[0] += options(w, h, w.opp, w.team); opt.them[1]++; }
        else { opt.us[0] += options(w, h, w.team, w.opp); opt.us[1]++; }
      }
    }
    goalsUs += w.goals; goalsThem += w.against;
  }
  const out: Record<Side, { n: number; avgLen: number; long: number; comp: number; longComp: number; options: number }> = {} as never;
  for (const side of ['us', 'them'] as Side[]) {
    const ps = passes.filter((p) => p.team === side && p.ok !== null);
    const long = ps.filter((p) => p.d > 30);
    out[side] = {
      n: ps.length,
      avgLen: ps.reduce((a, p) => a + p.d, 0) / Math.max(1, ps.length),
      long: long.length / Math.max(1, ps.length),
      comp: ps.filter((p) => p.ok).length / Math.max(1, ps.length),
      longComp: long.filter((p) => p.ok).length / Math.max(1, long.length),
      options: opt[side][0] / Math.max(1, opt[side][1]),
    };
  }
  return { out, goalsUs, goalsThem };
}

const pct = (x: number) => `${Math.round(100 * x)}%`;
const r = measure();
console.log(`CPU vs CPU, ${N} matches against each system: TFC ${r.goalsUs}–${r.goalsThem} Rovers\n`);
console.log('            passes   avg length   over 30 m   completed   long ones completed   options for the man on the ball');
for (const side of ['us', 'them'] as const) {
  const x = r.out[side];
  console.log(`${(side === 'us' ? 'TFC' : 'Rovers').padEnd(10)}${String(x.n).padStart(8)}${(x.avgLen.toFixed(1) + ' m').padStart(13)}${pct(x.long).padStart(12)}${pct(x.comp).padStart(12)}${pct(x.longComp).padStart(22)}${x.options.toFixed(1).padStart(20)}`);
}
console.log('\n(real football: average pass ~17–20 m, about 10% over 30 m, ~80–85% completed, long balls ~50%)');
let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
for (const side of ['us', 'them'] as const) {
  const x = r.out[side], who = side === 'us' ? 'TFC' : 'Rovers';
  check(x.long <= 0.15, `${who}: long passes (over 30 m) are at most 15% (${pct(x.long)})`);
  check(x.comp >= 0.72, `${who}: at least 72% of passes arrive (${pct(x.comp)})`);
  // (defenders now mark by type and by zone, and runners hold the offside line, so free options are scarcer than before)
  check(x.options >= 1.5, `${who}: the man on the ball has about two options (${x.options.toFixed(1)})`);
}
console.log(failures ? `\n${failures} problems` : '\nall passing checks passed');
process.exit(failures ? 1 : 0);

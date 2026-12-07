// Full CPU vs CPU matches, every Rovers system, with the numbers you'd compare to real football.
// Rates that don't depend on match length (conversion, accuracy, pass length...) compare directly;
// counts are also given per 90 minutes of real ball-in-play time so the compressed clock doesn't hide them.
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { finishStats } from '../src/sim/stats';
import { createWorld, step, SYSTEM_ORDER, type SystemId, type World } from '../src/sim/world';

const N = Number(process.env.MATCHES ?? 4);
type Side = 'us' | 'them';
const T = () => ({ goals: 0, xg: 0, shots: 0, onTarget: 0, blocked: 0, bigChances: 0, passes: 0, passesDone: 0, poss: 0, corners: 0,
  fouls: 0, tacklesWon: 0, interceptions: 0, saves: 0, throwIns: 0, freeKicks: 0, passLen: 0, passN: 0, long: 0, longOk: 0,
  shotDist: 0, inBox: 0, headers: 0, pens: 0, setPieceGoals: 0, headGoals: 0, outsideGoals: 0 });
const tot = { us: T(), them: T() };
let matches = 0, playSecs = 0, gameSecs = 0, players = 0;
const scores: string[] = [];
const goalsPerMatch: number[] = [];

for (const id of SYSTEM_ORDER) for (let m = 0; m < N; m++) {
  const w: World = createWorld({ match: true });
  w.oppSystem = id as SystemId; w.rng = 12000 + m * 71 + id.length * 7;
  if (process.env.HALF) w.halfLen = Number(process.env.HALF); // HALF=240 or 360: longer matches
  players = w.team.length + 1;
  const pilot = newAutopilot();
  let s = 0;
  let open: { side: Side; d: number } | null = null;
  while (w.phase !== 'full' && s < 60 * (w.halfLen * 2.6 + 120)) {
    const bx = w.ball.x, by = w.ball.y;
    step(w, cpuInput(w, pilot)); s++;
    const live = w.phase === 'play' && !w.setPiece && !w.throwIn && w.resetT <= 0 && !w.keeper.holding && !(w.homeKeeper?.holding);
    if (live) playSecs += 1 / 60;
    if (w.phase === 'play') gameSecs += 1 / 60;
    // pass lengths and long-ball completion
    if (open) {
      const b = w.ball;
      if (w.events.includes('out') || w.lastTouch !== open.side) open = null;
      else if (!b.struck || w.oppCarrier) {
        const ok = open.side === 'us' ? !w.oppCarrier : !!w.oppCarrier;
        if (open.d > 30 && ok) tot[open.side].longOk++;
        open = null;
      }
    }
    const ours = w.events.includes('pass') && w.passTarget && w.kicker;
    const theirs = w.events.includes('oppPass') && w.oppPassTarget && w.lastOppPasser;
    if (ours || theirs) {
      const side: Side = ours ? 'us' : 'them';
      const t = (ours ? w.passTarget : w.oppPassTarget)!;
      const d = Math.hypot(t.x - bx, t.y - by);
      tot[side].passLen += d; tot[side].passN++; if (d > 30) tot[side].long++;
      open = { side, d };
    }
  }
  finishStats(w);
  const st = w.stats;
  for (const side of ['us', 'them'] as Side[]) {
    const a = tot[side], b = st[side] as unknown as Record<string, number>;
    for (const k of ['goals', 'xg', 'shots', 'onTarget', 'blocked', 'bigChances', 'passes', 'passesDone', 'poss', 'corners', 'fouls', 'tacklesWon', 'interceptions', 'saves', 'throwIns', 'freeKicks'] as const)
      (a as Record<string, number>)[k] += b[k] ?? 0;
    const goalY = side === 'us' ? 1 : -1;
    for (const sh of st.shots.filter((q) => q.side === side)) {
      const gy = goalY * 52.5; // pitch half-length
      const d = Math.hypot(sh.x, gy - sh.y);
      a.shotDist += d; if (Math.abs(sh.x) < 20.15 && Math.abs(gy - sh.y) < 16.5) a.inBox++;
      if (sh.header) a.headers++; if (sh.penalty) a.pens++;
      if (sh.result === 'goal') {
        if (sh.header) a.headGoals++;
        if (!(Math.abs(sh.x) < 20.15 && Math.abs(gy - sh.y) < 16.5)) a.outsideGoals++;
      }
    }
  }
  matches++;
  goalsPerMatch.push(st.us.goals + st.them.goals);
  scores.push(`${st.us.goals}-${st.them.goals}`);
}

const per = (v: number) => (v / matches).toFixed(1);
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '–');
const both = (f: (t: ReturnType<typeof T>) => number) => (f(tot.us) + f(tot.them)) / 2;
const playMin = playSecs / 60 / matches, gameMin = gameSecs / 60 / matches;
// real football has ~55 min of ball in play per 90; scale our live time to that
const to90 = (v: number) => ((v / matches) * (55 / playMin)).toFixed(1);
const rows: [string, string, string, string][] = [];
const add = (what: string, f: (t: ReturnType<typeof T>) => string, avg: string) => rows.push([what, f(tot.us), f(tot.them), avg]);
add('Goals per team per match', (t) => per(t.goals), per(both((t) => t.goals)));
add('xG per team per match', (t) => per(t.xg), per(both((t) => t.xg)));
add('Shots per team per match', (t) => per(t.shots), per(both((t) => t.shots)));
add('Shots, scaled to 55 min in play', (t) => to90(t.shots), to90(both((t) => t.shots)));
add('Shots on target', (t) => pct(t.onTarget, t.shots), pct(both((t) => t.onTarget), both((t) => t.shots)));
add('Shots blocked', (t) => pct(t.blocked, t.shots), pct(both((t) => t.blocked), both((t) => t.shots)));
add('Goals per shot (conversion)', (t) => pct(t.goals, t.shots), pct(both((t) => t.goals), both((t) => t.shots)));
add('xG per shot', (t) => (t.xg / Math.max(1, t.shots)).toFixed(2), (both((t) => t.xg) / Math.max(1, both((t) => t.shots))).toFixed(2));
add('Goals vs xG', (t) => (t.goals / Math.max(0.01, t.xg)).toFixed(2), (both((t) => t.goals) / Math.max(0.01, both((t) => t.xg))).toFixed(2));
add('Shots from inside the box', (t) => pct(t.inBox, t.shots), pct(both((t) => t.inBox), both((t) => t.shots)));
add('Average shot distance (m)', (t) => (t.shotDist / Math.max(1, t.shots)).toFixed(1), (both((t) => t.shotDist) / Math.max(1, both((t) => t.shots))).toFixed(1));
add('Headed shots', (t) => pct(t.headers, t.shots), pct(both((t) => t.headers), both((t) => t.shots)));
add('Goals from outside the box', (t) => pct(t.outsideGoals, t.goals), pct(both((t) => t.outsideGoals), both((t) => t.goals)));
add('Headed goals', (t) => pct(t.headGoals, t.goals), pct(both((t) => t.headGoals), both((t) => t.goals)));
add('Saves per match', (t) => per(t.saves), per(both((t) => t.saves)));
add('Possession', (t) => pct(t.poss, tot.us.poss + tot.them.poss), '50%');
add('Passes per match', (t) => per(t.passes), per(both((t) => t.passes)));
add('Passes, scaled to 55 min in play', (t) => to90(t.passes), to90(both((t) => t.passes)));
add('Pass completion', (t) => pct(t.passesDone, t.passes), pct(both((t) => t.passesDone), both((t) => t.passes)));
add('Average pass length (m)', (t) => (t.passLen / Math.max(1, t.passN)).toFixed(1), (both((t) => t.passLen) / Math.max(1, both((t) => t.passN))).toFixed(1));
add('Passes over 30 m', (t) => pct(t.long, t.passN), pct(both((t) => t.long), both((t) => t.passN)));
add('Long balls that arrive', (t) => pct(t.longOk, t.long), pct(both((t) => t.longOk), both((t) => t.long)));
add('Corners per match', (t) => per(t.corners), per(both((t) => t.corners)));
add('Corners, scaled to 55 min in play', (t) => to90(t.corners), to90(both((t) => t.corners)));
add('Fouls per match', (t) => per(t.fouls), per(both((t) => t.fouls)));
add('Fouls, scaled', (t) => to90(t.fouls), to90(both((t) => t.fouls)));
add('Throw-ins per match', (t) => per(t.throwIns), per(both((t) => t.throwIns)));
add('Throw-ins, scaled', (t) => to90(t.throwIns), to90(both((t) => t.throwIns)));
add('Free kicks per match', (t) => per(t.freeKicks), per(both((t) => t.freeKicks)));
add('Tackles won per match', (t) => per(t.tacklesWon), per(both((t) => t.tacklesWon)));
add('Interceptions per match', (t) => per(t.interceptions), per(both((t) => t.interceptions)));

const draws = scores.filter((s) => { const [a, b] = s.split('-'); return a === b; }).length;
const zero = goalsPerMatch.filter((g) => g === 0).length;
const over25 = goalsPerMatch.filter((g) => g > 2.5).length;
console.log(`${matches} full matches, ${players} a side, CPU vs CPU. Each match: ${gameMin.toFixed(1)} real minutes on the clock, ${playMin.toFixed(1)} with the ball in play (${Math.round((100 * playMin) / gameMin)}%).`);
console.log(`scores: ${scores.join(' ')}`);
console.log(`draws ${pct(draws, matches)}, 0-0 ${pct(zero, matches)}, over 2.5 goals ${pct(over25, matches)}, goals per match ${(goalsPerMatch.reduce((a, b) => a + b, 0) / matches).toFixed(2)}\n`);
console.log('measure'.padEnd(36) + 'TFC'.padStart(8) + 'Rovers'.padStart(8) + 'avg'.padStart(8));
for (const [a, b, c, d] of rows) console.log(a.padEnd(36) + b.padStart(8) + c.padStart(8) + d.padStart(8));
console.log('\nJSON ' + JSON.stringify({ matches, gameMin, playMin, scores, rows }));

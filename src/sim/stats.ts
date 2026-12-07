// Match statistics: everything the full-time screen shows.
// It only WATCHES the world (counters, events, who has the ball) after each step, so it never changes how a match plays.
import { HALF_L, PITCH } from './constants';
import type { Player, Side, World } from './world';

export interface TeamStats {
  goals: number;
  xg: number;
  shots: number;
  onTarget: number;
  blocked: number;
  bigChances: number;
  passes: number;
  passesDone: number;
  /** seconds on the ball */
  poss: number;
  corners: number;
  fouls: number;
  yellows: number;
  reds: number;
  tacklesWon: number;
  interceptions: number;
  saves: number;
  /** the longest unbroken passing move */
  longestMove: number;
  /** throw-ins taken, and how many of them kept the ball */
  throwIns: number;
  throwInsKept: number;
  freeKicks: number;
}

export type ShotResult = 'goal' | 'saved' | 'blocked' | 'off' | 'woodwork';

export interface ShotRec {
  side: Side;
  minute: number;
  who: string;
  num: number;
  x: number; y: number;
  xg: number;
  header: boolean;
  penalty: boolean;
  /** Rovers' attacking move it came from (counter, overload, cutback…) */
  move: string | null;
  result: ShotResult | null;
  /** seconds after the whistle-clock when it was hit (to match a goal to it) */
  t: number;
  hitPost?: boolean;
}

export interface GoalRec { side: Side; minute: number; scorer: string; num: number; assist: string | null; xg: number; penalty: boolean; move: string | null }

export interface PlayerLine {
  side: Side;
  num: number;
  name: string;
  role: string;
  keeper: boolean;
  goals: number; assists: number; shots: number; onTarget: number; keyPasses: number;
  passes: number; passesDone: number; tacklesWon: number; interceptions: number; blocks: number;
  saves: number; conceded: number;
  rating: number;
  /** came on / went off, and when (a substitution) */
  subOn?: string; subOff?: string;
}

export interface MatchStats {
  us: TeamStats;
  them: TeamStats;
  shots: ShotRec[];
  goals: GoalRec[];
  players: PlayerLine[];
  /** possession share (you) in each 15-minute block */
  possBlocks: { us: number; them: number }[];
  // ---- bookkeeping ----
  prev: Record<string, number>;
  prevRestart: unknown;
  pendingOppPass: number;
  oppPassFrom: Player | null;
  ourPassFrom: Player | null;
  ourPassT: number; oppPassT: number;
  openShot: ShotRec | null;
  openShotT: number;
  penaltyFor: Side | null;
  prevTouch: Side;
  seqPasses: number;
  byPlayer: Map<Player | 'gk-us' | 'gk-them', PlayerLine>;
}

const team = (): TeamStats => ({
  goals: 0, xg: 0, shots: 0, onTarget: 0, blocked: 0, bigChances: 0, passes: 0, passesDone: 0, poss: 0,
  corners: 0, fouls: 0, yellows: 0, reds: 0, tacklesWon: 0, interceptions: 0, saves: 0, longestMove: 0, throwIns: 0, throwInsKept: 0, freeKicks: 0,
});

export function newStats(): MatchStats {
  return {
    us: team(), them: team(), shots: [], goals: [], players: [], possBlocks: Array.from({ length: 6 }, () => ({ us: 0, them: 0 })),
    prev: {}, prevRestart: null, pendingOppPass: 0, oppPassFrom: null, ourPassFrom: null, ourPassT: 0, oppPassT: 0,
    openShot: null, openShotT: 0, penaltyFor: null, prevTouch: 'us', seqPasses: 0, byPlayer: new Map(),
  };
}

/** the match minute shown on the clock */
export function matchMinute(w: World) {
  return Math.min(w.half * 45, Math.floor((w.clock / w.halfLen) * 45) + 1);
}

/**
 * Expected goals for a shot from (x, y) at a goal on the line y = goalY.
 * A simple angle-and-distance model: the wider the goal mouth looks from the shot, the likelier a goal.
 * Roughly 0.6 from the six-yard box, 0.15–0.2 from the penalty spot, under 0.1 from the edge of the box, 0.03 from 25 m.
 * Headers are worth about 60% of a shot from the same spot; penalties are 0.76.
 */
export function shotXg(x: number, y: number, goalY: number, header: boolean, penalty: boolean) {
  if (penalty) return 0.76;
  const gw = PITCH.goalWidth / 2;
  const d = Math.abs(goalY - y);
  const a1 = Math.atan2(gw - x, d), a2 = Math.atan2(-gw - x, d);
  const angle = Math.max(0.02, Math.abs(a1 - a2));
  let xg = 1 / (1 + Math.exp(-(3.7 * angle - 3.9)));
  if (header) xg *= 0.6;
  return Math.max(0.01, Math.min(0.95, xg));
}

function line(s: MatchStats, key: Player | 'gk-us' | 'gk-them', side: Side, num: number, name: string, role: string, keeper = false) {
  let l = s.byPlayer.get(key);
  if (!l) {
    l = { side, num, name, role, keeper, goals: 0, assists: 0, shots: 0, onTarget: 0, keyPasses: 0, passes: 0, passesDone: 0,
      tacklesWon: 0, interceptions: 0, blocks: 0, saves: 0, conceded: 0, rating: 6 };
    s.byPlayer.set(key, l);
  }
  return l;
}
const pl = (s: MatchStats, p: Player, side: Side) => line(s, p, side, p.num, p.profile.name, p.profile.style);

function nearest(list: Player[], x: number, y: number) {
  let best = list[0], bd = Infinity;
  for (const p of list) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
  return best;
}

/** register every player so the ratings table has all 22 even if someone never touched it */
export function seedPlayers(w: World) {
  const s = w.stats;
  for (const p of w.team) pl(s, p, 'us');
  for (const p of w.opp) pl(s, p, 'them');
  if (w.homeKeeper) line(s, 'gk-us', 'us', 1, w.homeKeeper.profile.name, 'Goalkeeper', true);
  line(s, 'gk-them', 'them', 1, w.keeper.profile.name, 'Goalkeeper', true);
}

function closeShot(s: MatchStats, r: ShotResult) {
  const sh = s.openShot;
  if (!sh || sh.result) return;
  sh.result = r;
  s.openShot = null;
}

/** shots on target / blocked come from the shot list, so a late change (a deflection that still goes in) stays right */
export function tally(s: MatchStats) {
  for (const t of [s.us, s.them]) { t.onTarget = 0; t.blocked = 0; }
  for (const l of s.byPlayer.values()) l.onTarget = 0;
  for (const sh of s.shots) {
    const t = sh.side === 'us' ? s.us : s.them;
    if (sh.result === 'goal' || sh.result === 'saved') {
      t.onTarget++;
      for (const l of s.byPlayer.values()) if (l.side === sh.side && !l.keeper && l.name === sh.who) l.onTarget++;
    }
    if (sh.result === 'blocked') t.blocked++;
  }
}

/** called after every match step */
export function trackStats(w: World) {
  const s = w.stats;
  if (!s.byPlayer.size) seedPlayers(w);
  const d = (k: string, v: number) => { const p = s.prev[k] ?? 0; s.prev[k] = v; return v - p; };
  const minute = matchMinute(w);
  const b = w.ball;
  const ev = w.events;

  // a substitution: the new man gets his line, and both lines say when
  if (ev.includes('sub')) {
    for (const side of ['us', 'them'] as Side[]) {
      const st = w.subs[side];
      for (const r of st.log) {
        if (r.keeper) { const g = s.byPlayer.get(side === 'us' ? 'gk-us' : 'gk-them'); if (g && !g.name.includes(r.on.name)) { g.name = `${g.name} / ${r.on.name}`; } continue; }
        const on = (side === 'us' ? w.team : w.opp).find((p) => p.profile.name === r.on.name);
        if (on && !s.byPlayer.has(on)) pl(s, on, side).subOn = r.minute;
        const off = st.off.find((p) => p.profile.name === r.off.name);
        if (off) { const l = pl(s, off, side); if (!l.subOff) l.subOff = r.minute; }
      }
    }
  }

  // possession (also per 15-minute block)
  const dUs = d('possUs', w.possUs), dThem = d('possThem', w.possThem);
  s.us.poss += dUs; s.them.poss += dThem;
  const blk = s.possBlocks[Math.min(5, Math.floor((minute - 1) / 15))];
  blk.us += dUs; blk.them += dThem;
  if (s.ourPassT > 0) s.ourPassT -= 1 / 60;
  if (s.oppPassT > 0) s.oppPassT -= 1 / 60;

  // penalties: who's about to take one
  const dOurPen = d('penalties', w.penalties);
  if (dOurPen > 0) s.penaltyFor = 'us';
  else if (ev.includes('penalty')) s.penaltyFor = 'them';

  // ---- your passes ----
  const dPass = d('passes', w.passes);
  if (dPass > 0) {
    s.us.passes += dPass;
    const k = w.kicker;
    if (k && w.lastKick === 'pass') { pl(s, k, 'us').passes++; s.ourPassFrom = k; }
    else { line(s, 'gk-us', 'us', 1, w.homeKeeper?.profile.name ?? 'Keeper', 'Goalkeeper', true).passes++; s.ourPassFrom = null; }
    s.ourPassT = 8;
  }
  const dDone = d('passesDone', w.passesDone);
  if (dDone > 0) {
    s.us.passesDone += dDone;
    s.seqPasses += dDone;
    s.us.longestMove = Math.max(s.us.longestMove, s.seqPasses);
    if (s.ourPassFrom) pl(s, s.ourPassFrom, 'us').passesDone += dDone;
    else if (s.byPlayer.has('gk-us')) s.byPlayer.get('gk-us')!.passesDone += dDone;
  }

  // ---- Rovers' passes: attempted when they play it, completed when one of theirs collects it ----
  const dOppPass = d('oppPassAll', w.oppPassAll);
  if (dOppPass > 0) {
    s.them.passes += dOppPass;
    s.pendingOppPass = 1;
    const from = w.lastOppPasser;
    if (from) { pl(s, from, 'them').passes++; s.oppPassFrom = from; } else { line(s, 'gk-them', 'them', 1, w.keeper.profile.name, 'Goalkeeper', true).passes++; s.oppPassFrom = null; }
    s.oppPassT = 8;
  }
  if (s.pendingOppPass && w.oppCarrier && w.lastTouch === 'them') {
    s.pendingOppPass = 0;
    s.them.passesDone++;
    s.seqPasses++;
    s.them.longestMove = Math.max(s.them.longestMove, s.seqPasses);
    if (s.oppPassFrom) pl(s, s.oppPassFrom, 'them').passesDone++;
    else if (s.byPlayer.has('gk-them')) s.byPlayer.get('gk-them')!.passesDone++;
  }

  // ---- change of possession ----
  if (w.lastTouch !== s.prevTouch) {
    // you picked off their pass
    if (w.lastTouch === 'us' && s.pendingOppPass && w.resetT <= 0 && !w.homeKeeper?.holding) {
      s.us.interceptions++;
      pl(s, nearest(w.team, b.x, b.y), 'us').interceptions++;
    }
    s.pendingOppPass = 0;
    s.seqPasses = 0;
    s.prevTouch = w.lastTouch;
    if (w.lastTouch === 'us') s.oppPassFrom = null; else s.ourPassFrom = null;
  }
  if (w.restart && w.restart !== s.prevRestart) {
    if (w.restart.kind === 'corner') (w.restart.team === 'us' ? s.us : s.them).corners++;
    s.pendingOppPass = 0;
    s.prevRestart = w.restart;
  }
  if (!w.restart) s.prevRestart = null;

  // ---- throw-ins ----
  s.us.throwIns += Math.max(0, d('throwsUs', w.throwsTaken.us));
  s.them.throwIns += Math.max(0, d('throwsThem', w.throwsTaken.them));
  s.us.throwInsKept += Math.max(0, d('keptUs', w.throwsKept.us));
  s.them.throwInsKept += Math.max(0, d('keptThem', w.throwsKept.them));

  s.us.freeKicks += Math.max(0, d('fkUs', w.freeKicks.us));
  s.them.freeKicks += Math.max(0, d('fkThem', w.freeKicks.them));

  // ---- defending ----
  const dWon = d('wonBack', w.wonBack);
  if (dWon > 0) { s.us.tacklesWon += dWon; pl(s, w.player, 'us').tacklesWon += dWon; }
  const dTheirWon = d('tacklesWon', w.tacklesWon);
  if (dTheirWon > 0) { s.them.tacklesWon += dTheirWon; pl(s, nearest(w.opp, b.x, b.y), 'them').tacklesWon += dTheirWon; }
  const dTheirInt = d('interceptions', w.interceptions);
  if (dTheirInt > 0) { s.them.interceptions += dTheirInt; pl(s, nearest(w.opp, b.x, b.y), 'them').interceptions += dTheirInt; }
  s.them.fouls += Math.max(0, d('fouls', w.fouls));
  s.us.fouls += Math.max(0, d('ourFouls', w.ourFouls));

  // ---- shots ----
  const dShots = d('shots', w.shots);
  if (dShots > 0) {
    closeShot(s, 'off');
    const k = w.kicker ?? w.player;
    const header = ev.includes('header');
    const pen = s.penaltyFor === 'us';
    const xg = shotXg(k.x, k.y, HALF_L, header, pen);
    const rec: ShotRec = { side: 'us', minute, who: k.profile.name, num: k.num, x: k.x, y: k.y, xg, header, penalty: pen, move: null, result: null, t: w.t };
    s.shots.push(rec); s.openShot = rec; s.openShotT = 0;
    s.us.shots++; s.us.xg += xg; if (xg >= 0.35) s.us.bigChances++;
    const l = pl(s, k, 'us'); l.shots++;
    if (s.ourPassFrom && s.ourPassFrom !== k && s.ourPassT > 0) pl(s, s.ourPassFrom, 'us').keyPasses++;
    s.penaltyFor = null;
  }
  const dOppShots = d('oppShots', w.oppShots);
  if (dOppShots > 0) {
    closeShot(s, 'off');
    const k = w.lastOppShooter ?? nearest(w.opp, b.x, b.y);
    const header = ev.includes('header') || (b.z > 1 && Math.abs(b.vz) < 3 && !s.penaltyFor);
    const pen = s.penaltyFor === 'them';
    const xg = shotXg(k.x, k.y, -HALF_L, header, pen);
    const rec: ShotRec = { side: 'them', minute, who: k.profile.name, num: k.num, x: k.x, y: k.y, xg, header, penalty: pen, move: w.lastShotMove, result: null, t: w.t };
    s.shots.push(rec); s.openShot = rec; s.openShotT = 0;
    s.them.shots++; s.them.xg += xg; if (xg >= 0.35) s.them.bigChances++;
    pl(s, k, 'them').shots++;
    if (s.oppPassFrom && s.oppPassFrom !== k && s.oppPassT > 0) pl(s, s.oppPassFrom, 'them').keyPasses++;
    s.penaltyFor = null;
    // a block by one of yours is decided inside the shot itself
    if (d('oppBlocks', w.oppBlocks) > 0) { closeShot(s, 'blocked'); pl(s, nearest(w.team, b.x, b.y), 'us').blocks++; }
  } else d('oppBlocks', w.oppBlocks);

  // what happened to the shot in flight
  const sh = s.openShot;
  if (sh) s.openShotT += 1 / 60;
  const dGoals = d('goals', w.goals), dAgainst = d('against', w.against);
  const dSaves = d('saves', w.saves), dHomeSaves = d('homeSaves', w.homeSaves);
  const dBlocks = d('blocks', w.blocks);
  if (dSaves > 0) { s.them.saves += dSaves; line(s, 'gk-them', 'them', 1, w.keeper.profile.name, 'Goalkeeper', true).saves += dSaves; }
  if (dHomeSaves > 0) { s.us.saves += dHomeSaves; line(s, 'gk-us', 'us', 1, w.homeKeeper?.profile.name ?? 'Keeper', 'Goalkeeper', true).saves += dHomeSaves; }
  if (dBlocks > 0 && sh?.side === 'us') { closeShot(s, 'blocked'); pl(s, nearest(w.opp, b.x, b.y), 'them').blocks++; }
  if (sh && ev.includes('post')) sh.hitPost = true; // not the end yet: it may still go in or out

  for (const [n, side] of [[dGoals, 'us'], [dAgainst, 'them']] as const) {
    if (n <= 0) continue;
    const t = side === 'us' ? s.us : s.them;
    t.goals += n;
    // the last shot of the scoring side in the past few seconds (even if a touch on the way had closed it)
    let shot: ShotRec | null = null;
    for (let i = s.shots.length - 1; i >= 0; i--) {
      const q = s.shots[i];
      if (w.t - q.t > 6) break;
      if (q.side === side && q.result !== 'goal') { shot = q; break; }
    }
    let scorer = 'Own goal', num = 0;
    let assist: string | null = null;
    if (shot) {
      scorer = shot.who; num = shot.num;
      const pf = side === 'us' ? s.ourPassFrom : s.oppPassFrom;
      const pt = side === 'us' ? s.ourPassT : s.oppPassT;
      if (pf && pf.profile.name !== shot.who && pt > 0) { assist = pf.profile.name; pl(s, pf, side).assists++; }
      // (his line from the shot: he may have been taken off at the stoppage his goal made)
      const shooter = (side === 'us' ? w.team : w.opp).find((p) => p.profile.name === shot!.who);
      const shotLine = [...s.byPlayer.values()].find((l) => l.side === side && !l.keeper && l.name === shot!.who);
      if (shooter) pl(s, shooter, side).goals++;
      else if (shotLine) shotLine.goals++;
      if (s.openShot === shot) closeShot(s, 'goal'); else shot.result = 'goal';
    }
    const gk = line(s, side === 'us' ? 'gk-them' : 'gk-us', side === 'us' ? 'them' : 'us', 1, '', 'Goalkeeper', true);
    gk.conceded += n;
    s.goals.push({ side, minute, scorer, num, assist, xg: shot?.xg ?? 0, penalty: !!shot?.penalty, move: shot?.move ?? null });
  }
  if (s.openShot && dSaves + dHomeSaves > 0) closeShot(s, 'saved');
  // gone out, or someone else has it settled: it missed
  if (s.openShot && (ev.includes('out') || s.openShotT > 3 || (!b.struck && s.openShotT > 0.3 && !w.ball.inNet))) {
    closeShot(s, s.openShot.hitPost ? 'woodwork' : 'off');
  }

  if (w.phase === 'full' && !s.players.length) finishStats(w);
}

/** player ratings (6.0 is an ordinary game); works mid-match too */
export function ratings(w: World): PlayerLine[] {
  const s = w.stats;
  if (!s.byPlayer.size) seedPlayers(w);
  tally(s);
  const res = (side: Side) => Math.sign(side === 'us' ? s.us.goals - s.them.goals : s.them.goals - s.us.goals);
  const out: PlayerLine[] = [];
  for (const l of s.byPlayer.values()) {
    let r = 6.2 + res(l.side) * 0.3;
    r += l.goals * 0.9 + l.assists * 0.6 + l.onTarget * 0.12 + l.shots * 0.04 + l.keyPasses * 0.12;
    r += Math.min(0.6, l.passesDone * 0.012) - (l.passes - l.passesDone) * 0.05;
    r += l.tacklesWon * 0.2 + l.interceptions * 0.15 + l.blocks * 0.25;
    if (l.keeper) r += l.saves * 0.3 - l.conceded * 0.3 + (l.conceded === 0 ? 0.5 : 0);
    // above 8 it gets harder: a 10 needs something like a hat-trick
    if (r > 8) r = 8 + (r - 8) * 0.6;
    l.rating = Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
    out.push(l);
  }
  out.sort((a, b) => b.rating - a.rating);
  return out;
}

/** full time: close the last shot and fix the ratings */
export function finishStats(w: World) {
  const s = w.stats;
  if (s.openShot) closeShot(s, s.openShot.hitPost ? 'woodwork' : 'off');
  s.players = ratings(w);
}

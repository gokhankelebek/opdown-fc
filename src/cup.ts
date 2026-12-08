// The cup: eight teams (you and seven clubs), drawn at random into a knockout bracket.
// Quarter-final, semi-final, final: win three and it's yours. A draw goes to penalties.
// Between your matches: a red card or a second booking is a one-match ban, a bad injury keeps a
// man out of the next match, and tired legs only partly recover. The other ties are played out
// by strength (a stronger club usually, not always, wins). Kept in the browser between visits.
import { CLUBS, clubById, type Club } from './sim/clubs';

export const US = 'tfc';
export const ROUND_NAMES = ['Quarter-final', 'Semi-final', 'Final'];

export interface Tie { a: string; b: string; ga?: number; gb?: number; pens?: [number, number]; winner?: string }
export interface CupState {
  v: 1;
  /** [round][tie] */
  rounds: Tie[][];
  round: number;
  /** you're out, or it's finished */
  done: boolean;
  won: boolean;
  /** bookings carried (player name → yellow cards), who's missing the next match and why, and fitness */
  yellows: Record<string, number>;
  out: Record<string, string>;
  fit: Record<string, number>;
  /** what happened in your last match (for the cup screen) */
  news: string[];
}

const KEY = 'tfc.cup';

export function teamName(id: string) { return id === US ? 'Topdown FC' : clubById(id).name; }
export function teamRating(id: string) { return id === US ? 0.5 : clubById(id).rating; }

export function newCup(rand = Math.random): CupState {
  const ids = [US, ...CLUBS.map((c) => c.id)];
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const qf: Tie[] = [];
  for (let i = 0; i < 8; i += 2) qf.push({ a: ids[i], b: ids[i + 1] });
  return { v: 1, rounds: [qf], round: 0, done: false, won: false, yellows: {}, out: {}, fit: {}, news: [] };
}

export function loadCup(): CupState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CupState | null;
    return s && s.v === 1 && Array.isArray(s.rounds) ? s : null;
  } catch { return null; }
}
export function saveCup(s: CupState | null) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

/** your tie in the current round (null once you're out or it's over) */
export function ourTie(s: CupState): Tie | null {
  if (s.done) return null;
  return s.rounds[s.round]?.find((t) => t.a === US || t.b === US) ?? null;
}
export function ourOpponent(s: CupState): Club | null {
  const t = ourTie(s);
  return t ? clubById(t.a === US ? t.b : t.a) : null;
}

function poisson(l: number, rand: () => number) {
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= rand(); } while (p > L);
  return k - 1;
}

/** a tie you're not in: played out by strength */
export function simTie(t: Tie, rand = Math.random) {
  const d = teamRating(t.a) - teamRating(t.b);
  t.ga = poisson(1.35 * Math.exp(0.22 * d), rand);
  t.gb = poisson(1.35 * Math.exp(-0.22 * d), rand);
  if (t.ga === t.gb) {
    const pa = 0.5 + d * 0.04;
    let a = 0, b = 0;
    for (let i = 0; i < 5; i++) { if (rand() < 0.75) a++; if (rand() < 0.75) b++; }
    while (a === b) { if (rand() < pa) a++; else b++; }
    t.pens = [a, b];
    t.winner = a > b ? t.a : t.b;
  } else t.winner = t.ga > t.gb ? t.a : t.b;
}

/** a penalty shootout: five each, then sudden death. Each kick: his finishing against their keeper. */
export function shootout(ours: number[], theirs: number[], ourKeeper: number, theirKeeper: number, rand = Math.random): [number, number] {
  const chance = (fin: number, gk: number) => Math.max(0.55, Math.min(0.92, 0.76 + (fin - 12) * 0.012 - (gk - 12) * 0.012));
  let a = 0, b = 0;
  for (let i = 0; i < 5; i++) {
    if (rand() < chance(ours[i % ours.length], theirKeeper)) a++;
    if (rand() < chance(theirs[i % theirs.length], ourKeeper)) b++;
    // (it's over when one can't catch up)
    if (a > b + (5 - i - 1) || b > a + (5 - i)) break;
  }
  for (let i = 5; a === b && i < 40; i++) {
    const x = rand() < chance(ours[i % ours.length], theirKeeper), y = rand() < chance(theirs[i % theirs.length], ourKeeper);
    if (x) a++; if (y) b++;
  }
  if (a === b) a++; // (never happens in practice)
  return [a, b];
}

export interface MatchReport {
  gf: number; ga: number; pens?: [number, number];
  /** everyone who played: name → fitness at the end */
  played: Record<string, number>;
  yellows: string[]; reds: string[]; injured: string[];
}

/** your result: the tie, the rest of the round, bans and fitness for the next one */
export function recordOurs(s: CupState, r: MatchReport, rand = Math.random) {
  const t = ourTie(s);
  if (!t) return;
  const usA = t.a === US;
  t.ga = usA ? r.gf : r.ga; t.gb = usA ? r.ga : r.gf;
  if (r.pens) t.pens = usA ? r.pens : [r.pens[1], r.pens[0]];
  const ourWin = r.gf > r.ga || (r.gf === r.ga && !!r.pens && r.pens[0] > r.pens[1]);
  t.winner = ourWin ? US : usA ? t.b : t.a;
  for (const o of s.rounds[s.round]) if (o !== t && !o.winner) simTie(o, rand);

  // between matches: last match's bans are served, new ones start
  const news: string[] = [];
  s.out = {};
  for (const n of r.reds) { s.out[n] = 'suspended (red card)'; news.push(`${n} is suspended for the next match (red card)`); }
  for (const n of r.yellows) {
    if (s.out[n]) continue;
    s.yellows[n] = (s.yellows[n] ?? 0) + 1;
    if (s.yellows[n] >= 2) { s.yellows[n] = 0; s.out[n] = 'suspended (two bookings)'; news.push(`${n} is suspended for the next match (second booking of the cup)`); }
    else news.push(`${n} is booked: one more and he misses a match`);
  }
  for (const n of r.injured) { s.out[n] = 'injured'; news.push(`${n} is injured and misses the next match`); }
  // tired legs: a man who played gets back a third of what he used; the rest are fresh
  s.fit = {};
  for (const [n, f] of Object.entries(r.played)) {
    const back = Math.min(1, f + (1 - f) * 0.35 + 0.08);
    if (back < 0.97) s.fit[n] = Math.round(back * 100) / 100;
  }
  const tired = Object.entries(s.fit).filter(([, f]) => f < 0.85).map(([n, f]) => `${n} (${Math.round(f * 100)}%)`);
  if (tired.length) news.push(`Still tired: ${tired.join(', ')}`);
  s.news = news;

  if (!ourWin) {
    // you're out: the rest of the cup is played without you
    s.done = true; s.won = false;
    for (let r2 = s.round; r2 < ROUND_NAMES.length - 1; r2++) {
      const w2 = s.rounds[r2].map((x) => x.winner!);
      const nx: Tie[] = [];
      for (let i = 0; i < w2.length; i += 2) { const t2: Tie = { a: w2[i], b: w2[i + 1] }; simTie(t2, rand); nx.push(t2); }
      s.rounds.push(nx);
    }
    return;
  }
  if (s.round === ROUND_NAMES.length - 1) { s.done = true; s.won = true; return; }
  const w = s.rounds[s.round].map((x) => x.winner!);
  const next: Tie[] = [];
  for (let i = 0; i < w.length; i += 2) next.push({ a: w[i], b: w[i + 1] });
  s.rounds.push(next);
  s.round++;
}

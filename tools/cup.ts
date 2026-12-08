// The cup's rules (src/cup.ts), without a browser: the draw, results, the rest of each round,
// penalties, bans (a red card, a second booking), injuries, tired legs, going through and out.
//   npm run cup
import { newCup, ourTie, ourOpponent, recordOurs, simTie, shootout, US, type CupState } from '../src/cup';
import { CLUBS } from '../src/sim/clubs';
import { overall } from '../src/sim/profile';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// the clubs
check(CLUBS.length === 7 && new Set(CLUBS.map((c) => c.id)).size === 7, `seven clubs (${CLUBS.map((c) => c.name).join(', ')})`);
const avg = (c: (typeof CLUBS)[number]) => Object.values(c.xi).reduce((a, q) => a + overall(q, 'CM'), 0) / 10;
const byRating = [...CLUBS].sort((a, b) => a.rating - b.rating);
check(avg(byRating[byRating.length - 1]) > avg(byRating[0]) + 2, `the strongest club's players are clearly better than the weakest's (${avg(byRating[byRating.length - 1]).toFixed(1)} vs ${avg(byRating[0]).toFixed(1)})`);
const names = CLUBS.slice(1).flatMap((c) => [...Object.values(c.xi), c.keeper, ...c.bench].map((q) => q.name));
check(new Set(names).size > names.length * 0.95, `the new clubs have their own players (${new Set(names).size} different names of ${names.length})`);

// the draw
const s = newCup(rand);
const ids = s.rounds[0].flatMap((t) => [t.a, t.b]);
check(s.rounds[0].length === 4 && new Set(ids).size === 8 && ids.includes(US), 'eight teams, four quarter-finals, you in one of them');
check(!!ourTie(s) && !!ourOpponent(s), `your quarter-final: vs ${ourOpponent(s)?.name}`);

// a win with a booking and a red card and an injury
const report = (gf: number, ga: number, extra: Partial<Parameters<typeof recordOurs>[1]> = {}) =>
  ({ gf, ga, played: { 'A One': 0.55, 'B Two': 0.9, 'C Three': 0.7 }, yellows: [], reds: [], injured: [], ...extra });
recordOurs(s, report(2, 1, { yellows: ['A One'], reds: ['B Two'], injured: ['C Three'] }), rand);
check(s.round === 1 && s.rounds[0].every((t) => !!t.winner), 'a win takes you to the semi-final, and the other quarter-finals are played');
check(s.rounds[1].length === 2 && s.rounds[1].some((t) => t.a === US || t.b === US), 'the semi-finals are drawn from the winners');
check(s.out['B Two']?.startsWith('suspended') && s.out['C Three'] === 'injured' && !s.out['A One'], 'a red card is a ban, an injury keeps him out, one booking is only a warning');
check((s.fit['A One'] ?? 1) < 0.85 && (s.fit['A One'] ?? 1) > 0.55, `tired legs only partly recover (${s.fit['A One']})`);
// a second booking
recordOurs(s, report(1, 1, { pens: [5, 4], yellows: ['A One'] }), rand);
check(s.round === 2 && s.out['A One']?.includes('two bookings') && !s.out['B Two'], 'a second booking is a ban; last match\'s ban has been served');
check(s.rounds[1].find((t) => t.a === US || t.b === US)?.pens !== undefined, 'a draw is settled on penalties');
recordOurs(s, report(3, 0), rand);
check(s.done && s.won, 'win the final and the cup is yours');

// going out
const s2 = newCup(rand);
recordOurs(s2, report(0, 2), rand);
check(s2.done && !s2.won && !!s2.rounds[2]?.[0]?.winner, 'lose and you are out, and the rest of the cup is still played out');

// the other ties follow strength
let strongWins = 0;
const strong = byRating[byRating.length - 1].id, weak = byRating[0].id;
for (let i = 0; i < 400; i++) { const t = { a: strong, b: weak } as Parameters<typeof simTie>[0]; simTie(t, rand); if (t.winner === strong) strongWins++; }
check(strongWins > 240 && strongWins < 380, `the stronger club usually, not always, goes through (${Math.round(strongWins / 4)}%)`);

// penalties
let us = 0;
for (let i = 0; i < 400; i++) { const [a, b] = shootout([18, 17, 16, 15, 15], [8, 8, 9, 9, 10], 13, 9, rand); if (a > b) us++; check2(a !== b); }
function check2(ok: boolean) { if (!ok) bad++; }
check(us > 220, `better penalty takers win most shootouts (${Math.round(us / 4)}%)`);
void ({} as CupState);
process.exit(bad ? 1 : 0);

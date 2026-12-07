// Law 11 case by case (npm run offside). Each case sets up a moment and feeds the law the events of
// that step, the way the match does, then checks the referee's call.
import { HALF_L } from '../src/sim/constants';
import { createWorld, offsideLaw, type Player, type World } from '../src/sim/world';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };

/** their back line at y=lineY (two men there, the rest deeper in their own half), their keeper on his line */
function scene(lineY = 20) {
  const w = createWorld({ match: true });
  w.setPiece = null; w.restart = null; w.resetT = 0; w.throwIn = null; w.kickNoTouch = null; w.goalKick = null; w.offside = null;
  w.opp.forEach((o, i) => { o.x = -20 + i * 4; o.y = i < 2 ? lineY : lineY - 8 - i; });
  w.keeper.x = 0; w.keeper.y = HALF_L - 1;
  w.team.forEach((t, i) => { t.x = -20 + i * 4; t.y = -10; });
  const p = w.player; p.x = 0; p.y = 0;
  w.ball.x = 0; w.ball.y = 0.4; w.ball.z = 0; w.ball.struck = false; w.lastTouch = 'us';
  return w;
}
const mate = (w: World, n: number) => w.team.find((t) => t !== w.player && t.num === n)!;
/** one step of the law with these events (the ball moved from where it was to where it is) */
function law(w: World, events: string[], ball?: { x: number; y: number; struck?: boolean }) {
  w.prevBallX = w.ball.x; w.prevBallY = w.ball.y;
  if (ball) { w.ball.x = ball.x; w.ball.y = ball.y; if (ball.struck !== undefined) w.ball.struck = ball.struck; }
  w.events = events as World['events'];
  offsideLaw(w);
}
/** you pass: the passer is w.kicker, and the game hands you the receiver at once */
function pass(w: World, to: Player, kind = 'pass') {
  w.kicker = w.player; w.lastTouch = 'us';
  law(w, [kind], { x: w.ball.x, y: w.ball.y + 0.5, struck: true });
  w.player = to;
}
function receive(w: World, p: Player) {
  w.player = p; w.ball.x = p.x; w.ball.y = p.y; w.ball.struck = false;
  law(w, ['receive']);
}
const flagged = (w: World) => w.events.includes('offside');

// ---- position ----
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 25; pass(w, n9); receive(w, n9);
  check(flagged(w) && w.restart?.team === 'them' && !!w.restart?.indirect, 'beyond the second-last defender and the ball when it is played, then receives it: offside, indirect free kick to Rovers'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 20.05; pass(w, n9); receive(w, n9);
  check(!flagged(w), 'level with the second-last defender: onside'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 19; pass(w, n9); n9.y = 30; receive(w, n9);
  check(!flagged(w), 'onside when it was played, then runs beyond the line to collect it: onside (judged when the ball is played)'); }
{ const w = scene(-5); const n9 = mate(w, 9); n9.x = 3; n9.y = -1; w.player.y = -10; w.ball.y = -9.6; pass(w, n9); receive(w, n9);
  check(!flagged(w), 'in his own half when it is played (their line pushed past halfway): onside'); }
{ const w = scene(10); const n9 = mate(w, 9); n9.x = 3; n9.y = 15; w.player.y = 18; w.ball.y = 18.4; pass(w, n9); receive(w, n9);
  check(!flagged(w), 'beyond their line but behind the ball (a pull-back): onside'); }
{ const w = scene(); w.opp[1].y = 5; // only one outfield man at 20, their keeper deeper: the line is that one man
  const n9 = mate(w, 9); n9.x = 3; n9.y = 22; pass(w, n9); receive(w, n9);
  check(flagged(w), 'the keeper is one of the last two: past the last outfield man is offside'); }
{ const w = scene(); w.keeper.y = 10; w.opp[0].y = 40; w.opp[1].y = 18; // keeper rushed out: two outfield men are the last two
  const n9 = mate(w, 9); n9.x = 3; n9.y = 17; pass(w, n9); receive(w, n9);
  check(!flagged(w), 'keeper caught upfield (beyond him but not beyond the second-last of them), a defender on the line: the line is the second-last of THEM, wherever the keeper is'); }

// ---- involvement ----
{ const w = scene(); const n9 = mate(w, 9), n11 = mate(w, 11); n9.x = 3; n9.y = 25; n11.x = -6; n11.y = 15; pass(w, n11); receive(w, n11);
  check(!flagged(w), 'an offside man not involved: the onside man takes it, play on'); }
{ const w = scene(); const n9 = mate(w, 9), n11 = mate(w, 11); n9.x = 3; n9.y = 25; n11.x = -6; n11.y = 15; pass(w, n11); receive(w, n11);
  // then n11 squares it: n9 judged afresh (now behind the ball? no, still past the line but onside if level...)
  n9.y = 14; pass(w, n9); receive(w, n9);
  check(!flagged(w), 'a new pass judges everyone afresh: he came back onside, so it stands'); }

// ---- shots, saves, rebounds ----
{ const w = scene(); const n9 = mate(w, 9); n9.x = 2; n9.y = 30; w.player.y = 18; w.ball.y = 18.4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 19, struck: true });
  law(w, ['save'], { x: 0, y: HALF_L - 1.5, struck: false }); // their keeper parries it
  w.ball.x = n9.x; w.ball.y = n9.y; receive(w, n9);
  check(flagged(w), 'offside when the shot was struck, the keeper saves, he scores the rebound: offside (gaining an advantage)'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 2; n9.y = 30; w.player.y = 18; w.ball.y = 18.4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 19, struck: true });
  law(w, ['post'], { x: 3, y: HALF_L - 0.2 });
  receive(w, n9);
  check(flagged(w), 'off the post to a man who was offside at the shot: offside'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 2; n9.y = 30; w.player.y = 18; w.ball.y = 18.4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 19, struck: true });
  law(w, ['block'], { x: 0, y: 20 });
  receive(w, n9);
  check(flagged(w), 'a defender blocks the shot (a save, not a deliberate play) and it falls to him: offside'); }
{ const w = scene(); const n9 = mate(w, 9), n11 = mate(w, 11); n9.x = 2; n9.y = 30; n11.x = -2; n11.y = 15; w.player.y = 18; w.ball.y = 18.4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 19, struck: true });
  law(w, ['save'], { x: 0, y: HALF_L - 1.5, struck: false });
  receive(w, n11);
  check(!flagged(w), 'the rebound falls to a man who was onside at the shot: play on'); }

// ---- deliberate play by a defender resets it ----
{ const w = scene(); const n9 = mate(w, 9), c = w.opp[0]; n9.x = 3; n9.y = 25; pass(w, n9);
  c.x = 0; c.y = 10; w.oppCarrier = c; law(w, ['oppBall'], { x: 0, y: 10, struck: false }); // their man controls it
  w.oppCarrier = null; w.lastOppPasser = c; law(w, ['oppPass'], { x: 0, y: 11, struck: true }); // and passes it straight to n9
  receive(w, n9);
  check(!flagged(w), 'a defender controls it and gives it away to him: not offside (deliberate play by an opponent)'); }
{ const w = scene(); const n9 = mate(w, 9), c = w.opp[0]; n9.x = 3; n9.y = 25; pass(w, n9);
  c.x = 0; c.y = 12; w.ball.y = 11.5; law(w, ['intercept'], { x: 0, y: 12, struck: true }); // he goes for it and gets a bad touch
  receive(w, n9);
  check(!flagged(w), 'a defender plays at it and miscontrols it to him: not offside (still a deliberate play)'); }
{ const w = scene(); const n9 = mate(w, 9), c = w.opp[0]; n9.x = 3; n9.y = 25; pass(w, n9);
  c.x = n9.x + 0.6; c.y = n9.y; w.ball.x = c.x; w.ball.y = c.y - 0.3;
  law(w, ['intercept'], { x: c.x, y: c.y - 0.2, struck: true });
  check(flagged(w), 'he challenges the defender as the defender plays it: offside (interfering with an opponent)'); }

// ---- restarts ----
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 25;
  w.kickNoTouch = { team: 'us', kind: 'corner', fresh: true }; pass(w, n9); w.kickNoTouch = null; receive(w, n9);
  check(!flagged(w), 'straight from a corner: never offside'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 25; w.player.y = 5; w.ball.y = 5.4;
  w.kicker = w.player; law(w, ['throw'], { x: 0, y: 6, struck: true }); w.player = n9; receive(w, n9);
  check(!flagged(w), 'straight from a throw-in: never offside'); }
{ const w = scene(); const n9 = mate(w, 9); n9.x = 3; n9.y = 25;
  w.kickNoTouch = { team: 'us', kind: 'free', fresh: true }; pass(w, n9); w.kickNoTouch = null; receive(w, n9);
  check(flagged(w), 'from a free kick: offside applies'); }

// ---- keeper's line of sight ----
{ const w = scene(); const n9 = mate(w, 9); w.player.y = 25; w.ball.x = 0; w.ball.y = 25.4; n9.x = 0.2; n9.y = HALF_L - 4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 26, struck: true });
  check(!!w.offside?.screen, 'offside and standing right in front of the keeper as the shot is struck: marked as blocking his view (a goal would be ruled out)'); }
{ const w = scene(); const n9 = mate(w, 9); w.player.y = 25; w.ball.x = 0; w.ball.y = 25.4; n9.x = 12; n9.y = HALF_L - 4;
  w.kicker = w.player; law(w, ['shot'], { x: 0, y: 26, struck: true });
  check(!w.offside?.screen, 'offside but out wide, nowhere near the keeper\'s view: the goal would stand'); }

// ---- Rovers, the other way ----
{ const w = createWorld({ match: true }); w.setPiece = null; w.restart = null; w.resetT = 0; w.kickNoTouch = null; w.goalKick = null;
  w.team.forEach((t, i) => { t.x = -20 + i * 4; t.y = i < 2 ? -20 : -12 + i; });
  if (w.homeKeeper) { w.homeKeeper.x = 0; w.homeKeeper.y = -(HALF_L - 1); } // (world coordinates)
  w.opp.forEach((o, i) => { o.x = -20 + i * 4; o.y = 0; });
  const c = w.opp[5], st = w.opp[8];
  c.x = 0; c.y = 0; st.x = 3; st.y = -26;
  w.lastTouch = 'them'; w.ball.x = 0; w.ball.y = -0.4;
  w.lastOppPasser = c; law(w, ['oppPass'], { x: 0, y: -1, struck: true });
  w.oppCarrier = st; w.ball.x = st.x; w.ball.y = st.y; law(w, ['oppBall'], { x: st.x, y: st.y, struck: false });
  check(flagged(w) && w.restart?.team === 'us', 'Rovers: a pass to a man beyond your second-last man: offside, free kick to you'); }
{ // your keeper is the last man, so the second-last is your deepest outfield man (at -24)
  const w = createWorld({ match: true }); w.setPiece = null; w.restart = null; w.resetT = 0; w.kickNoTouch = null; w.goalKick = null;
  w.team.forEach((t, i) => { t.x = -20 + i * 4; t.y = i === 0 ? -24 : i === 1 ? -20 : -10; });
  if (w.homeKeeper) { w.homeKeeper.x = 0; w.homeKeeper.y = -(HALF_L - 1); }
  w.opp.forEach((o, i) => { o.x = -20 + i * 4; o.y = 0; });
  const c = w.opp[5], st = w.opp[8];
  c.x = 0; c.y = 0; st.x = 3; st.y = -22; // between your two deepest men: onside
  w.lastTouch = 'them'; w.ball.x = 0; w.ball.y = -0.4;
  w.lastOppPasser = c; law(w, ['oppPass'], { x: 0, y: -1, struck: true });
  w.oppCarrier = st; w.ball.x = st.x; w.ball.y = st.y; law(w, ['oppBall'], { x: st.x, y: st.y, struck: false });
  check(!flagged(w), 'Rovers: a man between your two deepest defenders (your keeper behind them): onside'); }

console.log(bad ? `\n${bad} offside checks failed` : '\nall offside checks passed');
if (bad) process.exit(1);

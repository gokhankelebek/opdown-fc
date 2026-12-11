import { newStats, trackStats, type MatchStats } from './stats';
import { BALL_R, DT, GRAVITY, HALF_L, HALF_W, NET_DEPTH, PITCH, tuning } from './constants';
import { ROVERS, type Club, type Kit } from './clubs';
import { HOME_KEEPER, neutralKeeper, neutralProfile, OPP_KEEPER, OPPONENTS, OPPONENTS_BENCH, OPPONENTS_XI, SQUAD_BENCH, SQUAD_XI, physicsFor, SQUAD, type Phys, type PlayerProfile, type Position, type TraitName } from './profile';

export interface InputState {
  /** stick, each axis -1..1; y positive = up the screen = towards the goal you attack */
  x: number;
  y: number;
  button: boolean;
  /** switch to / from your goalkeeper (match mode) */
  keeper?: boolean;
  /** switch to another player (the one best placed to win it back, when they have it) */
  swap?: boolean;
}

/** what your keeper gets when you control him */
export interface KeeperInput { x: number; y: number; button: boolean; prev: boolean }

export interface Player {
  /** shirt number */
  num: number;
  /** his place in the team's shape (the starter's shirt number for that position: 9 is the striker) */
  slot: number;
  /** match fitness, 1 → about 0.6 by the end for a tired man: slows him a little, and is why you make changes */
  fit: number;
  /** carrying a knock: seconds he's still limping (slower) */
  limpT?: number;
  /** a bad injury: on the ground, seconds until he's helped off */
  downT?: number;
  /** who he is: body, attributes, style, traits */
  profile: PlayerProfile;
  /** his physics values, rebuilt every step from profile + live tuning */
  ph: Phys;
  /** seconds of sprinting left before he tires */
  energy: number;
  /** how sharply he has been turning lately (radians, fades over ~0.3 s): drives heavy touches */
  turnHeat: number;
  /** which way he was facing last step */
  pfx?: number; pfy?: number;
  /** smoothed direction he's been running (which foot he can kick with depends on it) */
  runDx: number; runDy: number;
  /** formation spot relative to the ball (x across, y towards the goal) */
  ox: number; oy: number;
  x: number; y: number;
  vx: number; vy: number;
  /** unit facing direction */
  fx: number; fy: number;
  runPhase: number;
  kickAnim: number;
  /** counts down after each dribble touch (for the animation) */
  touchAnim: number;
  /** counts down after a volley / header (for the animation) */
  volleyAnim: number;
  headerAnim: number;
  /** standing behind the touchline with the ball over his head */
  throwHold: boolean;
  /** 1 → 0 through the throwing motion */
  throwAnim: number;
  /** what he's doing right now (for tests and debugging: 'press', 'shape', 'meet-pass'…) */
  why: string;
  // ---- defending (used by the opposition; harmless on your team) ----
  /** can't try another tackle yet */
  tackleCool: number;
  /** off balance: missed a tackle, got beaten, or was just tackled */
  stunT: number;
  /** a ball played in behind him while he faced it: the moment it takes to read it and turn (s) */
  reactT?: number;
  /** counts down during a sliding tackle (for the animation) */
  slideAnim: number;
  /** id of the last kick he already had his one go at intercepting / blocking */
  tried: number;
  /** how long he's been within tackling distance without diving in */
  jockeyT: number;
  /** how long he's been containing the man on the ball without going in */
  containT?: number;
  /** booked (a second yellow is a red) */
  yellow?: boolean;
  /** after a feint has had a go at him: he won't be sold again straight away */
  faintCool?: number;
  /** where he's heading (smoothed: better Positioning = quicker to react) */
  tgtX: number; tgtY: number;
}

export interface Ball {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** sideways acceleration (m/s²), relative to the ball's direction of travel: + bends right */
  spin: number;
  inFlightT: number;
  /** went in: the net now holds it */
  inNet: boolean;
  /** true from a pass/shot until someone controls it (the keeper only dives at struck balls) */
  struck: boolean;
  /** a lofted pass, struck with backspin: the direction it was played, so its first bounce checks up
   *  (if nobody's touched it since, it's still going that way) */
  checkUp?: { x: number; y: number } | null;
}

export interface SubRec { minute: string; off: { num: number; name: string }; on: { num: number; name: string }; keeper: boolean }
export interface SubState {
  /** when the manager last looked at his changes (a minute of the match) */
  seenTick?: number;
  bench: PlayerProfile[];
  used: number;
  /** stoppages at which changes were made (half time doesn't count): three at most */
  windows: number;
  /** the stoppage (w.t of the dead ball) of the last window, so changes at the same stoppage share one */
  windowAt: number;
  log: SubRec[];
  /** asked for, made at the next stoppage */
  pending: { off: Player | 'gk'; on: PlayerProfile }[];
  /** players who have come off (they can't come back on) */
  off: Player[];
  /** injured and helped off, waiting to be replaced (the side has a man fewer until then) */
  injured: Player[];
}
/** Law 3: five changes, in three goes (plus half time) */
export const MAX_SUBS = 5, MAX_WINDOWS = 3;

export interface Keeper {
  profile: PlayerProfile;
  ph: Phys;
  x: number; y: number;
  fx: number; fy: number;
  holding: boolean;
  holdT: number;
  lean: number;
  runPhase: number;
  /** reaction delay after a shot: the keeper hasn't "read" it yet */
  react: number;
  /** committed dive: -1 left, 1 right, 0 none */
  dive: number;
  diveT: number;
  diveX: number;
  /** on the floor after a dive */
  recoverT: number;
  /** can't touch the ball again right after a parry */
  parryCool: number;
  /** where he THINKS the shot will cross the line; updates slowly, so a late curl fools him */
  readX: number;
  hasRead: boolean;
  /** coming off his line to collect a loose / dropping ball */
  rushing: boolean;
  /** a penalty dive you chose: 1 high, -1 low (0 / absent: his own) */
  diveHigh?: number;
  /** a penalty: he's chosen to stand his ground, seconds left */
  penHold?: number;
}

export type GameEvent = 'sogoal' | 'soconceded' | 'injuredOff' | 'injury' | 'knock' | 'sub' | 'oppBall' | 'conceded' | 'oppPass' | 'oppShot' | 'hsave' | 'hclaim' | 'whistle' | 'tackle' | 'foul' | 'penalty' | 'beaten' | 'intercept' | 'block' | 'clear' | 'steal' | 'won' | 'heavy' | 'claim' | 'pass' | 'cross' | 'shot' | 'volley' | 'header' | 'goal' | 'save' | 'post' | 'out' | 'touch' | 'receive' | 'switch' | 'throw' | 'hclear' | 'advantage' | 'wall' | 'loose' | 'offside' | 'yellow' | 'red';

export type Side = 'us' | 'them';
/** your free kick: curled over the wall, driven, lofted to a man, or played short */
export type FkType = 'curl' | 'driven' | 'cross' | 'short';
export interface Shootout {
  /** each kick so far: scored or not */
  us: boolean[]; them: boolean[];
  /** whose kick is next (or being taken) */
  turn: Side;
  /** the kick's been struck and not yet decided */
  live: boolean;
  /** seconds since it was struck */
  t: number;
  /** the pause before the next kick */
  pause: number;
  /** this kick went in */
  scored: boolean;
  /** the takers in order */
  order: { us: Player[]; them: Player[] };
  /** the winner, once it's decided */
  winner: Side | null;
  /** a kick set up and not yet struck */
  armed: boolean;
  /** this kick was saved (not missed) */
  saved: boolean;
  /** the match's shot and save counts at full time (the shootout's don't go into the match stats) */
  keep: { shots: number; oppShots: number; saves: number; homeSaves: number; catches: number; claims: number };
}
export interface Restart {
  kind: 'kickoff' | 'throw' | 'goalkick' | 'corner' | 'free' | 'penalty';
  team: Side; x: number; y: number;
  /** a free kick: the player who was fouled */
  fouled?: Player;
  /** an indirect free kick (offside) */
  indirect?: boolean;
}

/** a dead-ball kick waiting to be taken: free kick, penalty, corner or kick-off */
export type SetKind = 'free' | 'penalty' | 'corner' | 'kickoff';
export interface SetPiece {
  kind: SetKind;
  team: Side;
  /** where the ball sits */
  x: number; y: number;
  taker: Player;
  t: number;
  /** when Rovers' taker plays it */
  decideT: number;
  /** where each player goes while it's set up */
  spots: Map<Player, { x: number; y: number }>;
  /** defender → the attacker he marks */
  marks: Map<Player, Player>;
  /** the defending wall (free kicks near goal) */
  wall: Player[];
  /** your aim */
  aimX: number; aimY: number;
}

/** a throw-in waiting to be taken: the taker stands behind the touchline with the ball over his head */
export interface ThrowIn {
  team: Side;
  taker: Player;
  /** the spot on the touchline where the ball went out */
  x: number; y: number;
  /** seconds since he got set */
  t: number;
  /** when Rovers' taker makes up his mind */
  decideT: number;
  /** close enough to goal for a long throw into the box */
  longZone: boolean;
  /** teammates moving to offer an option: player → spot index */
  runners: Map<Player, number>;
  /** defenders picking those runners up: marker → runner */
  markers: Map<Player, Player>;
  /** your throw: who it's going to right now (follows the stick) */
  aim: Player | null;
  /** you held it: a long throw */
  long: boolean;
}

export interface World {
  t: number;
  /** every outfield player on your team */
  team: Player[];
  /** the one you control right now (one of team) */
  player: Player;
  /** who the last pass was aimed at, until it arrives or is lost */
  passTarget: Player | null;
  passAimX: number; passAimY: number;
  lastKick: 'pass' | 'shot' | null;
  /** stick direction at the moment of the kick (aftertouch on passes is measured from this) */
  kickStickX: number; kickStickY: number;
  switchCool: number;
  /** who your switch button would put you on now (the marker over his head) */
  nextMan: Player | null;
  /** when the marked next man last changed */
  nextManT?: number;
  /** a high ball: where it'll come down (the marker on the grass) */
  dropAt: { x: number; y: number } | null;
  /** the kick the landing mark belongs to */
  dropKick?: number;
  /** your switch presses in a row: the order they go down, and where you've got to */
  switchCycle: { list: Player[]; i: number; t: number } | null;
  /** how long you've been steering the man you're on (seconds), for the switch to respect */
  steerT: number;
  /** what the sim used to keep outside the world (all in it now, so it saves and loads exactly):
   *  when the ball last hit the woodwork, the back lines this step, the zonal marks this step, the stoppage count */
  woodT?: number;
  lineCache?: Record<string, { t: number; L: number; spots: Map<Player, { x: number; y: number }> }>;
  zoneMarks?: { t: number; map: Map<Player, Player> };
  stopId?: { id: number; dead: boolean };
  /** a man clean through on a keeper (theirs on yours, yours on theirs): the keeper comes out */
  soloThem?: boolean; soloUs?: boolean;
  /** the man the game last took you off, and when (it won't hand him straight back on a whim) */
  leftMan?: { p: Player; t: number };
  /** who kicked it last, and for how long he can't touch it again */
  kicker: Player | null;
  kickerCool: number;
  /** a penalty has just been struck: the keeper has guessed a side and gone */
  penShotT: number;
  /** distance from the ball to you last step (to spot a high ball about to go past) */
  prevBallDist: number;
  /** a press shortly before a high ball arrives still counts (seconds left) */
  pressBuffer: number;
  /** the current pass is in the air to a player you already control: he runs to the drop by himself */
  loftedToYou: boolean;
  volleys: number;
  /** Rovers' first-time volleys (their Volley Specialists) */
  oppVolleys: number;
  /** who scored last and when (for the pictures); who was fouled last, when and where (he stays down there a moment) */
  celebrate: { side: Side; scorer: Player | null; t: number } | null;
  fouled: { p: Player; t: number; x: number; y: number } | null;
  /** the last offside call, for the picture: the line at the moment the ball was played (world y), who, by how much */
  offsideCall: { side: Side; lineY: number; p: Player; by: number; t: number } | null;
  passes: number;
  passesDone: number;
  keeper: Keeper;
  ball: Ball;
  goals: number;
  shots: number;
  saves: number;
  catches: number;
  claims: number;
  /** button state */
  prevButton: boolean;
  /** who has the ball now (for the transition rules), and when each side last lost it */
  possession: Side | null;
  lostAt: Record<Side, number>;
  /** the two or three nearest the ball when it was lost: they counter-press for a few seconds */
  cpGroup: Record<Side, Player[]>;
  /** how good Rovers are (Easy / Normal / Hard): see SKILL */
  difficulty: Difficulty;
  /** who you're playing (Rovers, or a cup opponent): name, scoreboard name, kit, bench */
  oppClub: string; oppName: string; oppShort: string; oppKit: Kit; oppBench: PlayerProfile[];
  /** two players: the second human's stick and button (he plays for Rovers), null when the computer does */
  p2: InputState | null;
  /** the Rovers man he's on: the one with the ball, the one the pass is for, or the nearest to it */
  p2Man: Player | null;
  p2Prev: boolean;
  /** pressed this step */
  p2Press: boolean;
  /** how long he's held the button with the ball at his feet (-1: not winding up) */
  p2Charge: number;
  charging: boolean;
  charge: number;
  /** what the hold will be if you let go now (for the power bar): a shot, or a long pass */
  chargeKind: 'shot' | 'pass';
  /** time the player may not touch the ball (just kicked it) */
  noTouchT: number;
  aftertouchT: number;
  /** seconds since your last dribbling touch: while it's close to your feet you can't run flat out */
  dribbleT: number;
  kickDx: number; kickDy: number;
  /** freeze after a goal / out, then reset */
  resetT: number;
  message: string;
  messageT: number;
  events: GameEvent[];
  /** for tests: seconds before the ball arrived when each dive started */
  diveLog: number[];
  // ---------- the opposition ----------
  /** their outfield players (empty when opponents are switched off) */
  opp: Player[];
  /** one of opp when they have the ball at their feet */
  oppCarrier: Player | null;
  /** how long their carrier keeps it before clearing */
  oppHoldT: number;
  /** after a reset or a free kick: defenders keep their distance and don't tackle */
  oppGrace: number;
  /** a penalty is waiting to be taken: defenders stay out of the box */
  penalty: boolean;
  /** your own challenge on their carrier: cooldown */
  challengeCool: number;
  /** counts every kick you make, so each defender gets one go at each ball */
  kickId: number;
  /** deterministic random numbers for duels */
  rng: number;
  tackles: number; tacklesWon: number; fouls: number; penalties: number; interceptions: number; blocks: number;
  beaten: number; wonBack: number; clearances: number;
  // ---------- match mode: 5 v 5, both teams attack ----------
  match: boolean;
  /** your goalkeeper (match mode only); he guards the goal at -y */
  homeKeeper: Keeper | null;
  /** goals against you, their shots, your keeper's saves */
  against: number; oppShots: number; homeSaves: number;
  /** game seconds played; each half is halfLen seconds (shown as 45 minutes) */
  clock: number; half: 1 | 2; halfLen: number;
  phase: 'play' | 'break' | 'full' | 'pens';
  breakT: number;
  /** penalties: your aim in their goal mouth (x across, z up, metres) */
  penAim: { x: number; z: number };
  /** where your penalties have gone (-1 left, 0 middle, 1 right): their keeper learns your habits */
  penHist: number[];
  /** your keeper against their penalty: the dive you're holding (side in world x, -1/0/1; high or low) */
  penDive: { side: number; high: boolean } | null;
  /** their penalty taker's habit (world x side), for the hint */
  penHabit: { name: string; side: number } | null;
  /** your free kick: what you'll hit, and the flight it would take (the dotted line) */
  fkType: FkType;
  fkLine: { x: number; y: number; z: number }[] | null;
  /** a penalty shootout (a cup draw) */
  shootout: Shootout | null;
  /** a cup tie: level at full time, it goes to penalties */
  pensIfLevel?: boolean;
  /** added time this half, in match minutes (-1 until the 45th/90th minute, when the board goes up) */
  addedMin: number;
  /** stoppages so far this half (goals, penalties, cards, fouls...), in match minutes: what the added time makes up for */
  stoppageMin: number;
  /** a penalty awarded and not yet completed: the half is extended for it (Law 7.4) */
  penLive: 0 | 1 | 2;
  /** who touched the ball last (throw-ins, corners, goal kicks) */
  lastTouch: Side;
  /** what happens when the freeze after a goal / out ends */
  restart: Restart | null;
  /** who their pass in flight is meant for */
  oppPassTarget: Player | null;
  /** how long their carrier has had it */
  oppHeldT: number;
  /** the ball has sat still in a scrum this long (nobody can get to it): give it to the nearest man */
  stallT: number;
  // ---------- modern stuff: pressing triggers, possession ----------
  /** Rovers' collective press is on (a trigger fired: back pass, heavy touch, back to goal, counter-press) */
  oppPressT: number;
  /** your team's collective press is on */
  ourPressT: number;
  /** what set off the last press (for the HUD) */
  pressWhy: string;
  /** your free man who's pressing their carrier this step */
  ourPresser: Player | null;
  /** seconds each team has had the ball */
  possUs: number; possThem: number;
  /** passes in the current spell of possession, and the finished spells (for passes-per-sequence) */
  seqPasses: number; seqSide: Side; seqLog: { side: Side; passes: number }[];
  /** where each side's men in the pocket were heading (so they don't hop about) */
  pocketPrev: Record<Side, Map<Player, { x: number; y: number }>>;
  /** up-back-through: who the ball has just been set back to (the third man), and when */
  thirdMan: { side: Side; by: Player; t: number } | null;
  /** their men filling your box while the ball's wide in your final third */
  oppBoxJobs: Map<Player, { x: number; y: number; why: string }>;
  /** their man on the ball is baiting your press (waiting on it) */
  oppBait: boolean;
  /** completed passes through the other side's lines (and through both) */
  lineBreaks: Record<Side, number>; lineBreaks2: Record<Side, number>;
  /** a pass on its way: who played it, from how deep, and the other side's lines then */
  lbPending: { side: Side; from: number; L: { mid: number; back: number } } | null;
  /** their keeper's distributions: short / long, and how many were lost within 4 s */
  gkShort: number; gkLong: number; gkLost: number; gkWatchT: number; gkWatchSide: Side | null;
  prevTouchSide: Side;
  prevTheirHold: boolean;
  // ---------- Rovers' tactical system ----------
  /** which system Rovers play (T cycles it); kept across new matches */
  oppSystem: SystemId;
  /** man-to-man jumps this step: Rovers player → the man of yours he's tight on */
  manMarks: Map<Player, Player>;
  manMarksT: number;
  /** their next delivery from a set piece goes in the air to the big men (corners, long throws) */
  oppDelivery: boolean;
  /** for the tests: their long passes, all their passes, high turnovers they force, their back line's height */
  oppLong: number; oppPassAll: number; oppGkLong: number; oppGkShort: number; highTurnovers: number; lineSum: number; lineN: number; setPieceShots: number;
  /** seconds left in which a shot counts as coming from their set piece */
  setPieceT: number;
  // ---------- Rovers' attacking moves ----------
  /** the move they're running right now (counter, blind-side run, rotation, overload, switch, isolation, cross) */
  oppMove: AttackMove | null;
  /** the counter-attack question has been asked for this spell of possession */
  oppCounterChecked: boolean;
  /** whoever gets the cutback hits it first time */
  oneTouchFor: Player | null;
  /** shown on the Rovers bar for a moment */
  moveLabel: string; moveLabelT: number;
  /** for the tests: moves started, shots and goals that came from each */
  moveCounts: Record<string, number>; moveShots: Record<string, number>; moveGoals: Record<string, number>;
  lastShotMove: string | null;
  /** a set piece / kick-off: their man plays it short straight away */
  oppQuickPass: boolean;
  /** you switched to your keeper (Q / Y / GK button); he's also yours whenever he has the ball */
  gkControl: boolean;
  /** this step: are you controlling the keeper? */
  gkActive: boolean;
  gkInput: KeeperInput | null;
  prevKeeperBtn: boolean; prevGkButton: boolean; prevSwapBtn: boolean;
  /** winding up a throw (tap) or a kick (hold) */
  gkCharging: boolean; gkCharge: number;
  /** where each of your outfield players is told to stand this step (marking, cover, the holding man) */
  roles: Map<Player, { x: number; y: number }>;
  rolesT: number;
  /** your holding man: stays back while you attack */
  anchor: Player | null;
  /** why each of yours has the role he has (debugging) */
  roleWhy: Map<Player, string>;
  // ---------- match statistics (the full-time screen) ----------
  stats: MatchStats;
  /** who hit their last shot / played their last pass */
  lastOppShooter: Player | null; lastOppPasser: Player | null;
  /** their shots your players blocked; your fouls on them */
  oppBlocks: number; ourFouls: number;
  // ---------- throw-ins ----------
  throwIn: ThrowIn | null;
  /** a throw has been taken and nobody has touched it since: no goal straight from it, and the
   * thrower's own keeper can't pick it up */
  throwNoTouch: Side | null;
  /** the thrower: he can't play it again until someone else has touched it */
  throwBan: Player | null;
  throwsTaken: { us: number; them: number };
  /** the throwing team had the next touch */
  throwsKept: { us: number; them: number };
  /** a keeper has just released it: he can't handle it again until another player has touched it */
  keeperReleased: Side | null;
  // ---------- free kicks, penalties, corners, kick-offs, goal kicks ----------
  setPiece: SetPiece | null;
  /** a set piece has just been kicked and nobody else has touched it (the kicker can't play it again) */
  kickNoTouch: { team: Side; kind: SetKind; fresh: boolean } | null;
  /** the wall after the kick: it can block the ball for a moment */
  wall: Player[]; wallT: number; wallAt?: { x: number; y: number }[];
  /** which of the wall jumped */
  wallJump?: boolean[];
  /** a goal kick being taken: the ball's on the ground, opponents out of the area */
  goalKick: Side | null;
  /** Law 11: who was in an offside position when the last pass was played (judged if they then play the ball) */
  offside: OffsideState | null;
  /** the ball where it was at the start of this step (offside is judged where the ball was played from) */
  prevBallX: number; prevBallY: number;
  offsides: { us: number; them: number };
  /** sent off this match (back for the next one) */
  sentOff: Player[];
  /** your shape */
  usFormation: FormationId;
  /** your matchday squad: who starts where, and the bench */
  lineup: Lineup | null;
  /** substitutions: each side's bench, the changes made, and the ones waiting for the ball to go dead */
  subs: Record<Side, SubState>;
  /** both starting line-ups, to put back for a new match */
  starters: { us: Player[]; them: Player[]; gkUs: PlayerProfile | null; gkThem: PlayerProfile };
  /** your team picks its own changes too (CPU vs CPU) */
  autoSubsUs: boolean;
  sentOffSide: Map<Player, Side>;
  /** a run in behind their line by one of yours (timed from onside), and the wait before the next */
  runBehind: { p: Player; t: number; x: number } | null;
  /** your last pass was a through ball: into the space behind their line for the runner to run onto */
  throughBall: boolean;
  /** through balls played this match (yours, Rovers') */
  throughBalls: number;
  oppThroughBalls: number;
  /** the last through ball (for the tests: did it reach him?) */
  lastThrough: { side: Side; p: Player; t: number } | null;
  runCool: number;
  /** Rovers' free-kick shot dipping over the wall */
  fkDip: number; fkDipT: number;
  freeKicks: { us: number; them: number };
  /** pass and move: who just passed (and when), for the run that offers the return */
  giveGo: { us: { p: Player | null; t: number }; them: { p: Player | null; t: number } };
  /** Rovers' current support runs (player → spot) */
  oppSupport: Map<Player, { x: number; y: number; why: string }>;
  /** support spots, re-thought a few times a second so runs look purposeful, not jittery */
  supportCache: { us: { t: number; key: Player | null; spots: Map<Player, { x: number; y: number; why: string }> }; them: { t: number; key: Player | null; spots: Map<Player, { x: number; y: number; why: string }> } };
}

const len = (x: number, y: number) => Math.hypot(x, y);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Tests can ask for the old all-average squad: createWorld({ neutral: true }) or TDFC_NEUTRAL=1. */
const envNeutral = () => !!(globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env?.TDFC_NEUTRAL;

const envOpponents = () => !!(globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env?.TDFC_OPPONENTS;
const inBrowser = () => typeof (globalThis as unknown as { window?: unknown }).window !== 'undefined';
const envSystem = (): SystemId => {
  const v = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env?.TDFC_SYSTEM as SystemId | undefined;
  return v && v in SYSTEMS ? v : 'positional';
};
const envMatch = () => !!(globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env?.TDFC_MATCH;

function newKeeper(profile: PlayerProfile, side: 1 | -1): Keeper {
  return {
    profile, ph: physicsFor(profile), x: 0, y: side * (HALF_L - 0.8), fx: 0, fy: -side, holding: false, holdT: 0, lean: 0, runPhase: 0,
    react: 0, dive: 0, diveT: 0, diveX: 0, recoverT: 0, parryCool: 0, readX: 0, hasRead: false, rushing: false,
  };
}

/**
 * opponents: the three Rovers defenders. On in the browser; off in the Node test tools
 * (so all the older tests measure exactly what they did) unless TDFC_OPPONENTS=1.
 */
export function createWorld(opts: { neutral?: boolean; opponents?: boolean; match?: boolean } = {}): World {
  const neutral = opts.neutral ?? envNeutral();
  const match = opts.match ?? (envMatch() || inBrowser());
  const withOpp = match || (opts.opponents ?? (envOpponents() || inBrowser()));
  const w: World = {
    t: 0,
    team: [],
    player: null as unknown as Player,
    passTarget: null, passAimX: 0, passAimY: 0, lastKick: null,
    kickStickX: 0, kickStickY: 0, switchCool: 0, nextMan: null, dropAt: null, switchCycle: null, steerT: 0, pressBuffer: 0, loftedToYou: false, volleys: 0, oppVolleys: 0, celebrate: null, fouled: null, offsideCall: null, prevBallX: 0, prevBallY: 0,
    kicker: null, kickerCool: 0, penShotT: 0, prevBallDist: 99,
    passes: 0, passesDone: 0,
    keeper: { profile: null as unknown as PlayerProfile, ph: null as unknown as Phys, x: 0, y: HALF_L - 0.8, fx: 0, fy: -1, holding: false, holdT: 0, lean: 0, runPhase: 0, react: 0, dive: 0, diveT: 0, diveX: 0, recoverT: 0, parryCool: 0, readX: 0, hasRead: false, rushing: false },
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, inFlightT: 0, inNet: false, struck: false },
    goals: 0, shots: 0, saves: 0, catches: 0, claims: 0,
    prevButton: false, charging: false, charge: 0, chargeKind: 'shot',
    p2: null, p2Man: null, p2Prev: false, p2Press: false, p2Charge: -1, difficulty: 'normal', oppClub: ROVERS.id, oppName: ROVERS.name, oppShort: ROVERS.short, oppKit: ROVERS.kit, oppBench: ROVERS.bench, possession: null, lostAt: { us: -99, them: -99 }, cpGroup: { us: [], them: [] },
    noTouchT: 0, aftertouchT: 0, dribbleT: 0, kickDx: 0, kickDy: 1,
    resetT: 0, message: '', messageT: 0,
    events: [],
    diveLog: [],
    opp: [], penalty: false, oppCarrier: null, oppHoldT: 0, oppGrace: 0, challengeCool: 0, kickId: 0, rng: 0x9e3779b9,
    tackles: 0, tacklesWon: 0, fouls: 0, penalties: 0, interceptions: 0, blocks: 0, beaten: 0, wonBack: 0, clearances: 0,
    match, homeKeeper: null, against: 0, oppShots: 0, homeSaves: 0, clock: 0, half: 1, halfLen: 150, phase: 'play', breakT: 0, penAim: { x: 0, z: 0.9 }, penHist: [], penDive: null, penHabit: null, fkType: 'curl', fkLine: null, shootout: null, addedMin: -1, stoppageMin: 0, penLive: 0,
    lastTouch: 'us', restart: null, oppPassTarget: null, oppHeldT: 0, oppQuickPass: false, stallT: 0,
    oppPressT: 0, ourPressT: 0, pressWhy: '', ourPresser: null, possUs: 0, possThem: 0, seqPasses: 0, seqSide: 'us', seqLog: [], pocketPrev: { us: new Map(), them: new Map() }, thirdMan: null, oppBait: false, oppBoxJobs: new Map(), lineBreaks: { us: 0, them: 0 }, lineBreaks2: { us: 0, them: 0 }, lbPending: null,
    gkShort: 0, gkLong: 0, gkLost: 0, gkWatchT: 0, gkWatchSide: null, prevTouchSide: 'us', prevTheirHold: false,
    oppSystem: envSystem(), manMarks: new Map(), manMarksT: -1, oppDelivery: false,
    oppLong: 0, oppPassAll: 0, oppGkLong: 0, oppGkShort: 0,
    oppMove: null, oppCounterChecked: false, oneTouchFor: null, moveLabel: '', moveLabelT: 0, moveCounts: {}, moveShots: {}, moveGoals: {}, lastShotMove: null, highTurnovers: 0, lineSum: 0, lineN: 0, setPieceShots: 0, setPieceT: 0,
    gkControl: false, gkActive: false, gkInput: null, prevKeeperBtn: false, prevGkButton: false, prevSwapBtn: false, gkCharging: false, gkCharge: 0,
    roles: new Map(), rolesT: -1, anchor: null, roleWhy: new Map(),
    stats: newStats(), lastOppShooter: null, lastOppPasser: null, oppBlocks: 0, ourFouls: 0,
    throwIn: null, throwNoTouch: null, throwBan: null, throwsTaken: { us: 0, them: 0 }, throwsKept: { us: 0, them: 0 }, keeperReleased: null,
    setPiece: null, kickNoTouch: null, wall: [], wallT: 0, goalKick: null, offside: null, offsides: { us: 0, them: 0 }, sentOff: [], sentOffSide: new Map(), runBehind: null, throughBall: false, throughBalls: 0, oppThroughBalls: 0, lastThrough: null, runCool: 0, fkDip: 0, fkDipT: 0, freeKicks: { us: 0, them: 0 },
    giveGo: { us: { p: null, t: -99 }, them: { p: null, t: -99 } }, oppSupport: new Map(),
    supportCache: { us: { t: -99, key: null, spots: new Map() }, them: { t: -99, key: null, spots: new Map() } },
    subs: { us: newSubs(match && !neutral ? SQUAD_BENCH : []), them: newSubs(match && !neutral ? OPPONENTS_BENCH : []) },
    starters: { us: [], them: [], gkUs: null, gkThem: OPP_KEEPER }, autoSubsUs: false, usFormation: '4-3-3', lineup: null,
  };
  // you (central midfielder) + left wing, right wing, striker
  const mk = (num: number, ox: number, oy: number, squad: Record<number, PlayerProfile> = SQUAD): Player => {
    const profile = neutral ? neutralProfile(`#${num}`) : squad[num] ?? neutralProfile(`#${num}`);
    const ph = physicsFor(profile);
    return {
      num, slot: num, fit: 1, profile, ph, energy: ph.staminaSec, turnHeat: 0, runDx: 0, runDy: 1, ox, oy, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 1, runPhase: num,
      kickAnim: 0, touchAnim: 0, volleyAnim: 0, headerAnim: 0, throwHold: false, throwAnim: 0, why: '',
      tackleCool: 0, stunT: 0, slideAnim: 0, tried: -1, jockeyT: 0, tgtX: 0, tgtY: 0,
    };
  };
  w.keeper.profile = neutral ? neutralKeeper() : OPP_KEEPER;
  w.keeper.ph = physicsFor(w.keeper.profile);
  w.team = [mk(8, 0, -2), mk(7, -17, 9), mk(11, 17, 9), mk(9, 6, 17)];
  if (withOpp) w.opp = [mk(4, 0, 0, OPPONENTS), mk(5, 0, 0, OPPONENTS), mk(6, 0, 0, OPPONENTS)];
  if (match) {
    // 11 v 11: the rest of each XI
    for (const n of [2, 3, 4, 5, 6, 10]) w.team.push(mk(n, 0, 0, SQUAD_XI));
    w.opp.push(mk(9, 0, 0, OPPONENTS));
    for (const n of [2, 3, 8, 7, 10, 11]) w.opp.push(mk(n, 0, 0, OPPONENTS_XI));
    w.homeKeeper = newKeeper(neutral ? neutralKeeper('Home keeper') : HOME_KEEPER, -1);
  }
  w.player = w.team[0];
  w.starters = { us: [...w.team], them: [...w.opp], gkUs: w.homeKeeper?.profile ?? null, gkThem: w.keeper.profile };
  if (match && !neutral) w.lineup = defaultLineup();
  resetPositions(w);
  return w;
}

// ---------------------------------------------------------------------------------------------
// The matchday squad: you pick the shape, who starts where, and the seven on the bench (the rest
// of the 24 sit in the stands). Done before kick-off; the shape can change at any time after.
// ---------------------------------------------------------------------------------------------
export interface Lineup { formation: FormationId; xi: Record<number, PlayerProfile>; gk: PlayerProfile; bench: PlayerProfile[] }
/** the order the places are kept in your team list (8 first: the man you start on the ball with) */
const SLOT_ORDER = [8, 7, 11, 9, 2, 3, 4, 5, 6, 10];
export const BENCH_SIZE = 7;

export function defaultLineup(): Lineup {
  const xi: Record<number, PlayerProfile> = {};
  for (const n of SLOT_ORDER) xi[n] = SQUAD[n] ?? SQUAD_XI[n];
  return { formation: '4-3-3', xi, gk: HOME_KEEPER, bench: [...SQUAD_BENCH] };
}

/** players who can't be picked for this match (the cup: suspended or injured): name → why */
export const unavailable = new Map<string, string>();

/** fitness carried into a match (the cup: tired legs from the last round), by name */
export function applyFitness(w: World, fit: Record<string, number>) {
  for (const p of w.team) { const f = fit[p.profile.name]; if (f !== undefined) p.fit = f; }
}

/** what's wrong with a line-up, or null if it's fine to kick off with */
export function lineupProblem(lu: Lineup, ignoreUnavailable = false): string | null {
  const all = [lu.gk, ...SLOT_ORDER.map((n) => lu.xi[n]), ...lu.bench];
  const missing = ignoreUnavailable ? undefined : all.find((q) => q && unavailable.has(q.name));
  if (missing) return `${missing.name} is ${unavailable.get(missing.name)}`;
  if (SLOT_ORDER.some((n) => !lu.xi[n])) return 'pick eleven';
  if (!(lu.gk.pos ?? []).includes('GK')) return 'a keeper in goal';
  if (SLOT_ORDER.some((n) => (lu.xi[n].pos ?? []).includes('GK'))) return 'no keepers outfield';
  if (new Set(all).size !== all.length) return 'someone is picked twice';
  if (lu.bench.length > BENCH_SIZE) return `${BENCH_SIZE} on the bench at most`;
  return null;
}

function makePlayer(profile: PlayerProfile, slot: number): Player {
  const ph = physicsFor(profile);
  return {
    num: profile.shirt ?? slot, slot, fit: 1, profile, ph, energy: ph.staminaSec, turnHeat: 0, runDx: 0, runDy: 1, ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 1, runPhase: slot,
    kickAnim: 0, touchAnim: 0, volleyAnim: 0, headerAnim: 0, throwHold: false, throwAnim: 0, why: '',
    tackleCool: 0, stunT: 0, slideAnim: 0, tried: -1, jockeyT: 0, tgtX: 0, tgtY: 0,
  };
}

/** put your line-up out for a new match (it becomes the one 'restart' goes back to) */
export function applyLineup(w: World, lu: Lineup) {
  if (!w.match || lineupProblem(lu)) return false;
  w.lineup = { formation: lu.formation, xi: { ...lu.xi }, gk: lu.gk, bench: [...lu.bench] };
  w.usFormation = lu.formation;
  w.team = SLOT_ORDER.map((n) => makePlayer(lu.xi[n], n));
  if (w.homeKeeper) { w.homeKeeper.profile = lu.gk; w.homeKeeper.ph = physicsFor(lu.gk); }
  w.player = w.team[0];
  w.subs.us = newSubs(lu.bench);
  w.starters.us = [...w.team]; w.starters.gkUs = lu.gk;
  w.manMarks.clear();
  resetPositions(w);
  return true;
}

/** who you're playing: their XI, keeper, bench, system, name and kit (a match mode world) */
export function applyOpponent(w: World, club: Club) {
  if (!w.match) return;
  w.oppClub = club.id; w.oppName = club.name; w.oppShort = club.short; w.oppKit = club.kit; w.oppBench = club.bench;
  w.oppSystem = club.system; w.manMarks.clear(); w.manMarksT = -1;
  w.opp = [4, 5, 6, 9, 2, 3, 8, 7, 10, 11].map((n) => { const p = makePlayer(club.xi[n], n); p.num = n; return p; });
  w.keeper.profile = club.keeper; w.keeper.ph = physicsFor(club.keeper);
  w.subs.them = newSubs(club.bench);
  w.starters.them = [...w.opp]; w.starters.gkThem = club.keeper;
  resetPositions(w);
}

/** change your shape (any time): the men stay in their places, the places move */
export function setFormation(w: World, f: FormationId) {
  if (w.usFormation === f) return;
  w.usFormation = f;
  w.manMarks.clear();
  say(w, `TFC: ${f}`, 1.4);
}

/** two of your men swap places in the shape (any time) */
export function swapPlaces(w: World, a: Player, b: Player) {
  if (a === b || !w.team.includes(a) || !w.team.includes(b)) return;
  const s = a.slot; a.slot = b.slot; b.slot = s;
  w.manMarks.clear();
}

function newSubs(bench: PlayerProfile[]): SubState {
  return { bench: [...bench], used: 0, windows: 0, windowAt: -99, log: [], pending: [], off: [], injured: [] };
}

/** remember how sharply he's turning and which way he's been running (all of it kept on the player:
 *  the match state is everything in the world, so it can be saved and put back exactly online) */
function trackTurning(p: Player) {
  const px = p.pfx ?? p.fx, py = p.pfy ?? p.fy;
  const c = clamp(px * p.fx + py * p.fy, -1, 1);
  p.turnHeat = p.turnHeat * Math.exp(-DT / 0.3) + Math.acos(c);
  p.pfx = p.fx; p.pfy = p.fy;
  const sp = len(p.vx, p.vy);
  if (sp > 1.5) {
    const k = Math.min(1, DT / 0.45);
    p.runDx += (p.vx / sp - p.runDx) * k; p.runDy += (p.vy / sp - p.runDy) * k;
    const l = len(p.runDx, p.runDy) || 1; p.runDx /= l; p.runDy /= l;
  }
}

/** top speed right now: tired players lose 12% */
function topSpeed(p: Player) {
  return p.ph.runSpeed * (p.energy > 0 ? 1 : 0.88);
}

/**
 * What the match has taken out of him. His legs: pace and acceleration down up to 8%, sprint stamina
 * up to 40%. And his head and technique (tired legs make tired decisions): passes, crosses, shots
 * and headers up to a third less accurate, a heavier first touch, slower to turn and a softer strike.
 */
function tire(p: Player) {
  if (p.limpT && p.limpT > 0) { p.ph.runSpeed *= 0.86; p.ph.accel *= 0.86; }
  if (p.fit >= 0.999) return;
  const f = clamp((p.fit - 0.4) / 0.6, 0, 1);
  const k = tiredness(p);
  p.ph.runSpeed *= 0.92 + 0.08 * f;
  p.ph.accel *= 0.92 + 0.08 * f;
  p.ph.staminaSec *= 0.6 + 0.4 * f;
  p.ph.passError *= 1 + 0.35 * k;
  p.ph.crossError *= 1 + 0.35 * k;
  p.ph.finishError *= 1 + 0.3 * k;
  p.ph.headerError *= 1 + 0.3 * k;
  p.ph.firstTouchPush *= 1 + 0.25 * k;
  p.ph.heavyTouchSpeed *= 1 - 0.15 * k;
  p.ph.turnRate *= 1 - 0.08 * k;
  p.ph.shotSpeed *= 1 - 0.04 * k;
}

// ---------- losing the ball: counter-press, sprint back, one man up ----------
/** how long the nearest two or three counter-press after losing it before they drop too (s) */
const COUNTER_PRESS_T = 5;

/** who has it right now: on a man's feet or in a keeper's hands (nobody while it's loose or travelling) */
function ownerNow(w: World): Side | null {
  const b = w.ball;
  if (w.oppCarrier || w.keeper.holding) return 'them';
  if (w.homeKeeper?.holding) return 'us';
  if (w.lastTouch === 'us' && !b.struck && b.z < 0.8 && len(w.player.x - b.x, w.player.y - b.y) < 1.2) return 'us';
  return null;
}

/** after each step: a change of possession starts the losing side's transition */
function trackPossession(w: World) {
  if (!w.match) return;
  const now = ownerNow(w);
  if (!now || now === w.possession) return;
  const lost = w.possession;
  w.possession = now;
  if (!lost || w.phase !== 'play') return;
  w.lostAt[lost] = w.t;
  const b = w.ball;
  // (a keeper with it in his hands isn't counter-pressed: they all get back and set up)
  if ((now === 'them' && w.keeper.holding) || (now === 'us' && w.homeKeeper?.holding)) { w.cpGroup[lost] = []; return; }
  // (nor one lost in your own third: there you protect the box rather than chase it)
  if (b.y * (lost === 'us' ? 1 : -1) < -HALF_L + 35) { w.cpGroup[lost] = []; return; }
  // the nearest two or three to the ball (within 18 m): they go after it and close the passing lanes
  w.cpGroup[lost] = (lost === 'us' ? w.team : w.opp).filter((p) => !w.sentOff.includes(p))
    .map((p) => ({ p, d: len(p.x - b.x, p.y - b.y) })).filter((e) => e.d < 18)
    .sort((a, c) => a.d - c.d).slice(0, 3).map((e) => e.p);
}

/**
 * The man left up when his side loses it: normally the lone striker (the higher one with two); with
 * the ball deep in his own third and his side penned in, the quickest winger instead.
 */
function outletFor(w: World, side: Side): Player | null {
  const men = side === 'us' ? w.team : w.opp;
  const dir = side === 'us' ? 1 : -1;
  const role = (p: Player) => zoneOf(w, side, p)?.role;
  const penned = w.ball.y * dir < -HALF_L + 35;
  if (penned) {
    const ws = men.filter((p) => role(p) === 'W' && !w.sentOff.includes(p)).sort((a, c) => c.profile.attrs.pace - a.profile.attrs.pace);
    if (ws[0]) return ws[0];
  }
  const sts = men.filter((p) => role(p) === 'ST' && !w.sentOff.includes(p)).sort((a, c) => c.y * dir - a.y * dir);
  return sts[0] ?? null;
}

/**
 * Out of possession, a man who isn't on the ball, marking or covering: if he's the wrong side of
 * the ball (between it and their goal) he sprints straight back, the shortest way, towards the
 * middle, until he's goal-side; the two or three nearest it when it was lost counter-press instead
 * for the first few seconds; and one man stays up for the counter (not back behind the ball, but
 * close enough to be found: about 15 m ahead of it, never past halfway). Null: carry on as before.
 */
function transitionTarget(w: World, side: Side, p: Player, shape: { x: number; y: number }): { x: number; y: number; sp: number; why: string } | null {
  if (!w.match || w.phase !== 'play' || w.setPiece || w.throwIn) return null;
  const other: Side = side === 'us' ? 'them' : 'us';
  // (only once they've really got it: on a man's feet, or their own pass on its way; not a cross
  //  or a shot of ours that just came off one of them)
  const theirs = ownerNow(w) === other || (w.possession === other && w.lastTouch === other);
  if (!theirs) return null;
  const b = w.ball, dir = side === 'us' ? 1 : -1;
  const depth = (y: number) => y * dir;
  // counter-pressing: the nearest two or three, for the first few seconds. The one pressing the ball
  // carries on (that's his job already); the others step into the passing lanes: between the ball
  // and the nearest men it could go to, a little nearer the ball, so the quick pass out isn't on
  if (w.t - w.lostAt[side] < COUNTER_PRESS_T && w.cpGroup[side].includes(p)) {
    const group = w.cpGroup[side].filter((q) => !w.sentOff.includes(q))
      .sort((q1, q2) => len(q1.x - b.x, q1.y - b.y) - len(q2.x - b.x, q2.y - b.y));
    const carrier = side === 'us' ? w.oppCarrier : (ownerNow(w) === 'us' ? w.player : null);
    // the nearest goes to the ball, goal-side of it (yours already has his pressing job)
    if (p === group[0] && carrier) {
      if (side === 'us') return null;
      const g = goalSide(carrier.x, carrier.y, 1.4);
      return { x: g.x, y: g.y, sp: topSpeed(p), why: 'cp-press' };
    }
    // the others: each takes the lane nearest him, at least 5 m from the other lanes and the ball
    const receivers = (side === 'us' ? w.opp : w.team).filter((r) => r !== carrier && len(r.x - b.x, r.y - b.y) < 28);
    const spots: { x: number; y: number }[] = [{ x: b.x, y: b.y }];
    const taken = new Set<Player>();
    for (const q of group.slice(carrier ? 1 : 0)) {
      const opts = receivers.filter((r) => !taken.has(r))
        .map((r) => ({ r, x: b.x + (r.x - b.x) * 0.4, y: b.y + (r.y - b.y) * 0.4 }))
        .filter((o) => spots.every((sp) => len(sp.x - o.x, sp.y - o.y) > 5))
        .sort((o1, o2) => len(o1.x - q.x, o1.y - q.y) - len(o2.x - q.x, o2.y - q.y));
      const o = opts[0];
      if (!o) { if (q === p) break; continue; }
      taken.add(o.r); spots.push(o);
      if (q === p) return { x: o.x, y: o.y, sp: topSpeed(p), why: 'cp-lane' };
    }
    // (no lane left for him: he gets back like the rest)
  }
  if (p === outletFor(w, side)) {
    const zd = clamp(depth(b.y) + 15, -HALF_L + 30, 5);
    if (depth(p.y) <= zd + 4) return null; // already back near enough: his shape
    const lane = clamp(p.x, -HALF_W + 8, HALF_W - 8);
    return { x: lane * 0.8, y: zd * dir, sp: topSpeed(p) * 0.9, why: 'outlet' };
  }
  if (depth(p.y) < depth(b.y) - 1) return null; // goal-side already
  // the shortest way back, in his own channel (each man in his own: they don't all run to one spot):
  // straight to his place in the shape if that's behind the ball, else to its channel a few metres
  // goal-side of the ball. A striker doesn't go back into his own third (the edge of it at most)
  const floor = zoneOf(w, side, p)?.role === 'ST' ? -HALF_L + 35 : -HALF_L + 6;
  if (depth(shape.y) < depth(b.y) - 1) return { x: shape.x, y: Math.max(depth(shape.y), floor) * dir, sp: topSpeed(p), why: 'recover' };
  const x = clamp(shape.x, -HALF_W + 4, HALF_W - 4);
  const y = Math.max(depth(b.y) - 4, floor) * dir;
  return { x, y: clamp(y, -HALF_L + 6, HALF_L - 6), sp: topSpeed(p), why: 'recover' };
}

/**
 * A man can't sprint backwards: running the way his back is turned he manages about two thirds of
 * his top speed (60-70%, Uthoff), sideways about 85%. To go flat out he has to turn and run. (Not the
 * man you're on, nor player 2's: you steer them as you like.)
 */
function facingCap(p: Player, vx: number, vy: number, top: number) {
  const sp = len(vx, vy);
  if (sp < 1) return Infinity;
  const c = (p.fx * vx + p.fy * vy) / sp;
  return c < -0.3 ? top * 0.65 : c < 0.3 ? top * 0.85 : Infinity;
}

// ---------- difficulty: how good Rovers are ----------
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
/**
 * What each level does to Rovers (and only to Rovers: your side is the same at every level).
 * err / shot: how far their passes and shots stray (×); speed: their pace and acceleration (×);
 * tackle: their chance of winning a tackle (×); keeper: how long their keeper takes to react (×);
 * read: how long their defenders take to read a ball played in behind them (×).
 */
export const SKILL: Record<Difficulty, { err: number; shot: number; speed: number; tackle: number; keeper: number; read: number; assist: number }> = {
  easy: { err: 1.7, shot: 1.5, speed: 0.93, tackle: 0.72, keeper: 1.4, read: 1.35, assist: 0.14 },
  normal: { err: 1.15, shot: 1.12, speed: 0.98, tackle: 0.92, keeper: 1.1, read: 1.1, assist: 0.08 },
  // (Hard a full step up from Normal, as Normal is from Easy: tighter passing and shooting, quicker,
  //  stronger in the tackle, a sharper keeper, quicker to read the play, and no help with your tackles)
  hard: { err: 0.7, shot: 0.78, speed: 1.05, tackle: 1.18, keeper: 0.8, read: 0.76, assist: 0 },
};
const skill = (w: World) => SKILL[w.match ? w.difficulty ?? 'normal' : 'normal'];
/** the help your tackles get: none when a second person is playing Rovers (it's you against him, level) */
const assist = (w: World) => (w.p2 ? 0 : skill(w).assist);

/** how tired he is for his technique and concentration: 0 fresh (above 90% fit) to 1 spent (40%) */
export function tiredness(p: Player) {
  return clamp((0.9 - p.fit) / 0.5, 0, 1);
}

/**
 * Tired legs track back less hard: a midfielder or forward who's spent jogs back towards his own goal
 * instead of sprinting (the hard workers less so). Defenders, and anyone going for the ball, don't.
 */
function trackBackMul(w: World, p: Player, side: Side, tx: number, ty: number) {
  const k = tiredness(p);
  if (k <= 0 || !w.match) return 1;
  if (len(tx - w.ball.x, ty - w.ball.y) < 4) return 1; // going for the ball: he finds the legs
  const dir = side === 'us' ? 1 : -1;
  if ((p.y - ty) * dir < 3) return 1; // not heading back towards his own goal
  const role = zoneOf(w, side, p)?.role;
  if (!role || role === 'CB' || role === 'FB' || role === 'DM') return 1;
  const graft = clamp((p.profile.attrs.workRate - 5) / 15, 0, 1);
  return 1 - 0.3 * k * (1 - 0.6 * graft);
}

/** match fitness lost per second of game time at an ordinary work rate (set each step from the match length) */
let fitDrain = 0;
/** sprinting drains energy, jogging recovers it; and over the match his fitness slowly goes */
function useEnergy(p: Player) {
  const sp = len(p.vx, p.vy);
  if (fitDrain > 0) {
    const work = sp > p.ph.runSpeed * 0.85 ? 2.2 : sp > 4 ? 1.2 : 0.45;
    const legs = (1.35 - p.profile.attrs.stamina * 0.035) * (p.profile.traits.some((t) => t.name === 'Engine') ? 0.7 : 1);
    p.fit = Math.max(0.35, p.fit - fitDrain * work * legs * DT);
  }
  if (sp > p.ph.runSpeed * 0.85) p.energy = Math.max(0, p.energy - DT);
  else p.energy = Math.min(p.ph.staminaSec, p.energy + DT * 0.6);
}

/**
 * Which foot kicks it: within 30° of the way he's running, his preferred foot; further to the
 * right he opens up with the inside of his LEFT foot, further left with his RIGHT.
 * Returns the weak-foot multiplier (1 = strong foot).
 */
function footMul(p: Player, dx: number, dy: number) {
  // compared with the way he's been running (he can't instantly open his body up)
  const c = dx * p.runDx + dy * p.runDy;
  if (c > Math.cos((30 * Math.PI) / 180)) return 1;
  const toRight = dx * p.runDy - dy * p.runDx > 0;
  const used = toRight ? 'L' : 'R';
  return used === p.ph.foot ? 1 : p.ph.weakFootMul;
}

/** rotate a unit direction by a small angle */
function turnDir(dx: number, dy: number, ang: number) {
  const c = Math.cos(ang), s2 = Math.sin(ang);
  return { x: dx * c - dy * s2, y: dx * s2 + dy * c };
}

/** where a teammate wants to be, given where the ball is */
function homeSpot(p: Player, b: Ball) {
  return {
    x: clamp(b.x * 0.45 + p.ox, -HALF_W + 3, HALF_W - 3),
    y: clamp(b.y + p.oy, -HALF_L + 6, HALF_L - 7),
  };
}

export function resetPositions(w: World) {
  if (w.match) { kickoff(w, 'us'); return; }
  const b = w.ball;
  w.player = w.team[0];
  b.x = 0; b.y = 15;
  for (const t of w.team) {
    const h = homeSpot(t, b);
    t.x = h.x; t.y = h.y; t.vx = 0; t.vy = 0; t.fx = 0; t.fy = 1; t.kickAnim = 0; t.touchAnim = 0; t.volleyAnim = 0; t.headerAnim = 0;
  }
  const p = w.player;
  p.x = 0; p.y = 14;
  w.passTarget = null; w.lastKick = null; w.switchCool = 0; w.pressBuffer = 0; w.loftedToYou = false; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0; b.spin = 0; b.inFlightT = 0; b.inNet = false; b.struck = false;
  const k = w.keeper;
  k.x = 0; k.y = HALF_L - 0.8; k.holding = false; k.holdT = 0; k.lean = 0;
  k.react = 0; k.dive = 0; k.diveT = 0; k.recoverT = 0; k.parryCool = 0; k.readX = 0; k.hasRead = false; k.rushing = false;
  w.charging = false; w.charge = 0; w.noTouchT = 0; w.aftertouchT = 0;
  w.oppCarrier = null; w.oppHoldT = 0; w.challengeCool = 0; w.penalty = false;
  w.oppGrace = 1.5;
  for (const d of w.opp) {
    let s = defendSpot(w, d);
    // kick-off: everyone starts at least 9 m off the ball
    if (len(s.x - b.x, s.y - b.y) < 9.15) s = goalSide(b.x, b.y, 9.15);
    d.x = s.x; d.y = s.y; d.tgtX = s.x; d.tgtY = s.y; d.vx = 0; d.vy = 0; d.fx = 0; d.fy = -1;
    d.stunT = 0; d.tackleCool = 0; d.slideAnim = 0; d.jockeyT = 0; d.kickAnim = 0; d.touchAnim = 0;
  }
}

function say(w: World, msg: string, secs = 1.4) {
  w.message = msg;
  w.messageT = secs;
}

function kick(w: World, kind: 'pass' | 'shot', charge: number) {
  const p = w.player;
  const b = w.ball;
  const dx = p.fx, dy = p.fy;
  w.lastKick = kind;
  w.passTarget = null;
  w.throughBall = false;
  w.loftedToYou = false;
  w.kicker = p;
  w.kickerCool = 0.35;
  let kdx = dx, kdy = dy;
  if (kind === 'pass') {
    w.passes++;
    const held = charge >= tuning.tapTime; // a held pass is a longer ball, chipped over
    const want = passLengthFor(charge);
    const target = pickPassTarget(w, want);
    if (target) {
      const aim = passAim(w, target, held);
      kdx = aim.dx; kdy = aim.dy;
      b.vx = kdx * aim.speed; b.vy = kdy * aim.speed; b.vz = aim.vz;
      b.checkUp = !aim.cross && aim.vz > 2 ? { x: kdx, y: kdy } : null;
      w.passTarget = target;
      w.passAimX = aim.x; w.passAimY = aim.y;
      w.throughBall = aim.through;
      if (aim.through) { w.throughBalls++; w.lastThrough = { side: 'us', p: target, t: w.t }; caughtFacing(w.opp, target, 1, skill(w).read); }
      w.giveGo.us = { p, t: w.t }; // pass and move
      // you take the receiver straight away: leave the stick and he goes to meet it, move it and you steer him
      w.player = target;
      w.switchCool = 0.5;
      if (aim.cross) {
        // in the air: you can time a volley or header
        w.loftedToYou = true;
        w.events.push('cross');
      }
    } else {
      // nobody that way: knock it into space along your stick
      const dir = intendedDir(w);
      kdx = dir.x; kdy = dir.y;
      // how far until it would cross a line? weight it to stop ~3 m short
      let room = Infinity;
      if (dir.x > 0.05) room = Math.min(room, (HALF_W - b.x) / dir.x);
      if (dir.x < -0.05) room = Math.min(room, (-HALF_W - b.x) / dir.x);
      if (dir.y > 0.05) room = Math.min(room, (HALF_L - b.y) / dir.y);
      if (dir.y < -0.05) room = Math.min(room, (-HALF_L - b.y) / dir.y);
      // (with the line only a few metres away there's no room for a long ball: the usual weighted push)
      if (want !== null && room > 15) {
        // held, nobody that far that way: a lofted ball into space, the length you held for (in the pitch)
        // (flight time and pace allowing for the air: it comes down about where you asked)
        // (it checks up when it lands but still runs on a quarter as far again: keep all of that in play)
        const d = Math.min(want, (room - 3) / 1.3);
        // (a higher, softer ball than a clearance, so it doesn't run on for ever once it lands)
        const T = 1.2 + d * 0.045;
        const sp = (d / T) * (1 + tuning.airDrag * T * 0.5);
        b.vx = dir.x * sp; b.vy = dir.y * sp; b.vz = (GRAVITY * T) / 2;
        b.checkUp = { x: dir.x, y: dir.y };
      } else {
        const stopIn = Math.max(1, room - 3);
        const sp = Math.min(tuning.passSpeed, Math.sqrt(2 * tuning.groundFriction * stopIn));
        b.vx = dir.x * sp;
        b.vy = dir.y * sp;
        b.vz = tuning.passLift;
      }
    }
    w.events.push('pass');
  } else {
    const power = clamp((charge - tuning.tapTime) / (tuning.maxHold - tuning.tapTime), 0, 1);
    const fm = footMul(p, dx, dy);
    // a struck shot is never perfect: the scuff grows with distance, with power and on the run
    const gd = len(p.x, HALF_L - p.y);
    // (a dead ball, set and struck from a standing start, is cleaner)
    // (a good finisher keeps it on target from further out too: the distance part scales with his finishing,
    //  1× for an average one)
    const rangeSkill = Math.sqrt(p.ph.finishError / tuning.finishError);
    const scuff = (p.ph.finishError + (gd / 20) * (gd / 20) * tuning.shotErrorAt20 * rangeSkill + power * 0.015 + len(p.vx, p.vy) * 0.0015) * (w.setPiece ? 0.5 : 1);
    const sd = turnDir(dx, dy, wobble(w.t * 3.1 + p.x) * (1 - fm) * 0.15 + Math.sin(w.t * 7919.3 + p.x * 13.1) * scuff);
    kdx = sd.x; kdy = sd.y;
    const sp = p.ph.shotSpeed * (1 - (1 - fm) * 0.35);
    b.vx = sd.x * sp + p.vx * 0.2;
    b.vy = sd.y * sp + p.vy * 0.2;
    b.vz = tuning.shotLiftMin + power * (tuning.shotLiftMax - tuning.shotLiftMin);
    if (w.setPiece?.kind === 'penalty') w.penShotT = 0.8;
    w.shots++;
    w.events.push('shot');
  }
  b.spin = 0;
  b.inFlightT = 0;
  b.struck = true;
  w.kickId++; w.lastTouch = 'us';
  w.kickDx = kdx; w.kickDy = kdy;
  // aftertouch is for shots: after a pass the stick is the receiver's
  w.aftertouchT = kind === 'shot' ? tuning.aftertouchWindow : 0;
  w.noTouchT = tuning.noTouchAfterKick;
  p.kickAnim = 0.28;
  w.keeper.react = w.keeper.ph.reaction;
  w.keeper.hasRead = false;
}

/**
 * A held button is only a shot if you're in range and pointing at the goal.
 * Anywhere else it's a pass (lofted if you hold it longer), so a slightly long
 * press in midfield never blasts the ball out for a throw-in.
 */
function shotMakesSense(w: World) {
  const p = w.player;
  const dir = intendedDir(w);
  const gx = -p.x, gy = HALF_L - p.y;
  const gd = len(gx, gy);
  if (gd > p.ph.shotRange) return false;
  const c = (gx * dir.x + gy * dir.y) / (gd || 1);
  if (c < Math.cos((tuning.shotAngle * Math.PI) / 180)) return false;
  // and that line actually carries it to the goal area (not along the byline or across the box)
  if (dir.y < 0.15) return false;
  const xAtLine = p.x + (dir.x / dir.y) * gy;
  return Math.abs(xAtLine) < PITCH.goalWidth / 2 + tuning.shotWide;
}

/**
 * Aiming a finish: YOU choose where it goes (the stick / your facing). The game only
 * helps a little: an aim near a post is pulled just inside it, and a slight scuff
 * grows with distance and how fast you're moving. It never switches sides for you.
 */
function finishAim(w: World, bx: number, by: number, dirX: number, dirY: number) {
  const gw = PITCH.goalWidth / 2;
  const toLine = HALF_L - by;
  const xAtLine = bx + (dirX / Math.max(dirY, 0.15)) * toLine;
  let gx = xAtLine;
  // within reach of the goal: pull it towards the inside of the post on that side
  if (Math.abs(xAtLine) < gw + tuning.finishPullRange) {
    const side = Math.sign(xAtLine) || 1;
    // (a good finisher picks it out closer to the post: harder to save)
    const inside = side * (gw - clamp(0.45 + (tuning.finishAssist - w.player.ph.finishAssist) * 1.4, 0.3, 0.8));
    if (Math.abs(xAtLine) > 0.8) gx = xAtLine + (inside - xAtLine) * w.player.ph.finishAssist;
  }
  // human error: a small scuff, bigger from further out and on the run
  const dist = len(gx - bx, HALF_L - by);
  const sp = len(w.player.vx, w.player.vy);
  const fm = footMul(w.player, gx - bx, HALF_L - by);
  const err = wobble(w.t * 1.7 + bx) * (w.player.ph.finishError + (dist / 20) * (dist / 20) * tuning.shotErrorAt20 * 0.6 * Math.sqrt(w.player.ph.finishError / tuning.finishError) + sp * 0.005 + (1 - fm) * 0.12);
  const ax = gx - bx, ay = HALF_L + 0.5 - by;
  const c = Math.cos(err), s2 = Math.sin(err);
  const l = len(ax, ay) || 1;
  return { dx: (ax * c - ay * s2) / l, dy: (ax * s2 + ay * c) / l, dist };
}

/** Close in and pointing at the goal: a short press is a placed finish, not a pass. */
function tapInChance(w: World) {
  const p = w.player;
  const gd = len(p.x, HALF_L - p.y);
  if (gd > tuning.tapInRange || !shotMakesSense(w)) return false;
  // a teammate clearly further forward in that direction? then you meant to play him in
  const mate = pickPassTarget(w);
  if (mate && len(mate.x, HALF_L - mate.y) < gd - 3) return false;
  return true;
}

/**
 * Side-footed finish: low, firm enough to beat the keeper from close range,
 * placed inside the post he isn't covering (in the direction you're pointing).
 */
function tapIn(w: World) {
  const p = w.player;
  const b = w.ball;
  const k = w.keeper;
  void k;
  const dir = intendedDir(w);
  const aim = finishAim(w, b.x, b.y, dir.x, dir.y);
  const d = aim.dist;
  // (a good finisher strikes it cleaner: a touch more pace on a placed finish)
  const crisp = (p.ph.finishAssist - tuning.finishAssist) * 12;
  const speed = clamp(p.ph.tapInSpeed + d * 0.6 + crisp, p.ph.tapInSpeed - 2, 23.5);
  b.vx = aim.dx * speed; b.vy = aim.dy * speed; b.vz = 0.4;
  b.spin = 0; b.inFlightT = 0; b.struck = true; w.kickId++; w.lastTouch = 'us';
  w.lastKick = 'shot';
  w.passTarget = null; w.loftedToYou = false;
  w.kicker = p; w.kickerCool = 0.35;
  w.shots++;
  w.kickDx = aim.dx; w.kickDy = aim.dy;
  w.aftertouchT = tuning.aftertouchWindow * 0.5;
  w.noTouchT = tuning.noTouchAfterKick;
  p.kickAnim = 0.22;
  k.react = k.ph.reaction * skill(w).keeper;
  k.hasRead = false;
  w.events.push('shot');
}

/** The direction you mean: the stick if you're pushing it (your facing may still be turning), else your facing. */
function intendedDir(w: World) {
  const sl = len(w.kickStickX, w.kickStickY);
  if (sl > 0.3) return { x: w.kickStickX / sl, y: w.kickStickY / sl };
  return { x: w.player.fx, y: w.player.fy };
}

/**
 * The teammate you most likely mean: the one closest to the line of your stick.
 * Main cone first; if nobody's in it, a wider fallback cone, so a slightly-off
 * stick still finds your man instead of knocking it into space.
 */
/**
 * How far you want it, from how long you held the button: a tap is the short pass (no preference),
 * holding asks for a longer one, 18 m at the start of the hold up to 48 m just before it fires.
 */
export function passLengthFor(charge: number): number | null {
  if (charge < tuning.tapTime) return null;
  const power = clamp((charge - tuning.tapTime) / (tuning.maxHold - tuning.tapTime), 0, 1);
  return 18 + power * 30;
}

function pickPassTarget(w: World, want: number | null = null): Player | null {
  const p = w.player;
  const dir = intendedDir(w);
  const pick = (deg: number) => {
    const cosMax = Math.cos((deg * Math.PI) / 180);
    let best: Player | null = null;
    let bestScore = -Infinity;
    for (const t of w.team) {
      if (t === p) continue;
      const dx = t.x - p.x, dy = t.y - p.y;
      const d = len(dx, dy);
      if (d < 3 || d > Math.max(p.ph.passMaxRange, want ?? 0)) continue;
      const c = (dx * dir.x + dy * dir.y) / d;
      if (c < cosMax) continue;
      // a held pass: you asked for a long one, so the man close by isn't it; the one nearest
      // the length you held for is (still the right direction first)
      if (want !== null && d < want * 0.55) continue;
      // angle matters most; distance only breaks near-ties (or, held, how close to the length you wanted)
      const score = want !== null ? c * 6 - Math.abs(d - want) / 6 : c * 6 - d / 40;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best;
  };
  return pick(p.ph.passAssistAngle) ?? pick(p.ph.passFallbackAngle);
}

/**
 * Where to aim and how hard: lead a moving teammate, and weight the pass so it
 * arrives at a controllable speed. Long passes are lofted.
 */
function passAim(w: World, t: Player, chip = false) {
  const b = w.ball;
  const f = tuning.groundFriction;
  let ax = t.x, ay = t.y, d = 1, speed = tuning.passSpeed, vz = tuning.passLift, eta = 0;
  const p = w.player;
  const cross = Math.abs(p.x) > 12 && t.y > HALF_L - 24 && Math.abs(t.x) < 15 && p.y > 0;
  // a through ball: to a man making a run in behind, it goes into the space beyond their line (where
  // he'll be), weighted to arrive as he does and short of their keeper, not to his feet among them
  const run = !cross && w.runBehind?.p === t && t.y < HALF_L - 12 ? w.runBehind : null;
  if (run) {
    const { x: sx, y: sy } = throughSpot(w, p, t, run.x);
    const tr = len(sx - t.x, sy - t.y) / (topSpeed(t) * 0.92);
    const dd = Math.max(1, len(sx - b.x, sy - b.y));
    const v0 = clamp((dd + 0.5 * f * tr * tr) / Math.max(0.4, tr), 11, 22);
    let dx = sx - b.x, dy = sy - b.y;
    const l = len(dx, dy) || 1; dx /= l; dy /= l;
    const fm = footMul(p, dx, dy);
    let pr = Infinity;
    for (const o of w.opp) pr = Math.min(pr, len(o.x - p.x, o.y - p.y));
    const err = (p.ph.passError * (1 + Math.max(0, dd - 20) / 30) + (1 - fm) * 0.15) * (pr < 2.5 ? 1 + (2.5 - pr) * 0.8 : 1);
    const r = turnDir(dx, dy, wobble(w.t * 2.3 + b.x) * err);
    return { x: sx, y: sy, dx: r.x, dy: r.y, speed: v0 * (1 - (1 - fm) * 0.2), vz: 0.3, cross: false, through: true };
  }
  for (let i = 0; i < 3; i++) {
    d = Math.max(1, len(ax - b.x, ay - b.y));
    if (cross) {
      // whipped cross: arrives dropping through waist-to-head height
      speed = clamp(d / 1.15, 12, p.ph.crossSpeedMax);
      eta = d / (speed * 0.96);
      const zArrive = tuning.crossHeight;
      vz = clamp((zArrive + (GRAVITY * eta * eta) / 2) / eta, 3, 11);
    } else if (d > tuning.longPassRange || (chip && d > 10)) {
      // lofted: fixed flat-ish arc, time of flight from distance
      // lofted: a softer, higher ball (lands a little short and runs on to him)
      speed = clamp(d / 2.1, 12, 18);
      eta = d / (speed * 0.93);
      vz = clamp((GRAVITY * eta) / 2 * 0.85, 3, 11);
    } else {
      // ground pass: v0 so that it still has passArriveSpeed when it gets there
      const vEnd = tuning.passArriveSpeed;
      speed = clamp(Math.sqrt(vEnd * vEnd + 2 * f * d), 8, 19);
      eta = d / ((speed + vEnd) / 2);
      vz = 0.3;
    }
    // lead him only if he's making a run towards goal, and only a little;
    // otherwise play it to his feet (he steps towards it as it comes)
    const runningForward = t.vy > 2.5;
    const lead = runningForward ? Math.min(eta, 1.2) * tuning.passLead : 0;
    let lx = t.vx * lead, ly = t.vy * lead;
    const ll = len(lx, ly);
    // never lead by more than a quarter of the pass length: short passes go to his feet
    const maxLead = Math.min(p.ph.passMaxLead, d * 0.25);
    if (ll > maxLead) { lx *= maxLead / ll; ly *= maxLead / ll; }
    ax = t.x + lx;
    ay = t.y + ly;
  }
  let dx = ax - b.x, dy = ay - b.y;
  const l = len(dx, dy) || 1;
  dx /= l; dy /= l;
  // the passer's accuracy (and his weaker foot) put a little error on it
  const fm = footMul(p, dx, dy);
  // long lofted balls are harder to land on a man: the error grows with distance
  const loftedFar = !cross && vz > 2 ? 1 + Math.max(0, d - 18) / 16 : 1;
  // ...and so does a defender right on him: a rushed pass is a worse pass
  let pr = Infinity;
  for (const o of w.opp) pr = Math.min(pr, len(o.x - p.x, o.y - p.y));
  const rushed = pr < 2.5 ? 1 + (2.5 - pr) * 0.8 : 1;
  const err = ((cross ? p.ph.crossError : p.ph.passError) * loftedFar + (1 - fm) * 0.15) * rushed;
  const r = turnDir(dx, dy, wobble(w.t * 2.3 + b.x) * err);
  return { x: ax, y: ay, dx: r.x, dy: r.y, speed: speed * (1 - (1 - fm) * 0.2), vz, cross, through: false };
}

/** Teammates: hold your shape around the ball; the pass target runs onto the ball. */
function stepTeammates(w: World) {
  const b = w.ball;
  for (const t of w.team) {
    if (t === w.player) continue;
    let tx: number, ty: number, maxSp: number;
    if (w.passTarget === t && b.struck && (b.z > 0.6 || b.vz > 1)) {
      // a lofted ball: get under where it comes down
      const dp = dropPoint(b, 0.5);
      tx = dp.x; ty = dp.y;
      maxSp = topSpeed(t) * 0.95;
      t.why = 'meet-lofted';
    } else if (w.passTarget === t && b.struck && w.throughBall && len(b.x - t.x, b.y - t.y) > 3) {
      // a through ball: run onto it, into the space it was played into
      t.why = 'meet-through';
      tx = w.passAimX; ty = w.passAimY;
      maxSp = topSpeed(t);
    } else if (w.passTarget === t && b.struck) {
      t.why = 'meet-pass';
      // meet the ball: the closest point on its path, a little ahead of it
      const bl = len(b.vx, b.vy) || 1;
      const ux = b.vx / bl, uy = b.vy / bl;
      const along = Math.max(0, (t.x - b.x) * ux + (t.y - b.y) * uy);
      tx = b.x + ux * along; ty = b.y + uy * along;
      // and come a step towards it, like a real player showing for the ball
      const toB = len(b.x - t.x, b.y - t.y) || 1;
      if (toB > 4) { tx += ((b.x - t.x) / toB) * 1.5; ty += ((b.y - t.y) / toB) * 1.5; }
      maxSp = topSpeed(t) * 0.95;
    } else {
      const role = w.match ? teamRole(w, t) : null;
      t.why = role ? w.roleWhy.get(t) ?? 'role' : 'home';
      const h0 = role ?? homeSpot(t, b);
      const h = zoneSpot(w, 'us', t, h0.x, h0.y, t.why ?? '');
      tx = h.x; ty = h.y;
      // while we have it at our feet, runners hold the line (stay onside) and go when the pass is played
      // (a metre inside it, and inside where it's about to be: a line stepping up catches a man standing on it)
      if (w.match && !defending(w) && !b.struck && w.runBehind?.p !== t) ty = Math.min(ty, Math.max(Math.min(offsideLine(w, 'us'), offsideLine(w, 'us', 0.7)), b.y) - 1);
      const far = len(tx - t.x, ty - t.y);
      // getting back behind the ball: flat out
      // getting into the box, overlapping or running in behind: sprint
      const sprint = /^(box|overlap|run-behind)/.test(t.why ?? '');
      maxSp = role && (defending(w) || (sprint && far > 1.5)) ? topSpeed(t) : role && far > 2 ? topSpeed(t) * 0.9 : far > 8 ? topSpeed(t) * 0.85 : 5;
      // they've got it: back behind the ball (or counter-press, or stay up as the outlet)
      if (role && !/^(press|shadow|mark|cover|chase|loose)/.test(t.why ?? '')) {
        const tr = transitionTarget(w, 'us', t, { x: tx, y: ty });
        if (tr) { tx = tr.x; ty = tr.y; maxSp = tr.sp; t.why = tr.why; }
      }
    }
    const dx = tx - t.x, dy = ty - t.y;
    const d = len(dx, dy);
    // arrive smoothly instead of stopping dead
    if (t.reactT && t.reactT > 0) { t.reactT -= DT; maxSp *= 0.3; }
    if (w.passTarget !== t) maxSp *= trackBackMul(w, t, 'us', tx, ty);
    let want = Math.min(maxSp, d * 2);
    // (no sprinting backwards: he turns to run)
    if (d > 0.05) want = Math.min(want, facingCap(t, dx, dy, topSpeed(t)));
    const tvx = d > 0.05 ? (dx / d) * want : 0;
    const tvy = d > 0.05 ? (dy / d) * want : 0;
    const a = Math.min(1, 7 * DT);
    t.vx += (tvx - t.vx) * a; t.vy += (tvy - t.vy) * a;
    t.x += t.vx * DT; t.y += t.vy * DT;
    useEnergy(t);
    const sp = len(t.vx, t.vy);
    t.runPhase += sp * DT * 2.1;
    if (t.kickAnim > 0) t.kickAnim -= DT;
    if (t.touchAnim > 0) t.touchAnim -= DT;
    if (t.volleyAnim > 0) t.volleyAnim -= DT;
    if (t.headerAnim > 0) t.headerAnim -= DT;
    if (t.throwAnim > 0) t.throwAnim -= DT;
    if (t.slideAnim > 0) t.slideAnim -= DT;
    // face where you're running, or the ball when standing
    let fx = sp > 1 ? t.vx : b.x - t.x, fy = sp > 1 ? t.vy : b.y - t.y;
    const fl = len(fx, fy) || 1; fx /= fl; fy /= fl;
    const tr = Math.min(1, 10 * DT);
    t.fx += (fx - t.fx) * tr; t.fy += (fy - t.fy) * tr;
    const nl = len(t.fx, t.fy) || 1; t.fx /= nl; t.fy /= nl;

    // receive: a pass or a loose ball reaching his feet
    const db = len(b.x - t.x, b.y - t.y);
    const bs = len(b.vx, b.vy);
    const isPass = !b.struck || w.lastKick === 'pass' || bs < 12;
    // never take it off your own dribbling player
    const yours = !b.struck && len(b.x - w.player.x, b.y - w.player.y) < w.player.ph.dribbleRange + 0.6;
    const justKickedIt = (w.kicker === t && w.kickerCool > 0) || t === w.throwBan;
    if (!yours && !justKickedIt && !held(w) && !w.oppCarrier && db < t.ph.dribbleRange + 0.3 && b.z < 1.1 && isPass) {
      receive(w, t);
      return;
    }
  }
}

function receive(w: World, t: Player) {
  const b = w.ball;
  // first touch: kill most of the pace, take it in the direction you're moving
  b.x = t.x + t.fx * 0.5; b.y = t.y + t.fy * 0.5; b.z = 0; b.vz = 0; b.spin = 0;
  b.vx = t.vx * 0.9 + t.fx * t.ph.firstTouchPush; b.vy = t.vy * 0.9 + t.fy * t.ph.firstTouchPush;
  if (w.passTarget === t) countDone(w);
  b.struck = false;
  w.passTarget = null;
  w.aftertouchT = 0;
  w.player = t;
  w.switchCool = 0.5;
  w.charging = false;
  t.touchAnim = 0.18;
  w.events.push('receive');
}

/**
 * A pass or shot stops being "in flight" once it has died to a roll, or gone past
 * the man it was meant for. From then on it's a loose ball anyone can go for.
 */
function expireStruckBall(w: World) {
  const b = w.ball;
  if (!b.struck || held(w)) return;
  const sp = len(b.vx, b.vy);
  if (b.z < 0.3 && sp < tuning.looseSpeed) {
    b.struck = false;
    w.passTarget = null;
    w.loftedToYou = false;
    return;
  }
  const t = w.passTarget;
  if (t && b.z < 1) {
    // has it rolled past him? (moving away and already a few metres beyond)
    const dx = b.x - t.x, dy = b.y - t.y;
    const away = dx * b.vx + dy * b.vy > 0;
    if (away && len(dx, dy) > 3) { w.passTarget = null; w.loftedToYou = false; }
  }
}

/** seconds for a player to get to where the ball will be, roughly */
function timeToBall(t: Player, b: Ball) {
  const look = 0.35;
  const bx = b.x + b.vx * look, by = b.y + b.vy * look;
  return len(bx - t.x, by - t.y) / topSpeed(t);
}

/**
 * How soon (seconds) man t can get in the way of carrier c running at the goal at goalY: the
 * earliest point on the carrier's run that t reaches (a stride goal-side of the ball) before he
 * does. A man already goal-side scores near 0; a man behind the ball can't get in front and
 * only scores "chasing" (3 s plus his time to the carrier), so he's picked only if nobody else can.
 */
export function cutOffTime(t: Player, c: Player, goalY: number) {
  const gx = -c.x, gy = goalY - c.y;
  const gl = len(gx, gy) || 1;
  let hx = gx / gl, hy = gy / gl;
  const v = len(c.vx, c.vy);
  // where he's going: half the way he's running, half the line to goal
  if (v > 1) { hx = hx * 0.5 + (c.vx / v) * 0.5; hy = hy * 0.5 + (c.vy / v) * 0.5; const hl = len(hx, hy) || 1; hx /= hl; hy /= hl; }
  const cs = Math.max(v, 4.5);
  const ts = topSpeed(t);
  for (let s = 0; s <= 3; s += 0.1) {
    const sx = c.x + hx * cs * s, sy = c.y + hy * cs * s;
    if (Math.abs(sy) > HALF_L) break;
    if (len(sx + hx * 0.8 - t.x, sy + hy * 0.8 - t.y) / ts <= s + 0.1) return s;
  }
  return 3 + len(c.x - t.x, c.y - t.y) / ts;
}

/** the man to put you on when they have the ball (or are passing it): whoever can get in the way soonest */
function defensivePick(w: World, path?: PathPoint[]): { best: Player; cur: number; bestT: number } | null {
  const b = w.ball;
  const ok = (t: Player) => t !== w.throwBan && t.stunT <= 0;
  let score: ((t: Player) => number) | null = null;
  const c = w.oppCarrier;
  if (c && w.opp.includes(c)) score = (t) => cutOffTime(t, c, -HALF_L);
  else if (b.struck && w.lastTouch === 'them' && w.oppPassTarget && w.opp.includes(w.oppPassTarget)) {
    // their pass is on its way: whoever can meet it (or be on the receiver as it arrives), goal-side
    const r = w.oppPassTarget;
    const sp = len(b.vx, b.vy) || 1;
    const arrive = len(r.x - b.x, r.y - b.y) / sp;
    score = (t) => {
      const ts = topSpeed(t);
      // cut it out on the way (where it really goes: a ball over his head can't be cut out)...
      let best = Infinity;
      if (path) {
        for (const q of path) {
          if (q.t < 0.1 || q.t > Math.min(arrive, 2.5)) continue;
          if (q.z < 1.9 && len(q.x - t.x, q.y - t.y) / ts <= q.t) { best = q.t; break; }
        }
      } else {
        for (let s = 0.1; s <= Math.min(arrive, 2.5); s += 0.1) {
          const px = b.x + b.vx * s, py = b.y + b.vy * s;
          if (len(px - t.x, py - t.y) / ts <= s) { best = s; break; }
        }
      }
      // ...or be on him (his goal side) as it comes
      const meet = len(r.x - t.x, r.y - 1.2 - t.y) / ts + (t.y > r.y + 0.5 ? 1 : 0);
      return Math.min(best, Math.max(arrive, meet));
    };
  }
  if (!score) return null;
  const cur = ok(w.player) ? score(w.player) : Infinity;
  let best = w.player, bestT = cur;
  for (const t of w.team) {
    if (!ok(t) || t === w.player) continue;
    const tt = score(t);
    if (tt < bestT) { best = t; bestT = tt; }
  }
  return { best, cur, bestT };
}

// ---------------------------------------------------------------------------------------------
// Who you're on. The ball's path is worked out the way the game will move it (in the air, the
// bounce, the roll and the slowing down), and each man's time to it is how soon he can be where it
// is at a height he can play (feet, or a header), allowing for which way he's running now. Control
// goes to whoever gets there first, but not while you're steering your man onto it and he's
// still in it; a pass in the air to a man who can't get there goes to the one who can.
// ---------------------------------------------------------------------------------------------

export interface PathPoint { x: number; y: number; z: number; t: number }

/** the ball's next few seconds, nobody touching it: a point every 0.1 s */
export function ballPath(b: Ball, secs = 3): PathPoint[] {
  let x = b.x, y = b.y, z = b.z, vx = b.vx, vy = b.vy, vz = b.vz, spin = b.spin;
  const pts: PathPoint[] = [{ x, y, z, t: 0 }];
  const n = Math.round(secs / DT);
  for (let i = 1; i <= n; i++) {
    const sp = len(vx, vy);
    if (sp > 0.5 && spin !== 0) { const rx = vy / sp, ry = -vx / sp; vx += rx * spin * DT; vy += ry * spin * DT; }
    if (z > 0 || vz > 0) {
      vz -= GRAVITY * DT;
      const d = 1 - tuning.airDrag * DT; vx *= d; vy *= d;
      spin *= 1 - tuning.spinDecayAir * DT;
    } else {
      spin *= Math.max(0, 1 - tuning.spinDecayGround * DT);
      const s2 = len(vx, vy);
      if (s2 > 0) { const ns = Math.max(0, s2 - tuning.groundFriction * DT); vx *= ns / s2; vy *= ns / s2; }
    }
    x += vx * DT; y += vy * DT; z += vz * DT;
    if (z < 0) { z = 0; vz = vz < -1.2 ? -vz * tuning.bounce : 0; }
    if (i % 6 === 0) pts.push({ x, y, z, t: i * DT });
    if (Math.abs(x) > HALF_W + 2 || Math.abs(y) > HALF_L + 2) break; // (out of play)
    if (z === 0 && vz === 0 && len(vx, vy) < 0.05) { pts.push({ x, y, z, t: i * DT }); break; }
  }
  return pts;
}

/** how many seconds before he's on it: the first moment on its path he can be where it is, at a
 *  height he can play. (He has to turn if he's running the other way, and get going if he's standing.) */
export function interceptTime(p: Player, path: PathPoint[]) {
  const ts = topSpeed(p);
  const v = len(p.vx, p.vy);
  const reach = p.ph.dribbleRange + 0.25;
  const playable = 1.9; // (a header: anything higher goes over him)
  for (const q of path) {
    if (q.z > playable) continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = len(dx, dy);
    if (d <= reach) return q.t;
    // running the other way costs a turn; standing still costs getting going
    const along = v > 0.5 ? (p.vx * dx + p.vy * dy) / (v * d) : 0;
    const turn = v > 0.5 ? (1 - along) * 0.22 * (v / ts) : 0.18;
    if ((d - reach) / ts + turn <= q.t) return q.t;
  }
  // (it's stopped, or still going at the end of the look-ahead: the time to where it'll be)
  const last = path[path.length - 1];
  const dx = last.x - p.x, dy = last.y - p.y, d = len(dx, dy) || 1;
  const along = v > 0.5 ? (p.vx * dx + p.vy * dy) / (v * d) : 0;
  const turn = v > 0.5 ? (1 - along) * 0.22 * (v / ts) : 0.18;
  return Math.max(last.t, Math.max(0, d - reach) / ts + turn);
}

/** their man on the ball has nobody of yours goal-side of him near his line to goal, and none on his
 *  heels: clean through on the keeper */
function clearThrough(w: World, c0: Player, side: Side = 'them') {
  // (side: whose man he is. Worked as if he's attacking the goal at -HALF_L: yours turned round)
  const f = side === 'them' ? 1 : -1;
  const c = { x: c0.x * f, y: c0.y * f };
  const gy = -HALF_L;
  for (const t0 of side === 'them' ? w.team : w.opp) {
    const t = { x: t0.x * f, y: t0.y * f };
    // (a man level or in front within a couple of strides is in it; one chasing from behind only once
    //  he's on his heels)
    const d = len(t.x - c.x, t.y - c.y);
    if (t.y > c.y + 0.5 ? d < 1.7 : d < 3.5) return false;
    if (t.y > c.y - 0.3) continue;
    const ahead = c.y - t.y;
    const lane = Math.abs(t.x - c.x * ((t.y - gy) / (c.y - gy)));
    if (lane < 7 + ahead * 0.3) return false;
  }
  return true;
}

/** where a ball really in the air will come down: flown step by step the way the game flies it,
 *  the exact spot after its highest point where it's back under head height (1.9 m). Only for a
 *  ball that goes over 2.5 m (a pass that just clears the grass, or a bounce, isn't marked) */
function dropOf(b: Ball): { x: number; y: number; t: number } | null {
  let x = b.x, y = b.y, z = b.z, vx = b.vx, vy = b.vy, vz = b.vz, spin = b.spin, top = z;
  for (let i = 1; i <= 300; i++) {
    const sp = len(vx, vy);
    if (sp > 0.5 && spin !== 0) { const rx = vy / sp, ry = -vx / sp; vx += rx * spin * DT; vy += ry * spin * DT; }
    vz -= GRAVITY * DT;
    const d = 1 - tuning.airDrag * DT; vx *= d; vy *= d;
    spin *= 1 - tuning.spinDecayAir * DT;
    const px = x, py = y, pz = z;
    x += vx * DT; y += vy * DT; z += vz * DT;
    top = Math.max(top, z);
    if (vz < 0 && z < 1.9) {
      if (top < 2.5 || pz < 1.9) return null;
      const f = (pz - 1.9) / (pz - z || 1); // (between the two steps, exactly where it passes 1.9 m)
      return { x: px + (x - px) * f, y: py + (y - py) * f, t: (i - 1 + f) * DT };
    }
  }
  return null;
}

/** keep the landing mark where it is unless the ball's flight has really changed (no shimmer) */
function updateDrop(w: World, high: boolean) {
  const b = w.ball;
  const d = high ? dropOf(b) : null;
  const cur = w.dropAt;
  if (!d) {
    // it's coming down (or touched): the mark stays until it's under head height, then goes
    if (cur && (high || b.z > 1.9) && b.vz < 0 && w.dropKick === w.kickId && !held(w)) return;
    w.dropAt = null;
    return;
  }
  if (cur && w.dropKick === w.kickId && len(d.x - cur.x, d.y - cur.y) < 0.8) return;
  if (!cur && d.t < 0.3) return;
  w.dropAt = { x: d.x, y: d.y }; w.dropKick = w.kickId;
}

/** your men in the order your switch button takes them: best placed first */
function switchOrder(w: World, path: PathPoint[]): Player[] {
  return scoredOrder(w, path).map((e) => e.t);
}
function scoredOrder(w: World, path: PathPoint[]) {
  const d = w.oppCarrier && w.opp.includes(w.oppCarrier) ? w.oppCarrier : null;
  const ok = (t: Player) => t !== w.throwBan && t.stunT <= 0;
  const score = (t: Player) => (d ? cutOffTime(t, d, -HALF_L) : interceptTime(t, path));
  return w.team.filter(ok).map((t) => ({ t, s: score(t) })).sort((a, b2) => a.s - b2.s);
}

/** put you on t (the game's choice, not your button): remembers who you came off */
function autoTo(w: World, t: Player, cool: number) {
  w.leftMan = { p: w.player, t: w.t };
  w.player = t; w.switchCool = cool; w.events.push('switch');
}
/** going straight back to the man it just took you off needs a clearer reason */
const backAgain = (w: World, t: Player) => (w.leftMan && w.leftMan.p === t && w.t - w.leftMan.t < 1.0 ? 0.25 : 0);

/** No one has it (or they have it): hand control to whoever can get to it first, with judgement */
function autoSwitch(w: World, input: InputState) {
  const b = w.ball;
  const p = w.player;
  // are you steering him? (how long, and which way)
  const il = len(input.x, input.y);
  w.steerT = il > 0.3 ? w.steerT + DT : 0;
  // the path, the drop point of a high ball, and who a press would give you (for the markers)
  const path = ballPath(b);
  updateDrop(w, !held(w) && (b.z > 0.3 || b.vz > 3) && !w.oppCarrier);
  if (Math.round(w.t / DT) % 6 === 0 || !w.nextMan || w.nextMan === p) {
    // (not while you're on the ball, dribbling it from touch to touch, nor while your pass is on its way to him)
    const mine = !w.oppCarrier && (held(w) || (!b.struck && len(b.x - p.x, b.y - p.y) < 1.8) || (!!w.passTarget && b.struck));
    const order = mine ? [] : scoredOrder(w, path).filter((e) => e.t !== p);
    // (the marked man changes only for one clearly better, and not twice in half a second: it doesn't
    //  hop between two level men as the ball flies)
    const now = order.find((e) => e.t === w.nextMan);
    const held2 = now && (w.t - (w.nextManT ?? -9) < 0.5 || now.s < order[0].s + 0.35);
    const pick = !order.length ? null : held2 ? now!.t : order[0].t;
    if (pick !== w.nextMan) { w.nextMan = pick; w.nextManT = w.t; }
  }
  if (w.switchCycle && w.t - w.switchCycle.t > 1.2) w.switchCycle = null;

  if (w.switchCool > 0) { w.switchCool -= DT; return; }
  if (w.charging || held(w)) return;
  // they have it (or their pass is travelling): you get the man who can get in the way, not just the nearest
  const d = defensivePick(w, path);
  if (d) {
    // you're in the middle of a challenge, or right on him and goal-side: stay with it
    if (p.slideAnim > 0 || p.touchAnim > 0) return;
    const c = w.oppCarrier;
    if (c && len(c.x - p.x, c.y - p.y) < 2.2 && p.y < c.y + 0.4) return;
    // you're steering him at their man and he can still get in the way: a bit more of your call
    let margin = tuning.defSwitchMargin;
    if (c && w.steerT > 0.25 && d.cur < 3) {
      const dx = c.x - p.x, dy = c.y - p.y, dl = len(dx, dy) || 1;
      if ((input.x * dx + input.y * dy) / (dl * Math.max(il, 1e-6)) > 0.8) margin += 0.2;
    }
    // (you're chasing from behind and he's got a man goal-side waiting: hand over sooner)
    if (c && p.y > c.y + 0.5 && d.best.y < c.y - 0.5) margin *= 0.5;
    if (d.best !== p && d.bestT < d.cur - margin - backAgain(w, d.best)) autoTo(w, d.best, 0.45);
    return;
  }
  // a shot still flying: stay with the shooter for the moment
  if (b.struck && w.lastKick === 'shot' && len(b.vx, b.vy) > 12) return;
  // your pass on its way: you're on the receiver. Unless it's in the air over his head and someone
  // else is clearly the one who'll get under it: then him (he's now the one it's for)
  if (w.passTarget && b.struck) {
    if (b.z < 1 && b.vz <= 2) return;
    const r = w.passTarget;
    const tr = interceptTime(r, path);
    let best = r, bt = tr;
    for (const t of w.team) { if (t === r || t === w.throwBan) continue; const tt = interceptTime(t, path); if (tt < bt) { bt = tt; best = t; } }
    if (best !== r && bt < tr - 0.6) { w.passTarget = best; autoTo(w, best, 0.5); }
    return;
  }
  // a loose ball: whoever gets there first. The thrower can't play it again yet: never leave you on him.
  const me = p === w.throwBan || p.stunT > 0 ? Infinity : interceptTime(p, path);
  if (me < 0.35) return; // you're on it anyway
  // steering him at it (towards where he'd meet it): he keeps it unless someone's a lot closer
  let margin = tuning.switchMargin;
  if (w.steerT > 0.25 && me < Infinity) {
    const tgt = path.find((q) => q.t >= me) ?? path[path.length - 1];
    const dx = tgt.x - p.x, dy = tgt.y - p.y, dl = len(dx, dy) || 1;
    if ((input.x * dx + input.y * dy) / (dl * Math.max(il, 1e-6)) > 0.7) margin += 0.45;
  }
  let best = p, bestT = me;
  for (const t of w.team) {
    if (t === p || t === w.throwBan || t.stunT > 0) continue;
    const tt = interceptTime(t, path);
    if (tt < bestT - margin - backAgain(w, t)) { best = t; bestT = tt; }
  }
  if (best !== p) autoTo(w, best, 0.3);
}

/** your switch button: to the best placed man; press again quickly and it goes on to the next best,
 *  and the next (never while you have the ball) */
function manualSwitch(w: World) {
  if (held(w) || w.charging) return;
  const b = w.ball;
  const mine = !b.struck && len(b.x - w.player.x, b.y - w.player.y) < 1.2 && !w.oppCarrier;
  if (mine) return;
  let cyc = w.switchCycle;
  if (!cyc || w.t - cyc.t > 1.2) {
    const order = switchOrder(w, ballPath(b)).filter((t) => t !== w.player);
    if (!order.length) return;
    // (the first press gives you the man that's marked: what you see is what you get)
    const nm = w.nextMan;
    if (nm && nm !== w.player && order.includes(nm)) { order.splice(order.indexOf(nm), 1); order.unshift(nm); }
    cyc = { list: order, i: 0, t: w.t };
  } else {
    cyc.i = (cyc.i + 1) % cyc.list.length;
    if (cyc.list[cyc.i] === w.player) cyc.i = (cyc.i + 1) % cyc.list.length;
    cyc.t = w.t;
  }
  w.switchCycle = cyc;
  const to = cyc.list[cyc.i];
  if (to && to !== w.player) { w.player = to; w.switchCool = 0.9; w.events.push('switch'); }
}

/** Where a ball in the air will be when it drops to height h (ignores drag/spin: good enough to run to). */
export function dropPoint(b: Ball, h: number) {
  const disc = b.vz * b.vz + 2 * GRAVITY * Math.max(0, b.z - h);
  const t = (b.vz + Math.sqrt(disc)) / GRAVITY;
  return { x: b.x + b.vx * t, y: b.y + b.vy * t, t };
}

/** deterministic "noise" in -1..1 (keeps the sim replayable) */
const wobble = (t: number) => Math.sin(t * 9301.7) * Math.cos(t * 4271.3);

/**
 * A cross into their box isn't yours just because it's aimed at you: a defender close by attacks it
 * too. Win the header and you get your attempt; lose it and he heads it clear (sometimes behind).
 */
function crossContest(w: World, p: Player) {
  const b = w.ball;
  if (!w.match || b.z < 1.1 || !(p.y > HALF_L - 18 && Math.abs(p.x) < 20) || w.lastKick !== 'pass') return false;
  let def: Player | null = null, dd = 2.8;
  for (const o of w.opp) { const q = len(o.x - b.x, o.y - b.y); if (q < dd && b.z <= o.ph.headerTop + 0.15 && o.stunT <= 0) { dd = q; def = o; } }
  if (!def) return false;
  const da = def.profile.attrs, aa = p.profile.attrs;
  const pDef = clamp(0.5 + (da.heading - aa.heading) * 0.025 + (da.jumping - aa.jumping) * 0.015 +
    (def.profile.body.height - p.profile.body.height) * 1.5 + (def.y > p.y ? 0.08 : 0) - dd * 0.1, 0.15, 0.8);
  if (rand(w) >= pDef) return false;
  const v = rand(w);
  if (v < 0.3) { b.vx = (v < 0.15 ? -1 : 1) * (4 + v * 10); b.vy = 3 + v * 6; b.vz = 3; }
  else { const ang = (v - 0.65) * 2.4; b.vx = Math.sin(ang) * 12; b.vy = -Math.cos(ang) * 12; b.vz = 4 + v * 2; }
  b.spin = 0; b.struck = false; w.lastKick = null;
  w.passTarget = null; w.loftedToYou = false; w.aftertouchT = 0; w.pressBuffer = 0;
  def.headerAnim = 0.35;
  w.lastTouch = 'them';
  w.events.push('intercept');
  w.interceptions++;
  say(w, 'HEADED CLEAR', 1);
  return true;
}

/** Volley (low) or header (high): first time, no charge. */
function volley(w: World, sx: number, sy: number) {
  const p = w.player;
  const b = w.ball;
  const header = b.z >= tuning.headerHeight;
  // direction: the stick if you're pushing it, else where you face
  let dx = p.fx, dy = p.fy;
  const sl = len(sx, sy);
  if (sl > 0.3) { dx = sx / sl; dy = sy / sl; }
  // aimed by you (stick, or your facing), with the same small help as other finishes
  const toGoalY = HALF_L - p.y;
  // only a volley at goal is struck like a shot. Anywhere else (going in to stop one of theirs,
  // a bouncing ball in your own half) it's volleyed to a teammate at pass pace, or with nobody
  // there, cushioned down in front of you
  // (a Volley Specialist strikes them from further out and more side-on, and half-volleys lower balls)
  const specialist = !!p.profile.traits.find((t) => t.name === 'Volley Specialist');
  const atGoal = dy > (specialist ? 0.15 : 0.35) && toGoalY > 0 && toGoalY < p.ph.volleyRange;
  if (!header && !atGoal) {
    if (sl > 0.3) { p.fx = dx; p.fy = dy; }
    if (pickPassTarget(w)) { kick(w, 'pass', 0); p.volleyAnim = 0.3; w.pressBuffer = 0; return; }
    b.vx = p.vx * 0.6 + dx * 1.2; b.vy = p.vy * 0.6 + dy * 1.2; b.vz = Math.min(b.vz, 0); b.spin = 0;
    b.x = p.x + dx * 0.4; b.y = p.y + dy * 0.4;
    b.struck = false; w.lastTouch = 'us'; w.lastKick = null;
    if (w.passTarget === p) countDone(w);
    w.passTarget = null; w.loftedToYou = false; w.pressBuffer = 0;
    p.touchAnim = 0.18;
    w.events.push('receive');
    return;
  }
  if (atGoal) {
    const aim = finishAim(w, b.x, b.y, dx, dy);
    dx = aim.dx; dy = aim.dy;
  }
  // timing: how far from the sweet spot did you meet it?
  const ideal = header ? 1.75 : 0.75;
  const err = Math.min(1, Math.abs(b.z - ideal) / (header ? 0.6 : p.ph.volleyWindow));
  // radians of mishit: timing, and a header is never as precise as a kick
  // (and like any strike, the further out the harder it is to keep on target: a volley more so than a shot)
  const gd = len(p.x, HALF_L - p.y);
  const reach = header ? 0 : (p.ph.finishError + (gd / 20) * (gd / 20) * tuning.shotErrorAt20 * 1.3) * Math.sin(w.t * 7919.3 + p.y * 11.7);
  const off = wobble(w.t) * err * 0.35 + reach + (header ? Math.sin(w.t * 6151.7 + p.x * 7.3) * (0.1 + p.ph.headerError) : 0);
  const c = Math.cos(off), sn = Math.sin(off);
  const vx = dx * c - dy * sn, vy = dx * sn + dy * c;
  let speed: number, vz: number;
  if (header) {
    speed = p.ph.headerSpeed * (1 - 0.3 * err);
    vz = -1.2 + err * 3; // well-timed headers go down, mistimed ones loop up
    p.headerAnim = 0.35;
    w.events.push('header');
  } else {
    speed = p.ph.volleySpeed * (1 - 0.25 * err);
    vz = 1.2 + Math.max(0, b.z - 0.6) * 4 + err * 2.5; // meet it too high and it flies over
    p.volleyAnim = 0.3;
    w.events.push('volley');
  }
  b.vx = vx * speed; b.vy = vy * speed; b.vz = vz;
  b.spin = 0; b.inFlightT = 0; b.struck = true; w.kickId++; w.lastTouch = 'us';
  if (w.passTarget === p) countDone(w);
  w.passTarget = null;
  w.loftedToYou = false;
  w.lastKick = 'shot';
  w.kicker = p;
  w.kickerCool = 0.35;
  w.shots++;
  w.volleys++;
  w.kickDx = vx; w.kickDy = vy;
  w.kickStickX = sx; w.kickStickY = sy;
  w.aftertouchT = tuning.aftertouchWindow * 0.7;
  w.noTouchT = tuning.noTouchAfterKick;
  w.pressBuffer = 0;
  w.keeper.react = w.keeper.ph.reaction;
  w.keeper.hasRead = false;
  say(w, header ? 'HEADER!' : 'VOLLEY!', 0.8);
}

export function step(w: World, rawInput: InputState, p2: InputState | null = null) {
  w.prevBallX = w.ball.x; w.prevBallY = w.ball.y;
  // the second player (Rovers): which man he's on, and what his stick says
  w.p2 = p2;
  w.p2Press = !!p2 && p2.button && !w.p2Prev;
  pickP2Man(w);
  if (p2 && w.p2Man) {
    let sx = p2.x, sy = p2.y;
    const l = len(sx, sy);
    if (l > 1) { sx /= l; sy /= l; }
    ctl = { man: w.p2Man, x: sx, y: sy, moving: l > 0.15, w };
  } else ctl = null;
  moveWorld = w;
  try { stepInner(w, rawInput); } finally { ctl = null; moveWorld = null; }
  if (w.phase !== 'pens') trackPossession(w);
  w.p2Prev = !!p2?.button;
  refereeWatch(w);
  // a man who's been fouled is on the ground for a moment: he doesn't go anywhere (and certainly
  // not on his knees with the ball)
  const fl = w.fouled;
  if (fl && (w.t - fl.t < FALL_T || (fl.p.downT ?? 0) > 0)) { fl.p.x = fl.x; fl.p.y = fl.y; fl.p.vx = fl.p.vy = 0; }
  if (w.phase === 'pens') return; // (a shootout: none of the match's bookkeeping)
  if (w.match) injuries(w);
  if (w.match) countLineBreaks(w);
  if (w.match) { offsideLaw(w); throwTouches(w); setPieceAfter(w); }
  if (w.keeperReleased && w.events.some((e) => e === 'receive' || e === 'touch' || e === 'pass' || e === 'shot' || e === 'volley' || e === 'header' || e === 'won' || e === 'oppBall' || e === 'intercept' || e === 'block' || e === 'oppPass' || e === 'oppShot' || (e === 'clear' && !w.keeper.holding))) w.keeperReleased = null;
  if (w.match) trackStats(w);
}

function stepInner(w: World, rawInput: InputState) {
  let input = rawInput;
  w.t += DT;
  w.events.length = 0;
  // (a tired man is a little slower, a little slower to get going, and gets his breath back less)
  fitDrain = w.match ? 0.0031 / (w.halfLen / 45) : 0;
  for (const t of w.team) { t.ph = physicsFor(t.profile); tire(t); }
  const sk = skill(w);
  for (const d of w.opp) { d.ph = physicsFor(d.profile); tire(d); if (sk.speed !== 1) { d.ph.runSpeed *= sk.speed; d.ph.accel *= sk.speed; } }
  w.keeper.ph = physicsFor(w.keeper.profile);
  if (w.homeKeeper) w.homeKeeper.ph = physicsFor(w.homeKeeper.profile);
  if (w.kickerCool > 0) w.kickerCool -= DT;
  if (w.penShotT > 0) w.penShotT -= DT;
  if (w.match && !matchClock(w)) { w.prevButton = input.button; return; }
  if (w.messageT > 0) w.messageT -= DT;

  const p = w.player;
  const b = w.ball;

  if (w.resetT > 0) {
    w.resetT -= DT;
    // let the ball and players settle visually while frozen (and finish whatever they were doing:
    // a man frozen mid-kick for the whole pause after the ball's gone out looks broken)
    p.vx *= 0.9; p.vy *= 0.9;
    for (const q of [...w.team, ...w.opp]) for (const k of ['kickAnim', 'touchAnim', 'volleyAnim', 'headerAnim', 'slideAnim', 'throwAnim'] as const) if (q[k] > 0) q[k] -= DT;
    integrateBall(w);
    if (w.resetT <= 0) {
      if (w.match) applyRestart(w);
      else resetPositions(w);
    }
    w.prevButton = input.button;
    return;
  }

  // ---------- a throw-in / free kick / penalty / corner / kick-off waiting to be taken ----------
  if (w.throwIn) { stepThrowIn(w, input); w.prevButton = input.button; return; }
  if (w.setPiece) { stepSetPiece(w, input); w.prevButton = input.button; return; }
  if (w.phase === 'pens') { shootoutLive(w); w.prevButton = input.button; return; }

  // ---------- your switch button ----------
  if (input.swap && !w.prevSwapBtn && !w.gkControl) manualSwitch(w);
  w.prevSwapBtn = !!input.swap;

  // ---------- your keeper: yours when he has the ball, or when you switch to him ----------
  w.gkInput = null;
  w.gkActive = false;
  if (w.homeKeeper) {
    const hk = w.homeKeeper;
    if (input.keeper && !w.prevKeeperBtn) w.gkControl = !w.gkControl;
    w.prevKeeperBtn = !!input.keeper;
    // play has moved well away from your goal: back to the outfield
    if (w.gkControl && !hk.holding && b.y > -8) w.gkControl = false;
    w.gkActive = w.gkControl || hk.holding;
    if (w.gkActive) {
      w.gkInput = { x: input.x, y: input.y, button: input.button, prev: w.prevGkButton };
      w.prevGkButton = input.button;
      input = { x: 0, y: 0, button: false };
    } else {
      w.prevGkButton = input.button;
      w.gkCharging = false;
    }
  }

  // ---------- player movement ----------
  let sx = input.x, sy = input.y;
  const sl = len(sx, sy);
  if (sl > 1) { sx /= sl; sy /= sl; }
  const moving = sl > 0.15;
  // with the ball at your feet you run a little slower than flat out (like a real dribbler);
  // knock it further ahead and after a moment you're sprinting at full speed again
  if (w.dribbleT > 0) w.dribbleT -= DT;
  const runSp = topSpeed(p) * (w.dribbleT > 0 ? tuning.dribbleSpeed : 1);
  let tvx = moving ? sx * runSp : 0;
  let tvy = moving ? sy * runSp : 0;
  let autoFace = false;
  let autoChasing = false;
  // still holding the direction you crossed in (or nothing): he runs to the ball by himself
  const stickUnchanged = !moving ||
    (sx * w.kickStickX + sy * w.kickStickY) / Math.max(sl * len(w.kickStickX, w.kickStickY), 1e-6) > 0.85;
  if (stickUnchanged && w.loftedToYou && w.passTarget === p && b.struck) {
    // a ball in the air is coming to you: run to where it drops to volley height
    const dp = dropPoint(b, tuning.crossHeight);
    const dx = dp.x - p.x, dy = dp.y - p.y;
    const d = len(dx, dy);
    if (d > 0.4) {
      const want = Math.min(topSpeed(p), d / Math.max(dp.t, 0.15) + 1);
      tvx = (dx / d) * want; tvy = (dy / d) * want;
    }
    autoFace = true;
  } else if (stickUnchanged && w.passTarget === p && b.struck) {
    // your pass on its way to him: he meets it, the same run a teammate makes
    let tx: number, ty: number;
    if (b.z > 0.6 || b.vz > 1) { const dp = dropPoint(b, 0.5); tx = dp.x; ty = dp.y; }
    else {
      const bl = len(b.vx, b.vy) || 1;
      const ux = b.vx / bl, uy = b.vy / bl;
      const along = Math.max(0, (p.x - b.x) * ux + (p.y - b.y) * uy);
      tx = b.x + ux * along; ty = b.y + uy * along;
      const toB = len(b.x - p.x, b.y - p.y) || 1;
      if (toB > 4) { tx += ((b.x - p.x) / toB) * 1.5; ty += ((b.y - p.y) / toB) * 1.5; }
    }
    const dx = tx - p.x, dy = ty - p.y, d = len(dx, dy);
    const want = Math.min(topSpeed(p) * 0.95, d * 2.2);
    tvx = d > 0.05 ? (dx / d) * want : 0; tvy = d > 0.05 ? (dy / d) * want : 0;
    // face the ball as it comes, and kill it at his feet
    const fbx = b.x - p.x, fby = b.y - p.y, fbl = len(fbx, fby) || 1;
    const t = Math.min(1, p.ph.turnRate * DT);
    p.fx += (fbx / fbl - p.fx) * t; p.fy += (fby / fbl - p.fy) * t;
    const nl = len(p.fx, p.fy) || 1; p.fx /= nl; p.fy /= nl;
    autoChasing = true;
  } else if (!moving && !b.struck && !held(w) && w.resetT <= 0 && !w.charging) {
    // stick left alone and the ball is loose a few metres away: go and get it
    const look = 0.3;
    const bx = b.x + b.vx * look, by = b.y + b.vy * look;
    const dx = bx - p.x, dy = by - p.y;
    const d = len(dx, dy);
    if (d > 0.5) {
      autoChasing = true;
      // full speed when far, ease off as you arrive so you can trap it
      const want = Math.min(topSpeed(p), d * 2.2 + len(b.vx, b.vy) * 0.8);
      tvx = (dx / d) * want; tvy = (dy / d) * want;
      // turn to face it as you go
      const t = Math.min(1, p.ph.turnRate * DT);
      p.fx += (dx / d - p.fx) * t; p.fy += (dy / d - p.fy) * t;
      const nl = len(p.fx, p.fy) || 1; p.fx /= nl; p.fy /= nl;
    }
  }
  if (w.gkActive && w.match) {
    // you're on the keeper: this man takes up his position by himself
    const r = teamRole(w, p) ?? homeSpot(p, b);
    const dx = r.x - p.x, dy = r.y - p.y, d = len(dx, dy);
    const want = Math.min(topSpeed(p) * 0.9, d * 2);
    tvx = d > 0.2 ? (dx / d) * want : 0; tvy = d > 0.2 ? (dy / d) * want : 0;
    autoChasing = false;
    if (d > 0.5) { p.fx = dx / d; p.fy = dy / d; }
  }
  const a = Math.min(1, p.ph.accel * DT);
  p.vx += (tvx - p.vx) * a;
  p.vy += (tvy - p.vy) * a;
  if (autoFace) {
    // face the goal while waiting for it, ready to strike
    let gx = -p.x, gy = HALF_L - p.y;
    const gl = len(gx, gy) || 1; gx /= gl; gy /= gl;
    const t = Math.min(1, 8 * DT);
    p.fx += (gx - p.fx) * t; p.fy += (gy - p.fy) * t;
    const nl = len(p.fx, p.fy) || 1; p.fx /= nl; p.fy /= nl;
  }
  if (moving) {
    const t = Math.min(1, p.ph.turnRate * DT);
    let nfx = p.fx + (sx / Math.max(sl, 1e-6) - p.fx) * t;
    let nfy = p.fy + (sy / Math.max(sl, 1e-6) - p.fy) * t;
    const nl = len(nfx, nfy) || 1;
    p.fx = nfx / nl; p.fy = nfy / nl;
  }
  trackTurning(p);
  p.x = clamp(p.x + p.vx * DT, -HALF_W - 3, HALF_W + 3);
  p.y = clamp(p.y + p.vy * DT, -HALF_L - 3, HALF_L + 3);
  const speed = len(p.vx, p.vy);
  useEnergy(p);
  p.runPhase += speed * DT * 2.1;
  if (p.kickAnim > 0) p.kickAnim -= DT;
  if (p.touchAnim > 0) p.touchAnim -= DT;
  if (p.volleyAnim > 0) p.volleyAnim -= DT;
  if (p.headerAnim > 0) p.headerAnim -= DT;
  // (a throw-in's follow-through runs out in open play too: it used to stay frozen half-way, arms in the air)
  if (p.throwAnim > 0) p.throwAnim -= DT;
  // (and your slide tackle: it used to last until the next stoppage, your man sliding about on his knees)
  if (p.slideAnim > 0) p.slideAnim -= DT;

  // ---------- possession / button ----------
  const distToBall = len(b.x - p.x, b.y - p.y);
  const canPlay = !held(w) && !w.oppCarrier && p !== w.throwBan && b.z < p.ph.volleyMin && distToBall < p.ph.dribbleRange + 0.45;
  const canVolley = !held(w) && !w.oppCarrier && p !== w.throwBan && w.noTouchT <= 0 && b.z >= p.ph.volleyMin && b.z <= p.ph.headerTop &&
    distToBall < p.ph.volleyReach;
  const pressed = input.button && !w.prevButton;
  const released = !input.button && w.prevButton;

  if (pressed && !canPlay) w.pressBuffer = tuning.volleyBuffer;
  else if (w.pressBuffer > 0) w.pressBuffer -= DT;
  if (canVolley && (pressed || w.pressBuffer > 0) && !crossContest(w, p)) {
    volley(w, sx, sy);
  } else if (canVolley && w.passTarget === p && b.struck && distToBall > w.prevBallDist && b.z < 1.95) {
    // you didn't strike it and it's about to go past: take it down on the chest / thigh
    b.vx = p.vx * 0.8 + p.fx * 1.0; b.vy = p.vy * 0.8 + p.fy * 1.0; b.vz = Math.min(b.vz, 0); b.spin = 0;
    b.x = p.x + p.fx * 0.3; b.y = p.y + p.fy * 0.3;
    b.struck = false;
    countDone(w);
    w.passTarget = null;
    w.loftedToYou = false;
    p.touchAnim = 0.18;
    w.events.push('receive');
  } else if (pressed && w.oppCarrier && distToBall < 2.4) {
    // their man has it: press to go in for the ball (from further out it's a slide)
    ourTackle(w, p, distToBall);
  } else if (pressed && canPlay && w.noTouchT <= 0) {
    w.charging = true;
    w.charge = 0;
  }
  if (w.charging) {
    w.charge += DT;
    w.chargeKind = w.charge >= tuning.tapTime && !shotMakesSense(w) ? 'pass' : 'shot';
    if (!canPlay) {
      // lost the ball while winding up
      w.charging = false;
    } else if (released) {
      w.kickStickX = sx; w.kickStickY = sy;
      if (w.charge < tuning.tapTime && tapInChance(w)) tapIn(w);
      else kick(w, w.charge < tuning.tapTime || !shotMakesSense(w) ? 'pass' : 'shot', w.charge);
      w.charging = false;
    } else if (w.charge >= tuning.maxHold) {
      w.kickStickX = sx; w.kickStickY = sy;
      kick(w, shotMakesSense(w) ? 'shot' : 'pass', w.charge);
      w.charging = false;
    }
  }
  w.prevButton = input.button;
  w.prevBallDist = len(b.x - p.x, b.y - p.y);

  // ---------- aftertouch ----------
  if (w.aftertouchT > 0) {
    w.aftertouchT -= DT;
    // right-hand side of the kick direction
    const rx = w.kickDy, ry = -w.kickDx;
    let side: number, along: number;
    if (w.lastKick === 'pass') {
      // passes: only a deliberate flick counts. Letting go of the stick does nothing,
      // holding it towards the receiver does nothing; a sideways change bends it,
      // clearly pulling back lifts it.
      const held = len(sx, sy) > 0.3;
      side = held ? (sx - w.kickStickX) * rx + (sy - w.kickStickY) * ry : 0;
      along = held ? Math.min(0, sx * w.kickDx + sy * w.kickDy + 0.3) : 0;
    } else {
      side = sx * rx + sy * ry; // + = stick pushed to the right of the kick
      along = sx * w.kickDx + sy * w.kickDy; // + = pushed forward
    }
    b.spin += side * tuning.aftertouchCurve * (w.lastKick === 'shot' && w.kicker ? w.kicker.ph.curlMul : 1) * DT;
    if (b.z > 0.02 || b.vz > 0) {
      b.vz += along < 0 ? -along * tuning.aftertouchLift * DT : -along * tuning.aftertouchDip * DT;
    }
  }

  // ---------- dribbling ----------
  if (w.noTouchT > 0) w.noTouchT -= DT;
  // (not while he's still down on the grass from a slide: he gets up first)
  else if (!held(w) && !w.oppCarrier && p !== w.throwBan && p.slideAnim <= 0 && b.z < 0.5 && distToBall < p.ph.dribbleRange && !(b.struck && len(b.vx, b.vy) > 14)) {
    // a pass to you that you're running towards: cushion it, don't knock it back where it came from
    const meeting = w.passTarget === p && b.struck && p.vx * b.vx + p.vy * b.vy < 0;
    if (autoChasing || meeting) {
      // collecting a loose ball with the stick untouched: kill it at your feet
      // your pass (or throw-in) arriving: that's a reception
      if (w.passTarget === p || (w.throwNoTouch === 'us' && b.struck)) w.events.push('receive');
      if (w.passTarget === p) { countDone(w); w.passTarget = null; w.loftedToYou = false; }
      b.x = p.x + p.fx * 0.45; b.y = p.y + p.fy * 0.45;
      b.vx = p.vx * 0.3; b.vy = p.vy * 0.3; b.vz = 0; b.z = 0; b.spin = 0; b.struck = false;
      p.vx *= 0.5; p.vy *= 0.5;
      if (p.touchAnim <= 0) p.touchAnim = 0.18;
    } else if (speed > 0.6) {
      // push the ball ahead: it runs away from you and you chase it
      b.x = p.x + p.fx * tuning.dribbleAhead;
      b.y = p.y + p.fy * tuning.dribbleAhead;
      // a sharp turn at full speed is hard to do with the ball: it runs away from you
      let push = p.ph.dribblePush;
      if (speed > p.ph.heavyTouchSpeed && p.turnHeat > 0.55) {
        push *= 1.6;
        w.events.push('heavy');
      }
      b.vx = p.fx * speed * push;
      b.vy = p.fy * speed * push;
      if (w.passTarget === p) { countDone(w); w.passTarget = null; w.loftedToYou = false; }
      b.vz = 0; b.z = 0; b.spin = 0; b.struck = false;
      if (w.aftertouchT > 0) w.aftertouchT = 0;
      if (p.touchAnim <= 0) p.touchAnim = 0.18;
      w.events.push('touch');
      w.dribbleT = 0.35;
    } else {
      // standing still: trap it
      if (w.passTarget === p) { countDone(w); w.passTarget = null; w.loftedToYou = false; }
      b.vx *= 0.6; b.vy *= 0.6; b.spin = 0; b.struck = false;
    }
  }

  // ---------- teammates, switching ----------
  expireStruckBall(w);
  stepTeammates(w);
  autoSwitch(w, input);

  // ---------- the opposition ----------
  if (w.opp.length) {
    stepOpponents(w);
    separate(w);
  }

  // ---------- keepers ----------
  // (somebody clean through on a keeper: he comes out to meet him)
  const oc = w.oppCarrier && w.opp.includes(w.oppCarrier) ? w.oppCarrier : null;
  w.soloThem = !!oc && len(oc.x, oc.y + HALF_L) < 30 && clearThrough(w, oc, 'them');
  const uc = w.match ? ourCarrier(w) : null;
  w.soloUs = !!uc && held(w) && len(uc.x, uc.y - HALF_L) < 30 && clearThrough(w, uc, 'us');
  stepKeeper(w, w.match ? w.opp : w.team, !w.match);
  if (w.homeKeeper) stepHomeKeeper(w);
  trackTouches(w);
  if (w.match) {
    unstick(w);
    matchStats(w);
    // their keeper waits for his centre-backs to split before he plays it out
    if (w.keeper.holding && !w.prevTheirHold) w.keeper.holdT = Math.max(w.keeper.holdT, 1.6);
    w.prevTheirHold = w.keeper.holding;
  }

  // ---------- ball ----------
  integrateBall(w);
  checkGoalAndOut(w);
}
/** how long a fouled man stays down (the picture's fall lasts a little longer: he gets up) */
const FALL_T = 1.3;

function integrateBall(w: World) {
  const b = w.ball;
  for (const k of [w.keeper, w.homeKeeper]) {
    if (k && k.holding) {
      // a goal kick: on the ground in front of him; otherwise in his hands
      const gk = !!w.goalKick;
      b.x = k.x + k.fx * (gk ? 0.6 : 0.35); b.y = k.y + k.fy * (gk ? 0.6 : 0.35); b.z = gk ? 0.11 : 1.0;
      b.vx = b.vy = b.vz = 0; b.spin = 0;
      return;
    }
  }
  const sp = len(b.vx, b.vy);
  // spin bends the ball sideways relative to its direction of travel
  if (sp > 0.5 && b.spin !== 0) {
    const rx = b.vy / sp, ry = -b.vx / sp;
    b.vx += rx * b.spin * DT;
    b.vy += ry * b.spin * DT;
  }
  if (b.z > 0 || b.vz > 0) {
    b.inFlightT += DT;
    b.vz -= GRAVITY * DT;
    const d = 1 - tuning.airDrag * DT;
    b.vx *= d; b.vy *= d;
    b.spin *= 1 - tuning.spinDecayAir * DT;
  } else {
    b.spin *= Math.max(0, 1 - tuning.spinDecayGround * DT);
    const s = len(b.vx, b.vy);
    if (s > 0) {
      const ns = Math.max(0, s - tuning.groundFriction * DT);
      b.vx *= ns / s; b.vy *= ns / s;
    }
  }
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.z += b.vz * DT;
  if (b.inNet) collideNets(b);
  if (b.z < 0) {
    b.z = 0;
    if (b.vz < -1.2) {
      // a lofted pass with backspin, untouched since: it checks up and sits down (a softer, lower
      // bounce that loses about half its pace); anything else skids on
      const cu = b.checkUp, sp0 = len(b.vx, b.vy) || 1;
      const spun = !!cu && (b.vx * cu.x + b.vy * cu.y) / sp0 > 0.95;
      b.checkUp = null;
      b.vz = -b.vz * tuning.bounce * (spun ? 0.6 : 1);
      b.spin *= 0.5;
      const f = spun ? 0.5 : 0.85; b.vx *= f; b.vy *= f;
    } else {
      b.vz = 0;
    }
  }
}

/** The nets catch the ball: back, sides and roof soak up its speed. */
function collideNets(b: Ball) {
  const gw = PITCH.goalWidth / 2 - BALL_R;
  const depth = NET_DEPTH - BALL_R;
  const roof = PITCH.goalHeight * 0.85 - BALL_R;
  for (const end of [1, -1]) {
    const into = (b.y - end * HALF_L) * end; // metres past the goal line, into the goal
    if (into <= 0 || into > depth + 1) continue;
    if (Math.abs(b.x) > gw + 0.4) continue; // outside the goal entirely
    // back of the net
    if (into > depth) {
      b.y = end * (HALF_L + depth);
      if (b.vy * end > 0) b.vy = -b.vy * 0.12;
      b.vx *= 0.5; b.spin = 0;
    }
    // side netting
    if (Math.abs(b.x) > gw) {
      b.x = Math.sign(b.x) * gw;
      b.vx = -b.vx * 0.15;
      b.vy *= 0.6;
    }
    // roof
    if (b.z > roof) {
      b.z = roof;
      if (b.vz > 0) b.vz = -b.vz * 0.1;
    }
  }
}

/** his area: the penalty box plus a couple of metres */
function inKeeperZone(k: Keeper, x: number, y: number) {
  return y > HALF_L - k.ph.sweepDepth && y < HALF_L + 0.5 && Math.abs(x) < 20.16 + 2;
}

/**
 * Where the keeper should run to collect the ball, or null if he should stay.
 * He goes for a loose or slow ball, or one dropping into his area, but only
 * when he'll clearly get there before any attacker.
 */
function sweepTarget(w: World, mates: Player[] = []): { x: number; y: number; hands: boolean } | null {
  const k = w.keeper;
  const b = w.ball;
  if (w.resetT > 0 || b.inNet || w.oppCarrier) return null;
  const side: Side = k === w.homeKeeper ? 'us' : 'them';
  // one of his own has it at his feet, or his own side's pass / roll-out is on its way: not his ball
  if (w.match) {
    // his own side's pass / roll-out going away from goal (his frame: goal at +y)
    if (b.struck && w.lastTouch === side && b.vy < 0.5) return null;
    for (const m of mates) if (len(b.x - m.x, b.y - m.y) < 1.8 && b.z < 1) return null;
  }
  const sp = len(b.vx, b.vy);
  // a shot still travelling is for the shot-stopping code (dives, saves), never a sweep
  if (b.struck && w.lastKick === 'shot' && sp > 6) return null;
  let tx: number, ty: number;
  let aerial = false;
  if (b.z > 0.8 || b.vz > 1) {
    aerial = true;
    // a ball in the air: where does it come down to catching height?
    const dp = dropPoint(b, 1.6);
    if (dp.t > 2.5) return null;
    tx = dp.x; ty = dp.y;
  } else {
    const look = 0.35;
    tx = b.x + b.vx * look; ty = b.y + b.vy * look;
  }
  if (!inKeeperZone(k, tx, ty)) return null;
  // the race: his time vs the quickest attacker's (attackers get a head start for reactions)
  const kt = len(tx - k.x, ty - k.y) / k.ph.rushSpeed + 0.1;
  let at = Infinity;
  for (const t of w.team) {
    const dt = len(tx - t.x, ty - t.y) / topSpeed(t);
    at = Math.min(at, dt);
  }
  // an attacker dribbling it close to his feet isn't a loose ball
  // (a striker running onto his own touch still has it)
  const dribbler = !b.struck && len(b.x - w.player.x, b.y - w.player.y) < tuning.keeperRespectTouch;
  if (dribbler) return null;
  // high balls: only ones dropping into the six-yard box, or ones he wins by a clear margin
  const sixYard = ty > HALF_L - 5.5 && Math.abs(tx) < 9.16 + 1;
  const margin = aerial && !sixYard ? tuning.keeperRushMargin + 0.35 + k.ph.aerialMarginBonus : tuning.keeperRushMargin;
  if (kt + margin > at) return null;
  const hands = keeperMayHandle(w, k, tx, ty);
  // no hands (outside his box, his own side's pass, or his own release): he only comes for it
  // with his feet, to beat an attacker who's about to get there, and clears it
  // ... or one rolling towards his goal mouth that would otherwise go in
  const gw = PITCH.goalWidth / 2;
  const toGoal = b.vy > 1 && Math.abs(b.x + b.vx * ((HALF_L - b.y) / b.vy)) < gw + 1;
  if (!hands && (aerial || (at > 2.2 && !toGoal))) return null;
  return { x: tx, y: ty, hands };
}

/**
 * The keeper guarding the goal at +y (w.keeper). Your keeper uses the same code with the
 * whole pitch turned round (stepHomeKeeper). Returns who he rolled it out to, if he did.
 */
function stepKeeper(w: World, mates: Player[], giveControl: boolean, manual?: { x: number; y: number; press: boolean }): Player | null {
  const k = w.keeper;
  const b = w.ball;
  const lineY = HALF_L - 0.8;
  const gw = PITCH.goalWidth / 2;

  if (k.holding) {
    k.holdT -= DT;
    if (k.holdT <= 0) {
      if (w.match && mates === w.opp) return theirKeeperDistribute(w);
      // roll it out to the nearest teammate (practice mode: and hand you control of him)
      let to = mates[0], bestD = Infinity;
      for (const t of mates) { const dd = len(t.x - k.x, t.y - k.y); if (dd < bestD) { bestD = dd; to = t; } }
      if (giveControl) { w.player = to; w.switchCool = 0.4; }
      const dx = to.x - k.x, dy = to.y - k.y;
      const d = len(dx, dy) || 1;
      k.holding = false;
      if (w.match) w.keeperReleased = k === w.homeKeeper ? 'us' : 'them';
      b.x = k.x + (dx / d) * 0.8; b.y = k.y + (dy / d) * 0.8; b.z = 0.2;
      const s = Math.min(16, 6 + d * 0.35);
      b.vx = (dx / d) * s; b.vy = (dy / d) * s; b.vz = 0;
      w.noTouchT = 0;
      k.parryCool = 0.5;
      return to;
    }
    return null;
  }
  if (k.parryCool > 0) k.parryCool -= DT;

  const bx = b.x - k.x, by = b.y - k.y;
  const bl = len(bx, by) || 1;
  k.fx = bx / bl; k.fy = by / bl;

  // ----- on the floor after a dive -----
  if (k.recoverT > 0) {
    k.recoverT -= DT;
    if (k.recoverT <= 0) { k.dive = 0; k.lean = 0; k.diveHigh = 0; }
    return null;
  }

  // ----- at the feet of a dribbler who's got right up to him: he goes down and smothers it (one go) -----
  {
    const db = len(b.x - k.x, b.y - k.y);
    if (w.match && !manual && k.dive === 0 && k.parryCool <= 0 && !b.struck && b.z < 0.6 && db < 1.3 && inKeeperZone(k, b.x, b.y)) {
      let att: Player | null = null;
      for (const t of w.team) if (len(b.x - t.x, b.y - t.y) < 1.6) att = t;
      if (att) {
        k.parryCool = 1.0;
        const pWin = clamp(0.62 - (att.profile.attrs.ballControl - 11) * 0.02, 0.35, 0.8);
        if (rand(w) < pWin) {
          if (keeperMayHandle(w, k, b.x, b.y)) {
            k.holding = true; k.holdT = 0.9; k.rushing = false;
            b.struck = false; b.vx = 0; b.vy = 0; b.vz = 0;
            w.passTarget = null; w.loftedToYou = false; w.aftertouchT = 0; w.charging = false;
            w.claims++; w.events.push('claim');
            say(w, 'SMOTHERED!', 0.9);
          } else keeperClear(w, k);
          return null;
        }
      }
    }
  }
  // ----- sweeper: go and collect a loose or dropping ball he can win -----
  k.rushing = false;
  if (k.dive === 0 && !manual) {
    const target = sweepTarget(w, mates);
    if (target) {
      k.rushing = true;
      const dx = target.x - k.x, dy = target.y - k.y;
      const d = len(dx, dy);
      const st = k.ph.rushSpeed * DT;
      if (d > 0.01) {
        const m = Math.min(1, st / d);
        k.x += dx * m; k.y += dy * m;
        k.runPhase += Math.min(d, st) * 2.1;
        k.fx = dx / d; k.fy = dy / d;
      }
      k.lean = 0;
      // gather it: on the ground, or jumping for one at head height
      const db = len(b.x - k.x, b.y - k.y);
      if (!target.hands) {
        if (k.parryCool <= 0 && db < 1.1 && b.z < 0.8) keeperClear(w, k);
      } else if (k.parryCool <= 0 && db < k.ph.claimReach && b.z < 2.6) {
        k.holding = true;
        k.holdT = 0.9;
        k.rushing = false;
        b.struck = false;
        w.passTarget = null;
        w.loftedToYou = false;
        w.aftertouchT = 0;
        w.charging = false;
        w.claims++;
        w.events.push('claim');
        if (b.z > 1.2) say(w, 'CLAIMED!', 0.9);
      }
      return null;
    }
  }

  // ----- a penalty: he can't wait to read it, he picks a side as it's struck (and sometimes stays up) -----
  if (w.penShotT > 0 && b.struck && k.dive === 0 && !k.hasRead && !manual) {
    k.hasRead = true;
    const yours = k === w.homeKeeper ? w.penDive : null;
    // (a penalty dive is a guess made early: he launches himself further than at a shot he's read; how far
    //  is his diving, and further still when it's you who chose it)
    const PEN_ACROSS = clamp(1.6 * (k.ph.diveSpeed / tuning.keeperDiveSpeed), 1.3, 2.1) + (yours ? 0.35 : 0);
    const dive = (g: number) => { k.dive = g; k.diveX = k.x + g * PEN_ACROSS; k.diveT = PEN_ACROSS / k.ph.diveSpeed + 0.3; };
    if (yours) {
      // you chose: (your keeper is stepped with the pitch turned round, so your left is his right)
      if (yours.side === 0) { k.readX = k.x; k.penHold = 0.9; }
      else { dive(-yours.side); k.diveHigh = yours.high ? 1 : -1; }
    } else if (k !== w.homeKeeper && w.penHist.length) {
      // facing your penalty: he's watched where your others went
      const n = (s: number) => w.penHist.filter((h) => h === s).length;
      const wl = 1 + 1.6 * n(-1), wr = 1 + 1.6 * n(1), wc = 0.3 + 1.6 * n(0);
      const u = rand(w) * (wl + wr + wc);
      if (u < wl) dive(-1); else if (u < wl + wr) dive(1); else { k.readX = k.x; k.penHold = 0.9; }
    } else {
      const u = rand(w);
      if (u < 0.85) dive(u < 0.425 ? -1 : 1);
      else k.readX = k.x;
    }
  }
  if (k.penHold && k.penHold > 0) k.penHold -= DT;
  // ----- mid-dive: fly towards the committed spot, can't change direction -----
  if (k.dive !== 0) {
    k.diveT -= DT;
    const dx = k.diveX - k.x;
    const st = k.ph.diveSpeed * DT;
    k.x += Math.abs(dx) < st ? dx : Math.sign(dx) * st;
    k.lean = k.dive;
    if (k.diveT <= 0) k.recoverT = 0.7;
  } else if (manual) {
    // ----- you're in control of him -----
    if (manualKeeper(w, k, manual)) return null;
  } else {
    // ----- positioning -----
    if (k.react > 0) k.react -= DT;
    // where will the ball cross the line? (he reads the line of the shot, NOT the curl)
    // otherwise: on the line between the ball and the middle of the goal; from a tight angle, at his near post
    const dG = len(b.x, HALF_L - b.y) || 1;
    const front = clamp((HALF_L - b.y) / dG, 0, 1); // 1: straight in front, 0: on the byline
    let tx = b.x * Math.max(0.3, 1 - front);
    let tLine = Infinity;
    if (b.vy > 2) {
      tLine = (k.y - b.y) / b.vy;
      if (tLine > 0 && tLine < 2.5) tx = b.x + b.vx * tLine;
    }
    const reading = k.react <= 0;
    // a struck ball: take one read of its line, then adjust only slowly as it bends
    if (b.struck && reading && tLine < 2.5) {
      if (!k.hasRead) { k.readX = tx; k.hasRead = true; }
      else {
        const st = tuning.keeperReadjust * DT;
        k.readX += clamp(tx - k.readX, -st, st);
      }
      tx = k.readX;
    }
    if (!reading || (k.penHold ?? 0) > 0) tx = k.x; // still reacting (or standing tall at a penalty): stand still
    tx = clamp(tx, -gw + 0.3, gw - 0.3);
    const distGoal = len(b.x, b.y - lineY);
    // the closer the ball, the further he comes off his line to narrow the angle (up to ~2 m)
    let ty = lineY - (clamp((28 - distGoal) * 0.04, 0, 0.9) + (b.struck ? 0 : clamp((9 - distGoal) * 0.15, 0, 0.6))) * front;
    // a man clean through on him: he comes off his line towards the ball to cut down the angle and
    // make himself big (a good keeper's out at about a third of the distance, up to 6 m; he stops
    // short of the man, so a slow approach can still go round or over him)
    if ((k === w.homeKeeper ? w.soloThem : w.soloUs) && !b.struck && !manual) {
      const ux = b.x / (distGoal || 1), uy = (b.y - lineY) / (distGoal || 1);
      const come = clamp(distGoal * 0.33, 0, Math.min(6, distGoal - 3.5));
      if (come > 0.5) { tx = ux * come; ty = lineY + uy * come; }
    }
    const dx = tx - k.x, dy = ty - k.y;
    const d = len(dx, dy);
    const maxStep = tuning.keeperSpeed * DT;
    if (d > 0.01) {
      const m = Math.min(1, maxStep / d);
      k.x += dx * m; k.y += dy * m;
      k.runPhase += Math.min(d, maxStep) * 2.1;
    }
    k.lean = clamp(dx * 0.5, -0.6, 0.6);

    // dive: only at a struck ball (never at a dribble), and as late as possible:
    // just enough time left to fly across to where it will cross the line
    if (reading && b.struck && b.vy > 8 && tLine > 0 && !((k.penHold ?? 0) > 0)) {
      const crossX = k.hasRead ? k.readX : b.x + b.vx * tLine;
      const gap = crossX - k.x;
      const across = Math.min(Math.abs(gap), tuning.keeperDiveAcross);
      const travel = across / k.ph.diveSpeed;
      if (Math.abs(gap) > k.ph.standReach * 0.9 && Math.abs(crossX) < gw + 0.6 && tLine <= travel + tuning.keeperDiveLead) {
        k.dive = Math.sign(gap);
        k.diveX = k.x + Math.sign(gap) * across;
        k.diveT = travel + 0.3; // stay stretched out as the ball arrives
        w.diveLog.push(tLine);
      }
    }
  }

  // ----- save / parry -----
  if (k.parryCool > 0 || b.vy <= 0) return null;
  const diving = k.dive !== 0;
  // still reacting (a close-range finish he hasn't read yet): only his body can stop it
  const reach = k.react > 0 && b.struck ? tuning.keeperBodyReach : diving ? k.ph.diveReach : k.ph.standReach;
  // a diving keeper's hands go high too, a little lower at full stretch; standing, he jumps to the bar
  const off0 = Math.abs(b.x - k.x);
  // (a penalty dive you chose: high gets to the top corner but not one along the floor; low the reverse)
  const hi = diving ? k.diveHigh ?? 0 : 0;
  const maxZ = diving ? (hi > 0 ? 2.62 - off0 * 0.18 : hi < 0 ? 1.25 : 2.5 - off0 * 0.45) : 2.45;
  const minZ = hi > 0 ? 0.55 : 0;
  const nearX = off0 < reach;
  const nearY = Math.abs(b.y - k.y) < 0.55;
  if (nearX && nearY && b.z < maxZ && b.z >= minZ) {
    const speed = len(b.vx, b.vy);
    w.saves++;
    w.aftertouchT = 0;
    w.events.push('save');
    const offset = Math.abs(b.x - k.x);
    // straight at him = held; at full stretch or very hard = parried
    const atBody = offset < 0.45 && b.z < 1.9;
    const catchable = atBody
      ? speed < k.ph.catchSpeed + 12
      : diving
        ? speed < k.ph.catchSpeed - 3 && offset < reach * 0.75
        : speed < k.ph.catchSpeed;
    if (!catchable) {
      // parry: at full stretch or over his head he turns it round the post / over the bar (a corner);
      // otherwise it's pushed wide or back out and stays live
      const side = Math.sign(b.x - k.x) || 1;
      const stretch = Math.abs(b.x - k.x) / Math.max(0.5, reach);
      const behind = b.z > 1.9 ? 0.7 : stretch > 0.6 ? 0.55 : 0.2;
      if (rand(w) < behind) {
        // aimed to cross the line clear of the post, or over the bar
        const over = b.z > 1.9;
        b.vy = 3 + rand(w) * 2;
        const tLine = Math.max(0.15, (HALF_L - b.y) / b.vy);
        const xLine = over ? b.x + (rand(w) - 0.5) * 2 : side * (gw + 0.7 + rand(w) * 2.5);
        b.vx = (xLine - b.x) / tLine;
        b.vz = over ? Math.max(4, (2.9 - b.z + 0.5 * GRAVITY * tLine * tLine) / tLine) : 1.5;
        say(w, over ? 'TIPPED OVER!' : 'TURNED ROUND THE POST!');
      } else {
        b.vx = side * 4 + b.vx * 0.2;
        b.vy = -Math.abs(b.vy) * 0.22;
        b.vz = 2.5;
        say(w, 'PARRIED!');
      }
      b.spin = 0;
      k.parryCool = 0.45;
      b.struck = false;
    } else {
      k.holding = true;
      k.holdT = 1.1;
      w.passTarget = null;
      k.dive = 0; k.recoverT = 0;
      w.catches++;
      say(w, 'SAVED!');
    }
  }
  return null;
}

const POST_R = 0.06;
/** when the ball last came off the woodwork (so a goal straight after is called 'in off the post') */
const inOff = (w: World) => w.t - (w.woodT ?? -9) < 0.6;
/** the ball against the posts and the crossbar during the last step: bounce it off, and say so */
function hitWoodwork(w: World): boolean {
  const b = w.ball;
  const gw = PITCH.goalWidth / 2, gh = PITCH.goalHeight, R = BALL_R + POST_R;
  const x0 = b.x - b.vx * DT, y0 = b.y - b.vy * DT, z0 = b.z - b.vz * DT;
  for (const end of w.match ? [1, -1] : [1]) {
    const line = end * HALF_L;
    // (heading out of the goal, it's the inside of the net's business, not ours)
    if (b.vy * end <= 0) continue;
    // the posts: the closest the ball's centre came to each one on its way
    for (const px of [-gw, gw]) {
      // first contact: where along the step the centre first comes within R of the post's axis
      const dx = b.x - x0, dy = b.y - y0, fx = x0 - px, fy = y0 - line;
      const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - R * R;
      let t: number;
      if (C <= 0) t = 0; // (already touching at the start of the step)
      else {
        const disc = B * B - 4 * A * C;
        if (A < 1e-9 || disc < 0) continue;
        t = (-B - Math.sqrt(disc)) / (2 * A);
        if (t < 0 || t > 1) continue;
      }
      const cx = x0 + dx * t, cy = y0 + dy * t, cz = z0 + (b.z - z0) * t;
      if (cz > gh + BALL_R) continue;
      let nx = cx - px, ny = cy - line;
      const d = len(nx, ny);
      if (d < 1e-4) { nx = 0; ny = -end; } else { nx /= d; ny /= d; }
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) continue;
      // put it back where it touched, and bounce it off the round post (a glancing blow keeps
      // most of its pace; a square one comes back slower)
      b.x = px + nx * R; b.y = line + ny * R; b.z = Math.max(0, cz);
      b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny;
      b.spin *= 0.4;
      w.events.push('post');
      w.woodT = w.t;
      say(w, 'OFF THE POST!');
      return true;
    }
    // the crossbar: where it crossed the goal line, between the posts, at the bar's height
    if ((y0 - line) * (b.y - line) <= 0 && y0 !== b.y) {
      const t = (line - y0) / (b.y - y0);
      const cx = x0 + (b.x - x0) * t, cz = z0 + (b.z - z0) * t;
      if (Math.abs(cx) < gw && Math.abs(cz - gh) < R) {
        b.x = cx; b.y = line - end * R; b.z = cz;
        b.vy = -b.vy * 0.6;
        b.vz = cz < gh ? -Math.abs(b.vz) * 0.5 - 1 : Math.abs(b.vz) * 0.5 + 0.5;
        w.events.push('post');
        w.woodT = w.t;
        say(w, end > 0 ? 'CROSSBAR!' : 'OFF THE BAR!');
        return true;
      }
    }
  }
  return false;
}

function checkGoalAndOut(w: World) {
  const b = w.ball;
  if (w.resetT > 0) return;
  const gw = PITCH.goalWidth / 2;

  // posts and crossbar at the attacking end (and at yours, in a match). Tested along the whole
  // path the ball took this step, not just where it ended up: a hard shot moves half a metre a
  // step and would otherwise jump straight through a post (and count as a goal, or as out).
  if (hitWoodwork(w)) return;
  if (w.phase === 'pens' && (b.y > HALF_L || b.y < -HALF_L)) {
    const so = w.shootout;
    const end: Side = b.y > HALF_L ? 'us' : 'them';
    if (so && so.live && !so.scored && end === so.turn && Math.abs(b.x) < gw && b.z < PITCH.goalHeight) {
      so.scored = true; b.inNet = true;
      w.events.push(end === 'us' ? 'sogoal' : 'soconceded');
    }
    return;
  }
  if (b.y > HALF_L || b.y < -HALF_L) {
    // straight in from a throw-in, nobody touched it: no goal (goal kick, or a corner if it's your own net)
    // straight into his own team's net from a free kick / corner / kick-off: corner to the other side
    const ownNet = w.kickNoTouch && (w.kickNoTouch.team === 'us' ? b.y < -HALF_L : b.y > HALF_L);
    if (w.match && (w.throwNoTouch || ownNet) && Math.abs(b.x) < gw && b.z < PITCH.goalHeight) {
      if (ownNet) { out(w); say(w, 'NO GOAL: STRAIGHT FROM A SET PIECE', 1.6); return; }
      out(w);
      say(w, 'NO GOAL: STRAIGHT FROM A THROW-IN', 1.6);
      return;
    }
    if (b.y > HALF_L && Math.abs(b.x) < gw && b.z < PITCH.goalHeight) {
      // an offside man blocking the keeper's view of it: no goal
      if (offsideScreen(w, 'us')) { say(w, 'NO GOAL: OFFSIDE', 1.8); return; }
      w.goals++;
      w.events.push('goal');
      w.celebrate = { side: 'us', scorer: w.kicker ?? w.player, t: w.t };
      say(w, inOff(w) ? 'IN OFF THE POST! GOAL!' : 'GOAL!', 2);
      w.resetT = 2.2;
      b.spin *= 0.3;
      b.inNet = true;
      w.restart = { kind: 'kickoff', team: 'them', x: 0, y: 0 };
      return;
    }
    if (w.match && b.y < -HALF_L && Math.abs(b.x) < gw && b.z < PITCH.goalHeight) {
      if (offsideScreen(w, 'them')) { say(w, 'NO GOAL: OFFSIDE', 1.8); return; }
      w.against++;
      w.events.push('conceded');
      w.celebrate = { side: 'them', scorer: w.lastOppShooter, t: w.t };
      if (w.lastShotMove) w.moveGoals[w.lastShotMove] = (w.moveGoals[w.lastShotMove] ?? 0) + 1;
      say(w, inOff(w) ? `IN OFF THE POST! ${w.oppShort} SCORE` : `${w.oppShort} SCORE`, 2);
      w.resetT = 2.2;
      b.spin *= 0.3;
      b.inNet = true;
      w.restart = { kind: 'kickoff', team: 'us', x: 0, y: 0 };
      return;
    }
    out(w);
    return;
  }
  if (Math.abs(b.x) > HALF_W + 0.2) out(w);
}

function out(w: World) {
  w.events.push('out');
  w.resetT = 1;
  if (!w.match) { say(w, 'OUT', 1); return; }
  const b = w.ball;
  const other: Side = w.lastTouch === 'us' ? 'them' : 'us';
  if (Math.abs(b.y) > HALF_L) {
    const end = Math.sign(b.y); // +1: their goal line, -1: yours
    const defenders: Side = end > 0 ? 'them' : 'us';
    if (w.lastTouch !== defenders) {
      w.restart = { kind: 'goalkick', team: defenders, x: (b.x >= 0 ? 1 : -1) * 5, y: end * (HALF_L - 5.5) };
      say(w, 'GOAL KICK', 1);
    } else {
      const sx = b.x >= 0 ? 1 : -1;
      w.restart = { kind: 'corner', team: other, x: sx * (HALF_W - 0.5), y: end * (HALF_L - 0.5) };
      say(w, 'CORNER', 1.2);
    }
  } else {
    const sx = Math.sign(b.x) || 1;
    // where it crossed the line (it's a little past it by now)
    let cy = b.y;
    if (Math.abs(b.vx) > 0.5) cy = b.y - b.vy * ((Math.abs(b.x) - HALF_W) / Math.abs(b.vx));
    w.restart = { kind: 'throw', team: other, x: sx * HALF_W, y: clamp(cy, -HALF_L + 1, HALF_L - 1) };
    say(w, other === 'us' ? 'THROW-IN' : `THROW-IN ${w.oppShort}`, 1);
  }
}

// =====================================================================================
// The opposition: three defenders, each defending the way his style says.
// Everything is decided by ratings + a seeded random roll, so a replay is identical.
// =====================================================================================

/** seeded 0..1 (mulberry32) */
function rand(w: World) {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const has = (p: Player, name: TraitName) => p.profile.traits.find((t) => t.name === name);
const inBox = (x: number, y: number) => y > HALF_L - 16.5 && y < HALF_L && Math.abs(x) < 20.16;

/** the goal they defend */
const GOAL = { x: 0, y: HALF_L };

/** a point d metres from (x, y) towards their goal */
function goalSide(x: number, y: number, d: number) {
  const gx = GOAL.x - x, gy = GOAL.y - y;
  const l = len(gx, gy) || 1;
  return { x: x + (gx / l) * d, y: y + (gy / l) * d };
}

/** your player who has the ball at his feet, if any */
export function ourCarrier(w: World): Player | null {
  const b = w.ball;
  if (b.struck || held(w) || w.oppCarrier || b.z > 0.6) return null;
  return len(b.x - w.player.x, b.y - w.player.y) < w.player.ph.dribbleRange + 0.6 ? w.player : null;
}

/** where a defender stands when he isn't pressing: depends on his style */
function defendSpot(w: World, d: Player) {
  const b = w.ball;
  const style = d.profile.style;
  let x: number, y: number;
  if (style === 'Stopper') {
    // marks the striker tight, goal-side
    const s = w.team.find((t) => t.slot === 9) ?? w.team[w.team.length - 1];
    const g = goalSide(s.x, s.y, 1.6);
    x = g.x + (b.x - s.x) * 0.15; y = g.y;
  } else if (style === 'Cover Defender') {
    // the last man: deeper than every attacker, shading towards the ball
    let deepest = -Infinity;
    for (const t of w.team) deepest = Math.max(deepest, t.y);
    x = clamp(b.x * 0.35, -12, 12);
    y = Math.max(deepest + 3.5, b.y + 12);
  } else if (style === 'Target Man') {
    // their outlet: hangs on your side of the ball, waiting for the counter
    x = clamp(b.x * 0.3, -10, 10); y = clamp(b.y - 12, -HALF_L + 14, 14);
    return { x, y };
  } else {
    // Destroyer: screens in front of the defence, between ball and goal
    const g = goalSide(b.x, b.y, 4.5);
    x = g.x; y = g.y;
  }
  return { x: clamp(x, -HALF_W + 1, HALF_W - 1), y: clamp(y, -HALF_L + 8, HALF_L - 2.5) };
}

/** how far from the ball carrier he'll come out to press him */
function pressRange(d: Player, c: Player) {
  const a = d.profile.attrs;
  switch (d.profile.style) {
    case 'Destroyer': return at11(a.workRate, 5, 10, 17) * (d.energy > 0 ? 1 : 0.6);
    case 'Stopper': return c.y > HALF_L - 30 ? 12 : 4.5; // steps out when you get near his box
    case 'Target Man': return 4;
    // the cover man holds the line, then steps in once you're near his box
    default: return c.y > HALF_L - 28 ? 9 : 3.5;
  }
}
/** local copy of the profile's 1–11–20 mapping */
function at11(r: number, lo: number, mid: number, hi: number) {
  const v = clamp(r, 1, 20);
  return v <= 11 ? lo + ((mid - lo) * (v - 1)) / 10 : mid + ((hi - mid) * (v - 11)) / 9;
}

/**
 * Where to slide a through ball for your runner: into the space beyond their line on his run, through
 * the widest gap in it (a few spots either side of his line of running, the one that passes furthest
 * from any of theirs). `margin` < 0: nothing's on (it would go straight at one of them).
 */
export function throughSpot(w: World, passer: Player, runner: Player, channelX: number) {
  const line = offsideLine(w, 'us');
  const sy = Math.min(Math.max(line + 7, runner.y + 6), HALF_L - 10);
  const base = runner.x * 0.5 + channelX * 0.5;
  let best = { x: clamp(base, -HALF_W + 5, HALF_W - 5), y: sy, margin: -Infinity };
  for (const off of [0, -3, 3, -6, 6]) {
    const sx = clamp(base + off, -HALF_W + 5, HALF_W - 5);
    if (len(sx - runner.x, sy - runner.y) > 16) continue;
    const dx = sx - passer.x, dy = sy - passer.y, d = len(dx, dy) || 1;
    let m = Infinity;
    for (const o of [...w.opp, w.keeper]) {
      const along = ((o.x - passer.x) * dx + (o.y - passer.y) * dy) / d;
      if (along < 1 || along > d + 2) continue;
      // (how far he is from the ball's path, less the ground he can make across it before it's past him)
      const off2 = Math.abs((o.x - passer.x) * dy - (o.y - passer.y) * dx) / d;
      m = Math.min(m, off2 - (1.3 + along * 0.06));
    }
    const sc = m - Math.abs(off) * 0.15;
    if (sc > best.margin) best = { x: sx, y: sy, margin: sc };
  }
  return best;
}

/**
 * A ball played in behind: the defenders near the runner were facing the ball (that's how you
 * defend), so they need a moment to read it and turn before they can chase. A good positional
 * defender reads it sooner; one already turned and running back loses nothing.
 */
function caughtFacing(defs: Player[], runner: Player, dir: number, slow = 1) {
  for (const d of defs) {
    if (len(d.x - runner.x, d.y - runner.y) > 14) continue;
    // already facing his own goal and going back: no turn to make
    const goingBack = d.vy * dir > 2 && d.fy * dir > 0.3;
    if (goingBack) continue;
    const facingBall = -d.fy * dir; // 1: square on to the play
    d.reactT = clamp(0.22 + 0.2 * Math.max(0, facingBall) - (d.profile.attrs.positioning - 10) * 0.012, 0.12, 0.42) * slow;
  }
}

function moveDefender(d: Player, tx: number, ty: number, maxSp: number) {
  if (d.reactT && d.reactT > 0) { d.reactT -= DT; maxSp *= 0.3; }
  if (moveWorld && moveWorld.oppCarrier !== d) maxSp *= trackBackMul(moveWorld, d, 'them', tx, ty);
  if (ctl && d === ctl.man) {
    // the second player's man goes where his stick says; with the ball and the stick let go, he
    // stands on it (without it, he takes up his position like the others)
    const carrying = ctl.w.oppCarrier === d;
    if (ctl.moving) { tx = d.x + ctl.x * 5; ty = d.y + ctl.y * 5; maxSp = topSpeed(d) * (carrying ? tuning.dribbleSpeed * 0.97 : 1); }
    else if (carrying) { tx = d.x; ty = d.y; }
  }
  const dx = tx - d.x, dy = ty - d.y;
  const dist = len(dx, dy);
  let want = Math.min(maxSp, dist * 2.2);
  // (no sprinting backwards: he turns to run. Not player 2's man: he steers him)
  if (!(ctl && d === ctl.man) && dist > 0.05) want = Math.min(want, facingCap(d, dx, dy, topSpeed(d)));
  const tvx = dist > 0.05 ? (dx / dist) * want : 0;
  const tvy = dist > 0.05 ? (dy / dist) * want : 0;
  const a = Math.min(1, d.ph.accel * DT);
  d.vx += (tvx - d.vx) * a; d.vy += (tvy - d.vy) * a;
}

// ---------- two players: the second human plays for Rovers ----------
/** the man the second player is steering this step (null: the computer plays them all) */
let ctl: { man: Player; x: number; y: number; moving: boolean; w: World } | null = null;
/** the world being stepped (for the movement helpers that aren't handed it) */
let moveWorld: World | null = null;
let forceTackle = false;

function pickP2Man(w: World) {
  if (!w.p2 || !w.match) { w.p2Man = null; w.p2Charge = -1; return; }
  const b = w.ball;
  let man: Player | null = null;
  if (w.oppCarrier) man = w.oppCarrier;
  else if (b.struck && w.lastTouch === 'them' && w.oppPassTarget && w.opp.includes(w.oppPassTarget)) man = w.oppPassTarget;
  else if (!b.struck && w.lastTouch === 'us' && len(b.x - w.player.x, b.y - w.player.y) < 1.3) {
    // you have it: he gets the Rovers man who can get in your way soonest (not just the nearest, who may be behind you)
    const c = w.player;
    const cur = w.p2Man && w.opp.includes(w.p2Man) ? w.p2Man : null;
    const curT = cur ? cutOffTime(cur, c, HALF_L) : Infinity;
    let best = cur, bt = curT;
    for (const d of w.opp) { const t = cutOffTime(d, c, HALF_L); if (t < bt) { bt = t; best = d; } }
    const near = cur && len(cur.x - c.x, cur.y - c.y) < 2.2 && cur.y > c.y - 0.4;
    man = !cur || (!near && best !== cur && bt < curT - tuning.defSwitchMargin) ? best : cur;
  } else {
    let best: Player | null = null, bd = Infinity;
    for (const d of w.opp) { const dd = len(d.x - b.x, d.y - b.y); if (dd < bd) { bd = dd; best = d; } }
    const cur = w.p2Man && w.opp.includes(w.p2Man) ? w.p2Man : null;
    // (he stays on the same man until another is clearly nearer, so it doesn't flicker)
    man = !cur || (best && best !== cur && len(cur.x - b.x, cur.y - b.y) - bd > 2.5) ? best : cur;
  }
  if (man !== w.oppCarrier) w.p2Charge = -1;
  w.p2Man = man;
}

/** where the second player's pass goes: the team-mate most in line with his stick (or the way he faces) */
function p2Target(w: World, c: Player) {
  const p2 = w.p2!;
  let dx = p2.x, dy = p2.y;
  if (len(dx, dy) < 0.15) { dx = c.fx; dy = c.fy; }
  const dl = len(dx, dy) || 1; dx /= dl; dy /= dl;
  let best: Player | null = null, bs = -Infinity;
  for (const t of w.opp) {
    if (t === c) continue;
    const ox = t.x - c.x, oy = t.y - c.y, d = len(ox, oy) || 1;
    const cos = (ox * dx + oy * dy) / d;
    if (cos < 0.35 || d > 55) continue;
    const s = cos * 3 - d / 30;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

/** the second player on the ball: tap to pass, hold to shoot (or a long ball, out of range) */
function p2Carry(w: World, c: Player) {
  const p2 = w.p2!;
  if (w.p2Press) w.p2Charge = 0;
  if (w.p2Charge < 0) return;
  if (p2.button && w.p2Charge < tuning.maxHold) { w.p2Charge += DT; return; }
  const hold = w.p2Charge;
  w.p2Charge = -1;
  const toGoal = len(c.x, c.y + HALF_L);
  if (hold >= tuning.tapTime && toGoal < 32) { w.lastShotMove = 'p2'; oppShoot(w, c, false); return; }
  const t = p2Target(w, c);
  if (t) { oppPass(w, c, t, hold >= tuning.tapTime); return; }
  // nobody that way: a big kick up the pitch the way he's facing
  const sx = len(p2.x, p2.y) > 0.15 ? p2.x : c.fx, sy = len(p2.x, p2.y) > 0.15 ? p2.y : c.fy;
  const sl = len(sx, sy) || 1;
  oppClearDir(w, c, sx / sl, sy / sl);
}

function stepOpponents(w: World) {
  const b = w.ball;
  if (w.oppGrace > 0) w.oppGrace -= DT;
  if (w.challengeCool > 0) w.challengeCool -= DT;
  // you kicked it: any set-piece standoff is over
  if (w.events.some((e) => e === 'pass' || e === 'shot' || e === 'volley' || e === 'header')) { w.oppGrace = Math.min(w.oppGrace, 0.2); w.penalty = false; }

  for (const d of w.opp) {
    if (d.tackleCool > 0) d.tackleCool -= DT;
    if (d.stunT > 0) d.stunT -= DT;
    if (d.slideAnim > 0) d.slideAnim -= DT;
    if (d.kickAnim > 0) d.kickAnim -= DT;
    // (every one of their animations runs out too: a volley, a header or a touch held for ever
    //  left a Rovers man running about with his leg and arms in the air)
    if (d.touchAnim > 0) d.touchAnim -= DT;
    if (d.volleyAnim > 0) d.volleyAnim -= DT;
    if (d.headerAnim > 0) d.headerAnim -= DT;
    if (d.throwAnim > 0) d.throwAnim -= DT;
    if (d.touchAnim > 0) d.touchAnim -= DT;
  }

  if (w.match) pressTriggers(w);
  // the second player presses near your man on the ball: his man goes in (a slide from further out)
  if (ctl && w.p2Press && !w.oppCarrier) {
    const car = ourCarrier(w);
    if (car && len(car.x - ctl.man.x, car.y - ctl.man.y) < 2.6) { forceTackle = true; try { tryTackle(w, ctl.man, car); } finally { forceTackle = false; } }
  }
  if (w.oppCarrier) { stepOppCarrier(w); return; }
  if (w.match && ((w.lastTouch === 'them' && b.struck) || w.keeper.holding)) { stepOppSupport(w); return; }

  interceptions(w);

  const carrier = ourCarrier(w);
  // who presses: up to two, the closest first, each only within his style's range
  const pressers = new Set<Player>();
  if (carrier && !held(w) && w.oppGrace <= 0 && w.match) {
    for (const d of matchPressers(w, carrier)) pressers.add(d);
  } else if (carrier && !held(w) && w.oppGrace <= 0) {
    const cand = w.opp
      .filter((d) => d.stunT <= 0 && len(d.x - carrier.x, d.y - carrier.y) < pressRange(d, carrier))
      .sort((p1, p2) => len(p1.x - carrier.x, p1.y - carrier.y) - len(p2.x - carrier.x, p2.y - carrier.y));
    for (const d of cand.slice(0, 2)) pressers.add(d);
  }
  // a loose ball nobody has: the nearest defender goes for it if he's closer than your players
  let chaser: Player | null = null;
  if (!carrier && !b.struck && !held(w) && b.z < 1 && w.oppGrace <= 0) {
    let best = Infinity;
    for (const d of w.opp) {
      if (d.stunT > 0) continue;
      const t = timeToBall(d, b);
      if (t < best) { best = t; chaser = d; }
    }
    let ours = Infinity;
    for (const t of w.team) ours = Math.min(ours, timeToBall(t, b));
    if (best > ours + 0.4 || best > 2.5) chaser = null;
  }

  // the second defender: covers the first, behind him at an angle on the inside
  let cover: Player | null = null, coverAt: { x: number; y: number } | null = null;
  if (w.match && carrier && pressers.size && !held(w)) {
    const first = [...pressers][0];
    // (if the first man is level or beaten, cover off the carrier: off the first man would be on top of the ball)
    coverAt = first.y > carrier.y + 1 ? coverSpot(first, GOAL) : goalSide(carrier.x, carrier.y, 6);
    let bd = 16;
    for (const d of w.opp) {
      if (pressers.has(d) || chaser === d || d.stunT > 0 || themXI(w)[d.slot]?.role === 'ST') continue;
      if (d.y < carrier.y - 3) continue; // must be goal side to cover
      // a man who's marking someone stays with him unless nobody else can cover
      const dd = len(d.x - coverAt.x, d.y - coverAt.y) + (zoneMarkFor(w, d) ? 6 : 0);
      if (dd < bd) { bd = dd; cover = d; }
    }
  }
  // their block: everyone's spot first, then make room (pressers, the chaser, the cover and markers stay put)
  const blocks = new Map<Player, { x: number; y: number }>();
  const lineMen = new Set(backLineOf(w, 'them'));
  const lineSpots = new Map<Player, { x: number; y: number }>();
  if (w.match) {
    const fixed: { x: number; y: number }[] = [];
    for (const d of w.opp) {
      if (d.stunT > 0) { fixed.push({ x: d.x, y: d.y }); continue; }
      if (pressers.has(d) || chaser === d) { fixed.push({ x: d.x, y: d.y }); continue; }
      if (cover === d && coverAt) { fixed.push(coverAt); continue; }
      const s = blockSpot(w, d);
      // (markers, and the back line holding its line, stay put; the rest make room round them)
      if (manMarkFor(w, d) || zoneMarkFor(w, d)) fixed.push(s);
      else if (lineMen.has(d)) lineSpots.set(d, { ...s });
      else blocks.set(d, { ...s });
    }
    // a man of the line whose spot is on top of a presser, the cover or a marker slides along the
    // line (sideways, keeping its height) rather than standing on him
    for (const [d, s2] of lineSpots) {
      for (const f of fixed) {
        const dx = s2.x - f.x;
        if (Math.abs(dx) < 3 && Math.abs(s2.y - f.y) < 3) s2.x = f.x + (dx >= 0 ? 3 : -3);
      }
      s2.x = clamp(s2.x, -HALF_W + 1, HALF_W - 1);
      fixed.push(s2);
      void d;
    }
    if (carrier) fixed.push({ x: carrier.x, y: carrier.y });
    spreadSpots(blocks, fixed, 6);
  }

  // where the men off the ball are heading this step: the next one picks a spot clear of them (two
  // markers on two attackers standing together don't end up on top of each other)
  const taken: { x: number; y: number }[] = [];
  const clearOf = (x: number, y: number) => {
    const GAP = 2.4;
    for (const t of taken) {
      const dx = x - t.x, dy = y - t.y, dd = len(dx, dy);
      if (dd >= GAP) continue;
      // (stand off sideways: across the pitch, the side he's already on)
      const nx = dd > 1e-3 ? dx / dd : x >= t.x ? 1 : -1, ny = dd > 1e-3 ? dy / dd : 0;
      x = t.x + nx * GAP; y = t.y + ny * GAP;
    }
    return { x: clamp(x, -HALF_W + 0.5, HALF_W - 0.5), y };
  };
  for (const d of w.opp) {
    const a = d.profile.attrs;
    // better Positioning: reacts to the play sooner
    const tau = at11(a.positioning, 0.7, 0.32, 0.12);
    let tx: number, ty: number, maxSp: number;
    const pressing = pressers.has(d);
    let engaged = false;
    if (!pressing) d.containT = 0;
    d.why = pressing ? 'press' : chaser === d ? 'chase' : 'block';
    if (d.stunT > 0) {
      // off balance: stumbles on, slowing down
      d.vx *= 0.94; d.vy *= 0.94;
      tx = d.x; ty = d.y; maxSp = 0;
      d.why = 'stunned';
    } else if (pressing && carrier) {
      // the first defender: close him down, then contain (goal side, at jockey distance, showing him
      // away from danger) and only go in when there's a moment
      const dc = len(d.x - carrier.x, d.y - carrier.y);
      // he's got past (or is level, racing him with the ball out in front): get back goal side,
      // or stick a leg in. Running alongside "jockeying" a man who's through never stops him.
      const beaten = d.y < carrier.y - 0.5 || (d.y < b.y - 0.2 && dc < 2.5 && len(carrier.vx, carrier.vy) > 4);
      const coverNear = !!cover && len(cover.x - carrier.x, cover.y - carrier.y) < 10;
      if (beaten) {
        const lead = Math.min(0.5, dc / 12);
        const g = goalSide(carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead, 2.5);
        tx = g.x; ty = g.y; d.why = 'chase back';
        // beaten: if he can still reach it he'll stick a leg in (or slide) from behind (that's where fouls come from)
        engaged = true;
      } else if (dc > jockeyDist(d, carrier) + 4) {
        // close down fast, then slow as you get there (don't arrive at full speed and get sold)
        const cs = containSpot(d, carrier, GOAL, b);
        const g = goalSide(cs.x, cs.y, 1.5);
        tx = g.x; ty = g.y; d.why = 'close down';
      } else if (engageNow(w, d, carrier, GOAL, w.oppPressT > 0, coverNear)) {
        tx = b.x; ty = b.y; engaged = true; d.why = 'tackle';
      } else {
        const cs = containSpot(d, carrier, GOAL, b);
        tx = cs.x; ty = cs.y; d.why = 'jockey';
        // a sharp change of direction right in front of him can wrong-foot him (agility against agility)
        d.faintCool = Math.max(0, (d.faintCool ?? 0) - DT);
        if (carrier.turnHeat > 1.1 && dc < 3.2 && d.faintCool <= 0) {
          d.faintCool = 0.8;
          const ca = carrier.profile.attrs, da = d.profile.attrs;
          const pSold = clamp(0.3 + (ca.agility - da.agility) * 0.03 + (ca.ballControl - 11) * 0.015 + (has(carrier, 'Technical') ? 0.08 : 0) - (has(d, 'Jockey') ? 0.1 : 0), 0.08, 0.7);
          if (rand(w) < pSold) { d.stunT = 0.22; d.why = 'wrong-footed'; }
        }
      }
      maxSp = topSpeed(d);
      d.tgtX = tx; d.tgtY = ty; // pressing: no lag
    } else if (cover === d && coverAt) {
      tx = coverAt.x; ty = coverAt.y; maxSp = topSpeed(d);
      d.tgtX = tx; d.tgtY = ty; d.why = 'cover';
    } else if (chaser === d) {
      const look = 0.3;
      tx = b.x + b.vx * look; ty = b.y + b.vy * look;
      maxSp = topSpeed(d);
      d.tgtX = tx; d.tgtY = ty;
    } else {
      let s = w.match ? blocks.get(d) ?? lineSpots.get(d) ?? blockSpot(w, d) : defendSpot(w, d);
      if (w.match) s = zoneSpot(w, 'them', d, s.x, s.y, 'shape-def');
      // a pass in flight he can read: step into its path
      const cut = readPass(w, d);
      if (cut) { s = cut; d.why = 'read-pass'; }
      // a marker goes with his man (no lag, at full speed, reading where he's going); the rest drift into shape
      const man = w.match && !cut ? (manMarkFor(w, d) ?? zoneMarkFor(w, d)) : null;
      if (man) {
        const c = clearOf(s.x + man.vx * 0.3, s.y + man.vy * 0.3);
        d.tgtX = c.x; d.tgtY = c.y; d.why = 'mark-' + attackerType(man);
      } else if (cut) {
        d.tgtX = s.x; d.tgtY = s.y; // reading a pass: straight there
      } else {
        const kk = Math.min(1, DT / tau);
        d.tgtX += (s.x - d.tgtX) * kk; d.tgtY += (s.y - d.tgtY) * kk;
      }
      if (!cut) { const c = clearOf(d.tgtX, d.tgtY); d.tgtX = c.x; d.tgtY = c.y; taken.push(c); }
      tx = d.tgtX; ty = d.tgtY;
      const far = len(tx - d.x, ty - d.y);
      maxSp = cut || man ? topSpeed(d) : far > 6 ? topSpeed(d) * 0.85 : 5;
      // you've got it: back behind the ball (or counter-press, or stay up as the outlet)
      if (!cut && !man && !(ctl && ctl.man === d)) {
        const tr = transitionTarget(w, 'them', d, { x: tx, y: ty });
        if (tr) { tx = tr.x; ty = tr.y; maxSp = tr.sp; d.why = tr.why; d.tgtX = tx; d.tgtY = ty; }
      }
      // set piece: keep 9 m away
      if (w.oppGrace > 0) {
        const db = len(d.x - b.x, d.y - b.y);
        if (db < 9.15) { const g = goalSide(b.x, b.y, 9.3); tx = g.x + (d.x - g.x) * 0.3; ty = g.y; maxSp = 6; }
        if (w.penalty) ty = Math.min(ty, HALF_L - 17.5);
      }
    }
    if (d.stunT <= 0) moveDefender(d, tx, ty, maxSp);
    d.x = clamp(d.x + d.vx * DT, -HALF_W - 2, HALF_W + 2);
    d.y = clamp(d.y + d.vy * DT, -HALF_L - 2, HALF_L + 1);
    useEnergy(d);
    trackTurning(d);
    const sp = len(d.vx, d.vy);
    d.runPhase += sp * DT * 2.1;
    // face the ball (defenders watch it), or where they're running when sprinting away from it;
    // within 15 m of the ball he drops off side-on, still facing it (unless he's flat out recovering)
    // (and a man sprinting back to get behind the ball, or wanting to, turns and runs: it's quicker)
    let fx = b.x - d.x, fy = b.y - d.y;
    const nearBall = len(fx, fy) < 15 && sp < topSpeed(d) * 0.9;
    const wantsBack = d.why === 'recover' || d.why === 'chase back' || d.why === 'outlet' || (len(d.tgtX - d.x, d.tgtY - d.y) > 6 && ((d.tgtX - d.x) * fx + (d.tgtY - d.y) * fy) < 0);
    if (wantsBack && len(fx, fy) > 5) { fx = d.tgtX - d.x; fy = d.tgtY - d.y; }
    else if (sp > 4 && !nearBall && (fx * d.vx + fy * d.vy) < 0) { fx = d.vx; fy = d.vy; }
    const fl = len(fx, fy) || 1;
    const tr = Math.min(1, 9 * DT);
    d.fx += (fx / fl - d.fx) * tr; d.fy += (fy / fl - d.fy) * tr;
    const nl = len(d.fx, d.fy) || 1; d.fx /= nl; d.fy /= nl;

    // he only goes for it when he's chosen his moment (or the man runs the ball into him)
    if (pressing && carrier && (engaged || len(b.x - d.x, b.y - d.y) < 0.75)) tryTackle(w, d, carrier);
    else d.jockeyT = 0;
    if (chaser === d && d.slideAnim <= 0 && !w.oppCarrier && !b.struck && b.z < 0.5 && len(b.x - d.x, b.y - d.y) < 0.65) {
      // nobody on it: he collects it
      gainBall(w, d);
      w.events.push('steal');
      say(w, `${w.oppShort} BALL`, 1);
    }
  }
}

/** If he can get into the path of the pass in flight, the spot to run to. */
function readPass(w: World, d: Player) {
  const b = w.ball;
  if (!b.struck || w.lastKick !== 'pass' || d.tried === w.kickId) return null;
  const sp = len(b.vx, b.vy);
  if (sp < 3) return null;
  // he has to see it go first: a reaction time, shorter for a good reader of the game
  if (w.kickerCool > 0.35 - at11(d.profile.attrs.positioning, 0.32, 0.22, 0.14)) return null;
  const ux = b.vx / sp, uy = b.vy / sp;
  const along = (d.x - b.x) * ux + (d.y - b.y) * uy;
  if (along < 0.5) return null; // already past him
  const px = b.x + ux * along, py = b.y + uy * along;
  const off = len(d.x - px, d.y - py);
  const a = d.profile.attrs;
  const i = has(d, 'Interceptor');
  const read = at11(a.positioning, 1.2, 2.6, 4.2) + (i ? (i.plus ? 1.6 : 1) : 0);
  // can he get there before the ball?
  if (off > read || off / topSpeed(d) > along / sp + 0.15) return null;
  return { x: px, y: py };
}

/** each defender gets one go at every pass / shot that comes within reach of him */
function interceptions(w: World) {
  const b = w.ball;
  if (!b.struck || held(w) || w.kickerCool > 0.3 || w.lastTouch === 'them') return;
  for (const d of w.opp) {
    if (d.tried === w.kickId || d.stunT > 0) continue;
    if (w.wallT > 0 && w.wall.includes(d)) continue; // the wall blocks it as a wall (setPieceAfter)
    const a = d.profile.attrs;
    const i = has(d, 'Interceptor');
    // the Interceptor reads passes; the Blocker gets his body in the way of shots
    const high = b.z > 0.9;
    // a cross into his box: the defenders attack it (most crosses are cleared)
    const boxCross = high && w.lastKick === 'pass' && b.y > HALF_L - 18 && Math.abs(b.x) < 20;
    // how far he can get a foot (a stretched leg, a lunge) or his head to it
    const reach = (w.lastKick === 'shot' ? 0.95 + (has(d, 'Blocker') ? 0.3 : 0) : 1.15 + (i ? (i.plus ? 0.4 : 0.25) : 0)) + (a.positioning - 11) * 0.02 +
      (boxCross ? 0.7 + (d.profile.attrs.heading - 11) * 0.03 : 0);
    if (b.z > (high ? d.ph.headerTop : 0.9)) continue;
    // judge it where the ball passes closest to him (not the first frame it comes within reach)
    const sp = len(b.vx, b.vy);
    const rx = d.x - b.x, ry = d.y - b.y;
    const tStar = sp > 0.5 ? (rx * b.vx + ry * b.vy) / (sp * sp) : 0;
    if (tStar > DT) { if (len(rx, ry) > 0.35) continue; } // still coming: wait for its nearest point
    const cx = b.x + b.vx * Math.max(0, tStar), cy = b.y + b.vy * Math.max(0, tStar);
    const dist = len(d.x - cx, d.y - cy);
    if (dist > reach) continue;
    d.tried = w.kickId;
    // right at him he can hardly miss it; at full stretch it's a toe-poke at best
    const close = clamp((reach - dist) / Math.max(0.3, reach - 0.35), 0, 1);
    const u = rand(w);
    if (w.lastKick === 'shot') {
      // a shot through him: he throws himself in front of it
      const bl = has(d, 'Blocker');
      const pBlock = clamp(0.42 + (a.positioning - 11) * 0.02 + (bl ? 0.2 : 0) - (high ? 0.15 : 0), 0.1, 0.85);
      if (u < pBlock) {
        const v = rand(w);
        if (rand(w) < 0.4) {
          // deflected on, wide of the goal: usually a corner
          b.vx = (v < 0.5 ? -1 : 1) * (4 + v * 6) + b.vx * 0.2; b.vy = Math.abs(b.vy) * 0.45 + 2;
          b.vz = 1 + v * 3;
        } else {
          b.vx = -b.vx * 0.2 + (v - 0.5) * 10; b.vy = -Math.abs(b.vy) * 0.25 - 1;
          b.vz = 1.5 + v * 4;
        }
        b.spin = 0;
        b.struck = false; w.lastKick = null; w.aftertouchT = 0;
        d.touchAnim = 0.18; d.stunT = 0.25;
        w.blocks++;
        w.events.push('block');
        say(w, 'BLOCKED!', 1.2);
        return;
      }
    } else {
      const pInt = clamp(0.2 + close * 0.72 + (a.positioning - 11) * 0.02 + (a.tackling - 11) * 0.01 + (i ? (i.plus ? 0.15 : 0.08) : 0) -
        Math.max(0, sp - 14) * 0.03 - (high ? 0.2 : 0) + (boxCross ? 0.35 + (a.heading - 11) * 0.02 : 0), 0.08, 0.95);
      if (u < pInt) {
        w.passTarget = null; w.loftedToYou = false; w.aftertouchT = 0;
        w.interceptions++;
        w.events.push('intercept');
        say(w, 'INTERCEPTED!', 1.2);
        // he controls it if it's not too hot and came to him; a stretch or a fizzer just gets deflected
        if (!high && sp < 17 && rand(w) < clamp(0.25 + close * 0.7 - Math.max(0, sp - 11) * 0.05, 0.1, 0.9)) gainBall(w, d);
        else {
          // too hot to control: he gets a foot / head to it and it bounces off
          const v = rand(w);
          if (boxCross && rand(w) < 0.3) { b.vx = (v < 0.5 ? -1 : 1) * (4 + v * 4); b.vy = 3 + v * 3; b.vz = 3; } // glanced behind: corner
          else if (boxCross) { const ang = (v - 0.5) * 1.8; b.vx = Math.sin(ang) * 12; b.vy = -Math.cos(ang) * 12; b.vz = 4 + v * 3; } // headed clear
          else { b.vx = b.vx * 0.4 + (v - 0.5) * 12; b.vy = b.vy * -0.15 - 2; b.vz = high ? 2 : 0.5; }
          b.spin = 0;
          b.struck = false; w.lastKick = null;
          if (high) d.headerAnim = 0.35; else d.touchAnim = 0.18;
        }
        return;
      }
    }
  }
}

/** he has it at his feet now */
function gainBall(w: World, d: Player) {
  const b = w.ball;
  w.oppCarrier = d;
  w.events.push('oppBall');
  w.oppHeldT = 0;
  w.oppPassTarget = null;
  w.lastTouch = 'them';
  // a composed player keeps it a moment longer before clearing; a Destroyer gets rid quickly
  w.oppHoldT = 0.6 + (d.profile.attrs.ballControl - 8) * 0.05 + rand(w) * 0.5;
  b.struck = false; b.z = 0; b.vz = 0; b.spin = 0;
  b.x = d.x + d.fx * 0.5; b.y = d.y + d.fy * 0.5;
  b.vx = d.vx; b.vy = d.vy;
  w.passTarget = null; w.loftedToYou = false; w.charging = false; w.aftertouchT = 0;
  w.lastKick = null;
  w.challengeCool = 0.35;
  d.touchAnim = 0.18;
}

/**
 * A tackle: his Tackling, Strength against your Ball Control, Agility, Strength, plus how
 * well it's timed (ball off your foot, you shielding it, your speed). Lose the duel and he
 * either fouls you or is left off balance while you go past.
 */

// ---------------------------------------------------------------------------------------------
// Defending fundamentals (both sides). What every coaching manual teaches a defender:
//  - the first defender CONTAINS: goal side, side-on, at a distance set by how quick and tricky the
//    man is (1–3 m), showing him where you want him (down the line out wide, onto his weaker foot in
//    the middle), and only goes in when there's a moment (a heavy touch, his back to goal, cover in
//    place, a press trigger), never diving in on a man who's facing him up; in the box he gets tight
//    and stays on his feet to block rather than lunge;
//  - the second defender COVERS: behind him at an angle, 5–7 m, on the inside, ready to step in;
//  - markers set their distance by the man they're on: touch tight on a target man or a man receiving
//    with his back to goal (stop him turning), a yard off and goal side of a quick runner (don't get
//    turned in behind), tighter in the box.
// ---------------------------------------------------------------------------------------------
/** what kind of attacker he is, for how to mark him */
function attackerType(t: Player): 'aerial' | 'runner' | 'dribbler' | 'normal' {
  const a = t.profile.attrs, st = t.profile.style;
  if (st === 'Target Man' || has(t, 'Aerial Threat') || t.profile.body.height >= 1.88 || (a.heading >= 15 && a.strength >= 14)) return 'aerial';
  if (st === 'Speedster' || st === 'Channel Runner' || has(t, 'Rapid') || a.pace >= 16) return 'runner';
  if (has(t, 'Technical') || a.agility >= 16 || st === 'Inside Forward' || st === 'Free Role') return 'dribbler';
  return 'normal';
}

/** how far off the man on the ball to stand (1–3 m): further from a quicker or trickier man */
function jockeyDist(d: Player, c: Player) {
  const da = d.profile.attrs, ca = c.profile.attrs;
  let j = 1.5 + (ca.pace - da.pace) * 0.05 + (ca.acceleration - da.acceleration) * 0.03 + (ca.agility - da.agility) * 0.04;
  if (has(c, 'Technical') || has(c, 'Rapid')) j += 0.25;
  if (has(d, 'Jockey')) j -= 0.25;
  return clamp(j, 1.0, 3.0);
}

/** the contain spot: goal side of the carrier at jockey distance, shaded to show him away from danger */
function containSpot(d: Player, c: Player, goal: { x: number; y: number }, ball: { x: number; y: number }) {
  const gx = goal.x - c.x, gy = goal.y - c.y, gl = len(gx, gy) || 1;
  const ax = gx / gl, ay = gy / gl;
  // the faster he's coming at you, the earlier you give ground (backpedalling is slower than running)
  const closing = Math.max(0, c.vx * ax + c.vy * ay);
  let j = jockeyDist(d, c) + closing * 0.12;
  // in the danger zone: no more giving ground. Get tight and stay on your feet to block the shot
  // (a lunge in the box is a penalty)
  if (gl < 18) j = Math.min(j, 1.1);
  // measured from the ball (it's out in front of him), moving with him
  let x = ball.x + ax * j + c.vx * 0.2, y = ball.y + ay * j + c.vy * 0.2;
  // the attacker's right, as he faces the goal
  const rx = ay, ry = -ax;
  if (Math.abs(c.x) > 14) {
    // out wide: take the inside line, show him down the touchline
    const inward = -Math.sign(c.x);
    x += inward * 0.9;
  } else if (c.profile.body.weakFoot <= 3) {
    // in the middle: stand across his stronger foot, show him onto his weaker one
    const sgn = c.profile.body.foot === 'R' ? 1 : -1;
    x += rx * 0.55 * sgn; y += ry * 0.55 * sgn;
  }
  return { x, y };
}

/** is there a moment to go in for the ball, rather than keep containing? */
function engageNow(w: World, d: Player, c: Player, goal: { x: number; y: number }, pressOn: boolean, coverNear: boolean) {
  const b = w.ball;
  // only from close in: a moment seen from 5 m away is gone by the time you get there
  const gap = len(b.x - d.x, b.y - d.y);
  if (gap > jockeyDist(d, c) + 1.2) return false;
  if (pressOn) return true; // a press trigger: everyone goes
  // heavy touch: the ball's run away from him, nearer to you than to him
  const sep = len(b.x - c.x, b.y - c.y);
  if (sep > 1.0 && gap < sep + 0.3) return true;
  const gx = goal.x - c.x, gy = goal.y - c.y, gl = len(gx, gy) || 1;
  if ((c.fx * gx + c.fy * gy) / gl < -0.3) return true; // back to goal: get tight, don't let him turn
  if (len(c.vx, c.vy) < 1.0) return true; // he's stopped: close him down
  d.containT = (d.containT ?? 0) + DT;
  // with cover behind him he can go in sooner; on his own he delays and waits for help
  return d.containT > (coverNear ? 0.9 : 2.2);
}

/** the second defender: behind the first at an angle, on the inside, 5–7 m */
function coverSpot(first: Player, goal: { x: number; y: number }) {
  const gx = goal.x - first.x, gy = goal.y - first.y, gl = len(gx, gy) || 1;
  const d = Math.min(6, gl * 0.4);
  const inward = Math.abs(first.x) > 2 ? -Math.sign(first.x) : 0;
  return { x: first.x + (gx / gl) * d + inward * 2.5, y: first.y + (gy / gl) * d };
}

/** how close to stand to a man you're marking, goal side */
function markDistance(_w: World, t: Player, goal: { x: number; y: number }, ballComing: boolean) {
  const type = attackerType(t);
  let m = type === 'aerial' ? 0.9 : type === 'runner' ? 2.6 : type === 'dribbler' ? 1.8 : 1.6;
  const gl = len(goal.x - t.x, goal.y - t.y);
  if (ballComing && type !== 'runner') m = 0.8; // the pass is on its way to him: get touch tight before it arrives
  if (ballComing && type === 'runner') m = 1.6;
  if (gl < 18) m *= type === 'runner' ? 0.6 : 0.65; // in the box: tighter
  return m;
}

function tryTackle(w: World, d: Player, c: Player) {
  const b = w.ball;
  // the second player's man goes in when he presses the button, not when the computer would
  const human = !!ctl && d === ctl.man;
  if (human && !forceTackle) return;
  if (d.tackleCool > 0 || d.stunT > 0 || b.z > 0.6) return;
  const dBall = len(b.x - d.x, b.y - d.y);
  const slider = !!has(d, 'Slide Tackler') || human;
  const reach = 1.05;
  const slideReach = slider ? 2.1 : 0;
  if (dBall > Math.max(reach, slideReach)) { d.jockeyT = 0; return; }
  d.jockeyT += DT;
  const sep = len(b.x - c.x, b.y - c.y); // how far the ball is off your foot
  const loose = sep > 0.55;
  // when to dive in: the cover man (Jockey) waits for a heavy touch or a moment, the others go
  const style = d.profile.style;
  // a man on a yellow stays on his feet and picks his moment (he can't afford another)
  const patience = (has(d, 'Jockey') ? 0.75 : style === 'Stopper' ? 0.06 : 0.12) + (d.yellow ? 0.35 : 0);
  const urgent = inBox(c.x, c.y) || d.y < c.y; // last chance
  if (!human && !loose && !urgent && d.jockeyT < patience) return;
  const sliding = dBall > reach; // only sliders get here from further out
  if (!human && sliding && (d.yellow || rand(w) > 0.08)) return; // picks his moment to go to ground (never on a yellow)

  const da = d.profile.attrs, ca = c.profile.attrs;
  const facingAway = (c.fx * (d.x - c.x) + c.fy * (d.y - c.y)) / (len(d.x - c.x, d.y - c.y) || 1) < -0.3;
  let p = 0.27 +
    (da.tackling - ca.ballControl) * 0.035 +
    (da.strength - ca.strength) * 0.012 -
    (ca.agility - 11) * 0.015 +
    (loose ? 0.15 : 0) +
    (has(d, 'Jockey') ? 0.05 : 0) +
    (has(d, 'Bruiser') ? 0.03 : 0) +
    (sliding ? 0.05 : 0) +
    (urgent ? 0.1 : 0) -
    (facingAway ? (has(c, 'Shield') ? 0.16 : 0.08) : 0) -
    (len(c.vx, c.vy) > 6 ? 0.05 : 0) -
    (has(c, 'Technical') ? 0.05 : 0);
  p = clamp(p * skill(w).tackle, 0.06, 0.88);
  w.tackles++;
  d.tackleCool = 0.9;
  d.jockeyT = 0;
  if (sliding) { d.slideAnim = 0.55; const l = dBall || 1; d.vx = ((b.x - d.x) / l) * 7; d.vy = ((b.y - d.y) / l) * 7; }
  else d.touchAnim = 0.18;
  w.events.push('tackle');
  if (rand(w) < p) {
    w.tacklesWon++;
    c.vx *= 0.4; c.vy *= 0.4;
    if (w.match) tackleKnock(w, c, sliding);
    // (a slide that wins it knocks it away: nobody slides along the grass with the ball at his feet)
    if (sliding) { slideWin(w, d, c, 'them'); say(w, 'SLIDE TACKLE!', 1.2); return; }
    if (rand(w) < 0.35) {
      pokeLoose(w, d, 'them');
      w.noTouchT = 0.3;
      d.tackleCool = 0.4;
      say(w, sliding ? 'SLIDE TACKLE!' : 'TACKLED!', 1.2);
      return;
    }
    gainBall(w, d);
    w.noTouchT = 0.45;
    say(w, sliding ? 'SLIDE TACKLE!' : 'TACKLED!', 1.2);
    return;
  }
  // lost the duel: foul, or beaten
  const fromBehind = d.y < c.y - 0.3;
  const styleFoul = style === 'Stopper' ? 0.3 : style === 'Destroyer' ? 0.24 : 0.08;
  const pFoul = clamp(styleFoul + (has(d, 'Bruiser') ? 0.08 : 0) + (sliding ? 0.12 : 0) + (fromBehind ? 0.15 : 0) -
    (da.tackling - 11) * 0.012, 0.02, 0.6) * (d.yellow ? 0.4 : 1);
  if (rand(w) < pFoul) { foul(w, d, c); return; }
  w.beaten++;
  d.stunT = sliding ? 1.1 : 0.55;
  d.vx *= 0.3; d.vy *= 0.3;
  w.events.push('beaten');
}


// ---------------------------------------------------------------------------------------------
// Law 11, offside, as IFAB writes it.
//
// POSITION is judged at the moment a team-mate plays or touches the ball (a pass, a cross, a shot,
// a header, a volley, a first touch, a dribble). A player is in an offside position if he is
//   - in the opponents' half (the halfway line itself is onside), and
//   - nearer their goal line than the ball, and
//   - nearer their goal line than the second-last opponent (the keeper usually being the last).
// Level with the ball or with the second-last opponent is onside. Being in that position is no
// offence by itself.
//
// OFFENCE: he is penalised only if he then becomes involved before the phase ends:
//   - interfering with play: he plays or touches the ball;
//   - interfering with an opponent: he challenges an opponent for the ball (he's on it when they play
//     it), or he stands in the keeper's line of sight when a team-mate scores;
//   - gaining an advantage: he plays a ball that rebounds or deflects to him off the post, the bar,
//     the keeper's save, a defender's block or a deflection.
// The phase ends (everyone is judged afresh) when a team-mate touches the ball again, or when an
// opponent DELIBERATELY plays it (controls it, passes, clears, intercepts, tackles). A save or a
// block of a shot, or a deflection, does not end it.
//
// No offside straight from a throw-in, a goal kick or a corner. Free kicks and penalties: yes.
// The restart is an (indirect) free kick to the defenders where he became involved.
// ---------------------------------------------------------------------------------------------
export interface OffsideState {
  side: Side;
  /** in an offside position when the ball was last played by a team-mate */
  players: Player[];
  /** how far up the pitch each of them was at that moment (attacking frame) */
  depths: number[];
  /** the second-last defender's depth then (attacking frame), and the ball's */
  line: number; ballDepth: number;
  /** that last play was a shot (so a keeper catching it is a save, not deliberate play) */
  fromShot: boolean;
  /** offside and in the keeper's line of sight when that shot was struck */
  screen: Player | null;
}

/** the offside line for a side attacking: the second-last opponent's distance up the pitch (their frame: +y) */
function offsideLine(w: World, side: Side, ahead = 0) {
  // depth of each defender towards the goal being attacked (we attack +y, they attack -y);
  // (both keepers are kept in world coordinates; the home keeper is only turned round while he moves)
  // ahead: where it will be that many seconds from now, the way the defenders are moving
  const dir = side === 'us' ? 1 : -1;
  const defs: number[] = (side === 'us' ? w.opp : w.team).map((p) => (p.y + p.vy * ahead) * dir);
  if (side === 'us') defs.push(w.keeper.y);
  else defs.push(w.homeKeeper ? -w.homeKeeper.y : HALF_L - 0.5);
  defs.sort((a, b) => b - a);
  return defs[1] ?? HALF_L;
}

/** would he be offside if the ball were played to him now? (for passers who look before they pass) */
export function offsideNow(w: World, side: Side, p: Player) {
  return isOffsidePosition(side, p, offsideLine(w, side), w.ball.y * (side === 'us' ? 1 : -1));
}

/** strictly beyond the ball and the second-last opponent, in the other half (level = onside) */
function isOffsidePosition(side: Side, p: Player, line: number, ballDepth: number) {
  const depth = p.y * (side === 'us' ? 1 : -1);
  const LEVEL = 0.1; // within 10 cm is "level": the benefit of the doubt goes to the attacker
  return depth > 0 && depth > ballDepth + LEVEL && depth > line + LEVEL;
}

/** where a keeper is, in world coordinates */
function keeperWorld(w: World, side: Side): { x: number; y: number } | null {
  if (side === 'them') return { x: w.keeper.x, y: w.keeper.y };
  return w.homeKeeper ? { x: w.homeKeeper.x, y: w.homeKeeper.y } : null;
}

const US_PLAY = ['pass', 'cross', 'shot', 'volley', 'header', 'receive', 'won', 'throw'];
const THEM_PLAY = ['oppPass', 'oppShot', 'oppBall', 'steal'];
const ANY_PLAY = ['touch', 'loose', 'clear', 'intercept', 'tackle'];

/**
 * Who played the ball this step, from the events (and the nearest man to where the ball was,
 * for the events that don't say). Keepers are left out: they're never offside, and their saves
 * are handled separately.
 */
function touchesThisStep(w: World): { side: Side; p: Player | null; kind: string }[] {
  const out: { side: Side; p: Player | null; kind: string }[] = [];
  const bx = w.prevBallX, by = w.prevBallY;
  const nearest = (list: Player[], max: number) => {
    let best: Player | null = null, bd = max;
    for (const q of list) { const d = Math.min(len(q.x - bx, q.y - by), len(q.x - w.ball.x, q.y - w.ball.y)); if (d < bd) { bd = d; best = q; } }
    return best;
  };
  for (const e of w.events) {
    if (US_PLAY.includes(e)) {
      const kick = e === 'pass' || e === 'cross' || e === 'shot' || e === 'volley' || e === 'header';
      // (a pass hands you the receiver at once, so the passer is w.kicker, not w.player)
      const p = kick ? (w.kicker && w.team.includes(w.kicker) ? w.kicker : nearest(w.team, 1.6)) : (e === 'receive' || e === 'won' ? w.player : nearest(w.team, 1.6));
      out.push({ side: 'us', p, kind: e });
    } else if (THEM_PLAY.includes(e)) {
      const p = e === 'oppPass' ? w.lastOppPasser : e === 'oppShot' ? w.lastOppShooter : w.oppCarrier ?? nearest(w.opp, 1.6);
      out.push({ side: 'them', p: p && w.opp.includes(p) ? p : nearest(w.opp, 1.6), kind: e });
    } else if (ANY_PLAY.includes(e)) {
      const a = nearest(w.team, 1.6), b = nearest(w.opp, 1.6);
      if (!a && !b) continue; // a keeper's clearance: the keeper's own section below deals with it
      const da = a ? len(a.x - bx, a.y - by) : 99, db = b ? len(b.x - bx, b.y - by) : 99;
      out.push(da <= db ? { side: 'us', p: a, kind: e } : { side: 'them', p: b, kind: e });
    } else if (e === 'save' || e === 'claim' || e === 'block' || e === 'post' || e === 'wall') {
      // a keeper's save/claim, a block, the woodwork: the side doesn't matter for the offence, only for the reset
      const kus = keeperWorld(w, 'us'), kth = keeperWorld(w, 'them');
      const dUs = kus ? len(kus.x - bx, kus.y - by) : 99, dTh = kth ? len(kth.x - bx, kth.y - by) : 99;
      out.push({ side: e === 'block' ? (w.lastTouch) : dUs < dTh ? 'us' : 'them', p: null, kind: e });
    }
  }
  return out;
}

export function offsideLaw(w: World) {
  const b = w.ball;
  // play stopped: whatever was pending is gone
  if (w.restart || w.resetT > 0 || w.events.includes('out') || w.events.includes('goal') || w.events.includes('conceded') || w.events.includes('foul') || w.events.includes('penalty')) {
    w.offside = null; return;
  }
  // a set piece waiting to be taken: nothing is live
  if (w.setPiece || (w.throwIn && !w.events.includes('throw'))) { w.offside = null; return; }

  const touches = touchesThisStep(w);
  const o = w.offside;

  // 1. an offence from the last phase? (judged before this step's touch starts a new phase)
  if (o) {
    let who: Player | null = null;
    for (const t of touches) {
      if (t.side === o.side && t.p && o.players.includes(t.p)) { who = t.p; break; }
    }
    // touching it without an event (a deflection off him, the ball through his feet)
    if (!who) {
      const mates = o.side === 'us' ? w.team : w.opp;
      // the man you control reaching a ball that's stopped at his feet
      if (o.side === 'us' && o.players.includes(w.player) && !b.struck && b.z < 0.5 && len(b.x - w.player.x, b.y - w.player.y) < 0.9) who = w.player;
      if (o.side === 'them' && w.oppCarrier && o.players.includes(w.oppCarrier)) who = w.oppCarrier;
      // or it simply hits him
      const held = o.side === 'us' ? !b.struck && len(b.x - w.player.x, b.y - w.player.y) < 0.9 : !!w.oppCarrier;
      if (!who && !held) for (const p of o.players) if (mates.includes(p) && b.z < 1.9 && len(b.x - p.x, b.y - p.y) < 0.45) { who = p; break; }
    }
    // challenging an opponent for the ball: he's right on it when they play it
    if (!who) {
      const theirs = touches.find((t) => t.side !== o.side && t.p);
      if (theirs) for (const p of o.players) if (len(b.x - p.x, b.y - p.y) < 1.0 && b.z < 1.9) { who = p; break; }
    }
    if (who) { flagOffside(w, o, who); return; }
  }

  // 2. does the phase end? the other side playing it deliberately ends it; a save, a block of a
  //    shot or a deflection doesn't
  if (o) {
    for (const t of touches) {
      if (t.side === o.side) continue;
      const save = t.kind === 'save' || t.kind === 'block' || t.kind === 'post' || t.kind === 'wall' ||
        (o.fromShot && (t.kind === 'claim' || t.kind === 'touch'));
      if (!save) { w.offside = null; break; }
    }
    // their keeper has it in his hands: whatever he does next is deliberate
    if (w.offside && (o.side === 'us' ? w.keeper.holding : !!w.homeKeeper?.holding) && !w.events.includes('save')) w.offside = null;
  }

  // 3. a team-mate played it: everyone is judged afresh from here
  //    (the man on the ball dribbling counts as playing it every step)
  let fresh: { side: Side; p: Player | null; kind: string } | null = null;
  for (const t of touches) if (t.side && t.p && (t.side === 'us' ? US_PLAY : THEM_PLAY.concat(ANY_PLAY)).concat(ANY_PLAY).includes(t.kind)) fresh = t;
  if (!fresh) {
    if (w.oppCarrier) fresh = { side: 'them', p: w.oppCarrier, kind: 'dribble' };
    else if (!b.struck && w.lastTouch === 'us' && !defending(w) && b.z < 0.5 && len(b.x - w.player.x, b.y - w.player.y) < 0.9) fresh = { side: 'us', p: w.player, kind: 'dribble' };
  }
  if (!fresh || !fresh.p) return;
  // straight from a throw-in, a goal kick or a corner: nobody can be offside
  const kn = w.kickNoTouch;
  const exempt = fresh.kind === 'throw' || w.events.includes('throw') ||
    (!!w.goalKick && (fresh.kind === 'pass' || fresh.kind === 'oppPass')) ||
    (!!kn && kn.fresh && (kn.kind === 'corner' || kn.kind === 'kickoff'));
  if (exempt) { w.offside = null; return; }

  const side = fresh.side, dir = side === 'us' ? 1 : -1;
  const line = offsideLine(w, side);
  const ballDepth = (fresh.kind === 'dribble' ? b.y : w.prevBallY) * dir;
  const players = (side === 'us' ? w.team : w.opp).filter((p) => p !== fresh!.p && !w.sentOff.includes(p) && isOffsidePosition(side, p, line, ballDepth));
  const fromShot = fresh.kind === 'shot' || fresh.kind === 'volley' || fresh.kind === 'oppShot' ||
    (fresh.kind === 'header' && side === 'us' && w.lastKick === 'shot');
  // in the keeper's line of sight as it's struck: between the ball and the keeper, close to the line
  let screen: Player | null = null;
  const kp = keeperWorld(w, side === 'us' ? 'them' : 'us');
  if (fromShot && kp) {
    const sx = kp.x - w.prevBallX, sy = kp.y - w.prevBallY, sl = len(sx, sy) || 1;
    for (const p of players) {
      const px = p.x - w.prevBallX, py = p.y - w.prevBallY;
      const along = (px * sx + py * sy) / sl, across = Math.abs(px * sy - py * sx) / sl;
      if (along > 1 && along < sl - 0.3 && across < 0.8 && len(p.x - kp.x, p.y - kp.y) < 6) { screen = p; break; }
    }
  }
  w.offside = players.length ? { side, players, depths: players.map((p) => p.y * dir), line, ballDepth, fromShot, screen } : null;
}

/** a goal is about to stand: was an offside man blocking the keeper's view of the shot? (goal disallowed) */
function offsideScreen(w: World, side: Side): boolean {
  const o = w.offside;
  if (!w.match || !o || o.side !== side || !o.screen) return false;
  flagOffside(w, o, o.screen);
  return true;
}

function flagOffside(w: World, o: OffsideState, who: Player) {
  const b = w.ball;
  const dir = o.side === 'us' ? 1 : -1;
  w.offsideCall = { side: o.side, lineY: Math.max(o.line, o.ballDepth) * dir, p: who, by: (o.depths[o.players.indexOf(who)] ?? who.y * dir) - Math.max(o.line, o.ballDepth), t: w.t };
  w.offside = null;
  w.offsides[o.side]++;
  w.events.push('offside');
  const by = w.offsideCall.by;
  say(w, `${o.side === 'us' ? 'OFFSIDE' : `OFFSIDE ${w.oppShort}`} · #${who.num} ${by < 0.3 ? 'by a toe' : 'by ' + by.toFixed(1) + ' m'}`, 2);
  b.vx = b.vy = b.vz = 0; b.z = 0; b.spin = 0; b.struck = false; b.inNet = false;
  w.oppCarrier = null; w.passTarget = null; w.oppPassTarget = null; w.charging = false; w.aftertouchT = 0;
  // the free kick is where he became involved (his own half if he'd come back: never past halfway)
  const fy = o.side === 'us' ? Math.max(who.y, 0) : Math.min(who.y, 0);
  w.restart = { kind: 'free', team: o.side === 'us' ? 'them' : 'us', x: clamp(who.x, -HALF_W + 0.5, HALF_W - 0.5), y: clamp(fy, -HALF_L + 0.5, HALF_L - 0.5), indirect: true };
  w.resetT = 0.9;
}

function foul(w: World, d: Player, c: Player) {
  const b = w.ball;
  w.fouls++;
  d.stunT = 1.2;
  if (w.match) book(w, d, c, 'them', d.slideAnim > 0);
  // the referee plays advantage if you're through with the ball (he rode it and stayed on his
  // feet: no fall)
  if (w.match && advantage(w, 'us', c, d)) return;
  // play's stopped: he goes down, and stays down a moment where he fell
  w.fouled = { p: c, t: w.t, x: c.x, y: c.y };
  w.charging = false; w.aftertouchT = 0; w.passTarget = null;
  b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0; b.spin = 0; b.struck = false;
  if (inBox(c.x, c.y)) {
    w.penalties++;
    w.events.push('penalty');
    say(w, 'PENALTY!', 2);
    w.restart = { kind: 'penalty', team: 'us', x: 0, y: HALF_L - 11 };
  } else {
    w.events.push('foul');
    say(w, 'FOUL! FREE KICK', 1.6);
    w.restart = { kind: 'free', team: 'us', x: clamp(c.x, -HALF_W + 0.5, HALF_W - 0.5), y: clamp(c.y, -HALF_L + 0.5, HALF_L - 0.5), fouled: c };
  }
  if (!w.match) { applyRestart(w); return; }
  w.resetT = 0.9;
  if (w.match) maybeInjure(w, c, 'us', d.slideAnim > 0);
}

/**
 * Law 5, advantage: if the team that was fouled is through with the ball and stopping play would
 * only help the side that fouled, the referee lets it go on.
 */
function advantage(w: World, team: Side, c: Player, fouler: Player | null) {
  const b = w.ball;
  const dir = team === 'us' ? 1 : -1;
  // in the other half, not in the box (a penalty is better), still with the ball
  if (dir * c.y < 0 || len(b.x - c.x, b.y - c.y) > 1.6) return false;
  if (team === 'us' ? inBox(c.x, c.y) : (c.y < -HALF_L + 16.5 && Math.abs(c.x) < 20.16)) return false;
  if (team === 'them' && w.oppCarrier !== c) return false;
  // and nobody in front of him
  for (const o of team === 'us' ? w.opp : w.team) {
    if (o === fouler) continue;
    const ahead = (o.y - c.y) * dir;
    if (ahead > -1 && ahead < 10 && Math.abs(o.x - c.x) < 6) return false;
  }
  w.events.push('advantage');
  say(w, team === 'us' ? 'ADVANTAGE!' : `ADVANTAGE ${w.oppShort}`, 1.4);
  return true;
}

/** they have it: carry it away from pressure for a moment, then clear it long */
function stepOppCarrier(w: World) {
  const b = w.ball;
  const c = w.oppCarrier!;
  if (w.match) { oppAttack(w, c); return; }
  // the other two drop back into shape
  for (const d of w.opp) {
    if (d === c) continue;
    const s = defendSpot(w, d);
    moveDefender(d, s.x, s.y, topSpeed(d) * 0.8);
    d.x += d.vx * DT; d.y += d.vy * DT;
    d.runPhase += len(d.vx, d.vy) * DT * 2.1;
  }
  // carry it upfield, away from the nearest attackers
  let dx = 0, dy = -1;
  for (const t of w.team) {
    const ox = c.x - t.x, oy = c.y - t.y;
    const d2 = ox * ox + oy * oy;
    if (d2 < 36) { dx += (ox / (d2 + 0.5)) * 2.5; dy += (oy / (d2 + 0.5)) * 2.5; }
  }
  dx -= c.x * 0.03; // not into the touchline
  const dl = len(dx, dy) || 1; dx /= dl; dy /= dl;
  if (c.stunT <= 0) moveDefender(c, c.x + dx * 5, c.y + dy * 5, topSpeed(c) * 0.75);
  c.x = clamp(c.x + c.vx * DT, -HALF_W + 0.5, HALF_W - 0.5);
  c.y = clamp(c.y + c.vy * DT, -HALF_L + 1, HALF_L - 1);
  useEnergy(c);
  trackTurning(c);
  const sp = len(c.vx, c.vy);
  c.runPhase += sp * DT * 2.1;
  if (sp > 0.5) {
    const tr = Math.min(1, c.ph.turnRate * DT);
    c.fx += (c.vx / sp - c.fx) * tr; c.fy += (c.vy / sp - c.fy) * tr;
    const nl = len(c.fx, c.fy) || 1; c.fx /= nl; c.fy /= nl;
  }
  b.x = c.x + c.fx * 0.55; b.y = c.y + c.fy * 0.55; b.z = 0;
  b.vx = c.vx; b.vy = c.vy; b.vz = 0; b.spin = 0; b.struck = false;

  // your challenge: run into him and you'll try to win it back
  if (w.challengeCool <= 0) {
    for (const t of [w.player, ...w.team.filter((t2) => t2 !== w.player)]) {
      if (len(b.x - t.x, b.y - t.y) > 0.95 && len(c.x - t.x, c.y - t.y) > 0.9) continue;
      const ta = t.profile.attrs, ca = c.profile.attrs;
      const p = clamp(0.42 + (ta.tackling - ca.ballControl) * 0.03 + (ta.strength - ca.strength) * 0.012 + (t === w.player ? 0.08 : 0), 0.1, 0.85);
      w.challengeCool = 0.6;
      w.events.push('tackle');
      if (rand(w) < p) {
        w.oppCarrier = null;
        c.stunT = 0.5; c.vx *= 0.3; c.vy *= 0.3;
        w.wonBack++;
        w.player = t; w.switchCool = 0.5;
        b.x = t.x + t.fx * 0.45; b.y = t.y + t.fy * 0.45; b.vx = t.vx * 0.5; b.vy = t.vy * 0.5;
        t.touchAnim = 0.18;
        w.events.push('won');
        say(w, 'WON IT BACK!', 1.2);
        return;
      }
      t.vx *= 0.5; t.vy *= 0.5;
      break;
    }
  }

  w.oppHoldT -= DT;
  let pressure = Infinity;
  for (const t of w.team) pressure = Math.min(pressure, len(t.x - c.x, t.y - c.y));
  if (w.oppHoldT <= 0 || (pressure < 1.1 && w.oppHoldT < 0.3)) {
    // clear it: long, high, towards the side of the pitch he's on
    const side = c.x === 0 ? 1 : Math.sign(c.x);
    const pa = c.profile.attrs;
    // out wide, a defender under pressure usually just puts it out of play (a throw-in is safe)
  const wide = Math.abs(c.x) > 13;
  let kx = side * (wide ? 0.85 : 0.42) + (rand(w) - 0.5) * 0.3, ky = wide ? -0.55 : -0.9;
    const kl = len(kx, ky); kx /= kl; ky /= kl;
    const sp2 = 17 + pa.passing * 0.25 + pa.shotPower * 0.15;
    b.x = c.x + kx * 0.6; b.y = c.y + ky * 0.6;
    b.vx = kx * sp2; b.vy = ky * sp2; b.vz = 7.5 + rand(w) * 2;
    b.struck = true; b.spin = 0; b.inFlightT = 0;
    w.lastKick = null; w.kicker = null; w.passTarget = null;
    w.oppCarrier = null;
    c.kickAnim = 0.28;
    c.tackleCool = 0.6;
    w.clearances++;
    w.events.push('clear');
  }
}

/** bodies don't overlap: heavier players push lighter ones aside */
function separate(w: World) {
  const all = [...w.team, ...w.opp];
  if (w.match) { personalSpace(w); keeperSpace(w); }
  const R = 0.78;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const p1 = all[i], p2 = all[j];
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      const d = len(dx, dy);
      if (d >= R) continue;
      const nx = d > 1e-4 ? dx / d : 1, ny = d > 1e-4 ? dy / d : 0;
      const m1 = p1.profile.body.mass * (has(p1, 'Bruiser') ? 1.25 : 1);
      const m2 = p2.profile.body.mass * (has(p2, 'Bruiser') ? 1.25 : 1);
      const o = R - d;
      p1.x -= nx * o * (m2 / (m1 + m2)); p1.y -= ny * o * (m2 / (m1 + m2));
      p2.x += nx * o * (m1 / (m1 + m2)); p2.y += ny * o * (m1 / (m1 + m2));
    }
  }
}

/**
 * Personal space: teammates who drift within a couple of metres of each other ease apart instead of
 * running through each other. Not the men contesting the ball, the man on it, or a pass receiver;
 * and you're never pushed (your AI teammate moves out of your way).
 */
/**
 * A keeper with the ball in his hands can't be challenged: the other side keep a few metres off
 * him until he's let go of it (you too, if you run at him).
 */
function keeperSpace(w: World) {
  const R = 3;
  const pairs: [Keeper | null, Player[]][] = [[w.keeper, w.team], [w.homeKeeper, w.opp]];
  for (const [k, them] of pairs) {
    if (!k || !k.holding) continue;
    for (const p of them) {
      const dx = p.x - k.x, dy = p.y - k.y, d = len(dx, dy);
      if (d >= R) continue;
      const nx = d > 1e-3 ? dx / d : 0, ny = d > 1e-3 ? dy / d : (k === w.keeper ? -1 : 1);
      const push = Math.min(R - d, 6 * DT);
      p.x += nx * push; p.y += ny * push;
    }
  }
}

function personalSpace(w: World) {
  const S = 3.6;
  const b = w.ball;
  const busy = (p: Player) => len(p.x - b.x, p.y - b.y) < 3.5 || p === w.oppCarrier || p === w.passTarget || p === w.oppPassTarget;
  for (const list of [w.team, w.opp]) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const p1 = list[i], p2 = list[j];
        const dx = p2.x - p1.x, dy = p2.y - p1.y, d = len(dx, dy);
        if (d >= S || d < 1e-4) continue;
        const f1 = busy(p1) || p1 === w.player ? 0 : 1, f2 = busy(p2) || p2 === w.player ? 0 : 1;
        if (!f1 && !f2) continue;
        const k = (S - d) * 1.6 * DT / (f1 + f2);
        const nx = dx / d, ny = dy / d;
        p1.x -= nx * k * f1; p1.y -= ny * k * f1;
        p2.x += nx * k * f2; p2.y += ny * k * f2;
      }
    }
  }
}

// =====================================================================================
// Match mode: 5 v 5. Your keeper, their striker, both teams attack, a clock, restarts.
// =====================================================================================

/** a keeper has the ball in his hands */
function held(w: World) {
  return w.keeper.holding || !!w.homeKeeper?.holding;
}

/** they have the ball (or it's on its way between them): your team drops into shape */
function defending(w: World) {
  return !!w.oppCarrier || (w.lastTouch === 'them' && w.ball.struck) || w.keeper.holding;
}

/**
 * Where each of theirs goes when they have the ball. Build-up from the back: the two centre-backs
 * split wide, the Destroyer drops into the pocket to show for it, the striker pins your last man.
 * Then each looks for a gap near his spot where he's free and the lane from the ball is open.
 */
function attackSpot(w: World, d: Player) {
  const f = w.keeper.holding ? buildUpSpot(w, d, 'them') : formationSpot(w, d, 'them', 'attack', false);
  if (!f) return { x: d.x, y: d.y };
  const r = gapRadius(w, d, 'them');
  return r > 0 ? gapNear(w, d, f.x, f.y, w.team, r) : f;
}

/**
 * A free spot near (x, y): away from the other team and with a clear lane from the ball.
 * Re-thought every ~0.4 s per player so they move with purpose instead of jittering.
 */
function gapNear(w: World, p: Player, x: number, y: number, enemies: Player[], r: number) {
  const frame = Math.round(w.t / DT);
  if ((frame + p.num * 5) % 24 !== 0 && len(p.tgtX - x, p.tgtY - y) < r + 1.5) return { x: p.tgtX, y: p.tgtY };
  const b = w.ball;
  let best = { x, y }, bs = -Infinity;
  for (const ring of [0, r * 0.5, r]) {
    const n = ring === 0 ? 1 : 8;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const cx = clamp(x + Math.cos(a) * ring, -HALF_W + 2, HALF_W - 2);
      const cy = clamp(y + Math.sin(a) * ring, -HALF_L + 3, HALF_L - 3);
      let open = 9;
      for (const e of enemies) open = Math.min(open, len(e.x - cx, e.y - cy));
      let lane = 0;
      const dx = cx - b.x, dy = cy - b.y, dl = len(dx, dy) || 1;
      for (const e of enemies) {
        const along = ((e.x - b.x) * dx + (e.y - b.y) * dy) / dl;
        if (along < 1 || along > dl - 1) continue;
        if (Math.abs(((e.x - b.x) * dy - (e.y - b.y) * dx) / dl) < 1.5) { lane = -4; break; }
      }
      const sc = open + lane - ring * 0.15;
      if (sc > bs) { bs = sc; best = { x: cx, y: cy }; }
    }
  }
  p.tgtX = best.x; p.tgtY = best.y;
  return best;
}

/** is one of your players standing in the lane of a pass from (x1,y1) to (x2,y2)? */
function laneBlocked(w: World, x1: number, y1: number, x2: number, y2: number, enemies: Player[] = w.team) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = len(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  for (const t of enemies) {
    const along = (t.x - x1) * ux + (t.y - y1) * uy;
    if (along < 2 || along > d - 1) continue;
    const off = Math.abs((t.x - x1) * uy - (t.y - y1) * ux);
    if (off < 1.4) return true;
  }
  return false;
}

function releaseOpp(w: World, c: Player) {
  w.oppCarrier = null;
  w.ball.struck = true; w.ball.inFlightT = 0;
  w.lastTouch = 'them'; w.kicker = null; w.passTarget = null;
  c.kickAnim = 0.28;
  c.tackleCool = 0.45; // can't collect his own pass
}

function oppPass(w: World, c: Player, t: Player, forceLoft = false, point?: { x: number; y: number }) {
  w.lastOppPasser = c;
  w.giveGo.them = { p: c, t: w.t }; // pass and move
  const b = w.ball;
  const lead = 0.5;
  const tx = point ? point.x : t.x + t.vx * lead, ty = point ? point.y : t.y + t.vy * lead;
  let dx = tx - b.x, dy = ty - b.y;
  const d = len(dx, dy) || 1;
  dx /= d; dy /= d;
  const lofted = forceLoft || d > 30 || !passSafe(w, c.x, c.y, tx, ty);
  // a long ball is harder to land on a man than a ten-yard pass: the error grows with distance
  const far = lofted ? 1 + Math.max(0, d - 18) / 16 : 1;
  // under pressure (one of yours right on him) the pass is snatched: up to three times the error
  let pr = Infinity;
  for (const m of w.team) pr = Math.min(pr, len(m.x - c.x, m.y - c.y));
  const rushed = pr < 2.5 ? 1 + (2.5 - pr) * 0.8 : 1;
  const err = at11(c.profile.attrs.passing, 0.1, 0.045, 0.02) * far * rushed * (1 + 0.35 * tiredness(c)) * skill(w).err * (rand(w) * 2 - 1);
  const r = turnDir(dx, dy, err);
  w.oppPassAll++;
  if (lofted && d > 25) w.oppLong++;
  if (lofted) {
    // ...and the length: a few metres short or long
    const dl = d * (1 + (rand(w) * 2 - 1) * (0.03 + Math.max(0, d - 18) * 0.004) * at11(c.profile.attrs.passing, 1.5, 1, 0.6));
    const T = 0.8 + dl * 0.035;
    const h = (dl / T) * (1 + tuning.airDrag * T * 0.5);
    b.vx = r.x * h; b.vy = r.y * h; b.vz = (GRAVITY * T) / 2;
    const delivery = ty < -HALF_L + 18 && Math.abs(tx) < 20;
    b.checkUp = delivery ? null : { x: r.x, y: r.y };
  } else {
    const sp = Math.min(22, Math.sqrt(64 + 2 * tuning.groundFriction * d));
    b.vx = r.x * sp; b.vy = r.y * sp; b.vz = 0;
  }
  b.spin = 0;
  w.lastKick = 'pass';
  w.oppPassTarget = t;
  releaseOpp(w, c);
  w.events.push('oppPass');
  if (w.seqSide === 'them') w.seqPasses++;
}

function oppShoot(w: World, c: Player, header: boolean, tag?: string) {
  const b = w.ball;
  const hk = w.homeKeeper;
  const gw = PITCH.goalWidth / 2;
  // the far side from the keeper, usually
  let side = hk ? (hk.x > b.x * 0.1 ? -1 : 1) : 1;
  // (one-on-one he's had time to pick his spot: the side the keeper isn't, inside the post)
  const solo = tag === 'oneonone';
  if (rand(w) < (solo ? 0.2 : 0.3)) side = -side;
  // not every shot is in the corner: anywhere from the inside of the post to a metre or two in
  let dx = side * (gw - 0.5 - (tag === 'penalty' ? 0.4 : solo ? 1.4 : 1.9) * rand(w)) - b.x, dy = -HALF_L - b.y;
  const d = len(dx, dy) || 1;
  dx /= d; dy /= d;
  const a = c.profile.attrs;
  // headers are much harder to place than shots (real conversion is around one in ten)
  // headers and first-time finishes are much harder to place than a shot after a touch
  const err = (at11(header ? a.heading : a.finishing, 0.22, 0.12, 0.06) * (header ? 2.2 : tag === 'cutback' ? 1.6 : tag === 'volley' ? 1.2 : 1) + (d / 20) * (d / 20) * tuning.shotErrorAt20) * (1 + 0.3 * tiredness(c)) * skill(w).shot * (rand(w) * 2 - 1);
  const r = turnDir(dx, dy, err);
  // one-on-one with the keeper rushing at him: he lifts it over him
  const kOut = hk ? len(hk.x - b.x, hk.y - b.y) : 99;
  const chip = solo && hk && kOut < 5.5 && hk.y > -HALF_L + 3 && rand(w) < 0.5 + (a.ballControl - 10) * 0.04;
  const sp = header ? c.ph.headerSpeed * (0.55 + rand(w) * 0.2) : chip ? c.ph.shotSpeed * 0.5 : c.ph.shotSpeed * (0.88 + rand(w) * 0.12);
  b.vx = r.x * sp; b.vy = r.y * sp;
  b.vz = header ? -1 + rand(w) * 2 : chip ? 5.2 + rand(w) * 1.2 : solo ? 0.8 + rand(w) * 1.8 : 1.6 + rand(w) * (d > 18 ? 3.6 : 2.6);
  b.spin = (rand(w) - 0.5) * 8;
  w.lastKick = 'shot';
  w.oppPassTarget = null;
  releaseOpp(w, c);
  if (header) { c.headerAnim = 0.35; c.kickAnim = 0; }
  if (tag === 'penalty') w.penShotT = 0.8;
  w.oppShots++;
  w.lastOppShooter = c;
  w.events.push('oppShot');
  // one of yours in the way throws himself in front of it
  if (!header) {
    const sl = len(b.vx, b.vy) || 1, ux = b.vx / sl, uy = b.vy / sl;
    for (const t of w.team) {
      const along = (t.x - b.x) * ux + (t.y - b.y) * uy;
      if (along < 0.5 || along > 9) continue;
      const off = Math.abs((t.x - b.x) * uy - (t.y - b.y) * ux);
      if (off > 1.15) continue;
      if (rand(w) < clamp(0.3 + (t.profile.attrs.positioning - 11) * 0.02 + (has(t, 'Blocker') ? 0.2 : 0), 0.1, 0.7)) {
        const v = rand(w);
        if (rand(w) < 0.4) {
          // deflected on, wide of your goal: usually a corner to them
          b.vx = (v < 0.5 ? -1 : 1) * (4 + v * 6) + b.vx * 0.2; b.vy = -Math.abs(b.vy) * 0.45 - 2; b.vz = 1 + v * 3;
        } else {
          b.vx = -b.vx * 0.15 + (v - 0.5) * 10; b.vy = Math.abs(b.vy) * 0.25 + 1; b.vz = 1.5 + v * 4;
        }
        b.spin = 0;
        b.struck = false; w.lastKick = null;
        w.lastTouch = 'us';
        t.touchAnim = 0.18;
        w.events.push('touch');
        say(w, 'BLOCKED!', 1);
        w.oppBlocks++;
        w.lastShotMove = null;
        return;
      }
    }
  }
  const kind = (solo ? null : tag) ?? (header && w.setPieceT <= 0 ? 'cross' : w.oppMove?.kind ?? null);
  w.lastShotMove = kind;
  if (kind) w.moveShots[kind] = (w.moveShots[kind] ?? 0) + 1;
  if (hk) { hk.react = hk.ph.reaction; hk.hasRead = false; }
}

function oppClear(w: World, c: Player) {
  const b = w.ball;
  const side = c.x === 0 ? 1 : Math.sign(c.x);
  const pa = c.profile.attrs;
  // out wide, a defender under pressure usually just puts it out of play (a throw-in is safe)
  const wide = Math.abs(c.x) > 13;
  let kx = side * (wide ? 0.85 : 0.42) + (rand(w) - 0.5) * 0.3, ky = wide ? -0.55 : -0.9;
  const kl = len(kx, ky); kx /= kl; ky /= kl;
  const sp = 17 + pa.passing * 0.25 + pa.shotPower * 0.15;
  b.vx = kx * sp; b.vy = ky * sp; b.vz = 7.5 + rand(w) * 2; b.spin = 0;
  w.lastKick = null;
  releaseOpp(w, c);
  w.clearances++;
  w.events.push('clear');
}

/** the second player's big kick, the way he's pointing */
function oppClearDir(w: World, c: Player, kx: number, ky: number) {
  const b = w.ball;
  const pa = c.profile.attrs;
  const sp = 17 + pa.passing * 0.25 + pa.shotPower * 0.15;
  b.vx = kx * sp; b.vy = ky * sp; b.vz = 7.5 + rand(w) * 2; b.spin = 0;
  w.lastKick = null;
  releaseOpp(w, c);
  w.clearances++;
  w.events.push('clear');
}

/** move one of theirs (not the carrier) and turn him to the ball */
function runOpp(w: World, d: Player, tx: number, ty: number, maxSp: number) {
  if (d.stunT > 0) { d.vx *= 0.94; d.vy *= 0.94; }
  else moveDefender(d, tx, ty, maxSp);
  d.x = clamp(d.x + d.vx * DT, -HALF_W - 2, HALF_W + 2);
  d.y = clamp(d.y + d.vy * DT, -HALF_L - 1, HALF_L + 1);
  useEnergy(d);
  const sp = len(d.vx, d.vy);
  d.runPhase += sp * DT * 2.1;
  if (d.headerAnim > 0) d.headerAnim -= DT;
  const b = w.ball;
  let fx = b.x - d.x, fy = b.y - d.y;
  if (sp > 4 && fx * d.vx + fy * d.vy < 0) { fx = d.vx; fy = d.vy; }
  const fl = len(fx, fy) || 1;
  const tr = Math.min(1, 9 * DT);
  d.fx += (fx / fl - d.fx) * tr; d.fy += (fy / fl - d.fy) * tr;
  const nl = len(d.fx, d.fy) || 1; d.fx /= nl; d.fy /= nl;
}

/** one of your players runs into their carrier: a challenge for the ball */
function contactChallenge(w: World, c: Player) {
  const b = w.ball;
  if (w.challengeCool > 0) return false;
  // the player you control, plus your pressing man while your press is on
  const challengers = [w.player];
  if (w.ourPresser && w.ourPressT > 0 && w.ourPresser !== w.player) challengers.push(w.ourPresser);
  for (const t of challengers) {
    if (len(b.x - t.x, b.y - t.y) > 0.95 && len(c.x - t.x, c.y - t.y) > 0.9) continue;
    const ta = t.profile.attrs, ca = c.profile.attrs;
    const p = clamp(0.26 + (ta.tackling - ca.ballControl) * 0.03 + (ta.strength - ca.strength) * 0.012 -
      (has(c, 'Shield') ? 0.08 : 0) + (t === w.player ? 0.08 + assist(w) : -0.04), 0.1, 0.85);
    w.challengeCool = t === w.player ? 0.45 : 0.6;
    w.events.push('tackle');
    if (rand(w) < p) { winBack(w, t, c, t === w.player ? 0.2 : 0.35); return true; }
    // a mistimed challenge is sometimes a foul (more from behind, and more for the pressing man going in)
    const fromBehind = t.y > c.y + 0.3;
    if (rand(w) < ((t === w.player ? 0.05 : 0.2) + (fromBehind ? 0.12 : 0)) * (t.yellow && t !== w.player ? 0.4 : 1)) { ourFoul(w, c, t); return true; }
    // (you stay on your feet and close: a second go comes quickly)
    const k = t === w.player ? 0.75 : 0.5;
    t.vx *= k; t.vy *= k;
    return false;
  }
  return false;
}

/**
 * A won tackle doesn't always leave the ball at the winner's feet: often it's poked away loose,
 * anywhere in front of him (and off the pitch if he's near a line, a throw-in or a corner).
 */
function pokeLoose(w: World, t: Player, side: Side) {
  const b = w.ball;
  const a = (rand(w) - 0.5) * 2.4;
  const ca = Math.cos(a), sa = Math.sin(a);
  let dx = t.fx * ca - t.fy * sa, dy = t.fx * sa + t.fy * ca;
  // by the touchline a defender knocks it out of play more often than not: safety first
  if (Math.abs(b.x) > HALF_W - 6 && rand(w) < 0.6) {
    dx = Math.sign(b.x) * (0.8 + rand(w) * 0.4); dy = (rand(w) - 0.5) * 1.2;
    const l = len(dx, dy); dx /= l; dy /= l;
  }
  const sp = 4 + rand(w) * 6;
  b.x = t.x + t.fx * 0.5; b.y = t.y + t.fy * 0.5;
  b.vx = dx * sp; b.vy = dy * sp; b.vz = rand(w) * 2; b.spin = 0;
  b.struck = false;
  w.lastTouch = side; w.lastKick = null;
  w.passTarget = null; w.oppPassTarget = null; w.loftedToYou = false; w.charging = false; w.aftertouchT = 0;
  t.touchAnim = 0.18;
  w.events.push('loose');
}

/**
 * A slide that wins it: the ball runs on a couple of metres in the direction of the slide (he
 * doesn't slide along the grass with it at his feet), he's back up a moment later and goes after
 * it, and whoever's nearest can get there first.
 */
function slideWin(w: World, t: Player, c: Player, side: Side) {
  const b = w.ball;
  if (side === 'us') { w.oppCarrier = null; w.wonBack++; }
  c.stunT = 0.5; c.vx *= 0.3; c.vy *= 0.3;
  const l = len(t.vx, t.vy) || 1, dx = t.vx / l, dy = t.vy / l;
  b.x = t.x + dx * 0.9; b.y = t.y + dy * 0.9; b.z = 0;
  b.vx = dx * 3.2; b.vy = dy * 3.2; b.vz = 0; b.spin = 0; b.struck = false;
  w.lastTouch = side; w.lastKick = null;
  w.passTarget = null; w.oppPassTarget = null; w.loftedToYou = false; w.charging = false; w.aftertouchT = 0;
  t.slideAnim = Math.min(t.slideAnim, 0.22);
  t.vx *= 0.4; t.vy *= 0.4;
  if (side === 'us') { w.player = t; w.switchCool = 0.5; say(w, 'WON IT BACK!', 1.2); w.events.push('won'); }
  else w.events.push('loose');
}

function winBack(w: World, t: Player, c: Player, pokeChance = 0) {
  const b = w.ball;
  w.oppCarrier = null;
  c.stunT = 0.5; c.vx *= 0.3; c.vy *= 0.3;
  w.wonBack++;
  if (w.match) tackleKnock(w, c, t.slideAnim > 0);
  if (rand(w) < pokeChance) {
    pokeLoose(w, t, 'us');
    w.noTouchT = 0.15;
    say(w, 'TACKLE!', 1);
    return;
  }
  w.player = t; w.switchCool = 0.5;
  b.x = t.x + t.fx * 0.45; b.y = t.y + t.fy * 0.45; b.vx = t.vx * 0.5; b.vy = t.vy * 0.5; b.z = 0; b.vz = 0;
  b.struck = false;
  t.touchAnim = 0.18;
  w.lastTouch = 'us';
  w.events.push('won');
  say(w, 'WON IT BACK!', 1.2);
}

/** you pressed the button next to their carrier: go in for it (a slide from further out) */
function ourTackle(w: World, p: Player, dist: number) {
  const c = w.oppCarrier!;
  const b = w.ball;
  if (w.challengeCool > 0) return;
  const slide = dist > 1.45;
  w.challengeCool = slide ? 0.7 : 0.5;
  const ta = p.profile.attrs, ca = c.profile.attrs;
  const pw = clamp(0.42 + assist(w) + (ta.tackling - ca.ballControl) * 0.03 + (ta.strength - ca.strength) * 0.012 -
    (has(c, 'Shield') ? 0.08 : 0) - (slide ? 0.08 : 0), 0.1, 0.85);
  if (slide) {
    p.slideAnim = 0.55;
    const l = dist || 1;
    p.vx = ((b.x - p.x) / l) * 7; p.vy = ((b.y - p.y) / l) * 7;
    p.fx = (b.x - p.x) / l; p.fy = (b.y - p.y) / l;
  } else p.touchAnim = 0.18;
  w.events.push('tackle');
  // (a slide that wins it knocks it away: nobody slides along the grass with the ball at his feet)
  if (rand(w) < pw) { if (slide) slideWin(w, p, c, 'us'); else winBack(w, p, c, 0.2); return; }
  // you're attacking +y, so "from behind" is when you come from his +y side
  const fromBehind = p.y > c.y + 0.3;
  const pFoul = (slide ? 0.3 : 0.12) + (fromBehind ? 0.15 : 0);
  if (rand(w) < pFoul) { ourFoul(w, c, p, slide); return; }
  p.vx *= 0.3; p.vy *= 0.3;
  w.events.push('beaten');
}

/** you fouled their carrier: free kick to them, or a penalty in your box */

// ---------------------------------------------------------------------------------------------
// Law 12, cards. The referee books a foul by what it was:
//  - denying an obvious goal-scoring opportunity (he was through: few defenders between him and
//    goal, near enough, with the ball): red; in the box with a genuine attempt at the ball, yellow;
//  - stopping a promising attack (in the other half, going forward, not much cover): yellow;
//  - reckless (a slide from behind): usually yellow, now and then red; a slide or a challenge from
//    behind: sometimes yellow; an ordinary foul: rarely.
// A second yellow is a red, and a sent-off man leaves the pitch (his team plays a man short).
// ---------------------------------------------------------------------------------------------
function book(w: World, fouler: Player, victim: Player, foulerSide: Side, slide: boolean) {
  const b = w.ball;
  const dir = foulerSide === 'us' ? -1 : 1; // the direction the fouled side attacks
  const goalY = dir * HALF_L;
  const distGoal = len(victim.x, goalY - victim.y);
  const withBall = len(b.x - victim.x, b.y - victim.y) < 1.8;
  // covering defenders: goal side of him, in a corridor to goal (not the fouler)
  let cover = 0;
  for (const o of foulerSide === 'us' ? w.team : w.opp) {
    if (o === fouler) continue;
    const ahead = (o.y - victim.y) * dir;
    if (ahead > 0 && Math.abs(o.x - victim.x) < 4 + ahead * 0.5) cover++;
  }
  const fromBehind = (fouler.y - victim.y) * dir < -0.3;
  const inBoxNow = Math.abs(victim.x) < 20.16 && (goalY - victim.y) * dir < 16.5;
  const goingAtGoal = victim.vy * dir > 2.5;
  const dogso = withBall && goingAtGoal && distGoal < 26 && Math.abs(victim.x) < 18 && cover === 0;
  const spa = withBall && goingAtGoal && victim.y * dir > 0 && cover <= 1;
  // (real referees: about one foul in five is a yellow, one in a few hundred a straight red)
  let card: 'yellow' | 'red' | null = null;
  if (dogso) card = inBoxNow && !(slide && fromBehind) ? 'yellow' : 'red';
  else if (slide && fromBehind) card = rand(w) < 0.03 ? 'red' : rand(w) < 0.4 ? 'yellow' : null;
  else if (spa) card = rand(w) < 0.35 ? 'yellow' : null;
  else if (slide || fromBehind) card = rand(w) < 0.1 ? 'yellow' : null;
  else card = rand(w) < 0.06 ? 'yellow' : null;
  if (!card) return;
  const name = `#${fouler.num} ${fouler.profile.name.split(' ').slice(-1)[0]}`;
  if (card === 'yellow' && !fouler.yellow) {
    fouler.yellow = true;
    w.stats[foulerSide].yellows++;
    w.events.push('yellow');
    say(w, `YELLOW CARD · ${name}`, 1.8);
    return;
  }
  // a straight red, or a second yellow
  w.stats[foulerSide].reds++;
  w.events.push('red');
  say(w, card === 'yellow' ? `SECOND YELLOW · ${name} OFF` : `RED CARD · ${name} OFF`, 2.2);
  sendOff(w, fouler, foulerSide);
}

function sendOff(w: World, p: Player, side: Side) {
  const list = side === 'us' ? w.team : w.opp;
  const i = list.indexOf(p);
  if (i < 0 || list.length <= 7) return; // (a team needs seven: we don't abandon matches)
  list.splice(i, 1);
  w.sentOff.push(p); w.sentOffSide.set(p, side);
  if (w.oppCarrier === p) w.oppCarrier = null;
  if (w.passTarget === p) w.passTarget = null;
  if (w.oppPassTarget === p) w.oppPassTarget = null;
  if (w.player === p) {
    // you lose the man you were controlling: you take the nearest teammate to the ball
    let best = list[0], bd = Infinity;
    for (const t of list) { const d = len(t.x - w.ball.x, t.y - w.ball.y); if (d < bd) { bd = d; best = t; } }
    w.player = best;
  }
  p.x = (side === 'us' ? -1 : 1) * (HALF_W + 6); p.y = 0; p.vx = p.vy = 0;
}

function ourFoul(w: World, c: Player, fouler: Player | null = null, slide = false) {
  const b = w.ball;
  w.ourFouls++;
  w.challengeCool = 2;
  if (fouler && w.match) book(w, fouler, c, 'us', slide);
  if (advantage(w, 'them', c, null)) return;
  w.fouled = { p: c, t: w.t, x: c.x, y: c.y };
  b.vx = b.vy = b.vz = 0; b.z = 0; b.spin = 0; b.struck = false;
  w.oppCarrier = null;
  if (c.y < -HALF_L + 16.5 && Math.abs(c.x) < 20.16) {
    say(w, `PENALTY TO ${w.oppShort}`, 2);
    w.events.push('penalty');
    w.restart = { kind: 'penalty', team: 'them', x: 0, y: -HALF_L + 11 };
  } else {
    say(w, `FOUL: FREE KICK ${w.oppShort}`, 1.4);
    w.events.push('foul');
    w.restart = { kind: 'free', team: 'them', x: clamp(c.x, -HALF_W + 0.5, HALF_W - 0.5), y: clamp(c.y, -HALF_L + 0.5, HALF_L - 0.5), fouled: c };
  }
  w.resetT = 0.9;
  if (w.match) maybeInjure(w, c, 'them', slide);
}

/**
 * How fast their man runs with the ball (x his top speed). Flat out with open grass ahead or
 * when he's just going past your man; otherwise he keeps a little back to look up and pass.
 */
function carrySpeed(w: World, c: Player, dx: number, dy: number, counter: boolean) {
  let open = true;
  for (const t of w.team) {
    const ox = t.x - c.x, oy = t.y - c.y;
    const along = ox * dx + oy * dy, side = Math.abs(ox * dy - oy * dx);
    // beating his man: the defender is level or just behind, close (a burst, but with the ball: a
    // defender at full tilt can stay with him)
    if (along > -2.5 && along < 1 && side < 2.5) return 0.96;
    if (along >= 1 && along < 12 && side < 3 + along * 0.4) open = false;
    if (Math.hypot(ox, oy) < 3) open = false;
  }
  // (running with the ball is slower than without it, like yours: only knocking it on into open
  //  space on a break does he go at full speed)
  if (open) return counter ? 1 : tuning.dribbleSpeed;
  return counter ? 0.92 : 0.88;
}

/**
 * Pass and move, and support for the man on the ball. The man who just passed runs into space for
 * the return (a one-two); the two nearest teammates move to open angles around the ball, one
 * further forward and one as a safe outlet, each free of opponents, with a clear lane, and not on
 * top of another teammate. Re-thought a few times a second so the runs look purposeful.
 */
function supportSpots(w: World, side: Side, ball: { x: number; y: number }, carrier: Player | null) {
  const cache = w.supportCache[side];
  if (w.t - cache.t < 0.35 && cache.key === carrier) return cache.spots;
  const mates = side === 'us' ? w.team : w.opp;
  const enemies = side === 'us' ? w.opp : w.team;
  const dir = side === 'us' ? 1 : -1;
  const spots = new Map<Player, { x: number; y: number; why: string }>();
  const taken: { x: number; y: number }[] = [];
  const openAt = (x: number, y: number) => { let f = Infinity; for (const e of enemies) f = Math.min(f, len(e.x - x, e.y - y)); return f; };
  const laneFrom = (fx: number, fy: number, x: number, y: number) => {
    const dx = x - fx, dy = y - fy, d = len(dx, dy) || 1;
    for (const e of enemies) {
      const along = ((e.x - fx) * dx + (e.y - fy) * dy) / d;
      if (along < 1 || along > d - 1) continue;
      if (Math.abs((e.x - fx) * dy - (e.y - fy) * dx) / d < 2.2) return false;
    }
    return true;
  };
  // the lane has to be open from where he is now and from where he's going
  const laneOk = (x: number, y: number) => laneFrom(ball.x, ball.y, x, y) && (!carrier || laneFrom(carrier.x, carrier.y, x, y));
  // the man on the ball is going somewhere: don't stand where he's about to run (nor where he is now)
  const cx = carrier?.x ?? ball.x, cy = carrier?.y ?? ball.y;
  const cvx = carrier?.vx ?? 0, cvy = carrier?.vy ?? 0, cv = len(cvx, cvy);
  const inHisPath = (x: number, y: number) => {
    if (cv < 2) return false;
    const dx = x - cx, dy = y - cy, d = len(dx, dy) || 1;
    return d < 20 && (dx * cvx + dy * cvy) / (d * cv) > 0.8;
  };
  const crowded = (x: number, y: number, self: Player) => {
    if (len(x - ball.x, y - ball.y) < 9 || len(x - cx, y - cy) < 9 || inHisPath(x, y)) return true;
    if (taken.some((q) => len(q.x - x, q.y - y) < 7)) return true;
    return mates.some((m) => m !== self && m !== carrier && !spots.has(m) && len(m.x - x, m.y - y) < 5);
  };
  const inPitch = (x: number, y: number) => Math.abs(x) < HALF_W - 2 && Math.abs(y) < HALF_L - 3;
  // a man running past the dribbler to get there is no option on the way: go round your own side of him
  const crossesHim = (self: Player, x: number, y: number) => {
    const sx = x - self.x, sy = y - self.y, sl = len(sx, sy) || 1;
    const t = clamp(((cx - self.x) * sx + (cy - self.y) * sy) / (sl * sl), 0, 1);
    if (len(self.x + sx * t - cx, self.y + sy * t - cy) < 6) return true;
    // already beside him: stay on your side of his line and don't race him upfield
    if (cv > 2 && len(self.x - cx, self.y - cy) < 8) {
      const side = (q: number, r: number) => Math.sign((q - cx) * cvy - (r - cy) * cvx);
      if (side(x, y) !== side(self.x, self.y)) return true;
      if (((x - cx) * cvx + (y - cy) * cvy) / cv > 3) return true;
    }
    return false;
  };
  const score = (x: number, y: number, self: Player, wantForward: number) => {
    if (!inPitch(x, y) || crowded(x, y, self) || crossesHim(self, x, y)) return -Infinity;
    const open = Math.min(openAt(x, y), 8);
    const fwd = (y - ball.y) * dir;
    const reach = len(x - self.x, y - self.y);
    return open * 1.6 + (laneOk(x, y) ? 5 : -10) + fwd * wantForward - reach * 0.25;
  };
  // 0) the pocket (positional play: Guardiola, Arteta, De Zerbi): while the ball is still behind
  //    their midfield, one or two of the attacking midfielders stand BETWEEN their midfield and
  //    their back line, in the half-spaces, where nobody is on them, out of the cover shadow of
  //    their midfielders (so the pass to them is on) and with room to turn. A pass to him breaks
  //    their midfield line. One holding midfielder always stays behind the ball (rest defence).
  for (const pk of pocketSpots(w, side, ball, carrier, laneFrom, openAt)) {
    spots.set(pk.p, { x: pk.x, y: pk.y, why: 'pocket' });
    taken.push(pk);
  }
  // 1) the one-two: whoever just passed goes again, into space beyond the receiver
  const gg = w.giveGo[side];
  if (gg.p && gg.p !== carrier && w.t - gg.t < 2.6 && !gg.p.stunT) {
    let best: { x: number; y: number } | null = null, bs = -Infinity;
    for (const lat of [-10, -6, 0, 6, 10]) for (const f of [6, 10, 14]) {
      const x = ball.x + lat, y = ball.y + dir * f;
      const sc = score(x, y, gg.p, 0.35);
      if (sc > bs) { bs = sc; best = { x, y }; }
    }
    if (best && bs > 0) { spots.set(gg.p, { ...best, why: 'give-go' }); taken.push(best); }
  }
  // 2) two more at open angles: the nearest teammates (not the keeper, not the deepest centre-backs)
  // (not the wingers and strikers while the ball is short of the final third: they stay high and
  //  wide, pinning their back line; the short options come from the midfield and the full-backs)
  const early = (ball.y * dir) < HALF_L - 35;
  const nearest = mates
    .filter((m) => m !== carrier && !spots.has(m) && len(m.x - ball.x, m.y - ball.y) < 28)
    .filter((m) => !early || !['W', 'ST'].includes(zoneOf(w, side, m)?.role ?? ''))
    .sort((a, c) => len(a.x - ball.x, a.y - ball.y) - len(c.x - ball.x, c.y - ball.y))
    .slice(0, 3);
  nearest.forEach((m, i) => {
    let best: { x: number; y: number } | null = null, bs = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      for (const r of i === 2 ? [16, 20] : [10, 13, 16]) {
        const x = ball.x + Math.cos(a) * r, y = ball.y + Math.sin(a) * r;
        // the first offers it forward, the second is the safe one (square or behind), the third further on
        const sc = score(x, y, m, i === 0 ? 0.3 : i === 1 ? -0.1 : 0.45);
        if (sc > bs) { bs = sc; best = { x, y }; }
      }
    }
    // already in a good place (a clear lane, nobody on you, a sensible distance)? stay and show for it
    const here = len(m.x - ball.x, m.y - ball.y);
    if (here > 8 && here < 20 && laneOk(m.x, m.y) && openAt(m.x, m.y) > 3.5) {
      const sc = score(m.x, m.y, m, i === 0 ? 0.3 : i === 1 ? -0.1 : 0.45) + 3;
      if (sc > bs) { bs = sc; best = { x: m.x + (m.vx ?? 0) * 0.3, y: m.y + (m.vy ?? 0) * 0.3 }; }
    }
    if (best && bs > 0) { spots.set(m, { ...best, why: ['support', 'support-safe', 'support-far'][i] }); taken.push(best); }
  });
  cache.t = w.t; cache.key = carrier; cache.spots = spots;
  return spots;
}

/**
 * The pocket between their lines: up to two spots (and who goes there), while the ball is behind
 * their midfield line. Each spot is in the half-spaces or the middle, at least 4 m from anyone of
 * theirs, with a clear lane from the ball, and staggered (not level with each other).
 */
function pocketSpots(
  w: World, side: Side, ball: { x: number; y: number }, carrier: Player | null,
  laneFrom: (fx: number, fy: number, x: number, y: number) => boolean, openAt: (x: number, y: number) => number,
) {
  const out: { p: Player; x: number; y: number }[] = [];
  if (!w.match || !carrier) return out;
  const dir = side === 'us' ? 1 : -1;
  const { mid, back } = oppLines(w, side);
  const bd = ball.y * dir;
  // only while it's behind their midfield, and only if there's a pocket to stand in
  if (bd > mid - 2 || back - mid < 5) return out;
  const lo = Math.max(mid + 2.5, bd + 7), hi = Math.min(back - 2.5, bd + 30);
  if (hi < lo) return out;
  const mates = side === 'us' ? w.team : w.opp;
  const enemies = side === 'us' ? w.opp : w.team;
  // who can go there: attacking midfielders first, then the central midfielders, then the striker
  // dropping off (never the holding midfielder: he's the rest defence; nor the wingers: they hold the
  // width, which is what stretches their block and opens the pocket in the first place)
  const rank: Record<string, number> = { AM: 0, CM: 1, ST: 2 };
  const cands = mates.filter((m) => m !== carrier && !w.sentOff.includes(m) && rank[playerRole(w, side, m)] !== undefined && m.stunT <= 0)
    .sort((a, b) => rank[playerRole(w, side, a)] - rank[playerRole(w, side, b)]);
  const prev = w.pocketPrev[side];
  const laneWide = (fx: number, fy: number, x: number, y: number) => {
    const dx = x - fx, dy = y - fy, d = len(dx, dy) || 1;
    for (const e of enemies) {
      const along = ((e.x - fx) * dx + (e.y - fy) * dy) / d;
      if (along < 1 || along > d - 1) continue;
      if (Math.abs((e.x - fx) * dy - (e.y - fy) * dx) / d < 2.1 + along * 0.08) return false;
    }
    return true;
  };
  const def: Side = side === 'us' ? 'them' : 'us';
  const midX = enemies.filter((e) => /^(DM|CM|AM)$/.test(playerRole(w, def, e)) && Math.abs(e.y * dir - mid) < 8).map((e) => e.x).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < midX.length; i++) if (midX[i] - midX[i - 1] > 7) gaps.push((midX[i] + midX[i - 1]) / 2);
  if (midX.length) { gaps.push(midX[0] - 6, midX[midX.length - 1] + 6); }
  // how good a spot is for him: free, the pass to it on (out of their cover shadows), room to turn,
  // near the ball's side, and not a long way from where he is (he slides into it, a few metres at a
  // time, rather than chasing a spot across the pitch)
  const value = (m: Player, x: number, y: number) => {
    const yd = y * dir;
    if (yd < lo || yd > hi || Math.abs(x) > 18) return -Infinity;
    const open = openAt(x, y);
    if (open < 3) return -Infinity;
    // (the lane as a passer sees it: wider the further it has to go, a defender can step across)
    if (!laneWide(carrier.x, carrier.y, x, y)) return -Infinity;
    void laneFrom;
    let behind = false;
    for (const e of enemies) if (len(e.x - x, e.y - y) < 3.5 && (e.y - y) * dir > 0) behind = true;
    return Math.min(open, 7) * 1.4 + (behind ? 0 : 2) - Math.abs(x - ball.x) * 0.05 - len(m.x - x, m.y - y) * 0.3;
  };
  for (const m of cands) {
    if (out.length >= 2) break;
    if (len(m.x - ball.x, m.y - ball.y) > 34) continue;
    let best: { x: number; y: number } | null = null, bs = -Infinity;
    // where he was going last time, if it's still good (no hopping about)
    const keep = prev.get(m);
    if (keep) { const v = value(m, keep.x, keep.y); if (v > -Infinity) { best = keep; bs = v + 2.5; } }
    // spots round him, and the half-spaces
    const tries: { x: number; y: number }[] = [];
    for (let dx = -8; dx <= 8; dx += 2.5) for (let dy = -6; dy <= 6; dy += 3) tries.push({ x: m.x + dx, y: m.y + dy });
    // the gaps in their midfield line: half way between two of their midfielders (and just
    // outside the end ones), a few metres beyond them; the pass goes through the gap
    for (const gx of gaps) for (const yd of [lo, lo + 3, (lo + hi) / 2]) tries.push({ x: gx, y: yd * dir });
    for (const t of tries) {
      // (the second man stands apart from the first, and not level with him)
      if (out.length && (len(t.x - out[0].x, t.y - out[0].y) < 9 || (Math.abs(t.y - out[0].y) < 2 && Math.abs(t.x - out[0].x) < 14))) continue;
      const v = value(m, t.x, t.y);
      if (v > bs) { bs = v; best = t; }
    }
    if (best && bs > 3) out.push({ p: m, x: best.x, y: best.y });
  }
  prev.clear();
  for (const o of out) prev.set(o.p, { x: o.x, y: o.y });
  return out;
}

/** their shape when they have it: every spot first, then room made around the runs, the ball and the receiver */
function oppAttackSpots(w: World, keep: Player | null) {
  const spots = new Map<Player, { x: number; y: number }>();
  const fixed: { x: number; y: number }[] = [];
  // the man on the ball (or the one it's going to) gets options around him
  const hub = w.oppCarrier ?? keep;
  const at = hub === w.oppCarrier ? { x: w.ball.x + (hub?.vx ?? 0) * 0.8, y: w.ball.y + (hub?.vy ?? 0) * 0.8 } : hub ? { x: hub.x + hub.vx * 0.5, y: hub.y + hub.vy * 0.5 } : w.ball;
  const sup = hub && !w.keeper.holding && w.match ? supportSpots(w, 'them', at, hub) : new Map();
  w.oppSupport = sup;
  // the ball wide in your final third: they fill your box, the way a real attack does for a cross
  // or a pull-back: the striker near post, the far winger far post, a midfielder to the penalty
  // spot (the cut-back), another arriving late at the edge of the box
  const jobs = new Map<Player, { x: number; y: number; why: string }>();
  if (w.match && hub && Math.abs(w.ball.x) > 12 && w.ball.y < -HALF_L + 36) {
    const sx = Math.sign(w.ball.x) || 1;
    const deep = w.ball.y < -HALF_L + 16;
    const free = w.opp.filter((o) => o !== hub && o !== keep && o !== w.oppCarrier && !moveSpot(w, o));
    const slots: { x: number; y: number; why: string; roles: string[] }[] = [
      { x: sx * 4, y: -HALF_L + 6, why: 'box-near', roles: ['ST'] },
      { x: -sx * 5, y: -HALF_L + 8, why: 'box-far', roles: ['W', 'ST', 'AM'] },
      { x: -sx * 2, y: -HALF_L + 12, why: 'box-spot', roles: ['AM', 'CM', 'W'] },
      { x: -sx * 3, y: deep ? -HALF_L + 17 : -HALF_L + 21, why: 'box-late', roles: ['CM', 'AM', 'DM'] },
    ];
    for (const sl of slots) {
      let best: Player | null = null, bd = 32;
      for (const o of free) {
        if (jobs.has(o) || !sl.roles.includes(roleOf(w, o))) continue;
        // (the far post is the winger on the far side)
        if (sl.why === 'box-far' && roleOf(w, o) === 'W' && Math.sign(o.x) === sx) continue;
        const d = len(o.x - sl.x, o.y - sl.y);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) { jobs.set(best, sl); sup.delete(best); }
    }
  }
  w.oppBoxJobs = jobs;
  for (const d of w.opp) {
    if (d === keep || d === w.oppCarrier) { fixed.push({ x: d.x, y: d.y }); continue; }
    const m = moveSpot(w, d);
    if (m) { fixed.push(m); continue; }
    const jb = jobs.get(d);
    if (jb) { fixed.push(jb); continue; }
    const su = sup.get(d);
    if (su) { fixed.push(su); continue; }
    spots.set(d, { ...attackSpot(w, d) });
  }
  if (w.oppCarrier) fixed.push({ x: w.ball.x, y: w.ball.y });
  spreadSpots(spots, fixed, 8);
  return spots;
}

/** their man on the ball: drive at your goal, pass, shoot */
function oppAttack(w: World, c: Player) {
  const b = w.ball;
  w.oppHeldT += DT;
  const oppShape = oppAttackSpots(w, c);
  // where each is going: a move's run, a job in the box, a support spot, or his shape
  // (the runs and jobs are spread out so two never aim for the same spot)
  const plan = new Map<Player, { m: ReturnType<typeof moveSpot>; jb: { x: number; y: number; why: string } | null | undefined; su: any; s: { x: number; y: number } }>();
  const runs = new Map<Player, { x: number; y: number }>();
  for (const d of w.opp) {
    if (d === c) continue;
    const m = moveSpot(w, d);
    const jb = m ? null : w.oppBoxJobs.get(d);
    const su = m || jb ? null : w.oppSupport.get(d);
    const s = m ? m : jb ?? su ?? oppShape.get(d) ?? attackSpot(w, d);
    plan.set(d, { m, jb, su, s });
    if (m || jb) runs.set(d, { x: s.x, y: s.y });
  }
  if (runs.size > 1) {
    spreadSpots(runs, [{ x: c.x, y: c.y }], 4);
    for (const [d, r] of runs) { const pl = plan.get(d)!; pl.s = { ...pl.s, x: r.x, y: r.y }; }
  }
  for (const d of w.opp) {
    if (d === c) continue;
    const { m, jb, su, s } = plan.get(d)!;
    d.why = m ? 'move' : jb ? jb.why : su ? su.why : 'shape-att';
    const z = zoneSpot(w, 'them', d, s.x, s.y, d.why);
    // with the ball still at his feet, runners hold your line (stay onside) and go when he passes
    const onside = Math.min(-Math.min(offsideLine(w, 'them'), offsideLine(w, 'them', 0.7)), b.y) + 1;
    runOpp(w, d, z.x, Math.max(z.y, onside), topSpeed(d) * (m?.sprint || su || jb ? 1 : 0.85));
  }
  // carry it at goal, away from your players (an isolated winger goes at his man and cuts inside)
  const mv = w.oppMove;
  const iso = mv && mv.kind === 'isolation' && mv.runner === c;
  let dx = -c.x * 0.04, dy = -1;
  if (iso) { dx = (c.x * 0.35 - c.x) * 0.15; dy = -1; }
  // overload: the wide man goes down the line to the byline for the cutback
  const downLine = !!mv && (mv.kind === 'overload' || (iso && sys(w).moves.cross >= 0.5)) && Math.abs(c.x) > 12 && c.y > -HALF_L + 10;
  if (downLine) dx = 0;
  // a wide man in midfield carries it down the line, not across the middle; in the final third
  // too, all the way to the byline (for the pull-back), cutting in only at the very end
  else if (!iso && Math.abs(c.x) > 15 && c.y > -HALF_L + 25) dx = 0;
  else if (!iso && Math.abs(c.x) > 12 && c.y > -HALF_L + 7) dx = 0;
  else if (!iso && Math.abs(c.x) > 12) dx = -Math.sign(c.x) * 0.6;
  // clean through: straight at goal (aiming a yard inside the near post, to open the angle)
  const through = len(c.x, c.y + HALF_L) < 35 && clearThrough(w, c);
  if (through) { const tx = Math.sign(c.x) * 1.5 - c.x, ty = -HALF_L - c.y, tl = len(tx, ty) || 1; dx = tx / tl; dy = ty / tl; }
  for (const t of w.team) {
    const ox = c.x - t.x, oy = c.y - t.y;
    const d2 = ox * ox + oy * oy;
    if (d2 < 36) { const k = iso || downLine ? 0.5 : 1; dx += (ox / (d2 + 0.5)) * 2.2 * k; dy += (oy / (d2 + 0.5)) * 1.2 * k; }
  }
  const dl = len(dx, dy) || 1; dx /= dl; dy /= dl;
  if (c.stunT > 0 || w.oppHeldT < 0) { c.vx *= 0.85; c.vy *= 0.85; }
  else moveDefender(c, c.x + dx * 5, c.y + dy * 5, topSpeed(c) * carrySpeed(w, c, dx, dy, !!mv && (mv.kind === 'counter' || !!iso)));
  c.x = clamp(c.x + c.vx * DT, -HALF_W + 0.5, HALF_W - 0.5);
  c.y = clamp(c.y + c.vy * DT, -HALF_L + 1, HALF_L - 1);
  useEnergy(c);
  trackTurning(c);
  const sp = len(c.vx, c.vy);
  c.runPhase += sp * DT * 2.1;
  if (sp > 0.5) {
    const tr = Math.min(1, c.ph.turnRate * DT);
    c.fx += (c.vx / sp - c.fx) * tr; c.fy += (c.vy / sp - c.fy) * tr;
    const nl = len(c.fx, c.fy) || 1; c.fx /= nl; c.fy /= nl;
  } else if (w.oppHeldT < 0) { c.fx = 0; c.fy = -1; }
  b.x = c.x + c.fx * 0.55; b.y = c.y + c.fy * 0.55; b.z = 0;
  b.vx = c.vx; b.vy = c.vy; b.vz = 0; b.spin = 0; b.struck = false;

  if (contactChallenge(w, c)) return;
  // the second player has him: he passes and shoots, not the computer
  if (ctl && ctl.man === c) { p2Carry(w, c); return; }
  // the man the cutback was for: first time, no touch
  if (w.oneTouchFor === c) {
    w.oneTouchFor = null;
    if (len(c.x, c.y + HALF_L) < 24) { w.lastShotMove = 'cutback'; oppShoot(w, c, false, 'cutback'); return; }
  }
  if (w.oppHeldT < 0.3) return;
  if (w.oppDelivery) {
    // a corner or a long throw: into the box, in the air, to their best header of the ball
    w.oppDelivery = false; w.oppQuickPass = false;
    const box = w.opp.filter((o) => o !== c && o.y < -HALF_L + 18 && Math.abs(o.x) < 18);
    const t = box.sort((o1, o2) => o2.profile.attrs.heading + o2.profile.body.height * 5 - (o1.profile.attrs.heading + o1.profile.body.height * 5))[0];
    if (t) { oppPass(w, c, t, true); w.setPieceT = 4; return; }
  }
  if (w.oppQuickPass) {
    // kick-off / throw-in: play it to the nearest free teammate
    w.oppQuickPass = false;
    let t: Player | null = null, bd = Infinity;
    for (const o of w.opp) { if (o === c) continue; const d = len(o.x - c.x, o.y - c.y); if (d < bd) { bd = d; t = o; } }
    if (t) { oppPass(w, c, t); return; }
  }

  const gdist = len(c.x, c.y + HALF_L);
  const a = c.profile.attrs;
  const range = at11(a.shotPower, 15, 21, 27) + (has(c, 'Power Striker') ? 5 : 0);
  let pressure = Infinity;
  for (const t of w.team) pressure = Math.min(pressure, len(t.x - c.x, t.y - c.y));
  // clean through on the keeper: nobody of yours between him and the goal, nobody on his heels. He
  // doesn't snatch at it from 18 m: he runs on in and finishes from close in, or as the keeper comes
  // out to him, or as a chaser gets to him
  if (gdist < 35 && clearThrough(w, c)) {
    const hk = w.homeKeeper;
    const kd = hk ? len(hk.x - c.x, hk.y - c.y) : 99;
    const caught = w.team.some((t) => len(t.x - c.x, t.y - c.y) < 1.7);
    const close = gdist < at11(a.finishing, 9, 11, 13);
    if (close || kd < 4.5 || caught || (c.y < -HALF_L + 4 && Math.abs(c.x) < 12)) { oppShoot(w, c, false, 'oneonone'); return; }
    if (c.y >= -HALF_L + 4) return; // (keep running in; down by the byline out wide, he pulls it back as usual)
  }
  // shooting: in the box with a sight of goal (or nobody to give it to), or from range only when the
  // lane's clear, he's had a look up and nothing better is on (real sides take two in three shots in the box)
  if (gdist < range && Math.abs(c.x) < gdist * 0.9 + 2) {
    const sight = !laneBlocked(w, c.x, c.y, 0, -HALF_L);
    const inArea = c.y < -HALF_L + 16.5 && Math.abs(c.x) < 20.16;
    // in the box: free in front of him and not close yet, he runs on at the keeper (one-on-one,
    // round him or a closer finish); otherwise he hits it
    const hk = w.homeKeeper;
    const runOn = spaceAhead(w, c) && pressure > 3 && gdist > 9 && !(hk && len(hk.x - c.x, hk.y - c.y) < 5);
    if (inArea && !runOn && (sight || pressure < 1.5 || gdist < 9)) { oppShoot(w, c, false); return; }
    if (inArea && runOn && w.oppHeldT > 1.6) { oppShoot(w, c, false); return; }
    // outside the box: a real side shoots from there only when it's on and nothing better is: if he
    // can run on into the box he does, and the long shot is for a man about to be closed down (or a
    // Power Striker), from no further out than about 22 m
    if (!inArea && sight && w.oppHeldT > 0.7 && !spaceAhead(w, c)) {
      const fwd = passOptions(w, c).find((o) => o.progress > 2 && o.score > 1.5);
      const closing = pressure < 3.2;
      const far = gdist > (has(c, 'Power Striker') ? 26 : 22);
      if (!far && ((has(c, 'Power Striker') && (closing || !fwd)) || (closing && !fwd) || (closing && gdist < 18) || (!fwd && w.oppHeldT > 1.8))) { oppShoot(w, c, false); return; }
    }
  }
  // the wall pass (the "up" of up-back-through): it's been played into him with a man tight on his
  // back, so he can't turn: he sets it first time to a team-mate facing the play, who then has the
  // pass through (the third man)
  if (w.oppHeldT < 0.45 && !canTurn(w, 'them', c) && pressure < 2.6 && c.y < HALF_L - 20) {
    const lay = passOptions(w, c).find((o) => o.progress < 2 && o.score > 0.5 && len(o.t.x - c.x, o.t.y - c.y) < 16 && canTurn(w, 'them', o.t));
    if (lay) { w.thirdMan = { side: 'them', by: lay.t, t: w.t }; oppPass(w, c, lay.t); return; }
  }
  // look up before deciding: a composed player takes a touch first (direct systems play quicker)
  const composure = (0.45 - (a.ballControl - 8) * 0.015) * (1 - sys(w).vertical * 0.4);
  if (w.oppHeldT < composure && pressure > 2) return;
  // direct sides: from the back, hit the strikers early and play for the knock-down / second ball
  const S = sys(w);
  const role = themXI(w)[c.slot]?.role;
  if (S.vertical >= 0.9 && (role === 'CB' || role === 'FB' || role === 'DM') && w.oppHeldT >= composure) {
    const target = w.opp.filter((o) => themXI(w)[o.slot]?.role === 'ST' && c.y - o.y > 18).sort((o1, o2) => o2.profile.attrs.heading - o1.profile.attrs.heading)[0];
    if (target && rand(w) < 0.6) { oppPass(w, c, target, true); return; }
  }
  if (attackMoves(w, c, pressure, composure)) return;
  const opt = passOptions(w, c);
  const best = opt[0];
  const space = spaceAhead(w, c);
  // the third man: he's just had it laid back to him, facing the play: the pass through is on
  if (w.thirdMan?.side === 'them' && w.thirdMan.by === c && w.t - w.thirdMan.t < 2.5) {
    const thr = opt.find((o) => o.breaks > 0 && o.score > 1);
    if (thr) { w.thirdMan = null; oppPass(w, c, thr.t); return; }
  }
  // baiting the press (De Zerbi): a patient side's centre-back or holding man with nothing on yet
  // doesn't hurry it: he waits on the ball, inviting the presser on, and plays it the moment he
  // commits (then the man he's left is free); a second or so at most
  const patientSide = S.patience >= 1.2;
  if (patientSide && (role === 'CB' || role === 'DM') && c.y > 0 && pressure > 3.4 && pressure < 10 &&
      !(best && best.breaks > 0 && best.score > 3) && w.oppHeldT < composure + 1.1) { w.oppBait = true; return; }
  // somebody's closing him down: move it on early if there's a good safe pass (one/two-touch football)
  if (pressure < 3.5 && best && best.score > 2) { oppPass(w, c, best.t); return; }
  // closed down with nothing good on: back to a free centre-back stepping up in midfield (recycle it)
  if (pressure < 3.5 && c.y < HALF_L / 3 && w.oppHeldT > 0.4) {
    const back = opt.find((o) => roleOf(w, o.t) === 'CB' && o.t.y < HALF_L / 3 && o.progress < 0 && o.score > -3);
    if (back) { oppPass(w, c, back.t); return; }
  }
  if (pressure < 2.0) {
    // pressed: a safe pass if there is one; the target man turns and shoots from further out;
    // otherwise shield it and ride the challenge (clear it only when really stuck deep)
    if (best && best.score > 0) { oppPass(w, c, best.t); return; }
    // nothing on: back to a free centre-back stepping up in midfield, who starts it again
    if (c.y < HALF_L / 3) {
      const back = opt.find((o) => roleOf(w, o.t) === 'CB' && o.t.y < HALF_L / 3 && o.progress < 0);
      if (back && back.score > -3) { oppPass(w, c, back.t); return; }
    }
    if (has(c, 'Power Striker') && gdist < 25) { oppShoot(w, c, false); return; }
    if (c.y > 15 && pressure < 1.2 && w.oppHeldT > 1) { oppClear(w, c); return; }
    return;
  }
  // a line-breaking pass is on: play it
  if (best && best.progress > 6 && best.score > 3.5) { oppPass(w, c, best.t); return; }
  // their striker outside the final third: lay it off and go again rather than run through midfield
  if (role === 'ST' && c.y > -HALF_L + 35 && best && best.score > -1 && w.oppHeldT > 0.25) { oppPass(w, c, best.t); return; }
  // at the far end of his zone (a centre-back past halfway, a full-back near the box): move it on
  if (pastZone(w, 'them', c) && best && best.score > 1 && w.oppHeldT > 0.4) { oppPass(w, c, best.t); return; }
  // free space in front: carry it (progressive carry), but not for ever (a patient side building
  // from the back in its own half moves the ball rather than running with it, until it's had a few passes)
  if (space && w.oppHeldT < 2.2 && !(patientSide && c.y > 0 && w.seqPasses < 3)) return;
  // otherwise keep it moving: the best safe pass, sideways or back if that's what's on (circulation).
  // A patient side circulates on two touches, to a man who's free (it doesn't stand on the ball
  // waiting to be tackled): the patience is in not forcing it forward, not in holding it.
  if (patientSide && w.oppHeldT > 0.7) {
    const safe = opt.find((o) => o.score > -1 && len(o.t.x - c.x, o.t.y - c.y) < 30 && w.team.every((m) => len(m.x - o.t.x, m.y - o.t.y) > 4));
    if (safe) { oppPass(w, c, safe.t); return; }
  }
  if (w.oppHeldT > 0.9 * sys(w).patience && best && best.score > -1) { oppPass(w, c, best.t); return; }
  if (w.oppHeldT > 3 && c.y > 15) oppClear(w, c);
}

/** every pass he could play, best first: forward progress, how free the receiver is, a safe lane */
function passOptions(w: World, c: Player) {
  const out: { t: Player; score: number; progress: number; breaks: number }[] = [];
  // your lines, from their side (depth towards your goal)
  const L = oppLines(w, 'them');
  const cd = -c.y;
  for (const t of w.opp) {
    if (t === c || t.stunT > 0) continue;
    const d = len(t.x - c.x, t.y - c.y);
    if (d < 4 || d > 40) continue;
    const progress = c.y - t.y; // towards your goal
    let open = 99;
    for (const m of w.team) open = Math.min(open, len(m.x - t.x, m.y - t.y));
    // patient sides keep it short: no 30 m switches; only the direct and pressing sides look long
    if (sys(w).vertical < 0.3 && d > 28) continue;
    if (sys(w).vertical < 0.6 && d > 32) continue;
    const safe = passSafe(w, c.x, c.y, t.x, t.y);
    const loftOk = !safe && d > 14 && loftSafe(w, t.x, t.y, d);
    if (!safe && !loftOk) continue; // a pass anyone of yours can get to is just giving it away
    const S = sys(w);
    const score = progress * (0.35 + S.vertical * 0.3) + Math.min(open, 8) * 0.7 - d * 0.05 * (2 - S.vertical) - (safe ? 0 : 3.5 - S.vertical * 2.5) - (open < 2 ? 4 : 0) -
      // a long one has to be worth it: a short option that's free beats a hopeful 35 m ball
      Math.max(0, d - 24) * (0.22 - S.vertical * 0.1) +
      (t.profile.style === 'Target Man' && progress > 0 ? 1 + S.vertical * 2.5 : 0) +
      // crossing sides look for the wide man high up the pitch
      (Math.abs(t.x) > 17 && t.y < -HALF_L + 35 ? S.moves.cross * 3 : 0) +
      // the striker in or near your box, free: that's where goals come from (a real No. 9 takes a
      // third of his touches in the box); a crossing side would rather go wide and put it in
      (roleOf(w, t) === 'ST' && t.y < -HALF_L + 25 && open > 2 ? 2.5 * (1 - S.moves.cross) : 0) +
      lineBreakValue(cd, -t.y, L, open, canTurn(w, 'them', t), S.vertical);
    out.push({ t, score, progress, breaks: breaksLines(cd, -t.y, L) });
  }
  return out.sort((o1, o2) => o2.score - o1.score);
}

/**
 * Line-breaking passes, counted when they arrive (FIFA's "line breaks"): played from behind the
 * other side's midfield line (or back line) to a team-mate beyond it. Yours flash up on screen.
 */
function countLineBreaks(w: World) {
  for (const e of w.events) {
    if (e === 'pass' || e === 'oppPass') {
      const side: Side = e === 'pass' ? 'us' : 'them';
      w.lbPending = { side, from: w.prevBallY * (side === 'us' ? 1 : -1), L: oppLines(w, side) };
    } else if (w.lbPending && (e === 'receive' || e === 'oppBall')) {
      const side: Side = e === 'receive' ? 'us' : 'them';
      const r = side === 'us' ? w.player : w.oppCarrier;
      if (r && side === w.lbPending.side) {
        const n = breaksLines(w.lbPending.from, r.y * (side === 'us' ? 1 : -1), w.lbPending.L);
        if (n) {
          w.lineBreaks[side]++;
          if (n > 1) w.lineBreaks2[side]++;
          if (side === 'us' && w.messageT <= 0) say(w, n > 1 ? 'THROUGH THEIR LINES!' : 'LINE BREAK', 0.9);
        }
      }
      w.lbPending = null;
    } else if (e === 'intercept' || e === 'won' || e === 'steal' || e === 'out' || e === 'tackle') w.lbPending = null;
  }
}

/**
 * Your men free between their lines right now, with the pass to them on (for the marker under them
 * while you have the ball): beyond their midfield line, short of their back line, 3.5 m from anyone,
 * a clear lane from the ball, and you're behind their midfield.
 */
export function openPocketMen(w: World): Player[] {
  const c = ourCarrier(w);
  if (!w.match || !c) return [];
  const L = oppLines(w, 'us');
  if (c.y > L.mid - 1) return [];
  const out: Player[] = [];
  for (const t of w.team) {
    if (t === c || t.y < L.mid + 1 || t.y > L.back - 1 || Math.abs(t.x) > 22) continue;
    if (len(t.x - c.x, t.y - c.y) > 32) continue;
    let ok = true;
    for (const o of w.opp) {
      if (len(o.x - t.x, o.y - t.y) < 3.5) { ok = false; break; }
      const dx = t.x - c.x, dy = t.y - c.y, d = len(dx, dy) || 1;
      const along = ((o.x - c.x) * dx + (o.y - c.y) * dy) / d;
      if (along > 1 && along < d - 1 && Math.abs((o.x - c.x) * dy - (o.y - c.y) * dx) / d < 2.1 + along * 0.08) { ok = false; break; }
    }
    if (ok) out.push(t);
  }
  return out;
}

/** how many of the other side's lines (their midfield, their back line) a pass from depth a to depth b goes through */
export function breaksLines(a: number, b: number, L: { mid: number; back: number }) {
  return (a < L.mid - 1 && b > L.mid + 1 ? 1 : 0) + (a < L.back - 1 && b > L.back + 0.5 ? 1 : 0);
}
/** can he turn when it arrives: nobody of the other side right behind him (goal side, within 3 m)? */
export function canTurn(w: World, side: Side, t: Player) {
  const dir = side === 'us' ? 1 : -1;
  for (const e of side === 'us' ? w.opp : w.team) if (len(e.x - t.x, e.y - t.y) < 3 && (e.y - t.y) * dir > 0) return false;
  return true;
}
/**
 * What a pass that breaks their lines is worth on top of the ground it gains: through their
 * midfield to a free man (most when he can turn and run at their back line; a man in the pocket
 * with somebody on his back still sets it back for a third man), and more again through their back
 * line too. Only to a man who's really free (3.5 m): into a marked man it's a lost ball. Patient
 * sides value it most: it's what all the passing is for.
 */
export function lineBreakValue(from: number, to: number, L: { mid: number; back: number }, open: number, turn: boolean, vertical: number) {
  const n = breaksLines(from, to, L);
  if (!n || open < 3.5) return 0;
  return (2.2 + (turn ? 1.6 : 0) + (n > 1 ? 1.5 : 0)) * (1.2 - vertical * 0.5);
}

/** is there room to run with it (nobody of yours in a 40° cone within 7 m towards goal)? */
function spaceAhead(w: World, c: Player) {
  const gx = -c.x, gy = -HALF_L - c.y, gl = len(gx, gy) || 1;
  for (const t of w.team) {
    const dx = t.x - c.x, dy = t.y - c.y, d = len(dx, dy);
    if (d > 7) continue;
    if ((dx * gx + dy * gy) / (d * gl || 1) > 0.76) return false;
  }
  return true;
}

/** their pass / shot / clearance in the air, or their keeper has it: get into position, collect */
function stepOppSupport(w: World) {
  const b = w.ball;
  const tgt = w.oppPassTarget;
  const oppShape = oppAttackSpots(w, tgt && b.struck ? tgt : null);
  for (const d of w.opp) {
    let tx: number, ty: number, maxSp: number;
    if (d === tgt && b.struck) {
      d.why = 'meet-pass';
      if (b.z > 0.6 || b.vz > 1) { const dp = dropPoint(b, 0.5); tx = dp.x; ty = dp.y; }
      else {
        const bl = len(b.vx, b.vy) || 1;
        const ux = b.vx / bl, uy = b.vy / bl;
        const along = Math.max(0, (d.x - b.x) * ux + (d.y - b.y) * uy);
        tx = b.x + ux * along; ty = b.y + uy * along;
      }
      maxSp = topSpeed(d) * 0.95;
    } else {
      const m = moveSpot(w, d);
      const su = m ? null : w.oppSupport.get(d);
      const s = m ? m : su ?? oppShape.get(d) ?? attackSpot(w, d);
      d.why = m ? 'move' : su ? su.why : 'shape-att';
      const z = zoneSpot(w, 'them', d, s.x, s.y, d.why);
      tx = z.x; ty = z.y; maxSp = topSpeed(d) * (m?.sprint || su ? 1 : 0.85);
    }
    runOpp(w, d, tx, ty, maxSp);
  }
  if (w.keeper.holding) return;
  for (const d of w.opp) {
    if (d.tackleCool > 0 || d.stunT > 0) continue;
    const db = len(b.x - d.x, b.y - d.y);
    // a Volley Specialist meets a dropping or bouncing ball near your box first time, without a touch
    // (from no further out than about 22 m: a 35 m volley is a hit-and-hope, not a chance)
    if (db < 0.85 && b.z >= d.ph.volleyMin && b.z < 1.4 && d.y < -HALF_L + Math.min(d.ph.volleyRange, 22) && Math.abs(d.x) < 18 &&
        d.profile.traits.some((t) => t.name === 'Volley Specialist') && !w.team.some((t) => len(t.x - d.x, t.y - d.y) < 1)) {
      b.x = d.x + d.fx * 0.3; b.y = d.y + d.fy * 0.3;
      d.volleyAnim = 0.3;
      w.oppVolleys++;
      say(w, 'VOLLEY!', 0.8);
      oppShoot(w, d, false, 'volley');
      return;
    }
    if (db < 0.85 && b.z < 1.0 && len(b.vx, b.vy) < 20) {
      // receiving in your box with one of yours on his back: your man may get there first
      if (d.y < -HALF_L + 18 && Math.abs(d.x) < 22) {
        let def: Player | null = null, dd = 1.4;
        for (const t of w.team) { const q = len(t.x - b.x, t.y - b.y); if (q < dd) { dd = q; def = t; } }
        if (def) {
          const pOurs = clamp(0.4 + (def.profile.attrs.positioning - d.profile.attrs.ballControl) * 0.025 + (def.profile.attrs.tackling - 11) * 0.015, 0.15, 0.75);
          if (rand(w) < pOurs) {
            const ang = (rand(w) - 0.5) * 2;
            b.vx = Math.sin(ang) * 14; b.vy = Math.abs(Math.cos(ang)) * 14; b.vz = 3;
            b.struck = false; w.lastKick = null; w.oppPassTarget = null; w.oneTouchFor = null;
            def.touchAnim = 0.18;
            w.events.push('touch');
            say(w, 'CLEARED', 0.8);
            return;
          }
        }
      }
      gainBall(w, d); return;
    }
    // a high ball anywhere else with one of yours on him: a header duel, and the ball goes loose
    // (the long ball's flick-on, the knock-down, the second ball)
    const crossInBox = d.y < -HALF_L + 18 && Math.abs(d.x) < 16;
    if (db < 0.9 && b.z >= 1.0 && b.z <= d.ph.headerTop && !crossInBox && d.tried !== w.kickId) {
      let def: Player | null = null, dd = 1.6;
      for (const t of w.team) { const q = len(t.x - d.x, t.y - d.y); if (q < dd && b.z <= t.ph.headerTop) { dd = q; def = t; } }
      if (def) {
        d.tried = w.kickId;
        const da = def.profile.attrs, aa = d.profile.attrs;
        const pOurs = clamp(0.5 + (da.heading - aa.heading) * 0.025 + (da.jumping - aa.jumping) * 0.015 + (def.profile.body.height - d.profile.body.height) * 1.5, 0.15, 0.85);
        const ours = rand(w) < pOurs;
        const who = ours ? def : d;
        const ang = (rand(w) - 0.5) * 2.4;
        const fwd = ours ? 1 : -1; // headed on towards the other end
        const sp = 7 + rand(w) * 5;
        b.vx = Math.sin(ang) * sp; b.vy = fwd * Math.cos(ang) * sp; b.vz = 2 + rand(w) * 3;
        b.struck = false; w.lastKick = null; w.oppPassTarget = null; w.oneTouchFor = null;
        who.headerAnim = 0.35;
        w.lastTouch = ours ? 'us' : 'them';
        w.events.push(ours ? 'touch' : 'loose');
        return;
      }
    }
    // a cross into your box: head it at goal, unless one of yours wins the aerial duel
    if (db < 0.9 && b.z >= 1.0 && b.z <= d.ph.headerTop && d.y < -HALF_L + 18 && Math.abs(d.x) < 16) {
      let def: Player | null = null, dd = 2.5;
      for (const t of w.team) { const q = len(t.x - d.x, t.y - d.y); if (q < dd && b.z <= t.ph.headerTop) { dd = q; def = t; } }
      if (def) {
        const da = def.profile.attrs, aa = d.profile.attrs;
        const pOurs = clamp(0.5 + (da.heading - aa.heading) * 0.025 + (da.jumping - aa.jumping) * 0.015 + (def.profile.body.height - d.profile.body.height) * 1.5 + (def.y < d.y ? 0.12 : 0) + 0.05, 0.15, 0.85);
        if (rand(w) < pOurs) {
          // cleared: headed away from goal (or, under pressure, glanced behind for a corner)
          const ang = (rand(w) - 0.5) * 1.6;
          if (rand(w) < 0.25) { b.vx = (ang < 0 ? -1 : 1) * (5 + rand(w) * 4); b.vy = -(3 + rand(w) * 3); b.vz = 3; }
          else { b.vx = Math.sin(ang) * 13; b.vy = Math.cos(ang) * 13; b.vz = 4 + rand(w) * 3; }
          b.struck = false; w.lastKick = null; w.oppPassTarget = null;
          def.headerAnim = 0.35;
          w.events.push('touch');
          say(w, 'CLEARED', 0.8);
          return;
        }
      }
      b.x = d.x + d.fx * 0.2; b.y = d.y + d.fy * 0.2;
      oppShoot(w, d, true);
      return;
    }
  }
}

/** your keeper: the same keeper code with the pitch turned round 180° */
function flipPitch(w: World) {
  const b = w.ball;
  b.x = -b.x; b.y = -b.y; b.vx = -b.vx; b.vy = -b.vy;
  for (const p of [...w.team, ...w.opp]) { p.x = -p.x; p.y = -p.y; p.vx = -p.vx; p.vy = -p.vy; p.fx = -p.fx; p.fy = -p.fy; }
  const k = w.homeKeeper!;
  k.x = -k.x; k.y = -k.y; k.fx = -k.fx; k.fy = -k.fy; k.diveX = -k.diveX; k.readX = -k.readX; k.dive = -k.dive; k.lean = -k.lean;
}

function stepHomeKeeper(w: World) {
  const hk = w.homeKeeper!;
  if (hk.holding && w.match) { homeDistribution(w); return; }
  const gi = w.gkInput;
  const manual = w.gkControl && gi ? { x: -gi.x, y: -gi.y, press: gi.button && !gi.prev } : undefined;
  flipPitch(w);
  const keep = {
    keeper: w.keeper, team: w.team, player: w.player, saves: w.saves, catches: w.catches, claims: w.claims,
    passTarget: w.passTarget, lofted: w.loftedToYou, after: w.aftertouchT, charging: w.charging, noTouch: w.noTouchT, diveLog: w.diveLog.length,
  };
  const ev0 = w.events.length;
  let nearest = w.opp[0];
  for (const o of w.opp) if (len(o.x - w.ball.x, o.y - w.ball.y) < len(nearest.x - w.ball.x, nearest.y - w.ball.y)) nearest = o;
  w.keeper = hk; w.team = w.opp; w.player = w.oppCarrier ?? nearest;
  const rolled = stepKeeper(w, keep.team, false, manual);
  w.homeSaves += w.saves - keep.saves;
  w.keeper = keep.keeper; w.team = keep.team; w.player = keep.player;
  w.saves = keep.saves; w.catches = keep.catches; w.claims = keep.claims;
  w.passTarget = keep.passTarget; w.loftedToYou = keep.lofted; w.aftertouchT = keep.after; w.charging = keep.charging; w.noTouchT = keep.noTouch;
  w.diveLog.length = keep.diveLog;
  for (let i = ev0; i < w.events.length; i++) {
    if (w.events[i] === 'save') w.events[i] = 'hsave';
    else if (w.events[i] === 'claim') w.events[i] = 'hclaim';
    else if (w.events[i] === 'clear') w.events[i] = 'hclear';
  }
  if (hk.holding && w.oppCarrier) w.oppCarrier = null;
  flipPitch(w);
  // he's just caught / claimed it: you get a few seconds to pick a throw or a kick
  if (hk.holding && w.match) { hk.holdT = 4; w.gkCharging = false; }
  if (rolled) { w.player = rolled; w.switchCool = 0.4; w.noTouchT = 0; w.lastTouch = 'us'; }
}

/** keep track of who touched it last, from this step's events (in order) */
function trackTouches(w: World) {
  for (const e of w.events) {
    switch (e) {
      case 'pass': case 'shot': case 'volley': case 'header': case 'touch': case 'receive': case 'won': case 'hsave': case 'hclaim': case 'hclear':
        w.lastTouch = 'us'; break;
      case 'oppBall': case 'intercept': case 'block': case 'clear': case 'oppPass': case 'oppShot': case 'save': case 'claim':
        w.lastTouch = 'them'; break;
    }
  }
}

/** the match minute as the TV shows it: 23', 45+2', 90+4' (with the added time still to play while the board's up) */
export function clockLabel(w: World): { min: string; added: number } {
  const real = Math.floor((w.clock / w.halfLen) * 45);
  const cap = w.half * 45;
  if (real < cap) return { min: `${real}'`, added: -1 };
  return { min: `${cap}+${real - cap + 1}'`, added: w.addedMin };
}

/**
 * The clock, the way a referee keeps it (Law 7):
 *  - time lost to stoppages (goals, penalties, cards, fouls, offsides) is added on: the board goes up
 *    at 45 and 90 minutes (at least a minute, more in the second half, as in real matches);
 *  - a penalty awarded is always taken and completed, however long it takes, before he blows;
 *  - once the added time is up he doesn't blow in the middle of an attack: he waits for the ball
 *    to go dead, or to be back in midfield with nothing on, or a few seconds more at most; never
 *    while a shot is on its way.
 * Returns false while play is stopped (half time, full time).
 */
/** is the ball on its way to one of the goals (between the posts, give or take a couple of metres)? */
function headedOnGoal(b: Ball) {
  if (Math.abs(b.vy) < 1) return false;
  const gy = Math.sign(b.vy) * HALF_L;
  const t = (gy - b.y) / b.vy;
  if (t < 0) return false;
  return Math.abs(b.x + b.vx * t) < PITCH.goalWidth / 2 + 2;
}

function matchClock(w: World) {
  if (w.phase === 'pens') { shootoutTick(w); return w.phase === 'pens'; }
  if (w.phase === 'full') return false;
  if (w.phase === 'break') {
    w.breakT -= DT;
    if (w.breakT <= 0) { for (const p of [...w.team, ...w.opp]) p.fit = Math.min(1, p.fit + 0.06); w.phase = 'play'; w.half = 2; w.clock = w.halfLen; w.addedMin = -1; w.stoppageMin = 0; kickoff(w, 'them'); }
    return false;
  }
  w.clock += DT;
  const end = w.half * w.halfLen, perMin = w.halfLen / 45;
  if (w.clock < end) return true;
  // the board goes up
  if (w.addedMin < 0) {
    w.addedMin = clamp(Math.round((w.half === 1 ? 1 : 2.5) + w.stoppageMin), 1, 8);
    say(w, `+${w.addedMin} MIN ADDED`, 1.8);
  }
  const over = w.clock - (end + w.addedMin * perMin);
  if (over < 0) return true;
  // never with a penalty to take or still being taken, never with a shot in the air, never mid-celebration
  if (w.penLive || w.restart?.kind === 'penalty' || w.setPiece?.kind === 'penalty') return true;
  // (a shot still on its way: struck, quick, and not long since it was hit)
  // (once it's gone out, it's not a shot on its way any more)
  if (!w.restart && w.ball.struck && w.lastKick === 'shot' && w.ball.inFlightT < 2 && len(w.ball.vx, w.ball.vy) > 6 && headedOnGoal(w.ball)) return true;
  // (the pause after a goal: let them celebrate; the pause after the ball's gone out is a dead ball: blow)
  if (w.resetT > 0 && (!w.restart || w.restart.kind === 'kickoff')) return true;
  // the moment: the ball's dead (a restart to come), or back in midfield with no attack on;
  // otherwise he lets the attack finish, up to about half a minute more
  const b = w.ball;
  const dead = !!w.restart || !!w.setPiece || !!w.throwIn || w.keeper.holding || !!w.homeKeeper?.holding;
  const quiet = Math.abs(b.y) < HALF_L / 3 - 2;
  if (!dead && !quiet && over < 0.5 * perMin) return true;
  w.events.push('whistle');
  w.setPiece = null; w.restart = null; w.throwIn = null;
  if (w.half === 1) { w.phase = 'break'; w.breakT = 3.5; say(w, 'HALF TIME', 3.5); }
  else if (w.pensIfLevel && w.goals === w.against) startShootout(w);
  else { w.phase = 'full'; say(w, 'FULL TIME', 1e6); }
  return false;
}

/** stoppages (for the added time), and whether a penalty is still being taken (after each step) */
function refereeWatch(w: World) {
  if (!w.match) return;
  substitutions(w);
  if (w.phase !== 'play') return;
  const ev = w.events;
  for (const e of ev) {
    if (e === 'goal' || e === 'conceded') w.stoppageMin += 0.8;
    else if (e === 'penalty') w.stoppageMin += 0.6;
    else if (e === 'yellow' || e === 'red') w.stoppageMin += 0.35;
    else if (e === 'foul') w.stoppageMin += 0.15;
    else if (e === 'offside') w.stoppageMin += 0.1;
  }
  // the penalty: awarded (1), then kicked (2); completed when the ball goes in or out of play, stops,
  // the keeper holds it, or anyone but the keeper plays it (Law 14)
  const waiting = w.restart?.kind === 'penalty' || w.setPiece?.kind === 'penalty';
  if (waiting) { w.penLive = 1; return; }
  if (w.penLive === 1) { w.penLive = 2; return; } // (the step it was struck)
  if (w.penLive === 2) {
    const b = w.ball;
    const done = ev.some((e) => e === 'goal' || e === 'conceded' || e === 'out' || e === 'claim' || e === 'hclaim' || e === 'receive' || e === 'touch' ||
      e === 'won' || e === 'oppBall' || e === 'intercept' || e === 'block' || e === 'clear' || e === 'pass' || e === 'header' || e === 'volley' || e === 'oppPass' || e === 'steal' || e === 'loose') ||
      w.keeper.holding || !!w.homeKeeper?.holding || !!w.oppCarrier || (len(b.vx, b.vy) < 0.4 && b.z < 0.1) || w.resetT > 0;
    if (done) w.penLive = 0;
  }
}

function settle(p: Player, x: number, y: number, fx = 0, fy = 1) {
  p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.fx = fx; p.fy = fy; p.tgtX = x; p.tgtY = y;
  p.stunT = 0; p.slideAnim = 0; p.kickAnim = 0; p.touchAnim = 0; p.volleyAnim = 0; p.headerAnim = 0; p.jockeyT = 0; p.tackleCool = 0;
}

function resetKeeper(k: Keeper, side: 1 | -1) {
  k.x = 0; k.y = side * (HALF_L - 0.8); k.fx = 0; k.fy = -side;
  k.holding = false; k.holdT = 0; k.lean = 0; k.react = 0; k.dive = 0; k.diveT = 0; k.recoverT = 0;
  k.parryCool = 0; k.readX = 0; k.hasRead = false; k.rushing = false; k.diveHigh = 0; k.penHold = 0;
}

function clearPlay(w: World) {
  const b = w.ball;
  b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0; b.spin = 0; b.inFlightT = 0; b.inNet = false; b.struck = false;
  w.passTarget = null; w.lastKick = null; w.loftedToYou = false; w.charging = false; w.charge = 0;
  w.noTouchT = 0; w.aftertouchT = 0; w.pressBuffer = 0; w.switchCool = 0.4;
  w.oppCarrier = null; w.oppPassTarget = null; w.penalty = false; w.challengeCool = 0; w.oppGrace = 0;
  w.kicker = null; w.restart = null; w.resetT = 0; w.oppQuickPass = false;
  w.throwIn = null; w.throwNoTouch = null; w.throwBan = null; w.keeperReleased = null;
  w.setPiece = null; w.kickNoTouch = null; w.wall = []; w.wallT = 0; w.goalKick = null; w.fkDipT = 0;
  for (const p of [...w.team, ...w.opp]) { p.throwHold = false; p.throwAnim = 0; }
}

/** kick-off from the centre spot; everyone in his own half */
function kickoff(w: World, team: Side) {
  clearPlay(w);
  const b = w.ball;
  b.x = 0; b.y = 0;
  resetKeeper(w.keeper, 1);
  if (w.homeKeeper) resetKeeper(w.homeKeeper, -1);
  // everyone takes his formation spot in his own half; the other team outside the centre circle
  const place = (p: Player, side: Side, phase: 'attack' | 'defend') => {
    // (their shape as it stands before a match, spread through their own half: the back four about
    //  30 m from halfway, the midfield 12–20, the wide men and forwards towards the circle; not the
    //  in-game block, which squeezes up to the ball and left everyone stood round the circle)
    const slot = (side === 'us' ? ourXI(w) : themXI(w))[p.slot];
    const s0 = side === 'us' ? 1 : -1;
    const f = slot ? { x: slot.d[0] * 1.05 * s0, y: Math.min(slot.d[1], -3) * s0 } : formationSpot(w, p, side, phase, false) ?? { x: p.x, y: p.y };
    let x = f.x, y = side === 'us' ? Math.min(f.y, -1.5) : Math.max(f.y, 1.5);
    if (side !== team && len(x, y) < 9.6) { const l = len(x, y) || 1; x = (x / l) * 9.6; y = (y / l) * 9.6; }
    settle(p, x, y, 0, side === 'us' ? 1 : -1);
  };
  for (const t of w.team) place(t, 'us', team === 'us' ? 'attack' : 'defend');
  for (const o of w.opp) place(o, 'them', team === 'them' ? 'attack' : 'defend');
  const reyna = w.team.find((t) => t.slot === 8) ?? w.team[0];
  const striker = w.team.find((t) => t.slot === 9);
  w.player = reyna;
  let taker: Player;
  if (team === 'us') {
    settle(reyna, 0, -0.7);
    if (striker) settle(striker, 3.5, -1.2);
    taker = reyna;
  } else {
    const lund = w.opp.find((o) => o.profile.style === 'Target Man') ?? w.opp[0];
    const ten = w.opp.find((o) => o.slot === 10);
    settle(lund, 0, 0.7, 0, -1);
    if (ten) settle(ten, -3.5, 1.2, 0, -1);
    taker = lund;
  }
  w.lastTouch = team;
  if (!w.match) return;
  // Law 8: everyone in his own half, the other team outside the centre circle, until it's kicked
  const spots = new Map<Player, { x: number; y: number }>();
  for (const p of [...w.team, ...w.opp]) if (p !== taker) spots.set(p, { x: p.x, y: p.y });
  w.setPiece = { kind: 'kickoff', team, x: 0, y: 0, taker, t: 0, decideT: 0.8, spots, marks: new Map(), wall: [], aimX: 0, aimY: team === 'us' ? 1 : -1 };
}

/** throw-ins, corners, goal kicks, kick-offs: set the scene once the short freeze is over */
function applyRestart(w: World) {
  const r = w.restart ?? { kind: 'kickoff', team: 'us', x: 0, y: 0 };
  if (r.kind === 'kickoff') { kickoff(w, r.team); return; }
  clearPlay(w);
  resetKeeper(w.keeper, 1);
  if (w.homeKeeper) resetKeeper(w.homeKeeper, -1);
  const b = w.ball;
  if (r.kind === 'goalkick') {
    // Law 16: kicked from the ground, from inside the goal area; opponents out of the penalty area
    const k = r.team === 'us' ? w.homeKeeper : w.keeper;
    const gy = r.team === 'us' ? -HALF_L : HALF_L;
    if (k) {
      k.x = clamp(r.x, -8, 8); k.y = gy - Math.sign(gy) * 6.1; k.fx = 0; k.fy = -Math.sign(gy);
      k.holding = true; k.holdT = r.team === 'us' ? 4 : 1.8;
      b.x = k.x; b.y = k.y; b.z = 0.11;
    }
    w.goalKick = r.team;
    w.lastTouch = r.team;
    return;
  }
  if (r.kind === 'throw') { setupThrow(w, r); return; }
  setupSetPiece(w, r);
}

// =====================================================================================
// Free kicks (Law 13), penalties (Law 14), corners (Law 17), kick-offs (Law 8).
// The ball is still; the taker kicks it (no dribbling off with it) and can't touch it again until
// someone else has. Opponents 9.15 m away (a wall at 9.15 m for free kicks near goal, attackers at
// least 1 m from it). Penalty: everyone else outside the area and the arc, behind the ball, keeper
// on his line. A goal straight into the kicker's own net is a corner, not a goal.
// =====================================================================================

/** who takes it: the specialist for that job */
function pickTaker(kind: SetKind, A: Player[], fouled: Player | undefined, gd: number, wide: boolean) {
  const by = (f: (p: Player) => number) => A.reduce((a, p) => (f(p) > f(a) ? p : a), A[0]);
  const at = (p: Player) => p.profile.attrs;
  if (kind === 'penalty') return by((p) => at(p).finishing * 2 + at(p).shotPower);
  if (kind === 'corner' || (kind === 'free' && wide && gd < 40)) return by((p) => at(p).crossing * 2 + at(p).passing - at(p).heading * 0.5);
  if (kind === 'free' && gd < 30) return by((p) => at(p).finishing + at(p).shotPower + at(p).crossing * 0.5);
  if (fouled && A.includes(fouled)) return fouled;
  return by((p) => at(p).passing);
}

function setupSetPiece(w: World, r: Restart) {
  const kind = r.kind as SetKind;
  const atk = r.team;
  const A = atk === 'us' ? w.team : w.opp, D = atk === 'us' ? w.opp : w.team;
  const dir = atk === 'us' ? 1 : -1;
  const gy = dir * HALF_L; // the goal they attack
  const b = w.ball;
  b.x = r.x; b.y = r.y; b.z = 0; b.vx = b.vy = b.vz = 0; b.spin = 0; b.struck = false;
  const gd = len(b.x, gy - b.y);
  const wide = Math.abs(b.x) > 17;
  const sx = Math.sign(b.x) || 1;
  const taker = pickTaker(kind, A, r.fouled, gd, wide);
  const delivery = kind === 'corner' || (kind === 'free' && gd < 40);
  // facing: at goal (penalty, central free kick), into the box (corner, wide free kick), else upfield
  let fx = 0, fy = dir;
  const aimAt = (x: number, y: number) => { const l = len(x - b.x, y - b.y) || 1; fx = (x - b.x) / l; fy = (y - b.y) / l; };
  if (kind === 'penalty' || (kind === 'free' && gd < 32 && !wide)) aimAt(0, gy);
  else if (delivery) aimAt(0, gy - dir * 9);
  settle(taker, b.x - fx * 0.55, b.y - fy * 0.55, fx, fy);
  const spots = new Map<Player, { x: number; y: number }>();
  const marks = new Map<Player, Player>();
  const wall: Player[] = [];
  const others = A.filter((p) => p !== taker);
  const role = (p: Player) => (atk === 'us' ? ourXI(w)[p.slot]?.role : roleOf(w, p)) ?? 'CM';
  const droleOf = (p: Player) => (atk === 'us' ? roleOf(w, p) : ourXI(w)[p.slot]?.role) ?? 'CM';

  if (kind === 'penalty') {
    // everyone else on the edge of the area, behind the ball, outside the arc
    const all = [...others, ...D];
    all.sort((a, c) => a.x - c.x);
    const row = (i: number) => (i < 11 ? 0 : 1);
    all.forEach((p, i) => {
      const j = i % 11;
      spots.set(p, { x: -19 + j * 3.8, y: gy - dir * (17.6 + row(i) * 3.5 + (Math.abs(-19 + j * 3.8) < 7 ? 1.4 : 0)) });
    });
  } else {
    // ---- the attacking side ----
    const restD = others.filter((p) => role(p) === 'CB').slice(0, delivery ? 1 : 2);
    // rest defence: one centre-back and the holding midfielder stay back for a delivery
    const dm = others.find((p) => role(p) === 'DM');
    if (delivery && dm) restD.push(dm);
    const avail = others.filter((p) => !restD.includes(p));
    if (delivery) {
      // where the men go: a corner, five in the box (near post, in front of the keeper, the spot,
      // the far post, the back post) and two on the edge for the knock-down; a free kick, a line of
      // five just onside of their line (on the edge of the box, or level with the wall when it's
      // closer), waiting to run in as it's struck, and one on the edge behind
      const D = Math.abs(gy - b.y);
      const lineD = clamp(D - 9.5, 11, 17);
      const fkLine = (i: number, n: number) => ({ x: clamp(b.x * 0.3 + (i - (n - 1) / 2) * 5.2, -17, 17), y: gy - dir * (lineD + 0.7) });
      const box = kind === 'corner'
        ? [
          { x: sx * 3, y: gy - dir * 6.5 },     // near post
          { x: sx * 0.6, y: gy - dir * 3.2 },   // in front of the keeper
          { x: -sx * 0.5, y: gy - dir * 10.5 }, // penalty spot
          { x: -sx * 4.5, y: gy - dir * 7.5 },  // far post
          { x: -sx * 8, y: gy - dir * 11 },     // back post, arriving late
          { x: -sx * 1, y: gy - dir * 18.5 },   // edge of the box, for the knock-down
          { x: sx * 9, y: gy - dir * 20 },      // the other edge man
        ]
        : [fkLine(0, 5), fkLine(1, 5), fkLine(2, 5), fkLine(3, 5), fkLine(4, 5), { x: -sx * 2, y: gy - dir * Math.max(lineD + 7, 22) }];
      const inBox = kind === 'corner' ? 5 : 5;
      const headers = [...avail].sort((a, c) => (c.profile.attrs.heading + c.profile.body.height * 5) - (a.profile.attrs.heading + a.profile.body.height * 5));
      const used = new Set<Player>();
      // (the runners in order: the best headers take the middle of the line, the near post and the spot)
      const order = kind === 'corner' ? [0, 2, 3, 1, 4] : [2, 1, 3, 0, 4];
      for (let i = 0; i < inBox; i++) { const h = headers.find((p) => !used.has(p)); if (h) { spots.set(h, box[order[i]]); used.add(h); } }
      for (const k of box.slice(inBox)) {
        const edge = avail.filter((p) => !used.has(p)).sort((a, c) => c.profile.attrs.shotPower - a.profile.attrs.shotPower)[0];
        if (edge) { spots.set(edge, k); used.add(edge); }
      }
      // the short option, a few metres from the taker
      const short = avail.filter((p) => !used.has(p)).sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y))[0];
      if (short) {
        // short corner: a few metres up the line from the flag; free kick: square
        const ox = kind === 'corner' ? b.x - sx * 3 : b.x + (b.x > 0 ? -5 : 5);
        const oy = kind === 'corner' ? b.y - dir * 8 : b.y + dir * 1.5;
        spots.set(short, { x: clamp(ox, -HALF_W + 1, HALF_W - 1), y: clamp(oy, -HALF_L + 1, HALF_L - 1) });
        used.add(short);
      }
      for (const p of avail) if (!used.has(p)) spots.set(p, formationSpot(w, p, atk, 'attack', false) ?? { x: p.x, y: p.y });
    } else {
      // a free kick further out: shape, and a short option
      for (const p of avail) spots.set(p, formationSpot(w, p, atk, 'attack', false) ?? { x: p.x, y: p.y });
      const short = avail.sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y))[0];
      if (short) spots.set(short, { x: clamp(b.x + (b.x > 0 ? -6 : 6), -HALF_W + 1, HALF_W - 1), y: clamp(b.y + dir * 2, -HALF_L + 1, HALF_L - 1) });
    }
    for (const p of restD) spots.set(p, formationSpot(w, p, atk, 'attack', false) ?? { x: p.x, y: p.y });

    // ---- the defending side ----
    let freeD = [...D];
    // the wall: free kicks near goal and in front of it
    if (kind === 'free' && gd < 35 && Math.abs(b.x) < 26) {
      // (a wall as on TV: five or six right on the edge of the box, four or five at 25 m, fewer further out)
      const n = wide ? (gd < 24 ? 2 : 1) : gd < 22 ? 5 : gd < 27 ? 4 : gd < 31 ? 3 : 2;
      // it covers the near-post half of the goal; the keeper takes the other half
      const px = Math.abs(b.x) < 2 ? 1 : sx * 1.8;
      const ux0 = px - b.x, uy0 = gy - b.y, ul = len(ux0, uy0) || 1;
      const ux = ux0 / ul, uy = uy0 / ul;
      const cx = b.x + ux * 9.15, cy = b.y + uy * 9.15;
      // (the men who can get there quickest: one already goal side of the ball doesn't have to go round it)
      const cost = (q: Player) => len(q.x - cx, q.y - cy) + ((q.y - b.y) * dir > 0 ? 0 : 14);
      // (not the man you're controlling: you move him yourself, so he wouldn't go and stand in it)
      const byDist = [...freeD].filter((q) => !(atk === 'them' && q === w.player)).sort((a, c) => cost(a) - cost(c));
      for (let i = 0; i < n && i < byDist.length; i++) {
        const o = (i - (n - 1) / 2) * 0.68;
        const m = byDist[i];
        spots.set(m, { x: cx - uy * o, y: cy + ux * o });
        wall.push(m);
      }
      freeD = freeD.filter((p) => !wall.includes(p));
      // the keeper shades the far half
      const k = atk === 'us' ? w.keeper : w.homeKeeper;
      if (k) k.x = -Math.sign(px) * 1.1;
    }
    // markers: one on each attacker who's going into the box (goal side), plus the short option
    const runners = [...spots].filter(([p, s2]) => A.includes(p) && (Math.abs(s2.y - gy) < 20 && Math.abs(s2.x) < 22)).map(([p]) => p);
    for (const run of runners) {
      if (!freeD.length) break;
      const s2 = spots.get(run)!;
      let best = freeD[0], bd = Infinity;
      for (const d of freeD) { const dd = len(d.x - s2.x, d.y - s2.y); if (dd < bd) { bd = dd; best = d; } }
      if (bd > 45) continue;
      marks.set(best, run);
      freeD = freeD.filter((p) => p !== best);
    }
    // corners: one on the near post, one zonal in the six-yard box
    if (kind === 'corner') {
      for (const z of [{ x: sx * 3.2, y: gy - dir * 1.2 }, { x: 0, y: gy - dir * 5.2 }]) {
        if (!freeD.length) break;
        const zz = freeD.reduce((a, p) => (len(p.x - z.x, p.y - z.y) < len(a.x - z.x, a.y - z.y) ? p : a), freeD[0]);
        spots.set(zz, z); freeD = freeD.filter((p) => p !== zz);
      }
    }
    // everyone else: their defensive shape (a forward or two stay up for the counter)
    for (const p of freeD) spots.set(p, formationSpot(w, p, atk === 'us' ? 'them' : 'us', 'defend', false) ?? { x: p.x, y: p.y });
    void droleOf;
  }
  // make room: nobody aims for the same few metres
  const movable = new Map<Player, { x: number; y: number }>();
  for (const [p, s2] of spots) if (!wall.includes(p) && kind !== 'penalty') movable.set(p, s2);
  const fixed = [{ x: b.x, y: b.y }, ...wall.map((p) => spots.get(p)!)];
  spreadSpots(movable, fixed, 3.5);
  for (const [p, s2] of movable) spots.set(p, s2);

  w.setPiece = { kind, team: atk, x: b.x, y: b.y, taker, t: 0, decideT: kind === 'penalty' ? 1.8 : 1.6 + rand(w) * 1.2, spots, marks, wall, aimX: fx, aimY: fy };
  w.freeKicks[atk] += kind === 'free' ? 1 : 0;
  w.lastTouch = atk;
  w.oppGrace = 0;
  w.oppCarrier = null;
  w.oppDelivery = false;
  if (atk === 'us') w.player = taker;
  else {
    // you defend with whoever's nearest the ball outside the wall
    const cand = w.team.filter((p) => !wall.includes(p));
    w.player = cand.reduce((a, p) => (len(p.x - b.x, p.y - b.y) < len(a.x - b.x, a.y - b.y) ? p : a), cand[0]);
  }
  w.charging = false; w.charge = 0;
  w.fkLine = null; w.penDive = null;
  if (kind === 'free' && atk === 'us') w.fkType = gd < 34 && Math.abs(b.x) < 20 && !r.indirect ? 'curl' : gd < 50 ? 'cross' : 'short';
  if (kind === 'penalty') {
    w.penAim = { x: 0, z: 0.8 };
    if (atk === 'them') {
      w.penHabit = { name: taker.profile.name, side: habitOf(taker) };
      w.setPiece.decideT = w.phase === 'pens' ? 2.8 : 2.4;
    }
  }
}

/** everyone takes up his spot; you aim and kick (or Rovers decide) */
function stepSetPiece(w: World, input: InputState) {
  const sp = w.setPiece!;
  const b = w.ball;
  sp.t += DT;
  const atkList = sp.team === 'us' ? w.team : w.opp;
  const dir = sp.team === 'us' ? 1 : -1;
  const gy = dir * HALF_L;
  const move = (p: Player, tx: number, ty: number, maxSp: number) => {
    const dx = tx - p.x, dy = ty - p.y, d = len(dx, dy);
    const want = Math.min(maxSp, d * 2.2);
    const a = Math.min(1, p.ph.accel * DT);
    p.vx += ((d > 0.05 ? (dx / d) * want : 0) - p.vx) * a;
    p.vy += ((d > 0.05 ? (dy / d) * want : 0) - p.vy) * a;
  };
  for (const p of [...w.team, ...w.opp]) {
    if (p === sp.taker) {
      // behind the ball, facing where he'll play it
      p.vx = 0; p.vy = 0;
      p.x = sp.x - sp.aimX * 0.55; p.y = sp.y - sp.aimY * 0.55;
      p.fx = sp.aimX; p.fy = sp.aimY;
      continue;
    }
    const attacking = atkList.includes(p);
    const mark = sp.marks.get(p);
    if (!attacking && p === w.player && sp.team === 'them') {
      // you're defending it: you move him yourself (the distance rules still hold)
      let ix = input.x, iy = input.y;
      const il = len(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }
      move(p, p.x + ix * 5, p.y + iy * 5, il > 0.15 ? topSpeed(p) : 0);
    } else if (mark) {
      // goal side of his man, a step towards the ball
      const ownY = -gy;
      void ownY;
      const vx = 0 - mark.x, vy = gy - mark.y, l = len(vx, vy) || 1;
      move(p, mark.x + (vx / l) * 1.1, mark.y + (vy / l) * 1.1, topSpeed(p));
    } else {
      const s2 = sp.spots.get(p);
      if (s2) {
        // a defender on the wrong side of the ball (the wall forms behind it) goes round the 9.15 m
        // circle, not into it: aim for the side of the circle first
        let tx = s2.x, ty = s2.y;
        if (!attacking && sp.kind !== 'penalty') {
          const ex = s2.x - p.x, ey = s2.y - p.y, el = len(ex, ey) || 1;
          const t = clamp(((sp.x - p.x) * ex + (sp.y - p.y) * ey) / (el * el), 0, 1);
          const cx = p.x + ex * t - sp.x, cy = p.y + ey * t - sp.y;
          if (t > 0 && t < 1 && len(cx, cy) < 9.6) {
            // round the circle, a step at a time towards his spot's side
            const aP = Math.atan2(p.y - sp.y, p.x - sp.x), aS = Math.atan2(s2.y - sp.y, s2.x - sp.x);
            let dA = aS - aP;
            while (dA > Math.PI) dA -= 2 * Math.PI;
            while (dA < -Math.PI) dA += 2 * Math.PI;
            const a2 = aP + Math.sign(dA) * Math.min(Math.abs(dA), 0.9);
            tx = sp.x + Math.cos(a2) * 10.2; ty = sp.y + Math.sin(a2) * 10.2;
          }
        }
        move(p, tx, ty, topSpeed(p) * (len(s2.x - p.x, s2.y - p.y) > 8 ? 1 : 0.8));
      } else move(p, p.x, p.y, 0);
    }
    p.x += p.vx * DT; p.y += p.vy * DT;
    // ---- the distance rules ----
    if (sp.kind === 'penalty') {
      // outside the area, outside the arc, behind the ball
      const inArea = Math.abs(p.x) < 20.16 && Math.abs(p.y - gy) < 16.5;
      if (inArea) p.y = gy - dir * 16.6;
      const ds = len(p.x - sp.x, p.y - sp.y);
      if (ds < 9.2) { const k = 9.2 / (ds || 1); p.x = sp.x + (p.x - sp.x) * k; p.y = sp.y + (p.y - sp.y) * k; }
      if ((p.y - sp.y) * dir > 0) p.y = sp.y;
    } else if (!attacking) {
      const minD = sp.wall.includes(p) ? 9.0 : 9.15;
      const dd = len(p.x - sp.x, p.y - sp.y);
      if (dd < minD) { const k = minD / (dd || 1); p.x = sp.x + (p.x - sp.x) * k; p.y = sp.y + (p.y - sp.y) * k; }
    } else if (sp.wall.length >= 3) {
      // attackers at least 1 m from a wall of three or more
      for (const m of sp.wall) {
        const dd = len(p.x - m.x, p.y - m.y);
        if (dd < 1.05) { const k = 1.05 / (dd || 1); p.x = m.x + (p.x - m.x) * k; p.y = m.y + (p.y - m.y) * k; }
      }
    }
    if (sp.kind === 'kickoff') {
      // everyone in his own half; the other team outside the centre circle
      const own = w.team.includes(p) ? -1 : 1;
      if (p.y * own < 0) p.y = 0;
      if (!attacking) { const dc = len(p.x, p.y); if (dc < 9.15) { const k = 9.15 / (dc || 1); p.x *= k; p.y *= k; } }
    }
    p.x = clamp(p.x, -HALF_W + 0.3, HALF_W - 0.3);
    p.y = clamp(p.y, -HALF_L + 0.3, HALF_L - 0.3);
    const spd = len(p.vx, p.vy);
    p.runPhase += spd * DT * 2.1;
    const fx = spd > 1 ? p.vx : b.x - p.x, fy = spd > 1 ? p.vy : b.y - p.y;
    const fl = len(fx, fy) || 1;
    const tr = Math.min(1, 10 * DT);
    p.fx += (fx / fl - p.fx) * tr; p.fy += (fy / fl - p.fy) * tr;
    const nl = len(p.fx, p.fy) || 1; p.fx /= nl; p.fy /= nl;
    for (const k of ['kickAnim', 'touchAnim', 'volleyAnim', 'headerAnim', 'slideAnim', 'throwAnim'] as const) if (p[k] > 0) p[k] -= DT;
    if (p.stunT > 0) p.stunT -= DT;
  }
  b.x = sp.x; b.y = sp.y; b.z = 0; b.vx = b.vy = b.vz = 0;

  if (sp.team === 'us') {
    // aim with the stick; tap = pass (a cross into the box from a corner), hold = shot (or a lofted ball)
    const tk = sp.taker;
    w.player = tk;
    if (sp.kind === 'penalty') { ourPenalty(w, sp, input); return; }
    const il = len(input.x, input.y);
    if (il > 0.3) { sp.aimX = input.x / il; sp.aimY = input.y / il; }
    w.kickStickX = sp.aimX; w.kickStickY = sp.aimY;
    const pressed = input.button && !w.prevButton;
    const released = !input.button && w.prevButton;
    if (pressed && sp.t > 0.3) { w.charging = true; w.charge = 0; }
    if (sp.kind === 'free') {
      // the switch button picks what you'll hit
      if (input.swap && !w.prevSwapBtn && !w.charging) {
        const order: FkType[] = ['curl', 'driven', 'cross', 'short'];
        w.fkType = order[(order.indexOf(w.fkType) + 1) % order.length];
        say(w, FK_NAMES[w.fkType], 0.9);
      }
      w.prevSwapBtn = !!input.swap;
      if (ourFreeKick(w, sp, released)) return;
    }
    if (w.charging) {
      w.charge += DT;
      if (released || w.charge >= tuning.maxHold) {
        const kind: 'pass' | 'shot' = w.charge < tuning.tapTime || !shotMakesSense(w) ? 'pass' : 'shot';
        kick(w, kind, w.charge);
        w.charging = false;
        endSetPiece(w);
        return;
      }
    }
    if (sp.t > 10 && sp.t - DT <= 10) say(w, 'REF: TAKE IT!', 1.2);
    if (sp.t > 14 && !w.charging) { kick(w, 'pass', 0); endSetPiece(w); }
    return;
  }
  // their penalty: you choose your keeper's dive (stick: the side, low; with the button: high; the button alone: stand tall)
  if (sp.kind === 'penalty' && w.homeKeeper) {
    const sx = Math.abs(input.x) > 0.3 && len(input.x, input.y) > 0.35 ? Math.sign(input.x) : 0;
    if (sx || input.button) w.penDive = { side: sx, high: sx !== 0 && input.button };
    else if (w.penDive && !w.penDive.side && !input.button) w.penDive = null;
  }
  // a free kick with a wall: the referee waits for the wall before they go for goal
  if (sp.wall.length && sp.t < 7 && sp.wall.some((m) => { const s2 = sp.spots.get(m); return !!s2 && len(m.x - s2.x, m.y - s2.y) > 1.2; })) return;
  if (sp.t >= sp.decideT) rovSetPiece(w, sp);
}

/** Rovers take theirs */
function rovSetPiece(w: World, sp: SetPiece) {
  const c = sp.taker;
  const b = w.ball;
  w.oppCarrier = c;
  const mates = w.opp.filter((o) => o !== c);
  const gd = len(b.x, -HALF_L - b.y);
  const pick = (score: (o: Player) => number) => mates.reduce((a, o) => (score(o) > score(a) ? o : a), mates[0]);
  const free = (o: Player) => { let f = Infinity; for (const t of w.team) f = Math.min(f, len(t.x - o.x, t.y - o.y)); return f; };
  if (sp.kind === 'kickoff') {
    // back to a midfielder
    const t = pick((o) => o.y - Math.abs(o.x) * 0.3 - len(o.x, o.y) * 0.2);
    oppPass(w, c, t, false);
  } else if (sp.kind === 'penalty') {
    rovPenalty(w, c);
  } else if (sp.kind === 'free' && gd < 29 && Math.abs(b.x) < 15 && rand(w) < 0.4 + (c.profile.attrs.finishing - 11) * 0.04) {
    fkShot(w, c);
  } else if ((sp.kind === 'corner' || (sp.kind === 'free' && gd < 40)) && rand(w) < 0.85) {
    // into the box: to the best header, wherever he is
    const box = mates.filter((o) => o.y < -HALF_L + 19 && Math.abs(o.x) < 20);
    const t = box.length ? box.reduce((a, o) => (o.profile.attrs.heading + free(o) * 0.6 > a.profile.attrs.heading + free(a) * 0.6 ? o : a), box[0]) : pick(free);
    oppPass(w, c, t, true);
    w.setPieceT = 4;
  } else if (sp.kind === 'free' && rand(w) < sys(w).longGK) {
    // a direct side launches it: long to the front man
    const t = pick((o) => -o.y - Math.abs(o.x) * 0.3);
    oppPass(w, c, t, true);
  } else {
    // short, to the freest man nearby
    const t = pick((o) => Math.min(free(o), 8) - len(o.x - c.x, o.y - c.y) * 0.08 + (c.y - o.y) * 0.04);
    oppPass(w, c, t, len(t.x - c.x, t.y - c.y) > 25);
  }
  endSetPiece(w);
}

/**
 * Their free kick at goal: over the wall and dipping under the bar (top-spin), or not quite.
 * Solved for the height at the wall and at the goal line, with an error from his Finishing.
 */
function fkShot(w: World, c: Player) {
  const b = w.ball;
  oppShoot(w, c, false, 'freekick'); // the bookkeeping: shot counted, the keeper alerted
  if (!b.struck) return;
  const gw = PITCH.goalWidth / 2;
  const a = c.profile.attrs;
  // over the wall into the near half (the wall's side), or round it into the keeper's half
  const near = Math.abs(b.x) < 2 ? (rand(w) < 0.5 ? -1 : 1) : Math.sign(b.x);
  const overWall = rand(w) < 0.55;
  const side = overWall ? near : -near;
  const q = at11(a.finishing, 1.6, 1, 0.55);
  // going for the corner: inside the post if it's good, wide if it isn't
  const tx = side * (gw - 0.6) + (rand(w) * 2 - 1) * 2 * q, ty = -HALF_L;
  const dx = tx - b.x, dy = ty - b.y, d = len(dx, dy);
  // a curled free kick is placed more than struck: slower than a shot, so a set keeper has a chance
  const v = 19 + a.shotPower * 0.2;
  const tw = 9.15 / v, tg = d / v;
  const hw = 2.4 + (rand(w) * 2 - 1) * 0.5 * q; // over the wall (or not)
  const hg = 2.1 + (rand(w) * 2 - 1) * 0.9 * q; // under the bar (or not)
  const A = (2 * (hg - (hw * tg) / tw)) / (tg * (tw - tg));
  const vz = (hw + (A * tw * tw) / 2) / tw;
  b.vx = (dx / d) * v; b.vy = (dy / d) * v; b.vz = vz;
  b.spin = side * 2.5;
  w.fkDip = Math.max(0, A - GRAVITY); w.fkDipT = tg + 0.2;
  say(w, 'FREE KICK!', 0.8);
}

/** the kick's been taken: the rules that follow it */
function endSetPiece(w: World) {
  const sp = w.setPiece!;
  w.setPiece = null;
  w.kickNoTouch = { team: sp.team, kind: sp.kind, fresh: true };
  w.throwBan = sp.taker;
  if (sp.wall.length) {
    w.wall = sp.wall; w.wallT = 1.3; w.wallAt = sp.wall.map((p) => ({ x: p.x, y: p.y }));
    // a shot: the wall jumps (most of them: one may stay down for the one along the floor)
    const shot = w.lastKick === 'shot';
    w.wallJump = sp.wall.map(() => shot && rand(w) < 0.8);
    sp.wall.forEach((p, i) => { if (w.wallJump![i]) p.headerAnim = 0.5; });
  }
  if (sp.team === 'them') sp.taker.tackleCool = 0.6;
  w.challengeCool = Math.max(w.challengeCool, 0.3);
}

// =====================================================================================
// Penalties and free kicks you take, their penalties you save, and the shootout.
// =====================================================================================

/** a penalty: hold this long for full power (past 85% it starts to fly; let it run and it's over the bar) */
export const PEN_FULL = 1.0;
/** a free kick at goal: hold this long for full power */
export const FK_FULL = 0.9;
export const FK_NAMES: Record<FkType, string> = { curl: 'CURL IT', driven: 'DRIVEN', cross: 'CROSS IT', short: 'SHORT' };

/** where a taker likes to put his penalties (world x side): the same every time for the same man */
export function habitOf(p: Player) {
  let h = 7;
  for (const ch of p.profile.name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (h >>> 3) & 1 ? 1 : -1;
}

/** the time a ball struck at speed v takes to cover d metres through the air (drag slows it) */
function flightTime(d: number, v: number) {
  const k = tuning.airDrag;
  const f = 1 - (k * d) / v;
  return f > 0.2 ? -Math.log(f) / k : d / v;
}

/** your penalty: the stick moves the target in the goal mouth, hold for power, tap to chip it */
function ourPenalty(w: World, sp: SetPiece, input: InputState) {
  const gw = PITCH.goalWidth / 2;
  const a = w.penAim;
  const il = len(input.x, input.y);
  if (il > 0.12) {
    const ix = input.x / Math.max(1, il), iy = input.y / Math.max(1, il);
    a.x = clamp(a.x + ix * 3.4 * DT, -gw - 0.9, gw + 0.9);
    a.z = clamp(a.z + iy * 2.4 * DT, 0.1, 2.9);
  }
  // he faces the spot you're aiming at
  const dx = a.x - sp.x, dy = HALF_L - sp.y, d = len(dx, dy) || 1;
  sp.aimX = dx / d; sp.aimY = dy / d;
  w.kickStickX = sp.aimX; w.kickStickY = sp.aimY;
  w.chargeKind = 'shot';
  const pressed = input.button && !w.prevButton;
  const released = !input.button && w.prevButton;
  if (pressed && sp.t > 0.4) { w.charging = true; w.charge = 0; }
  if (w.charging) {
    w.charge += DT;
    if (released || w.charge >= PEN_FULL * 1.25) { penKick(w, w.charge); w.charging = false; endSetPiece(w); return; }
  }
  if (sp.t > 10 && sp.t - DT <= 10) say(w, 'REF: TAKE IT!', 1.2);
  if (sp.t > 14 && !w.charging) { penKick(w, PEN_FULL * 0.5); endSetPiece(w); }
}

/** strike your penalty at the target: harder is harder to save and harder to keep down */
function penKick(w: World, charge: number) {
  const p = w.player, b = w.ball;
  const chip = charge < tuning.tapTime;
  const power = chip ? 0 : clamp(charge / PEN_FULL, 0, 1.25);
  // a good finisher puts it where he meant to (1 for an average one, less is better)
  const q = Math.sqrt(p.ph.finishError / tuning.finishError);
  const over = Math.max(0, power - 0.85) / 0.15; // past the red line
  const r1 = rand(w) * 2 - 1, r2 = rand(w) * 2 - 1, r3 = rand(w);
  const tx = w.penAim.x + r1 * ((0.1 + 0.42 * power * power) * q + over * 0.45);
  const tz = Math.max(0.05, w.penAim.z + r2 * (0.08 + 0.25 * power * power) * q + over * (0.6 + r3 * 1.3));
  const v = chip ? 11.5 : p.ph.shotSpeed * (0.52 + 0.48 * Math.min(power, 1)) + over * 1.5;
  const dx = tx - b.x, dy = HALF_L - b.y, d = len(dx, dy) || 1;
  const t = flightTime(d, v);
  w.lastKick = 'shot'; w.passTarget = null; w.throughBall = false; w.loftedToYou = false;
  w.kicker = p; w.kickerCool = 0.35;
  b.vx = (dx / d) * v; b.vy = (dy / d) * v; b.vz = (tz + 0.5 * GRAVITY * t * t) / t;
  b.spin = 0; b.inFlightT = 0; b.struck = true;
  w.kickId++; w.lastTouch = 'us';
  w.kickDx = dx / d; w.kickDy = dy / d;
  w.aftertouchT = 0; w.noTouchT = tuning.noTouchAfterKick;
  w.penShotT = 0.8; w.shots++; w.events.push('shot');
  p.kickAnim = 0.28;
  w.keeper.react = w.keeper.ph.reaction; w.keeper.hasRead = false;
  w.penHist.push(Math.abs(w.penAim.x) < 0.9 ? 0 : Math.sign(w.penAim.x));
  if (chip) say(w, Math.abs(w.penAim.x) < 1 ? 'PANENKA!' : 'CHIPPED!', 0.9);
}

/** their penalty: his usual side more often than not, low or high, placed by his finishing */
function rovPenalty(w: World, c: Player) {
  const b = w.ball;
  oppShoot(w, c, false, 'penalty'); // (the bookkeeping: shot counted, the keeper told)
  if (!b.struck) return;
  const gw = PITCH.goalWidth / 2;
  const fin = c.profile.attrs.finishing;
  const u = rand(w);
  const habit = habitOf(c);
  const centre = u < (fin >= 13 ? 0.1 : 0.05);
  const side = centre ? 0 : u < 0.64 ? habit : -habit;
  const high = rand(w) < 0.4;
  let tx = side === 0 ? (rand(w) - 0.5) * 0.8 : side * (gw - 0.45 - rand(w) * 1.0);
  let tz = centre ? 0.2 + rand(w) * 1.4 : high ? 1.45 + rand(w) * 0.75 : 0.1 + rand(w) * 0.45;
  const e = at11(fin, 0.75, 0.42, 0.22) * skill(w).shot;
  tx += (rand(w) * 2 - 1) * e; tz = Math.max(0.05, tz + (rand(w) * 2 - 1) * e * 0.6);
  const v = c.ph.shotSpeed * (0.82 + rand(w) * 0.12);
  const dx = tx - b.x, dy = -HALF_L - b.y, d = len(dx, dy) || 1;
  const t = flightTime(d, v);
  b.vx = (dx / d) * v; b.vy = (dy / d) * v; b.vz = (tz + 0.5 * GRAVITY * t * t) / t; b.spin = 0;
  c.kickAnim = 0.28;
}

/** your free kick at goal (curled or driven), and the line it would take: what you'd strike with this power */
function fkLaunch(sp: SetPiece, type: FkType, power: number) {
  const p = sp.taker;
  const ax = sp.aimX, ay = sp.aimY;
  const pw = Math.min(power, 1.15);
  if (type === 'driven') {
    const v = p.ph.shotSpeed * (0.74 + 0.26 * Math.min(pw, 1));
    return { vx: ax * v, vy: ay * v, vz: 0.6 + pw * 4.4, spin: 0, dip: 0 };
  }
  // curled: it bends back the way the goal is from the line you aimed (aim it straight and it barely bends)
  const gx = -sp.x, gy = HALF_L - sp.y, gl = len(gx, gy) || 1;
  const cross = (ax * gy - ay * gx) / gl; // > 0: the goal's to the left of your aim
  const bend = clamp(Math.abs(cross) * 6, 0, 1);
  // (struck to rise over a jumping wall 9 m away and dip under the bar: about half power from 22 m)
  const v = 19 + pw * 7;
  return { vx: ax * v, vy: ay * v, vz: 6.8 + pw * 3.3, spin: -Math.sign(cross) * 6.5 * p.ph.curlMul * bend, dip: 2.5 + pw * 2 };
}

/** the flight a free kick would take, as the game will fly it (the same air, curl and dip): dots for the line */
function fkFlight(sp: SetPiece, type: FkType, power: number) {
  const L = fkLaunch(sp, type, power);
  let x = sp.x, y = sp.y, z = 0, vx = L.vx, vy = L.vy, vz = L.vz, spin = L.spin;
  const pts: { x: number; y: number; z: number }[] = [];
  for (let i = 1; i < 180; i++) {
    const s2 = len(vx, vy);
    if (s2 > 0.5 && spin !== 0) { const rx = vy / s2, ry = -vx / s2; vx += rx * spin * DT; vy += ry * spin * DT; }
    vz -= GRAVITY * DT;
    const dr = 1 - tuning.airDrag * DT; vx *= dr; vy *= dr;
    spin *= 1 - tuning.spinDecayAir * DT;
    x += vx * DT; y += vy * DT; z += vz * DT;
    if (i * DT < 1.6) vz -= L.dip * DT;
    if (z <= 0) { pts.push({ x, y, z: 0 }); break; }
    if (i % 3 === 0) pts.push({ x, y, z });
    if (y > HALF_L + 0.6 || Math.abs(x) > HALF_W) break;
  }
  return pts;
}

/** a lofted free kick to the man you're aiming at: the arc it would take */
function crossFlight(w: World): { x: number; y: number; z: number }[] | null {
  const t = pickPassTarget(w);
  if (!t) return null;
  const b = w.ball, pts: { x: number; y: number; z: number }[] = [];
  const d = len(t.x - b.x, t.y - b.y), h = 2.5 + d * 0.07;
  for (let i = 1; i <= 16; i++) { const f = i / 16; pts.push({ x: b.x + (t.x - b.x) * f, y: b.y + (t.y - b.y) * f, z: 4 * h * f * (1 - f) }); }
  return pts;
}

/** your free kick: curl / driven at goal with a power bar and the dotted line; a cross to a man; short. True when it's handled */
function ourFreeKick(w: World, sp: SetPiece, released: boolean): boolean {
  const type = w.fkType;
  if (type === 'short') { w.fkLine = null; return false; } // (the usual: tap a pass, hold a long ball)
  if (type === 'cross') {
    w.chargeKind = 'pass';
    if (w.charging) {
      w.charge += DT;
      if (released || w.charge >= tuning.maxHold) {
        // lofted, to the man you're aiming at (the length it needs)
        const t = pickPassTarget(w);
        const d = t ? len(t.x - w.ball.x, t.y - w.ball.y) : 30;
        const ch = tuning.tapTime + 0.01 + clamp((d - 18) / 30, 0, 1) * (tuning.maxHold - tuning.tapTime - 0.01);
        kick(w, 'pass', ch);
        w.charging = false; w.fkLine = null;
        endSetPiece(w);
        return true;
      }
    }
    if (Math.round(sp.t / DT) % 4 === 0) w.fkLine = crossFlight(w);
    return true;
  }
  w.chargeKind = 'shot';
  const power = w.charging ? w.charge / FK_FULL : 0.55;
  if (w.charging) {
    w.charge += DT;
    // (a tap is still a pass to feet: the power bar is for a hold)
    if (released && w.charge < tuning.tapTime) { kick(w, 'pass', w.charge); w.charging = false; w.fkLine = null; endSetPiece(w); return true; }
    if (released || w.charge >= FK_FULL * 1.15) {
      fkStrike(w, sp, type, Math.min(w.charge / FK_FULL, 1.15));
      w.charging = false; w.fkLine = null;
      endSetPiece(w);
      return true;
    }
  }
  if (Math.round(sp.t / DT) % 3 === 0) w.fkLine = fkFlight(sp, type, power);
  if (sp.t > 10 && sp.t - DT <= 10) say(w, 'REF: TAKE IT!', 1.2);
  if (sp.t > 14 && !w.charging) { fkStrike(w, sp, type, 0.55); w.fkLine = null; endSetPiece(w); }
  return true;
}

/** strike it: the line you saw, give or take his finishing */
function fkStrike(w: World, sp: SetPiece, type: FkType, power: number) {
  const p = sp.taker, b = w.ball;
  const L = fkLaunch(sp, type, power);
  const q = Math.sqrt(p.ph.finishError / tuning.finishError);
  const err = (0.012 + 0.02 * power * power) * q;
  const v = len(L.vx, L.vy) || 1;
  const r = turnDir(L.vx / v, L.vy / v, (rand(w) * 2 - 1) * err);
  w.lastKick = 'shot'; w.passTarget = null; w.throughBall = false; w.loftedToYou = false;
  w.kicker = p; w.kickerCool = 0.35;
  b.vx = r.x * v; b.vy = r.y * v; b.vz = L.vz * (1 + (rand(w) * 2 - 1) * err * 2);
  b.spin = L.spin; b.inFlightT = 0; b.struck = true;
  w.fkDip = L.dip; w.fkDipT = L.dip ? 1.6 : 0;
  w.kickId++; w.lastTouch = 'us';
  w.kickDx = r.x; w.kickDy = r.y;
  w.aftertouchT = tuning.aftertouchWindow; w.noTouchT = tuning.noTouchAfterKick;
  w.shots++; w.events.push('shot');
  p.kickAnim = 0.28;
  w.keeper.react = w.keeper.ph.reaction; w.keeper.hasRead = false;
}

// ----- the shootout -----

/** level after full time in a cup tie: penalties. Five each, then sudden death; you take yours and save theirs */
export function startShootout(w: World) {
  const order = (list: Player[]) => [...list].filter((p) => !w.sentOff.includes(p))
    .sort((a, b) => (b.profile.attrs.finishing * 2 + b.profile.attrs.shotPower) - (a.profile.attrs.finishing * 2 + a.profile.attrs.shotPower));
  w.phase = 'pens';
  w.setPiece = null; w.restart = null; w.throwIn = null; w.resetT = 0; w.celebrate = null; w.penLive = 0;
  w.shootout = { us: [], them: [], turn: rand(w) < 0.5 ? 'us' : 'them', live: false, t: 0, pause: 3, scored: false, saved: false, armed: false, order: { us: order(w.team), them: order(w.opp) }, winner: null,
    keep: { shots: w.shots, oppShots: w.oppShots, saves: w.saves, homeSaves: w.homeSaves, catches: w.catches, claims: w.claims } };
  w.events.push('whistle');
  say(w, 'PENALTIES!', 3);
  pensLineUp(w);
}

/** everyone not taking it waits in the centre circle; the keepers on their lines */
function pensLineUp(w: World) {
  w.team.forEach((p, i) => settle(p, -7 + (i % 6) * 2.8, 2 + Math.floor(i / 6) * 1.6, 0, -1));
  w.opp.forEach((p, i) => settle(p, -7 + (i % 6) * 2.8, -2 - Math.floor(i / 6) * 1.6, 0, 1));
  resetKeeper(w.keeper, 1);
  if (w.homeKeeper) resetKeeper(w.homeKeeper, -1);
  const b = w.ball;
  b.x = 0; b.y = 0; b.z = 0; b.vx = b.vy = b.vz = 0; b.spin = 0; b.struck = false; b.inNet = false;
}

/** the next kick: this side's next taker on the spot */
function nextPen(w: World) {
  const so = w.shootout!;
  const list = so.order[so.turn];
  const n = (so.turn === 'us' ? so.us : so.them).length;
  const taker = list[n % list.length];
  pensLineUp(w);
  const y = so.turn === 'us' ? HALF_L - 11 : -HALF_L + 11;
  setupSetPiece(w, { kind: 'penalty', team: so.turn, x: 0, y });
  const sp = w.setPiece!;
  if (sp.taker !== taker) {
    sp.taker = taker;
    if (so.turn === 'them') w.penHabit = { name: taker.profile.name, side: habitOf(taker) };
  }
  settle(taker, sp.x - sp.aimX * 0.55, sp.y - sp.aimY * 0.55, sp.aimX, sp.aimY);
  sp.spots.clear(); sp.marks.clear();
  if (so.turn === 'us') w.player = taker;
  so.armed = true; so.live = false; so.t = 0; so.scored = false; so.saved = false;
}

/** the shootout's referee (each step, before play): the kick decided, the score, the next one */
function shootoutTick(w: World) {
  const so = w.shootout;
  if (!so || so.winner) return;
  if (w.setPiece) return; // being taken
  if (so.armed) { so.armed = false; so.live = true; so.t = 0; return; } // just struck
  if (so.live) {
    so.t += DT;
    const b = w.ball;
    const dir = so.turn === 'us' ? 1 : -1;
    const k = so.turn === 'us' ? w.keeper : w.homeKeeper;
    if (w.events.includes('save') || w.events.includes('hsave') || k?.holding) so.saved = true;
    // (no rebounds in a shootout: saved, wide, over, back out or stopped is a miss)
    const done = so.scored || so.t > 3.2 || !!k?.holding || (so.t > 0.3 && b.vy * dir < -0.5) || (so.t > 0.3 && len(b.vx, b.vy) < 0.6 && b.z < 0.15) ||
      Math.abs(b.y) > HALF_L + 1 || Math.abs(b.x) > HALF_W;
    if (!done || so.t < 0.25) return;
    if (so.scored && so.t < 0.9) return; // (let it hit the net)
    so.live = false;
    (so.turn === 'us' ? so.us : so.them).push(so.scored);
    const ours = so.turn === 'us';
    say(w, so.scored ? (ours ? 'SCORED!' : `${w.oppShort} SCORE`) : so.saved ? (ours ? 'SAVED!' : 'YOU SAVED IT!') : 'MISSED!', 1.5);
    if (!so.scored && !so.saved) w.events.push('out');
    so.winner = shootoutWinner(so);
    so.turn = ours ? 'them' : 'us';
    so.pause = 1.8;
    if (so.winner) {
      Object.assign(w, so.keep);
      const a = so.us.filter(Boolean).length, c = so.them.filter(Boolean).length;
      w.phase = 'full';
      w.events.push('whistle');
      say(w, `${so.winner === 'us' ? 'TFC' : w.oppShort} WIN ${Math.max(a, c)}–${Math.min(a, c)} ON PENALTIES`, 1e6);
    }
    return;
  }
  so.pause -= DT;
  if (so.pause <= 0) nextPen(w);
}

/** decided yet? (best of five, then sudden death) */
export function shootoutWinner(so: { us: boolean[]; them: boolean[] }): Side | null {
  const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
  const na = so.us.length, nb = so.them.length;
  if (na <= 5 && nb <= 5) {
    if (a + (5 - na) < b) return 'them';
    if (b + (5 - nb) < a) return 'us';
    if (na === 5 && nb === 5 && a !== b) return a > b ? 'us' : 'them';
    return null;
  }
  if (na === nb && a !== b) return a > b ? 'us' : 'them';
  return null;
}

/** between kicks and while one's in flight: nobody but the keepers moves */
function shootoutLive(w: World) {
  const so = w.shootout;
  for (const p of [...w.team, ...w.opp]) {
    p.vx = 0; p.vy = 0;
    for (const k of ['kickAnim', 'touchAnim', 'volleyAnim', 'headerAnim', 'slideAnim', 'throwAnim'] as const) if (p[k] > 0) p[k] -= DT;
  }
  if (so?.live) {
    stepKeeper(w, w.opp, false);
    if (w.homeKeeper && !w.homeKeeper.holding) stepHomeKeeper(w);
  }
  integrateBall(w);
  checkGoalAndOut(w);
}

/** after every step: the wall, the dip, the goal-kick area, and the first touch that ends the restrictions */
function setPieceAfter(w: World) {
  const b = w.ball;
  // their free kick dipping
  if (w.fkDipT > 0) { w.fkDipT -= DT; if (b.struck) b.vz -= w.fkDip * DT; }
  // the wall: a ball that hits it below jumping height is blocked
  if (w.wallT > 0) {
    w.wallT -= DT;
    // the wall holds its ground (jumping) until the ball's gone past, then breaks up
    if (w.wallT > 0.7 && b.struck) w.wall.forEach((m, i) => { const at = w.wallAt?.[i]; if (at) { m.x = at.x; m.y = at.y; m.vx = 0; m.vy = 0; } });
    for (let i = 0; i < w.wall.length; i++) {
      const m = w.wall[i];
      const dx = b.x - m.x, dy = b.y - m.y;
      // (a man who jumps as it's struck reaches about 2.3 m, but a ball along the floor goes under him;
      //  one who stays down blocks up to his head)
      const e = 1.3 - w.wallT; // (since it was struck: off the ground from about 0.12 s to 0.6 s)
      const up = !!w.wallJump?.[i] && e > 0.12 && e < 0.62;
      if (len(dx, dy) > 0.55 || b.z > (up ? 2.32 : 1.95) || (up && b.z < 0.28) || !b.struck) continue;
      if (b.vx * -dx + b.vy * -dy <= 0) continue; // moving away from him already
      const ours = w.team.includes(m);
      const v = rand(w);
      b.vx = -b.vx * 0.2 + (v - 0.5) * 8; b.vy = -b.vy * 0.25; b.vz = 1.5 + v * 3.5; b.spin = 0;
      b.struck = false; w.lastKick = null; w.passTarget = null; w.oppPassTarget = null; w.fkDipT = 0;
      w.lastTouch = ours ? 'us' : 'them';
      if (ours) w.oppBlocks++; else w.blocks++;
      w.events.push('wall');
      say(w, 'HITS THE WALL', 1);
      w.wallT = 0;
      break;
    }
  }
  // goal kick: the other side stays out of the penalty area until it's taken
  if (w.goalKick) {
    const k = w.goalKick === 'us' ? w.homeKeeper : w.keeper;
    if (!k || !k.holding) w.goalKick = null;
    else {
      const gy = w.goalKick === 'us' ? -HALF_L : HALF_L;
      for (const p of w.goalKick === 'us' ? w.opp : w.team) {
        if (Math.abs(p.x) < 20.4 && Math.abs(p.y - gy) < 16.8) p.y = gy - Math.sign(gy) * 16.8;
      }
    }
  }
  // the first touch by anyone else ends the kicker's ban
  const kn = w.kickNoTouch;
  if (!kn) return;
  if (kn.fresh) { kn.fresh = false; return; }
  const ban = w.throwBan;
  if (ban && w.opp.includes(ban)) ban.tackleCool = Math.max(ban.tackleCool, 0.1);
  const touched = w.events.some((e) => e === 'receive' || e === 'touch' || e === 'pass' || e === 'shot' || e === 'volley' || e === 'header' ||
    e === 'won' || e === 'hsave' || e === 'hclaim' || e === 'hclear' || e === 'oppBall' || e === 'intercept' || e === 'block' || e === 'clear' ||
    e === 'oppPass' || e === 'oppShot' || e === 'save' || e === 'claim' || e === 'wall') || (!!w.oppCarrier && w.oppCarrier !== ban) ||
    // or someone else simply has it under control now (a keeper, or a player with it at his feet)
    w.keeper.holding || !!w.homeKeeper?.holding ||
    (!b.struck && b.z < 0.5 && [...w.team, ...w.opp].some((p) => p !== ban && len(p.x - b.x, p.y - b.y) < 1.0));
  if (touched) { w.kickNoTouch = null; if (!w.throwNoTouch) w.throwBan = null; }
}

// =====================================================================================
// Throw-ins. Laws of the Game, Law 15: taken from where the ball crossed the touchline,
// both hands, from behind and over the head, both feet on or behind the line; opponents at
// least 2 m away; no goal straight from a throw; the thrower can't touch it again until
// another player has; and (Law 12) his own keeper can't handle a throw from a teammate.
// =====================================================================================

/** a completed pass (a throw-in reaching a teammate isn't a pass) */
function countDone(w: World) {
  if (w.throwNoTouch !== 'us') w.passesDone++;
}

/** a keeper who may not handle the ball right now: his own side's throw-in, untouched since */
function noHands(w: World, k: Keeper) {
  return !!w.throwNoTouch && w.throwNoTouch === (k === w.homeKeeper ? 'us' : 'them');
}

/**
 * Law 12: a keeper may handle the ball only inside his own penalty area, not from a teammate's
 * deliberate pass or throw-in, and not again after releasing it until another player has touched
 * it. (Called in the keeper's own frame: his goal at +y.)
 */
function keeperMayHandle(w: World, k: Keeper, x: number, y: number) {
  if (!w.match) return true;
  const side: Side = k === w.homeKeeper ? 'us' : 'them';
  const inArea = y > HALF_L - 16.5 && Math.abs(x) < 20.16;
  if (!inArea || noHands(w, k)) return false;
  if (w.keeperReleased === side) return false;
  if (w.lastTouch === side && w.lastKick === 'pass') return false;
  return true;
}

/** no hands allowed: he kicks it clear, long and towards the wing (his frame: goal at +y) */
function keeperClear(w: World, k: Keeper) {
  const b = w.ball;
  const sx = Math.sign(k.x) || 1;
  const dx = sx * 0.45, dy = -1, l = len(dx, dy);
  b.vx = (dx / l) * 21; b.vy = (dy / l) * 21; b.vz = 6.5; b.z = 0.2; b.spin = 0;
  b.struck = true; b.inFlightT = 0;
  w.lastTouch = k === w.homeKeeper ? 'us' : 'them';
  w.lastKick = null; w.passTarget = null; w.loftedToYou = false; w.aftertouchT = 0; w.charging = false;
  k.parryCool = 0.6;
  k.rushing = false;
  w.events.push('clear');
  say(w, 'KEEPER CLEARS', 0.8);
}

/** how far he can throw it: about 18–25 m, a specialist 30 m+ */
function throwRange(p: Player) {
  return at11(p.profile.attrs.strength, 18, 21, 25) + (has(p, 'Long Throw') ? 9 : 0);
}

/** roles: who usually takes a throw on that flank (full-back first, then the winger) */
function throwTaker(w: World, team: Side, x: number, y: number) {
  const list = team === 'us' ? w.team : w.opp;
  const role = (p: Player) => (team === 'us' ? ourXI(w)[p.slot]?.role : roleOf(w, p)) ?? 'CM';
  const dist = (p: Player) => len(p.x - x, p.y - y);
  const side = Math.sign(x);
  // in your own half the full-back; in the other half whichever of full-back / winger is closer
  const ownHalf = team === 'us' ? y < 0 : y > 0;
  const wide = list.filter((p) => Math.sign(p.x) === side && (role(p) === 'FB' || (!ownHalf && role(p) === 'W')));
  const fb = wide.filter((p) => role(p) === 'FB').sort((a, b) => dist(a) - dist(b))[0];
  const best = wide.sort((a, b) => dist(a) - dist(b))[0];
  const pick = ownHalf ? fb ?? best : best;
  if (pick && dist(pick) < 35) return pick;
  return list.reduce((a, p) => (dist(p) < dist(a) ? p : a), list[0]);
}

/** the spots teammates run to so the taker has options (dir = the way that team attacks) */
function throwSpots(tw: ThrowIn, dir: number) {
  const sx = Math.sign(tw.x), X = (d: number) => sx * (HALF_W - d);
  const Y = (d: number) => clamp(tw.y + dir * d, -HALF_L + 2, HALF_L - 2);
  const late = tw.t > 0.9;
  const spots = [
    { x: X(2.5), y: Y(10) },              // down the line, to feet
    { x: X(9), y: Y(1.5) },               // square, infield
    { x: X(5), y: Y(-8) },                // back, the safe one
    late ? { x: X(4), y: Y(6) } : { x: X(7), y: Y(15) }, // goes away, then checks back short
  ];
  if (tw.longZone) {
    // long throw on: the best headers attack the near post and the penalty spot, or as far
    // towards them as this thrower can reach
    const gy = dir > 0 ? HALF_L : -HALF_L;
    const reach = throwRange(tw.taker) - 2;
    for (const [px, py] of [[sx * 3, gy - dir * 6], [-sx * 1, gy - dir * 10]]) {
      const dx = px - tw.x, dy = py - tw.y, d = len(dx, dy);
      const k = Math.min(1, reach / d);
      spots.push({ x: tw.x + dx * k, y: tw.y + dy * k });
    }
  }
  return spots;
}

function setupThrow(w: World, r: Restart) {
  const b = w.ball;
  const taker = throwTaker(w, r.team, r.x, r.y);
  const sx = Math.sign(r.x) || 1;
  // behind the line, facing infield, the ball over his head
  settle(taker, r.x + sx * 0.45, r.y, -sx, 0);
  taker.throwHold = true;
  b.x = taker.x; b.y = taker.y; b.z = 2.35; b.vx = b.vy = b.vz = 0;
  const dir = r.team === 'us' ? 1 : -1;
  const goalDist = r.team === 'us' ? HALF_L - r.y : r.y + HALF_L;
  const longZone = goalDist < 32 && (r.team === 'us' || sys(w).longThrows || !!has(taker, 'Long Throw'));
  const tw: ThrowIn = {
    team: r.team, taker, x: r.x, y: r.y, t: 0, longZone, runners: new Map(), markers: new Map(), aim: null, long: false,
    decideT: 0.9 + rand(w) * 0.8,
  };
  // the nearest free teammates take the option spots; the best headers take the box spots
  const mates = (r.team === 'us' ? w.team : w.opp).filter((p) => p !== taker);
  const spots = throwSpots(tw, dir);
  const used = new Set<Player>();
  if (longZone) {
    // the best headers who can get there in time
    const gy = dir > 0 ? HALF_L : -HALF_L;
    const headers = mates.filter((p) => len(p.x, p.y - gy) < 48)
      .sort((a, c) => (c.profile.attrs.heading + c.profile.body.height * 5) - (a.profile.attrs.heading + a.profile.body.height * 5));
    for (const i of [4, 5]) { const h = headers.find((p) => !used.has(p)); if (h) { tw.runners.set(h, i); used.add(h); } }
  }
  for (let i = 0; i < 4; i++) {
    const s = spots[i];
    let best: Player | null = null, bd = Infinity;
    for (const p of mates) { if (used.has(p)) continue; const d = len(p.x - s.x, p.y - s.y); if (d < bd) { bd = d; best = p; } }
    if (best && bd < 40) { tw.runners.set(best, i); used.add(best); }
  }
  // the other side picks them up, goal side
  const defs = (r.team === 'us' ? w.opp : w.team).slice();
  for (const run of tw.runners.keys()) {
    let best: Player | null = null, bd = Infinity;
    for (const d of defs) { if ([...tw.markers.keys()].includes(d)) continue; const dd = len(d.x - run.x, d.y - run.y); if (dd < bd) { bd = dd; best = d; } }
    if (best && bd < 30) tw.markers.set(best, run);
  }
  w.throwIn = tw;
  w.lastTouch = r.team;
  w.oppGrace = 0;
  w.oppQuickPass = false;
  w.gkControl = false;
  if (r.team === 'us') { w.player = taker; w.charging = false; w.charge = 0; }
  if (longZone && r.team === 'them' && (sys(w).longThrows || has(taker, 'Long Throw'))) say(w, 'LONG THROW', 1.2);
}

/** everyone moves while the throw is being taken; you aim and throw (or Rovers decide) */
function stepThrowIn(w: World, input: InputState) {
  const tw = w.throwIn!;
  const b = w.ball;
  const taker = tw.taker;
  tw.t += DT;
  const dir = tw.team === 'us' ? 1 : -1;
  const spots = throwSpots(tw, dir);
  const ownGoalY = (side: Side) => (side === 'us' ? -HALF_L : HALF_L);
  const defSide: Side = tw.team === 'us' ? 'them' : 'us';
  const move = (p: Player, tx: number, ty: number, maxSp: number) => {
    const dx = tx - p.x, dy = ty - p.y, d = len(dx, dy);
    const want = Math.min(maxSp, d * 2.2);
    const a = Math.min(1, p.ph.accel * DT);
    p.vx += ((d > 0.05 ? (dx / d) * want : 0) - p.vx) * a;
    p.vy += ((d > 0.05 ? (dy / d) * want : 0) - p.vy) * a;
  };
  for (const p of [...w.team, ...w.opp]) {
    if (p === taker) { p.vx = 0; p.vy = 0; continue; }
    const mine = (tw.team === 'us') === w.team.includes(p);
    const run = tw.runners.get(p);
    const mark = tw.markers.get(p);
    if (!mine && p === w.player && tw.team === 'them') {
      // you're defending their throw: you move him yourself
      let sx = input.x, sy = input.y;
      const sl = len(sx, sy);
      if (sl > 1) { sx /= sl; sy /= sl; }
      move(p, p.x + sx * 5, p.y + sy * 5, sl > 0.15 ? topSpeed(p) : 0);
    } else if (mine && run !== undefined) {
      const s = spots[run];
      const far = len(s.x - p.x, s.y - p.y);
      move(p, s.x, s.y, topSpeed(p) * (run >= 4 || far > 8 ? 1 : 0.8));
    } else if (!mine && mark) {
      // goal side of his man, a step towards the ball
      const gy = ownGoalY(defSide);
      const vx = 0 - mark.x, vy = gy - mark.y, l = len(vx, vy) || 1;
      const bx = b.x - mark.x, by = b.y - mark.y, bl = len(bx, by) || 1;
      move(p, mark.x + (vx / l) * 1.1 + (bx / bl) * 0.5, mark.y + (vy / l) * 1.1 + (by / bl) * 0.5, topSpeed(p));
    } else {
      // everyone else eases into shape where he is
      move(p, p.x, p.y, 0);
    }
    p.x += p.vx * DT; p.y += p.vy * DT;
    // the other side: at least 2 m from where the throw is taken
    if (!mine) {
      const dx = p.x - tw.x, dy = p.y - tw.y, d = len(dx, dy);
      if (d < 2.05) { const k = 2.05 / (d || 1); p.x = tw.x + dx * k; p.y = tw.y + dy * k; }
    }
    p.x = clamp(p.x, -HALF_W - 1, HALF_W + 1);
    p.y = clamp(p.y, -HALF_L + 0.5, HALF_L - 0.5);
    const sp = len(p.vx, p.vy);
    p.runPhase += sp * DT * 2.1;
    let fx = sp > 1 ? p.vx : b.x - p.x, fy = sp > 1 ? p.vy : b.y - p.y;
    const fl = len(fx, fy) || 1;
    const tr = Math.min(1, 10 * DT);
    p.fx += (fx / fl - p.fx) * tr; p.fy += (fy / fl - p.fy) * tr;
    const nl = len(p.fx, p.fy) || 1; p.fx /= nl; p.fy /= nl;
    for (const k of ['kickAnim', 'touchAnim', 'volleyAnim', 'headerAnim', 'slideAnim', 'throwAnim'] as const) if (p[k] > 0) p[k] -= DT;
    if (p.stunT > 0) p.stunT -= DT;
  }
  b.x = taker.x - Math.sign(tw.x) * 0.05; b.y = taker.y; b.z = 2.35; b.vx = b.vy = b.vz = 0;

  if (tw.team === 'us') {
    // aim with the stick (default: down the line); tap = throw to him, hold = long throw
    const sx = Math.sign(tw.x);
    let ax = input.x, ay = input.y;
    const al = len(ax, ay);
    if (al < 0.3) { ax = -sx * 0.45; ay = 0.9; } else { ax /= al; ay /= al; }
    // it has to go into the pitch
    if (ax * sx > -0.12) ax = -sx * 0.12;
    const l2 = len(ax, ay); ax /= l2; ay /= l2;
    taker.fx = ax; taker.fy = ay;
    tw.aim = throwTarget(w, taker, ax, ay, throwRange(taker) * (w.charging ? 1 : 0.85), w.charging && w.charge >= tuning.tapTime);
    const pressed = input.button && !w.prevButton;
    const released = !input.button && w.prevButton;
    if (pressed && tw.t > 0.25) { w.charging = true; w.charge = 0; }
    if (w.charging) {
      w.charge += DT;
      if (released || w.charge >= tuning.maxHold) {
        const long = w.charge >= tuning.tapTime;
        w.charging = false;
        takeThrow(w, ax, ay, long, long ? clamp((w.charge - tuning.tapTime) / (tuning.maxHold - tuning.tapTime), 0, 1) : 0);
        return;
      }
    }
    // the referee won't wait forever
    if (tw.t > 8 && tw.t - DT <= 8) say(w, 'REF: TAKE IT!', 1.2);
    if (tw.t > 12 && !w.charging) takeThrow(w, ax, ay, false, 0);
    return;
  }

  // ---- Rovers' throw: look up, then pick the best option ----
  if (tw.t < tw.decideT) return;
  const mates = w.opp.filter((o) => o !== taker);
  const range = throwRange(taker);
  // (a long-throw side near your box waits for its big men to get up there, rather than taking a short one)
  if (tw.longZone && (sys(w).longThrows || has(taker, 'Long Throw')) && tw.t <= 1.4) return;
  if (tw.longZone && (sys(w).longThrows || has(taker, 'Long Throw')) && tw.t > 1.4) {
    // long throw: to their best header in the box
    const box = mates.filter((o) => o.y < -HALF_L + 14 && Math.abs(o.x) < 14);
    const t = box.sort((o1, o2) => o2.profile.attrs.heading + o2.profile.body.height * 5 - (o1.profile.attrs.heading + o1.profile.body.height * 5))[0];
    if (t) { throwTo(w, t, true); w.setPieceT = 4; return; }
    // the big men are still on their way up
    if (tw.t < 6) return;
  }
  let best: Player | null = null, bestScore = -Infinity;
  for (const o of mates) {
    const d = len(o.x - taker.x, o.y - taker.y);
    if (d < 3 || d > range * 0.8) continue;
    let free = Infinity;
    for (const t of w.team) free = Math.min(free, len(t.x - o.x, t.y - o.y));
    const ahead = taker.y - o.y; // they attack -y
    const blocked = laneBlocked(w, taker.x, taker.y, o.x, o.y);
    const score = Math.min(free, 7) + ahead * 0.06 - d * 0.04 - (blocked ? 4 : 0);
    if (score > bestScore) { bestScore = score; best = o; }
  }
  // wait for someone to get free; after a few seconds throw it anyway
  if (best && (bestScore > 2.6 || tw.t > 3.2)) { throwTo(w, best, false); return; }
  if (tw.t > 5) {
    // nobody free: down the line, into space for the winger to chase
    const sx = Math.sign(tw.x);
    takeThrowDir(w, -sx * 0.15, -0.99, 18, false);
  }
}

/** the teammate nearest the line of the stick, within reach (a long throw looks for the far man) */
function throwTarget(w: World, taker: Player, ax: number, ay: number, range: number, long = false) {
  let best: Player | null = null, bs = -Infinity;
  const cosMax = Math.cos((30 * Math.PI) / 180);
  for (const t of w.team) {
    if (t === taker) continue;
    const dx = t.x - taker.x, dy = t.y - taker.y, d = len(dx, dy);
    if (d < (long ? 10 : 2.5) || d > range) continue;
    const c = (dx * ax + dy * ay) / d;
    if (c < cosMax) continue;
    const sc = c * 6 + (long ? d / 12 : -d / 30);
    if (sc > bs) { bs = sc; best = t; }
  }
  return best;
}

/** your throw: to the man you're aiming at, or into space along the stick */
function takeThrow(w: World, ax: number, ay: number, long: boolean, power: number) {
  const tw = w.throwIn!;
  const taker = tw.taker;
  const range = throwRange(taker);
  const t = throwTarget(w, taker, ax, ay, long ? range : range * 0.85, long);
  if (t) { throwTo(w, t, long); return; }
  takeThrowDir(w, ax, ay, long ? 12 + power * (range - 12) : 11, long);
}

/** release towards a teammate: to his feet (short) or his head (long) */
function throwTo(w: World, t: Player, long: boolean) {
  const taker = w.throwIn!.taker;
  const lead = long ? 0.9 : 0.5;
  const tx = t.x + t.vx * lead, ty = t.y + t.vy * lead;
  const d = len(tx - taker.x, ty - taker.y);
  releaseThrow(w, tx, ty, Math.min(d, throwRange(taker)), long, t);
}

function takeThrowDir(w: World, ax: number, ay: number, dist: number, long: boolean) {
  const taker = w.throwIn!.taker;
  releaseThrow(w, taker.x + ax * dist, taker.y + ay * dist, dist, long, null);
}

/** the ball leaves his hands: an arc that lands at his feet (short) or at head height (long) */
function releaseThrow(w: World, tx: number, ty: number, d: number, long: boolean, target: Player | null) {
  const tw = w.throwIn!;
  const taker = tw.taker;
  const b = w.ball;
  let dx = tx - taker.x, dy = ty - taker.y;
  const l = len(dx, dy) || 1; dx /= l; dy /= l;
  // a little error; worse the further it goes
  const err = (rand(w) * 2 - 1) * (0.025 + d * 0.0012);
  const r = turnDir(dx, dy, err);
  const z0 = 2.15;
  const arrive = long ? 1.7 : 0.35;
  const T = long ? 0.55 + d * 0.042 : 0.42 + d * 0.045;
  const h = (d / T) * (1 + tuning.airDrag * T * 0.5);
  // released above the line
  b.x = Math.sign(tw.x) * (HALF_W - 0.05); b.y = taker.y + r.y * 0.35; b.z = z0;
  b.vx = r.x * h; b.vy = r.y * h; b.vz = (arrive - z0 + (GRAVITY * T * T) / 2) / T;
  b.spin = 0; b.inFlightT = 0; b.struck = true;
  taker.throwHold = false;
  taker.throwAnim = 0.4;
  taker.fx = r.x; taker.fy = r.y;
  w.throwIn = null;
  w.throwNoTouch = tw.team;
  w.throwBan = taker;
  w.throwsTaken[tw.team]++;
  w.lastTouch = tw.team;
  w.lastKick = 'pass';
  w.kickId++;
  w.events.push('throw');
  if (tw.team === 'us') {
    w.kicker = taker; w.kickerCool = 0.6;
    w.passTarget = target;
    w.noTouchT = 0;
    w.aftertouchT = 0;
    // you get the man it's for straight away (or whoever's nearest where it lands), so you can
    // control it, or head it if it's long
    const recv = target ?? w.team.filter((p) => p !== taker).reduce((a, p) => (len(p.x - tx, p.y - ty) < len(a.x - tx, a.y - ty) ? p : a));
    w.player = recv; w.switchCool = 0.6;
    w.loftedToYou = long && !!target;
    w.passAimX = tx; w.passAimY = ty;
    w.keeper.react = w.keeper.ph.reaction; w.keeper.hasRead = false;
  } else {
    w.oppCarrier = null;
    w.oppPassTarget = target;
    w.kicker = null; w.passTarget = null;
    taker.tackleCool = 0.6;
    if (long) w.oppDelivery = false;
  }
}

/** after each step: the first touch by anyone ends the throw's special rules */
function throwTouches(w: World) {
  if (!w.throwNoTouch) return;
  const ban = w.throwBan;
  if (ban && w.opp.includes(ban)) ban.tackleCool = Math.max(ban.tackleCool, 0.1);
  let by: Side | null = null;
  for (const e of w.events) {
    if (e === 'receive' || e === 'touch' || e === 'pass' || e === 'shot' || e === 'volley' || e === 'header' || e === 'won' || e === 'hsave' || e === 'hclaim') { by = 'us'; break; }
    if (e === 'oppBall' || e === 'intercept' || e === 'block' || e === 'clear' || e === 'oppPass' || e === 'oppShot' || e === 'save' || e === 'claim') { by = 'them'; break; }
  }
  if (!by && w.oppCarrier) by = 'them';
  if (!by) return;
  if (by === w.throwNoTouch) w.throwsKept[by]++;
  w.throwNoTouch = null;
  w.throwBan = null;
}

/** a brand-new match: 0–0, first half, your kick-off */
/** the match lengths you can choose (seconds per half): 5, 8 or 12 minutes a match */
export const HALF_LENGTHS = [150, 240, 360];

/** change the length of the match (also mid-match: the clock keeps the same match minute) */
export function setMatchLength(w: World, halfLen: number) {
  if (w.match && w.phase !== 'full') w.clock *= halfLen / w.halfLen;
  w.halfLen = halfLen;
  say(w, `MATCH LENGTH: ${Math.round((2 * halfLen) / 60)} MIN`, 1.6);
}

export function restartMatch(w: World) {
  w.goals = 0; w.against = 0; w.shots = 0; w.oppShots = 0; w.saves = 0; w.homeSaves = 0; w.catches = 0; w.claims = 0;
  w.lineBreaks = { us: 0, them: 0 }; w.lineBreaks2 = { us: 0, them: 0 }; w.lbPending = null; w.thirdMan = null;
  w.passes = 0; w.passesDone = 0; w.tackles = 0; w.tacklesWon = 0; w.fouls = 0; w.penalties = 0; w.interceptions = 0;
  w.blocks = 0; w.beaten = 0; w.wonBack = 0; w.clearances = 0;
  w.possUs = 0; w.possThem = 0; w.oppPassAll = 0; w.oppBlocks = 0; w.ourFouls = 0; w.highTurnovers = 0;
  w.moveCounts = {}; w.moveShots = {}; w.moveGoals = {}; w.lastShotMove = null;
  w.lastOppShooter = null; w.lastOppPasser = null; w.stats = newStats(); w.celebrate = null; w.fouled = null; w.offsideCall = null;
  w.throwsTaken = { us: 0, them: 0 }; w.throwsKept = { us: 0, them: 0 }; w.freeKicks = { us: 0, them: 0 };
  w.offside = null; w.offsides = { us: 0, them: 0 }; w.runBehind = null; w.runCool = 0; w.throughBall = false; w.throughBalls = 0; w.oppThroughBalls = 0;
  // the sent-off come back, the starting XIs are back out, and nobody's on a booking
  for (const p of w.sentOff) (w.sentOffSide.get(p) === 'them' ? w.opp : w.team).push(p);
  if (w.starters.us.length) { w.team = [...w.starters.us]; w.opp = [...w.starters.them]; }
  if (w.homeKeeper && w.starters.gkUs) { w.homeKeeper.profile = w.starters.gkUs; w.homeKeeper.ph = physicsFor(w.starters.gkUs); }
  w.keeper.profile = w.starters.gkThem; w.keeper.ph = physicsFor(w.starters.gkThem);
  if (!w.team.includes(w.player)) w.player = w.team[0];
  w.subs = { us: newSubs(w.match ? w.lineup?.bench ?? SQUAD_BENCH : []), them: newSubs(w.match ? w.oppBench : []) };
  if (w.lineup) w.usFormation = w.lineup.formation;
  // (the places as picked: undo any swaps)
  for (const p of w.team) { const k = Object.entries(w.lineup?.xi ?? {}).find(([, q]) => q === p.profile); if (k) p.slot = Number(k[0]); }
  w.team.sort((a, b2) => a.num - b2.num); w.opp.sort((a, b2) => a.num - b2.num);
  w.sentOff = [];
  for (const p of [...w.team, ...w.opp]) { p.yellow = false; p.fit = 1; }
  w.clock = 0; w.half = 1; w.phase = 'play'; w.breakT = 0; w.messageT = 0; w.addedMin = -1; w.stoppageMin = 0; w.penLive = 0;
  w.shootout = null; w.penHist = []; w.penDive = null; w.penHabit = null; w.fkLine = null;
  for (const p of [...w.team, ...w.opp]) p.energy = p.ph.staminaSec;
  kickoff(w, 'us');
}

/** you're steering your keeper (in his own turned-round frame: his goal is at +y) */
function manualKeeper(w: World, k: Keeper, m: { x: number; y: number; press: boolean }) {
  const b = w.ball;
  if (k.react > 0) k.react -= DT;
  const ml = len(m.x, m.y);
  k.rushing = false;
  if (ml > 0.15) {
    const sp = k.ph.rushSpeed * Math.min(1, ml);
    k.x = clamp(k.x + (m.x / ml) * sp * DT, -20.16, 20.16);
    k.y = clamp(k.y + (m.y / ml) * sp * DT, HALF_L - 16.5, HALF_L - 0.3);
    k.runPhase += sp * DT * 2.1;
    k.rushing = true;
  }
  k.lean = 0;
  if (!m.press) return false;
  // close enough: gather it; otherwise dive the way you're pushing (or towards the ball)
  const db = len(b.x - k.x, b.y - k.y);
  if (k.parryCool <= 0 && db < 1.2 && b.z < 0.8 && !keeperMayHandle(w, k, b.x, b.y)) {
    // you can't pick this one up: he kicks it clear
    keeperClear(w, k);
    return false;
  }
  if (k.parryCool <= 0 && db < k.ph.claimReach * 1.25 && b.z < 2.6 && keeperMayHandle(w, k, b.x, b.y)) {
    k.holding = true;
    k.holdT = 0.9;
    k.rushing = false;
    b.struck = false;
    w.claims++;
    w.events.push('claim');
    return true;
  }
  const side = Math.abs(m.x) > 0.2 ? Math.sign(m.x) : Math.sign(b.x - k.x) || 1;
  k.dive = side;
  k.diveX = k.x + side * 1.5;
  k.diveT = 1.5 / k.ph.diveSpeed + 0.3;
  return false;
}

/** your keeper has it: walk with it in the box, aim with the stick, tap = throw to a teammate, hold = kick it long */
function homeDistribution(w: World) {
  const hk = w.homeKeeper!;
  const gi = w.gkInput;
  hk.holdT -= DT;
  let ax = 0, ay = 1;
  if (gi) {
    const l = len(gi.x, gi.y);
    if (l > 0.2 && w.goalKick) {
      // a goal kick: the ball's on the ground, you only aim
      ax = gi.x / l; ay = gi.y / l;
      hk.fx = ax; hk.fy = ay;
    } else if (l > 0.2) {
      ax = gi.x / l; ay = gi.y / l;
      hk.x = clamp(hk.x + ax * 2.2 * DT, -20, 20);
      hk.y = clamp(hk.y + ay * 2.2 * DT, -HALF_L + 0.5, -HALF_L + 16);
      hk.runPhase += 2.2 * DT * 2.1;
      const t = Math.min(1, 10 * DT);
      hk.fx += (ax - hk.fx) * t; hk.fy += (ay - hk.fy) * t;
      const nl = len(hk.fx, hk.fy) || 1; hk.fx /= nl; hk.fy /= nl;
    } else { ax = hk.fx; ay = hk.fy; }
    const pressed = gi.button && !gi.prev;
    const released = !gi.button && gi.prev;
    if (pressed) { w.gkCharging = true; w.gkCharge = 0; }
    if (w.gkCharging) {
      w.gkCharge += DT;
      if (released || w.gkCharge >= tuning.maxHold) { keeperRelease(w, ax, ay, w.gkCharge); return; }
    }
  }
  if (hk.holdT <= 0) keeperRelease(w, 0, 0, 0); // nothing chosen: he picks the free man (or goes long)
}

function keeperRelease(w: World, dx: number, dy: number, charge: number) {
  const dirAimed = (x: number, y: number) => len(x, y) > 0.2;
  const hk = w.homeKeeper!;
  const b = w.ball;
  const gk = !!w.goalKick;
  w.goalKick = null;
  hk.holding = false;
  hk.parryCool = 0.6;
  w.keeperReleased = 'us';
  w.gkCharging = false;
  w.gkControl = false;
  b.spin = 0; b.inFlightT = 0;
  // score each teammate: where you aim (if you do), how free he is, whether the lane is clear
  const pick = (cone: boolean) => {
    let best: Player | null = null, bs = -Infinity;
    for (const t of w.team) {
      const vx = t.x - hk.x, vy = t.y - hk.y, d = len(vx, vy) || 1;
      const c = (vx * dx + vy * dy) / d;
      if (cone && c < 0.5) continue;
      let open = 99;
      for (const o of w.opp) open = Math.min(open, len(o.x - t.x, o.y - t.y));
      const blocked = laneBlocked(w, hk.x, hk.y, t.x, t.y, w.opp);
      const sc = (cone ? c * 6 : 0) + Math.min(open, 8) * 0.8 - d * 0.06 - (blocked ? 8 : 0);
      if (sc > bs) { bs = sc; best = t; }
    }
    return { best, bs };
  };
  const aimed = charge >= 0;
  let { best, bs } = pick(aimed && charge < 1e6 && charge >= 0 && dirAimed(dx, dy));
  if (!best) ({ best, bs } = pick(false));
  if (charge < tuning.tapTime && best && (charge > 0 || bs > 2)) {
    // short: roll / throw it to his feet
    const tx = best.x + best.vx * 0.4, ty = best.y + best.vy * 0.4;
    const d = len(tx - hk.x, ty - hk.y) || 1;
    const ux = (tx - hk.x) / d, uy = (ty - hk.y) / d;
    const sp = Math.min(21, Math.sqrt(64 + 2 * tuning.groundFriction * d));
    b.x = hk.x + ux * 0.8; b.y = hk.y + uy * 0.8; b.z = gk ? 0.12 : 0.3;
    b.vx = ux * sp; b.vy = uy * sp; b.vz = 0.5;
    w.passTarget = best; w.passAimX = tx; w.passAimY = ty;
    w.passes++;
    w.gkShort++;
  } else {
    // long: a kick out of his hands (or a long goal kick) dropped onto one of your men. The stick
    // picks the direction, the hold how far; he picks the man nearest that (like Rovers' keeper
    // does), leads him a little, and keeps it inside the pitch. Nobody that way: the spot itself.
    const power = charge >= tuning.tapTime ? clamp((charge - tuning.tapTime) / (tuning.maxHold - tuning.tapTime), 0, 1) : 0.6;
    const want = 28 + 37 * power; // 28 m (a quick press) to 65 m (a full hold)
    const aimedDir = charge >= tuning.tapTime && dirAimed(dx, dy);
    let tgt: Player | null = null, ts = -Infinity;
    for (const t of w.team) {
      const vx = t.x - hk.x, vy = t.y - hk.y, d = len(vx, vy) || 1;
      if (d < 18) continue; // a short one would have been rolled
      const c = aimedDir ? (vx * dx + vy * dy) / d : 1;
      if (aimedDir && c < 0.55) continue;
      let open = 99;
      for (const o of w.opp) open = Math.min(open, len(o.x - t.x, o.y - t.y));
      const sc = c * 8 + Math.min(open, 8) * 0.5 - Math.abs(d - want) * (aimedDir ? 0.12 : 0.04) + (!aimedDir && t.slot === 9 ? 2 : 0);
      if (sc > ts) { ts = sc; tgt = t; }
    }
    let lx: number, ly: number;
    if (tgt) {
      const T0 = 0.8 + len(tgt.x - hk.x, tgt.y - hk.y) * 0.035;
      lx = tgt.x + tgt.vx * T0 * 0.5; ly = tgt.y + tgt.vy * T0 * 0.5;
    } else {
      let ux = dx, uy = dy;
      if (!dirAimed(ux, uy)) { ux = 0; uy = 1; }
      const ul = len(ux, uy) || 1;
      lx = hk.x + (ux / ul) * want; ly = hk.y + (uy / ul) * want;
    }
    // inside the pitch, with room for the bounce
    lx = clamp(lx, -HALF_W + 5, HALF_W - 5); ly = clamp(ly, -HALF_L + 20, HALF_L - 14);
    // a keeper's kick isn't a pass: a few metres either way
    lx += (rand(w) - 0.5) * 5; ly += (rand(w) - 0.5) * 5;
    const d = len(lx - hk.x, ly - hk.y) || 1;
    const ux = (lx - hk.x) / d, uy = (ly - hk.y) / d;
    const T = 0.8 + d * 0.035;
    const h = (d / T) * (1 + tuning.airDrag * T * 0.5);
    b.x = hk.x + ux * 0.6; b.y = hk.y + uy * 0.6; b.z = gk ? 0.12 : 0.8;
    b.vx = ux * h; b.vy = uy * h; b.vz = (GRAVITY * T) / 2;
    w.passTarget = tgt; w.passAimX = lx; w.passAimY = ly;
    w.gkLong++;
  }
  w.gkWatchT = 4; w.gkWatchSide = 'us';
  b.struck = true;
  w.lastKick = 'pass';
  w.kicker = null;
  w.loftedToYou = false;
  w.kickId++; w.lastTouch = 'us';
  w.switchCool = 0.2;
  w.events.push('pass');
}

/**
 * Your outfield shape in a match. When they have it: the nearest free man shadows their
 * carrier (unless you're already on him), the others mark their most dangerous men goal-side,
 * anyone left covers in front of goal. When you have it: one man always stays back as the
 * holding man, watching their striker.
 */
function teamRole(w: World, t: Player): { x: number; y: number } | null {
  if (w.rolesT !== w.t) assignRoles(w);
  return w.roles.get(t) ?? null;
}

function assignRoles(w: World) {
  w.rolesT = w.t;
  w.roles.clear();
  w.roleWhy.clear();
  const set = (m: Player, spot: { x: number; y: number }, why: string) => { w.roles.set(m, spot); w.roleWhy.set(m, why); };
  const b = w.ball;
  // while you're steering the keeper, your outfield man plays by himself too
  const free = w.team.filter((t) => t !== w.player || w.gkActive);
  const gy = -HALF_L;
  const goalSideOf = (x: number, y: number, d: number) => {
    const vx = 0 - x, vy = gy - y, l = len(vx, vy) || 1;
    return { x: x + (vx / l) * d, y: y + (vy / l) * d };
  };
  const take = (list: Player[], x: number, y: number, ok: (m: Player) => boolean = () => true) => {
    let bi = -1, bd = Infinity;
    list.forEach((m, i) => { if (!ok(m)) return; const d = len(m.x - x, m.y - y); if (d < bd) { bd = d; bi = i; } });
    return bi >= 0 ? list.splice(bi, 1)[0] : null;
  };
  const role = (m: Player) => ourXI(w)[m.slot]?.role ?? 'CM';
  w.ourPresser = null;
  if (defending(w)) {
    const c = w.oppCarrier;
    const pressing = w.ourPressT > 0;
    if (c && (w.gkActive || len(w.player.x - c.x, w.player.y - c.y) > 5)) {
      // the man whose zone he's in steps out (any time); on a trigger, the nearest non-centre-back goes in hard
      const zoneMan = take(free, c.x, c.y, (m) => {
        const f = formationSpot(w, m, 'us', 'defend', pressing);
        return !!f && len(f.x - c.x, f.y - c.y) < (role(m) === 'CB' ? (c.y < gy + 20 ? 10 : 6) : 9);
      }) ?? (pressing ? take(free, c.x, c.y, (m) => role(m) !== 'CB') : null);
      if (zoneMan) {
        const hard = pressing || c.y < gy + 35;
        const ourGoal = { x: 0, y: gy };
        // the second man covers him: behind at an angle on the inside (on a trigger, any non-centre-back)
        const cs = coverSpot(zoneMan, ourGoal);
        const m2 = take(free, cs.x, cs.y, (m) => role(m) !== 'ST' && m.y < c.y + 3 && len(m.x - cs.x, m.y - cs.y) < 16 && (role(m) !== 'CB' || c.y < gy + 25));
        if (m2) set(m2, cs, 'cover');
        const coverNear = !!m2 && len(m2.x - c.x, m2.y - c.y) < 10;
        // contain at jockey distance, showing him away from danger; go in only when there's a moment
        const go = hard && engageNow(w, zoneMan, c, ourGoal, pressing, coverNear);
        set(zoneMan, go ? { x: c.x, y: c.y - 0.8 } : containSpot(zoneMan, c, ourGoal, b), go ? 'press' : hard ? 'jockey' : 'step-out');
        if (hard) w.ourPresser = zoneMan;
        for (const m of w.team) if (m !== zoneMan) m.containT = 0;
      }
    }
    // their man running at your goal with nobody between him and it (you're chasing, or the man who
    // stepped out has been gone past): the nearest man who can get there drops in goal-side, on the
    // line from him to the goal, so he has someone to beat and not an open run at the keeper
    if (c && c.y < gy + 45) {
      const blocked = w.team.some((t) => (w.roles.has(t) || t === w.player) && t.y < c.y - 0.5 &&
        len(t.x - c.x, t.y - c.y) < 9 && Math.abs(t.x - (c.x + (0 - c.x) * ((c.y - t.y) / (c.y - gy)))) < 2.5);
      if (!blocked) {
        const sp = goalSideOf(c.x, c.y, clamp((c.y - gy) * 0.18, 2.5, 6));
        // (someone who'll get there in time: not a man behind the play)
        const m = take(free, sp.x, sp.y, (mm) => mm.y < c.y + 4 && len(mm.x - sp.x, mm.y - sp.y) / topSpeed(mm) < len(c.x - sp.x, c.y - sp.y) / Math.max(4, len(c.vx, c.vy)) + 1.2);
        if (m) set(m, sp, 'goal-side');
      }
    }
    // anyone of theirs running in behind, or already in your box: picked up goal side by the nearest free man
    // (centre-backs and full-backs first), so a cross or a cutback has someone to beat
    const runner = w.oppMove?.runner && w.oppMove.kind !== 'isolation' ? w.oppMove.runner : null;
    const marked = new Set<Player>();
    const danger = w.opp.filter((o) => o !== c && (o === runner || (o.y < gy + 19 && Math.abs(o.x) < 22)))
      .sort((o1, o2) => len(o1.x, o1.y - gy) - len(o2.x, o2.y - gy));
    for (const o of danger) {
      if (!free.length) break;
      const sp = goalSideOf(o.x, o.y, markDistance(w, o, { x: 0, y: gy }, w.oppPassTarget === o && b.struck));
      // (a man running through the middle is a centre-back's; a full-back dragged into the middle
      //  after him leaves his flank, and the line, in pieces. Out wide it's the full-back's.)
      const central = Math.abs(o.x) < 11;
      const near = (rs: string[], r: number) => (mm: Player) => rs.includes(role(mm)) && len(mm.x - sp.x, mm.y - sp.y) < r;
      const m = (central ? take(free, sp.x, sp.y, near(['CB'], 18)) ?? take(free, sp.x, sp.y, near(['DM'], 14))
        : take(free, sp.x, sp.y, near(['FB'], 18))) ??
        take(free, sp.x, sp.y, (mm) => role(mm) === 'CB' || role(mm) === 'FB' || role(mm) === 'DM') ?? take(free, sp.x, sp.y);
      if (m) { set(m, { x: sp.x + o.vx * 0.3, y: Math.min(sp.y, o.y - 0.6) + o.vy * 0.3 }, 'mark-' + attackerType(o)); marked.add(o); }
    }
    // their striker: the nearest centre-back picks him up goal side when he's in his zone
    const lund = w.opp.find((o) => o.profile.style === 'Target Man');
    // (only while he's up against the line: if he drops off into midfield he's the midfield's man, and
    //  a centre-back who follows him leaves a hole in the line; with a pass on its way to him, the
    //  centre-back steps in further to stop him turning)
    const L = lineInfo(w, 'us').L;
    const toHim = w.oppPassTarget === lund && b.struck;
    if (lund && lund !== c && !marked.has(lund) && lund.y < L + (toHim ? 14 : 6)) {
      const sp = goalSideOf(lund.x, lund.y, markDistance(w, lund, { x: 0, y: gy }, toHim));
      const m = take(free, sp.x, sp.y, (mm) => role(mm) === 'CB' && len(mm.x - sp.x, mm.y - sp.y) < 22);
      if (m) set(m, { x: sp.x + lund.vx * 0.3, y: Math.min(sp.y, lund.y - 1) + lund.vy * 0.3 }, 'mark-striker'); // (reading where he's going)
    } else if (lund && lund !== c && !marked.has(lund) && lund.y < L + 20) {
      // he's dropped off into the space in front of the line: the holding midfielder picks him up
      const sp = goalSideOf(lund.x, lund.y, markDistance(w, lund, { x: 0, y: gy }, toHim));
      const m = take(free, sp.x, sp.y, (mm) => (role(mm) === 'DM' || role(mm) === 'CM') && len(mm.x - sp.x, mm.y - sp.y) < 18);
      if (m) set(m, { x: sp.x + lund.vx * 0.3, y: Math.min(sp.y, lund.y - 1) + lund.vy * 0.3 }, 'mark-striker');
    }
    // (the back line holds its line: it isn't pushed about to make room for the others)
    const inLine = new Set(backLineOf(w, 'us'));
    for (const m of free) set(m, formationSpot(w, m, 'us', 'defend', pressing) ?? homeSpot(m, b), inLine.has(m) ? 'shape-line' : 'shape-def');
    spreadRoles(w, 6);
    return;
  }
  // you have it (or it's loose)
  const hk = w.homeKeeper;
  // the man on the ball (or the one your pass is going to) gets options around him
  const onBall = ourCarrier(w);
  const hub = onBall ?? (w.passTarget && b.struck ? w.passTarget : null);
  if (w.match) runInBehind(w, onBall, free);
  // jobs that come before the support around the ball: men in the box for a cross, the full-back's overlap
  const jobs = w.match && !(hk && hk.holding) ? attackJobs(w, onBall, free, take, set, role) : null;
  if (hub && w.match && !(hk && hk.holding)) {
    // around where the ball will be: a step ahead of the dribbler, or where your pass will arrive
    const at = onBall ? { x: b.x + hub.vx * 0.8, y: b.y + hub.vy * 0.8 } : { x: w.passAimX, y: w.passAimY };
    const sup = supportSpots(w, 'us', at, hub);
    for (const [m, sp2] of sup) {
      if (m === w.player || !free.includes(m)) continue;
      set(m, { x: sp2.x, y: sp2.y }, sp2.why);
      free.splice(free.indexOf(m), 1);
    }
  }
  // then whoever's left: width on both sides, and someone pinning their last line
  if (jobs) jobs.late();
  for (const m of free) {
    const f = hk && hk.holding ? buildUpSpot(w, m, 'us') : formationSpot(w, m, 'us', 'attack', false);
    if (!f) { set(m, homeSpot(m, b), 'home'); continue; }
    const r = gapRadius(w, m, 'us');
    set(m, r > 0 ? gapNear(w, m, f.x, f.y, w.opp, r) : f, hk && hk.holding ? 'build-up' : 'shape-att');
  }
  spreadRoles(w, 8);
}


/**
 * Your teammates split up the jobs when you have the ball (the way a real attack is spaced):
 *  - the box: ball wide in the final third → near post (the striker), far post (the far winger),
 *    the penalty spot (a midfielder, for the cut-back) and the edge of the box (arriving late);
 *  - the overlap: a wide man on the ball → his full-back goes round the outside of him;
 *  - width: in their half somebody holds each touchline (the far one especially, for the switch);
 *  - depth: somebody stands on their last line, ready to go in behind (and pins it back).
 * The box and the overlap are claimed before the short options round the ball; width and depth
 * go to whoever's left (`late`). Runners still hold the line until the pass is played.
 */
function attackJobs(
  w: World, onBall: Player | null, free: Player[],
  take: (list: Player[], x: number, y: number, ok?: (m: Player) => boolean) => Player | null,
  set: (m: Player, spot: { x: number; y: number }, why: string) => void,
  role: (m: Player) => string,
) {
  const b = w.ball;
  // (between touches of a dribble the ball is off his foot: still ours)
  const ours = !!onBall || (w.lastTouch === 'us' && !w.oppCarrier && !held(w));
  const bx = onBall ? onBall.x : b.x, by = onBall ? onBall.y : b.y;
  const sx = Math.sign(bx) || 1;
  const claimed = (pred: (x: number, y: number) => boolean) => {
    for (const [m, sp] of w.roles) if (m !== w.player && pred(sp.x, sp.y)) return true;
    return false;
  };
  if (ours) {
    // 1) the box, when it's wide in the final third (or a cross is on its way in)
    // (from 38 m out they're already on their way: they hold their line until the ball goes in)
    const wideFT = Math.abs(bx) > 12 && by > HALF_L - 38;
    if (wideFT) {
      const deep = by > HALF_L - 15; // at the byline: time for the cut-back
      const slots: { x: number; y: number; why: string; ok: (m: Player) => boolean }[] = [
        { x: sx * 4, y: HALF_L - 6, why: 'box-near', ok: (m) => role(m) === 'ST' },
        { x: -sx * 5, y: HALF_L - 8, why: 'box-far', ok: (m) => role(m) === 'W' && m.x * sx < 0 },
        // (the spot on the far side of it: out of the line of a winger coming inside to shoot)
        { x: -sx * 6, y: HALF_L - 12, why: 'box-spot', ok: (m) => role(m) === 'CM' },
        { x: -sx * 4, y: deep ? HALF_L - 15 : HALF_L - 19, why: 'box-late', ok: (m) => role(m) === 'CM' },
      ];
      // (the late man only goes when it's at the byline: until then he's an option round the ball)
      if (!deep) slots.pop();
      for (const sl of slots) {
        // (never the centre-backs, the full-backs or the holding man: they're the rest defence)
        const m = take(free, sl.x, sl.y, sl.ok) ?? take(free, sl.x, sl.y, (mm) => !['CB', 'FB', 'DM'].includes(role(mm)) && len(mm.x - sl.x, mm.y - sl.y) < 30);
        if (m) set(m, { x: sl.x, y: sl.y }, sl.why);
      }
    }
    // 2) the overlap: a wide man on the ball in midfield or their half
    if (onBall && Math.abs(bx) > 14 && by > -12 && by < HALF_L - 22 && role(onBall) !== 'FB') {
      const fb = take(free, sx * (HALF_W - 3), by - 4, (m) => role(m) === 'FB' && m.x * sx > 0 && m.y < by + 2 && len(m.x - bx, m.y - by) < 26);
      if (fb) set(fb, { x: sx * (HALF_W - 3), y: Math.min(by + 10, HALF_L - 10) }, 'overlap');
    }
  }
  return {
    late() {
      if (!ours || by < -8) return;
      // 3) width: hold each touchline (not the ball's side if he's out there himself), and high:
      //    on the shoulder of their full-back, just short of their back line (onside), pinning him
      //    back, not 6 m in front of the ball where he'd get it with everyone in front of him
      const wline = offsideLine(w, 'us');
      for (const side of [-sx, sx]) {
        if (side === sx && Math.abs(bx) > HALF_W - 12) continue;
        if (claimed((x, y) => x * side > HALF_W - 9 && y > by - 15)) continue;
        const y = clamp(Math.max(by + 12, wline - 7), -5, Math.min(HALF_L - 12, wline - 1.5));
        // (a winger: the full-backs stay home, apart from the one overlap, so three are always back)
        const m = take(free, side * (HALF_W - 2.5), y, (mm) => role(mm) === 'W' && mm.x * side > -5);
        if (m) set(m, { x: side * (HALF_W - 2.5), y }, 'hold-width');
      }
      // 4) depth: someone on their last line, if there's room behind it and nobody's there
      const line = offsideLine(w, 'us');
      if (!w.runBehind && line - by > 6 && line < HALF_L - 8 && !claimed((_x, y) => y > line - 4)) {
        const x = clamp(bx * 0.4 - sx * 4, -12, 12);
        const m = take(free, x, line, (mm) => role(mm) === 'ST') ?? take(free, x, line, (mm) => (role(mm) === 'W' || role(mm) === 'CM') && len(mm.x - x, mm.y - line) < 18);
        if (m) set(m, { x, y: line }, 'pin-line');
      }
      // 5) two up front: they split. One stays on their last line (or is already running in
      //    behind), the other comes short into the space in front of their centre-backs to link the
      //    play: the pair a few metres apart across and well apart up and down, never flat
      const sts = w.team.filter((m) => role(m) === 'ST' && !w.sentOff.includes(m));
      if (sts.length === 2 && by > -15 && line - by > 10) {
        // (the one on the line or running in behind; otherwise the higher of the two)
        const high = sts.find((m) => w.roleWhy.get(m) === 'pin-line' || w.runBehind?.p === m) ?? (sts[0].y >= sts[1].y ? sts[0] : sts[1]);
        const other = sts.find((m) => m !== high && free.includes(m));
        if (high && other && other !== onBall) {
          const dx = high.x >= bx ? -1 : 1;
          const x = clamp(high.x + dx * 7, -14, 14);
          const y = clamp(line - 9, by + 3, line - 6);
          free.splice(free.indexOf(other), 1);
          set(other, { x, y }, 'drop-short');
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Positional zones: where each position lives, and where it rarely goes (from real heat maps).
// Real touch shares by third (def / mid / att) and in the opposition box, FBref season totals:
//   CB  Van Dijk 2023-24           43 / 53 /  4   box 0   (12% in his own box)
//   FB  Alexander-Arnold, Robertson 35 / 38 / 27   box 3   (Opta: 26.8% of full-backs' touches in the att third)
//   DM  Rodri 2023-24              16 / 59 / 26   box 2
//   CM  Rice 2023-24               22 / 54 / 24   box 2
//   AM  Bruno Fernandes 2024-25    16 / 47 / 38   box 4
//   W   Saka 2023-24               10 / 27 / 63   box 13
//   ST  Haaland 2023-24             5 / 32 / 64   box 30
// So: centre-backs hardly ever reach the attacking third and stay inside the touchline lanes; the
// full-backs own their flank and get forward but rarely into the box; the holding man screens and
// never joins the box; the strikers stay up (they don't drop deep to fetch it, and don't track back
// into their own third); the wingers hold their own flank and don't defend in their own box.
// Each zone is a band along the pitch (in the team's own attacking direction, +y = towards their
// goal) for when the team has the ball and when it hasn't, how far from the middle he goes, and for
// the wide men the lane on their own side. Only positional spots are kept inside it (shape, support,
// width, depth, build-up); pressing, marking, covering, chasing a loose ball, meeting a pass, runs
// into the box and set pieces are what they are. A man on the ball at the far end of his zone moves
// it on rather than carrying it further.
// ---------------------------------------------------------------------------------------------
export interface Zone { att: [number, number]; def: [number, number]; xMax: number; lane: number; /** with the ball: at most this far behind it (the team stays compact); negative: at least this far ahead of it (the striker) */ behind: number }
const ZONES: Record<Role, Zone> = {
  // (in the build-up the holding man drops between the centre-backs to show for it: his floor is low)
  CB: { att: [-HALF_L + 5, 12], def: [-HALF_L + 2, 2], xMax: 22, lane: 0, behind: 16 },
  FB: { att: [-HALF_L + 6, 24], def: [-HALF_L + 3, 8], xMax: HALF_W - 1, lane: 7, behind: 24 },
  DM: { att: [-HALF_L + 12, 26], def: [-HALF_L + 8, 4], xMax: 18, lane: 0, behind: 13 },
  CM: { att: [-30, HALF_L - 11], def: [-HALF_L + 9, 12], xMax: 26, lane: 0, behind: 20 },
  AM: { att: [-10, HALF_L - 6], def: [-32, 16], xMax: 26, lane: 0, behind: 8 },
  W: { att: [0, HALF_L - 3], def: [-HALF_L + 15, 16], xMax: HALF_W - 1, lane: 5, behind: 4 },
  // (out of possession the striker stays up near halfway: the outlet for the counter, not a sixth defender)
  ST: { att: [8, HALF_L - 3], def: [-6, HALF_L - 10], xMax: 22, lane: 0, behind: -3 },
};
/** his zone, in his team's attacking frame, and which flank he's on (+1 / -1, 0 central) */
export function zoneOf(w: World, side: Side, p: Player): (Zone & { flank: number; role: Role }) | null {
  const xi = side === 'us' ? ourXI(w) : themXI(w);
  const slot = xi[p.slot];
  if (!slot) return null;
  const z = { ...ZONES[slot.role], flank: Math.sign(slot.a[0]), role: slot.role };
  // behind a back three the full-backs are wing-backs: they live higher, up to the edge of the box
  if (slot.role === 'FB' && Object.values(xi).filter((q) => q.role === 'CB').length >= 3) z.att = [z.att[0], HALF_L - 16];
  return z;
}
/** is his side the one with the ball? */
function inPossession(w: World, side: Side) { return side === 'us' ? !defending(w) : defending(w); }
// spots that are his positional job (kept inside his zone); anything else (pressing, marking,
// covering, chasing, meeting a pass, a run into the box, a set piece, the build-up from the keeper,
// one of their planned attacking moves) isn't
// (the build-up from his own keeper has its own spots, and a planned attacking move - an overlap
//  to cross, a striker dropping to set it - its own runs: neither is held to the zone)
const ZONED = /^(shape|support|hold-width|pin-line|give-go|overlap|home|role)/;
/** keep a positional spot inside his zone */
function zoneSpot(w: World, side: Side, p: Player, x: number, y: number, why: string) {
  if (!w.match || w.setPiece || w.throwIn || w.restart || !(ZONED.test(why) || (why === 'build-up' && /^(ST|W|AM)$/.test(zoneOf(w, side, p)?.role ?? '')))) return { x, y };
  const z = zoneOf(w, side, p);
  if (!z) return { x, y };
  // the first seconds after his keeper plays it out are still the build-up for the men who build it
  // (the back line and the midfield); the forwards stay up on their line, they don't come and fetch it
  if (w.gkWatchT > 0 && w.gkWatchSide === side && z.role !== 'ST' && z.role !== 'W' && z.role !== 'AM') return { x, y };
  const s = side === 'us' ? 1 : -1;
  let tx = x * s, ty = y * s;
  const att = inPossession(w, side);
  const [lo, hi] = att ? z.att : z.def;
  // with the ball the team stays compact: nobody further behind it than his role allows (but
  // never pushed past the top of his zone), and the forwards stay ahead of it
  const by = w.ball.y * s;
  ty = clamp(Math.max(ty, att && !w.keeper.holding && !w.homeKeeper?.holding ? Math.min(by - z.behind, hi) : -Infinity), lo, hi);
  tx = clamp(tx, -z.xMax, z.xMax);
  // the wide men keep to their own flank going forward
  if (att && z.lane && z.flank) tx = z.flank * Math.max(tx * z.flank, z.lane);
  return { x: tx * s, y: ty * s };
}
/** on the ball at (or past) the far end of his zone: time to move it on, not carry it further */
export function pastZone(w: World, side: Side, p: Player) {
  if (!w.match) return false;
  const z = zoneOf(w, side, p);
  if (!z) return false;
  const y = side === 'us' ? p.y : -p.y;
  return y > z.att[1] - 1;
}

/**
 * A run in behind. With the man on the ball facing forward in midfield and time on it, the striker
 * (or a winger) starts from onside and bends a run beyond their last line, into the channel. If the
 * pass doesn't come before he crosses the line he checks his run (or he'd be offside) and tries
 * again a few seconds later.
 */
function runInBehind(w: World, onBall: Player | null, free: Player[]) {
  const b = w.ball;
  if (w.runCool > 0) w.runCool -= DT;
  const line = offsideLine(w, 'us');
  const r = w.runBehind;
  if (r) {
    const rp = r.p;
    const passToHim = b.struck && w.passTarget === rp;
    const over = !b.struck && rp.y > line + 0.8; // gone too early: he'd be offside
    if (!passToHim && (over || !onBall || w.t - r.t > 3.5 || !free.includes(rp))) {
      w.runBehind = null; w.runCool = over ? 2.5 : 1.5;
    } else if (free.includes(rp)) {
      w.roles.set(rp, { x: r.x, y: Math.min(HALF_L - 6, line + 10) }); w.roleWhy.set(rp, 'run-behind');
      free.splice(free.indexOf(rp), 1);
    }
    return;
  }
  if (!onBall || w.runCool > 0 || b.struck) return;
  if (onBall.y < -15 || onBall.y > HALF_L - 22 || onBall.fy < 0.3) return;
  let pressure = Infinity;
  for (const o of w.opp) pressure = Math.min(pressure, len(o.x - onBall.x, o.y - onBall.y));
  if (pressure < 3) return;
  // a forward close to their line, onside, ahead of the ball
  let best: Player | null = null, bd = Infinity;
  for (const m of free) {
    const role = ourXI(w)[m.slot]?.role ?? 'CM';
    if (role !== 'ST' && role !== 'W') continue;
    if (m.y > line - 0.3 || m.y < line - 8 || m.y < onBall.y + 4) continue;
    // (the striker's the one who goes: a winger only if he can't)
    const d = line - m.y + Math.abs(m.x - onBall.x) * 0.1 + (role === 'ST' ? 0 : 6);
    if (d < bd) { bd = d; best = m; }
  }
  if (!best) return;
  // into the channel between their centre-back and full-back on his side
  const x = clamp(best.x * 0.6 + Math.sign(best.x || 1) * 6, -HALF_W + 6, HALF_W - 6);
  w.runBehind = { p: best, t: w.t, x };
  w.roles.set(best, { x, y: Math.min(HALF_L - 6, line + 10) }); w.roleWhy.set(best, 'run-behind');
  free.splice(free.indexOf(best), 1);
}

/**
 * Area control. Spots that are too close get pushed apart, so two teammates never aim for the same
 * few metres. Fixed points don't move but the others keep away from them: a man pressing, covering or
 * marking, a run that's part of a move, the man on the ball, the man a pass is going to.
 */
function spreadSpots(spots: Map<Player, { x: number; y: number }>, fixed: { x: number; y: number }[], minD: number) {
  const ps = [...spots.keys()];
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < ps.length; i++) {
      const a = spots.get(ps[i])!;
      for (let j = i + 1; j < ps.length; j++) {
        const c = spots.get(ps[j])!;
        let dx = c.x - a.x, dy = c.y - a.y, d = len(dx, dy);
        if (d >= minD) continue;
        if (d < 1e-3) { dx = ps[i].num < ps[j].num ? 1 : -1; dy = 0; d = 1; }
        const push = (minD - d) / 2;
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        c.x += (dx / d) * push; c.y += (dy / d) * push;
      }
      for (const f of fixed) {
        let dx = a.x - f.x, dy = a.y - f.y, d = len(dx, dy);
        const need = minD * 0.8;
        if (d >= need) continue;
        if (d < 1e-3) { dx = 1; dy = 0; d = 1; }
        a.x += (dx / d) * (need - d); a.y += (dy / d) * (need - d);
      }
    }
  }
  for (const a of spots.values()) { a.x = clamp(a.x, -HALF_W + 1.5, HALF_W - 1.5); a.y = clamp(a.y, -HALF_L + 2, HALF_L - 2); }
}

/** your team's spots: shape and build-up spots make room; press / cover / marking spots and you stay put */
function spreadRoles(w: World, minD: number) {
  const movable = new Map<Player, { x: number; y: number }>();
  const fixed: { x: number; y: number }[] = [];
  for (const [p, spot] of w.roles) {
    const why = w.roleWhy.get(p) ?? '';
    if (why === 'shape-def' || why === 'shape-att' || why === 'build-up') movable.set(p, { ...spot });
    else fixed.push(spot);
  }
  if (!w.gkActive) fixed.push({ x: w.player.x, y: w.player.y });
  if (w.oppCarrier) fixed.push({ x: w.oppCarrier.x, y: w.oppCarrier.y });
  spreadSpots(movable, fixed, minD);
  for (const [p, s] of movable) w.roles.set(p, s);
}

/** their keeper has it in a match: throw it to a free man, or kick it long to their striker */
function theirKeeperDistribute(w: World): Player | null {
  const k = w.keeper;
  const b = w.ball;
  const gk = !!w.goalKick;
  w.goalKick = null;
  k.holding = false;
  k.parryCool = 0.5;
  w.keeperReleased = 'them';
  let best: Player | null = null, bs = -Infinity;
  const goLong = rand(w) < sys(w).longGK;
  for (const o of goLong ? [] : w.opp) {
    let open = 99;
    for (const t of w.team) open = Math.min(open, len(t.x - o.x, t.y - o.y));
    const d = len(o.x - k.x, o.y - k.y);
    if (open < 6 || d > 35 || laneBlocked(w, k.x, k.y, o.x, o.y)) continue;
    const cb = o.profile.style === 'Stopper' || o.profile.style === 'Cover Defender';
    const sc = open - d * 0.05 + (cb ? 2 : 0);
    if (sc > bs) { bs = sc; best = o; }
  }
  b.spin = 0; b.inFlightT = 0; b.struck = true;
  w.lastKick = 'pass'; w.lastTouch = 'them'; w.kicker = null; w.passTarget = null;
  if (best) {
    const d = len(best.x - k.x, best.y - k.y) || 1;
    const ux = (best.x - k.x) / d, uy = (best.y - k.y) / d;
    const sp = Math.min(21, Math.sqrt(64 + 2 * tuning.groundFriction * d));
    b.x = k.x + ux * 0.8; b.y = k.y + uy * 0.8; b.z = gk ? 0.12 : 0.3;
    b.vx = ux * sp; b.vy = uy * sp; b.vz = 0.5;
    w.oppPassTarget = best;
    w.gkShort++; if (gk) w.oppGkShort++; w.oppPassAll++; w.lastOppPasser = null; w.gkWatchT = 4; w.gkWatchSide = 'them';
    return best;
  }
  // nobody free: a big kick towards their striker
  const lund = w.opp.find((o) => o.profile.style === 'Target Man') ?? w.opp[0];
  const tx = lund.x + (rand(w) - 0.5) * 8, ty = Math.max(lund.y, -10);
  const d = len(tx - k.x, ty - k.y) || 1;
  const ux = (tx - k.x) / d, uy = (ty - k.y) / d;
  const T = 0.8 + d * 0.035;
  const h = (d / T) * (1 + tuning.airDrag * T * 0.5);
  b.x = k.x + ux * 0.6; b.y = k.y + uy * 0.6; b.z = gk ? 0.12 : 0.8;
  b.vx = ux * h; b.vy = uy * h; b.vz = (GRAVITY * T) / 2;
  w.oppPassTarget = lund;
  w.gkLong++; if (gk) w.oppGkLong++; w.oppPassAll++; w.lastOppPasser = null; w.oppLong++; w.gkWatchT = 4; w.gkWatchSide = 'them';
  return lund;
}

/** a dead ball in a crowd that nobody can reach (bodies pushing each other off it): nearest man takes it */
function unstick(w: World) {
  const b = w.ball;
  if (len(b.vx, b.vy) > 0.3 || b.z > 0.3 || held(w) || w.oppCarrier || w.resetT > 0 || w.oppGrace > 0) { w.stallT = 0; return; }
  w.stallT += DT;
  if (w.stallT < 1.5) return;
  w.stallT = 0;
  let best: Player | null = null, bd = Infinity, theirs = false;
  for (const t of w.team) { const d = len(t.x - b.x, t.y - b.y); if (d < bd) { bd = d; best = t; theirs = false; } }
  for (const o of w.opp) { const d = len(o.x - b.x, o.y - b.y); if (d < bd) { bd = d; best = o; theirs = true; } }
  if (!best || bd > 3) return;
  if (theirs) { gainBall(w, best); return; }
  w.player = best; w.switchCool = 0.4;
  b.x = best.x + best.fx * 0.45; b.y = best.y + best.fy * 0.45; b.struck = false;
}

/**
 * Rovers out of possession: a 4-4-2 mid-block (their No. 10 steps up beside the striker). The block
 * shifts with the ball and steps up when they press; the Stopper picks up your striker in his zone;
 * their striker stands in your passing lane back to your deepest man (cover shadow).
 */
function blockSpot(w: World, d: Player) {
  const f = formationSpot(w, d, 'them', 'defend', w.oppPressT > 0);
  if (!f) return defendSpot(w, d);
  // man-oriented press: once it's on, each man is tight on his own opponent
  const man = manMarkFor(w, d);
  if (man) { const g = goalSide(man.x, man.y, 1.3); return { x: g.x, y: Math.min(g.y, HALF_L - 2) }; }
  if (d.profile.style === 'Stopper') {
    const s = w.team.find((t) => t.slot === 9);
    // (only while your striker is up against their line: not when he drops into midfield, and not
    //  when he's left standing offside behind it)
    const Lt = lineInfo(w, 'them').L, depth = s ? -s.y : 0;
    const coming = !!s && w.ball.struck && w.passTarget === s;
    if (s && s !== ourCarrier(w) && len(s.x - f.x, s.y - f.y) < 12 && (coming || (depth < Lt + 7 && depth > Lt - 3))) {
      const g = goalSide(s.x, s.y, markDistance(w, s, GOAL, w.passTarget === s && w.ball.struck));
      return { x: g.x, y: Math.min(g.y, HALF_L - 2) };
    }
  }
  // a man of yours in his zone: he picks him up, as close as that type of player needs
  const zm = zoneMarkFor(w, d);
  if (zm) {
    const g = goalSide(zm.x, zm.y, markDistance(w, zm, GOAL, w.passTarget === zm && w.ball.struck));
    return { x: g.x, y: Math.min(g.y, HALF_L - 2) };
  }
  if (d.profile.style === 'Target Man') {
    const c = ourCarrier(w);
    if (c && c.y < 5) {
      let back: Player | null = null, bd = Infinity;
      for (const t of w.team) { if (t === c || t.y > c.y - 3) continue; const dd = len(t.x - c.x, t.y - c.y); if (dd < bd) { bd = dd; back = t; } }
      if (back) return { x: c.x + (back.x - c.x) * 0.35, y: c.y + (back.y - c.y) * 0.35 };
    }
  }
  return f;
}

/** who goes at your carrier: the two nearest (not the centre-backs, unless you're in their zone) while the press is on, otherwise only the man whose zone you've entered */
/**
 * Who goes at their man on the ball. A good side has ONE man on the ball and one covering (two on a
 * press trigger): whoever's goal side and close engages him, and the men he's already gone past
 * stop chasing the ball and get back into the shape (only one chases back, and only while nobody's
 * in front of him). Three round the ball leave a man free a pass away.
 */
function matchPressers(w: World, c: Player) {
  const out = pickPressers(w, c);
  const cand = w.opp.filter((d) => d.stunT <= 0).sort((d1, d2) => len(d1.x - c.x, d1.y - c.y) - len(d2.x - c.x, d2.y - c.y));
  const ahead = (d: Player) => d.y > c.y + 0.3;
  const front = cand.find((d) => ahead(d) && len(d.x - c.x, d.y - c.y) < 4.5);
  const cap = w.oppPressT > 0 ? Math.min(2, sys(w).pressers) + (Math.abs(c.x) > HALF_W - 12 && sys(w).pressers > 2 ? 1 : 0) : 2;
  if (front) {
    const keep = out.filter(ahead);
    if (!keep.includes(front)) keep.unshift(front);
    // (near their goal a man he's only just gone past still gets back at him: the front man and him)
    if (c.y > HALF_L - 30 && keep.length < 2) {
      const just = out.find((d) => !ahead(d) && len(d.x - c.x, d.y - c.y) < 2.5);
      if (just) keep.push(just);
    }
    return keep.slice(0, cap);
  }
  // nobody in front of him: the goal-side ones (if any further off) and the nearest man behind him
  const keep = out.filter(ahead);
  const behind = out.filter((d) => !ahead(d));
  if (behind.length) keep.push(behind[0]);
  return keep.slice(0, cap);
}
function pickPressers(w: World, c: Player) {
  const out: Player[] = [];
  const cand = w.opp.filter((d) => d.stunT <= 0).sort((d1, d2) => len(d1.x - c.x, d1.y - c.y) - len(d2.x - c.x, d2.y - c.y));
  const zoneR = (d: Player) => {
    const role = themXI(w)[d.slot]?.role ?? 'CM';
    let r = role === 'CB' ? (inBox(c.x, c.y) ? 10 : 6) : role === 'FB' ? 7 : role === 'ST' ? 7 : role === 'W' ? 8 : 9;
    if (d.profile.style === 'Destroyer') r += 3;
    if (d.profile.style === 'Stopper' && c.y > HALF_L - 30) r += 4;
    return r;
  };
  if (w.oppPressT > 0) {
    // two go at him; a third only to pin him against the touchline (anywhere else it leaves a man
    // free a pass away). And once one's goal side of him, a man he's already gone past doesn't
    // chase the ball: he gets back into the shape
    const cap = Math.abs(c.x) > HALF_W - 12 ? sys(w).pressers : Math.min(2, sys(w).pressers);
    for (const d of cand) {
      const z = blockSpot(w, d);
      if (themXI(w)[d.slot]?.role === 'CB' && len(c.x - z.x, c.y - z.y) > zoneR(d)) continue; // centre-backs hold the line
      if (d.y < c.y - 1 && out.some((o) => o.y > c.y)) continue;
      out.push(d);
      if (out.length >= cap) break;
    }
    return out;
  }
  for (const d of cand) {
    const z = blockSpot(w, d);
    if (len(c.x - z.x, c.y - z.y) < zoneR(d)) { out.push(d); break; }
  }
  // nobody's zone (often on the wing, between their lines): the nearest man who's goal side of him
  // still steps out and faces him up, showing him down the line, instead of everyone running back
  // (and if the man whose zone it is is only level with him, left behind or still far off, the next one faces him too)
  // one first defender, though: if the zone man is only level or still far off and another is better
  // placed, that one takes him and the zone man drops off (to cover, or to his spot); if he's been beaten
  // he keeps chasing back as well
  if (!out.length || out[0].y < c.y + 1.5 || len(out[0].x - c.x, out[0].y - c.y) > 9) {
    // (the back line doesn't leave its line for a man in midfield: a centre-back only near his box,
    //  a full-back only on his flank)
    const nearBox = c.y > HALF_L - 30;
    const d = cand.find((d) => {
      const role = themXI(w)[d.slot]?.role;
      if (out.includes(d) || d.y <= c.y - 1 || len(d.x - c.x, d.y - c.y) >= 20 || role === 'ST') return false;
      if (role === 'CB') return nearBox && Math.abs(c.x) < 14;
      if (role === 'FB') return nearBox || Math.abs(c.x) > 12;
      return true;
    });
    if (d) {
      const zm = out[0];
      const zBeaten = !!zm && zm.y < c.y - 0.5;
      const zBetter = !!zm && !zBeaten && len(zm.x - c.x, zm.y - c.y) <= len(d.x - c.x, d.y - c.y) + 1;
      // (a beaten zone man only keeps chasing if the new one is still a way off)
      if (!zBetter) { if (zm && (!zBeaten || len(d.x - c.x, d.y - c.y) < 6)) out.length = 0; out.unshift(d); }
    }
  }
  // nobody near, but someone's just been left behind by him: he chases him (and may haul him down)
  if (!out.length || len(out[0].x - c.x, out[0].y - c.y) > 10) {
    const d = cand.find((d) => !out.includes(d) && len(d.x - c.x, d.y - c.y) < 6);
    if (d) out.push(d);
  } else if (out[0].y < c.y + 1 || len(out[0].x - c.x, out[0].y - c.y) > 5) {
    // a man he's only just gone past, right at his shoulder, still tries to get back at him: but only
    // while nobody's goal side and close to him (when there is, he gets back into shape instead, and
    // the ball has one man on it and one covering, not three)
    const d = cand.find((d) => !out.includes(d) && d.y < c.y && len(d.x - c.x, d.y - c.y) < 2.5);
    if (d) out.push(d);
  }
  // one man on the ball: once someone's goal side and close to him, the ones he's already beaten
  // stop chasing it and get back into the shape (behind the ball, in their own channels)
  const front = out.find((d) => d.y > c.y + 0.5 && len(d.x - c.x, d.y - c.y) < 5);
  if (front) return out.filter((d) => d === front || d.y >= c.y - 0.5);
  return out;
}

/**
 * Pressing triggers (what elite sides key their press on): a back pass, a heavy touch, a man
 * receiving with his back to goal, the ball near the touchline, and losing the ball (counter-press).
 */
function pressTriggers(w: World) {
  const b = w.ball;
  const S = sys(w);
  const fire = (who: 'opp' | 'our', t: number, why: string) => {
    if (who === 'opp') {
      if (!S.triggers.includes(why)) return; // this system doesn't press on that cue
      if (w.oppPressT <= 0) w.pressWhy = why; w.oppPressT = Math.max(w.oppPressT, t);
    }
    else w.ourPressT = Math.max(w.ourPressT, t);
  };
  for (const e of w.events) {
    if (e === 'pass' && b.vy < -3 && !w.homeKeeper?.holding) fire('opp', 2.5, 'BACK PASS');
    if (e === 'heavy') fire('opp', 2, 'HEAVY TOUCH');
    if (e === 'receive' && w.player.fy < -0.3) fire('opp', 2, 'BACK TO GOAL');
    if (e === 'oppPass' && b.vy > 3) fire('our', 2.5, '');
    if (e === 'oppBall' && w.oppCarrier && w.oppCarrier.fy > 0.3) fire('our', 2, '');
  }
  const oc = ourCarrier(w);
  if (oc && Math.abs(oc.x) > HALF_W - 5) fire('opp', S.trapWide ? 2 : 0.3, 'TOUCHLINE');
  // man-to-man systems jump the moment the ball goes out to your full-back's area
  if (oc && S.manJump && Math.abs(oc.x) > 16) fire('opp', 1.5, 'BALL WIDE');
  if (w.oppCarrier && Math.abs(w.oppCarrier.x) > HALF_W - 5) fire('our', 0.3, '');
}

/** possession, passes per spell of possession, keeper distribution, counter-press on turnovers */
function matchStats(w: World) {
  if (w.oppPressT > 0) w.oppPressT -= DT;
  if (w.ourPressT > 0) w.ourPressT -= DT;
  if (w.moveLabelT > 0) w.moveLabelT -= DT;
  if (w.oppMove) { w.oppMove.t -= DT; if (w.oppMove.t <= 0) w.oppMove = null; }
  if (w.gkWatchT > 0) w.gkWatchT -= DT;
  if (w.phase === 'play' && w.resetT <= 0) { if (w.lastTouch === 'us') w.possUs += DT; else w.possThem += DT; }
  // the height of their back line while you have it (for the tests)
  if (w.lastTouch === 'us' && w.phase === 'play' && w.resetT <= 0) {
    let deepest = -Infinity;
    for (const o of w.opp) deepest = Math.max(deepest, o.y);
    w.lineSum += HALF_L - deepest; w.lineN++;
  }
  for (const e of w.events) if (e === 'oppShot' && w.setPieceT > 0) w.setPieceShots++;
  if (w.setPieceT > 0) w.setPieceT -= DT;
  for (const e of w.events) if (e === 'pass' && w.seqSide === 'us') w.seqPasses++;
  if (w.lastTouch !== w.prevTouchSide) {
    w.seqLog.push({ side: w.seqSide, passes: w.seqPasses });
    if (w.seqLog.length > 400) w.seqLog.shift();
    w.seqSide = w.lastTouch; w.seqPasses = 0;
    if (w.lastTouch === 'us') { w.oppMove = null; w.oneTouchFor = null; }
    else w.oppCounterChecked = false;
    // whoever just lost it counter-presses for a few seconds
    if (w.resetT <= 0 && !held(w)) {
      if (w.lastTouch === 'us') { if (sys(w).counterPress > 0) { w.oppPressT = sys(w).counterPress; w.pressWhy = 'COUNTER-PRESS'; } } else w.ourPressT = 3;
      // a high turnover: they won it in your half, within 40 m of your goal
      if (w.lastTouch === 'them' && w.ball.y < -HALF_L + 40) w.highTurnovers++;
    }
    if (w.gkWatchSide && w.gkWatchT > 0 && w.lastTouch !== w.gkWatchSide) { w.gkLost++; w.gkWatchT = 0; }
    w.prevTouchSide = w.lastTouch;
  }
}

/** a ground pass from (x1,y1) to (x2,y2): can any of your players get to it in time? */
function passSafe(w: World, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1, d = len(dx, dy) || 1;
  const sp = Math.min(22, Math.sqrt(64 + 2 * tuning.groundFriction * d));
  const ux = dx / d, uy = dy / d;
  for (const m of w.team) {
    const along = (m.x - x1) * ux + (m.y - y1) * uy;
    if (along < 0.6 || along > d + 0.8) continue;
    const off = Math.abs((m.x - x1) * uy - (m.y - y1) * ux);
    const tArrive = along / sp;
    if (off < 1.1 + tArrive * 6.5) return false;
  }
  return true;
}

/** a lofted ball goes over everyone; it's only at risk where it comes down */
function loftSafe(w: World, x: number, y: number, d: number) {
  const T = 0.8 + d * 0.035;
  for (const m of w.team) if (len(m.x - x, m.y - y) < 1.5 + T * 3) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Formations (11 v 11). Coordinates in the team's own frame: attacking up (+y), +x = its right,
// as offsets from the ball when the ball is on the centre spot. "a" = shape with the ball,
// "d" = shape without it. You: 4-3-3. Rovers: 4-2-3-1 with the ball, 4-4-2 block without.
// ---------------------------------------------------------------------------------------------
type Role = 'FB' | 'CB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST';
interface Slot { role: Role; a: [number, number]; d: [number, number]; build: [number, number] }
/**
 * Your formations (F in the team sheet). The places keep their numbers whatever the shape: 9 is
 * always the striker, 8 a midfielder, and so on, so a change of shape moves men, not numbers.
 */
export type FormationId = '4-3-3' | '4-2-3-1' | '4-4-2' | '3-5-2';
export const FORMATION_ORDER: FormationId[] = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2'];
const OUR_XI: Record<number, Slot> = {
  2: { role: 'FB', a: [24, -10], d: [19, -27], build: [27, -HALF_L + 27] },
  4: { role: 'CB', a: [9, -22], d: [7, -30], build: [14, -HALF_L + 11] },
  5: { role: 'CB', a: [-9, -22], d: [-7, -30], build: [-14, -HALF_L + 11] },
  3: { role: 'FB', a: [-24, -10], d: [-19, -27], build: [-27, -HALF_L + 27] },
  6: { role: 'DM', a: [0, -11], d: [0, -21], build: [0, -HALF_L + 21] },
  8: { role: 'CM', a: [11, -1], d: [9, -15], build: [12, -HALF_L + 33] },
  10: { role: 'CM', a: [-11, -1], d: [-9, -15], build: [-12, -HALF_L + 33] },
  11: { role: 'W', a: [25, 13], d: [22, -11], build: [26, -6] },
  7: { role: 'W', a: [-25, 13], d: [-22, -11], build: [-26, -6] },
  9: { role: 'ST', a: [0, 17], d: [0, -3], build: [0, 2] },
};
const OUR_4231: Record<number, Slot> = {
  2: { role: 'FB', a: [24, -10], d: [19, -27], build: [27, -HALF_L + 27] },
  4: { role: 'CB', a: [9, -22], d: [7, -30], build: [14, -HALF_L + 11] },
  5: { role: 'CB', a: [-9, -22], d: [-7, -30], build: [-14, -HALF_L + 11] },
  3: { role: 'FB', a: [-24, -10], d: [-19, -27], build: [-27, -HALF_L + 27] },
  6: { role: 'DM', a: [-6, -11], d: [-7, -19], build: [-7, -HALF_L + 22] },
  8: { role: 'DM', a: [6, -9], d: [7, -19], build: [7, -HALF_L + 22] },
  11: { role: 'W', a: [25, 10], d: [21, -13], build: [26, -8] },
  10: { role: 'AM', a: [0, 5], d: [0, -6], build: [0, -14] },
  7: { role: 'W', a: [-25, 10], d: [-21, -13], build: [-26, -8] },
  9: { role: 'ST', a: [0, 17], d: [0, -2], build: [0, 2] },
};
const OUR_442: Record<number, Slot> = {
  2: { role: 'FB', a: [23, -13], d: [19, -28], build: [25, -HALF_L + 22] },
  4: { role: 'CB', a: [9, -23], d: [7, -30], build: [13, -HALF_L + 11] },
  5: { role: 'CB', a: [-9, -23], d: [-7, -30], build: [-13, -HALF_L + 11] },
  3: { role: 'FB', a: [-23, -13], d: [-19, -28], build: [-25, -HALF_L + 22] },
  11: { role: 'W', a: [25, 6], d: [20, -16], build: [26, -8] },
  6: { role: 'DM', a: [-6, -8], d: [-6, -18], build: [-6, -HALF_L + 26] },
  8: { role: 'CM', a: [7, -4], d: [6, -17], build: [7, -14] },
  7: { role: 'W', a: [-25, 6], d: [-20, -16], build: [-26, -8] },
  9: { role: 'ST', a: [4, 17], d: [4, -2], build: [4, 3] },
  10: { role: 'ST', a: [-5, 13], d: [-4, -4], build: [-5, 0] },
};
const OUR_352: Record<number, Slot> = {
  4: { role: 'CB', a: [13, -22], d: [10, -30], build: [16, -HALF_L + 12] },
  6: { role: 'CB', a: [0, -25], d: [0, -31], build: [0, -HALF_L + 8] },
  5: { role: 'CB', a: [-13, -22], d: [-10, -30], build: [-16, -HALF_L + 12] },
  2: { role: 'FB', a: [27, 4], d: [22, -26], build: [27, -HALF_L + 30] },
  3: { role: 'FB', a: [-27, 4], d: [-22, -26], build: [-27, -HALF_L + 30] },
  11: { role: 'DM', a: [0, -10], d: [0, -20], build: [0, -HALF_L + 22] },
  8: { role: 'CM', a: [11, 0], d: [9, -15], build: [12, -HALF_L + 33] },
  10: { role: 'CM', a: [-11, 0], d: [-9, -15], build: [-12, -HALF_L + 33] },
  9: { role: 'ST', a: [4, 17], d: [4, -2], build: [4, 3] },
  7: { role: 'ST', a: [-5, 14], d: [-4, -4], build: [-5, 0] },
};
export const FORMATIONS: Record<FormationId, { name: string; slots: Record<number, Slot> }> = {
  '4-3-3': { name: 'Holding midfielder, two 8s, two wingers', slots: OUR_XI },
  '4-2-3-1': { name: 'Two holding midfielders, a 10 behind the striker', slots: OUR_4231 },
  '4-4-2': { name: 'Two banks of four, two strikers', slots: OUR_442 },
  '3-5-2': { name: 'Back three, wing-backs, two strikers', slots: OUR_352 },
};
function ourXI(w: World): Record<number, Slot> { return FORMATIONS[w.usFormation].slots; }
/** where each place stands in a formation, for the team-sheet pitch (own frame, defending shape) */
export function formationSpots(f: FormationId): { slot: number; role: string; x: number; y: number }[] {
  return Object.entries(FORMATIONS[f].slots).map(([k, v]) => ({ slot: Number(k), role: v.role, x: v.d[0], y: v.d[1] * 0.55 + v.a[1] * 0.45 }));
}

/** the old default (kept as the 'press' system's shape) */
const ROVERS_4231: Record<number, Slot> = {
  2: { role: 'FB', a: [24, -10], d: [19, -27], build: [27, -HALF_L + 27] },
  4: { role: 'CB', a: [9, -22], d: [7, -30], build: [14, -HALF_L + 11] },
  5: { role: 'CB', a: [-9, -22], d: [-7, -30], build: [-14, -HALF_L + 11] },
  3: { role: 'FB', a: [-24, -10], d: [-19, -27], build: [-27, -HALF_L + 27] },
  6: { role: 'DM', a: [-6, -11], d: [-7, -18], build: [-7, -HALF_L + 22] },
  8: { role: 'DM', a: [6, -9], d: [7, -18], build: [7, -HALF_L + 22] },
  7: { role: 'W', a: [25, 10], d: [21, -14], build: [26, -8] },
  10: { role: 'AM', a: [0, 5], d: [-3, -4], build: [0, -14] },
  11: { role: 'W', a: [-25, 10], d: [-21, -14], build: [-26, -8] },
  9: { role: 'ST', a: [0, 17], d: [3, -2], build: [0, 2] },
};

/** his spot in his team's shape for where the ball is now (null if he has no slot: practice mode) */
// ---------------------------------------------------------------------------------------------
// The back line out of possession, as one unit (FIFA Training Centre, coachbetter, Sacchi):
//  - it is a LINE: everyone at the same height, so the offside line is clean and nobody is left
//    high or deep on his own; across it the men keep 12 m apart, so the
//    line is about the width of the box and there's no hole to pass through (12-15 m apart is the
//    coaching rule of thumb; 11 for a back five, 9 right in front of goal);
//  - it SHIFTS with the ball: its middle moves about a third of the way to the ball's side, so the
//    ball-side full-back is out near the touchline while the far one tucks in towards the far post
//    (balance: nobody on the far side out at the touchline marking nobody);
//  - it TILTS: the men further from the ball sit a little deeper than the ones near it (up to
//    ~4 m), covering the diagonal ball in behind;
//  - its HEIGHT follows the ball: 11 m behind it while the ball is under pressure, 16 m when it
//    isn't (drop when the man on the ball has time to play it in behind); never higher than the
//    system allows (a high press holds it higher, a low block deeper), never deeper than just in
//    front of the six-yard box;
//  - a moving ball is read where it's going.
// The man who steps out to the ball, the cover, and the men marking in the box are worked out
// separately; everyone else in the line stands here.
// ---------------------------------------------------------------------------------------------
/** the back line's height (in that side's own frame: its goal at -HALF_L), and each man's spot (world) */
export function lineInfo(w: World, side: Side) {
  const c = (w.lineCache ??= {});
  const hit = c[side];
  if (hit && hit.t === w.t) return hit;
  const s = side === 'us' ? 1 : -1;
  const b = w.ball;
  const line = backLineOf(w, side);
  // where the ball is, or will be in a moment
  let bx = b.x * s, by = b.y * s;
  if (b.struck) { bx += b.vx * s * 0.45; by += b.vy * s * 0.45; }
  bx = clamp(bx, -HALF_W, HALF_W); by = clamp(by, -HALF_L, HALF_L);
  // is the man on the ball under pressure? (one of ours on him, goal side)
  const carrier = side === 'us' ? w.oppCarrier : ourCarrier(w);
  const defs = side === 'us' ? w.team : w.opp;
  const pressured = !!carrier && defs.some((d) => len(d.x - carrier.x, d.y - carrier.y) < 3.5 && d.y * s < carrier.y * s + 0.5);
  const pressing = side === 'us' ? w.ourPressT > 0 : w.oppPressT > 0;
  const sysLine = side === 'them' ? sys(w).line : 0;
  const ceil = -20 + sysLine + (pressing ? 5 : 0);
  const floor = -HALF_L + 6.5;
  const want = clamp(by - (pressured || b.struck ? 11 : 16), floor, ceil);
  // the line moves together and smoothly: it drops quickly (danger) and steps up more slowly
  const prev = hit && w.t - hit.t < 0.5 ? hit.L : want;
  const dt = hit ? Math.max(0, w.t - hit.t) : 0;
  const L = prev + (want - prev) * Math.min(1, dt * (want < prev ? 3 : 1.2));
  // across: spacing, and the middle shifted towards the ball
  const n = line.length;
  const near = by < -HALF_L + 22 && Math.abs(bx) < 20; // the ball right in front of goal: squeeze in round the posts
  const gap = near ? 9 : n >= 5 ? 11 : 12;
  const half = (gap * (n - 1)) / 2;
  const C = clamp(bx * 0.33, -(HALF_W - 3 - half), HALF_W - 3 - half);
  const spots = new Map<Player, { x: number; y: number }>();
  const xs = line.map((_, i) => C - half + i * gap);
  // a forward running at the middle of the line: the nearest of the line slides across onto his
  // lane and the men either side close up behind him, so the line never splits round a runner
  // (the centre-backs don't open the door for him)
  const attackers = side === 'us' ? w.opp : w.team;
  let runner: Player | null = null, rd = Infinity;
  for (const a of attackers) {
    if (w.sentOff.includes(a)) continue;
    const ay = a.y * s, ax = a.x * s, depth = ay - L;
    if (depth < -1.5 || depth > 10 || a.vy * s > -3) continue;
    // (through the middle: between the two central men of the line, not out by a full-back)
    const mid = n >> 1, lo = n % 2 ? xs[mid - 1] : xs[mid - 1], hi = n % 2 ? xs[mid + 1] : xs[mid];
    if (n < 2 || ax < lo - 1 || ax > hi + 1) continue;
    // (the one nearest the line, and the more central the more dangerous)
    const score = depth + Math.abs(ax) * 0.4;
    if (score < rd) { rd = score; runner = a; }
  }
  if (runner && n >= 2) {
    const rx = runner.x * s;
    let k = 0;
    for (let i = 1; i < n; i++) if (Math.abs(xs[i] - rx) < Math.abs(xs[k] - rx)) k = i;
    // (from 15 m out part of the way across, near the line most of the way: close enough to get
    //  to him, not so far that the whole line is dragged about by every run)
    const f = clamp(1.1 - (runner.y * s - L) / 15, 0.4, 0.85);
    const shift = (rx - xs[k]) * f;
    xs[k] += shift;
    // the neighbours follow a third of the way and squeeze in on him
    for (const j of [k - 1, k + 1]) if (j >= 0 && j < n) xs[j] += shift * 0.35 + (xs[k] - xs[j]) * 0.12 * f;
  }
  line.forEach((p, i) => {
    const x = xs[i];
    // the tilt: further from the ball, a little deeper
    const y = Math.max(floor - 1, L - 0.13 * Math.max(0, Math.abs(x - bx) - 8));
    spots.set(p, { x: x * s, y: y * s });
  });
  const out = { t: w.t, L, spots };
  c[side] = out;
  return out;
}

/**
 * The other side's lines, as seen by the side with the ball (in its attacking frame: depth up the
 * pitch towards the goal it attacks): their midfield line (the middle of their midfielders) and
 * their back line. The space between the two is "the pocket", where a pass breaks their midfield.
 */
export function oppLines(w: World, side: Side) {
  const def: Side = side === 'us' ? 'them' : 'us', s = side === 'us' ? 1 : -1;
  const defs = (def === 'us' ? w.team : w.opp).filter((p) => !w.sentOff.includes(p));
  const mids = defs.filter((p) => /^(DM|CM|AM)$/.test(playerRole(w, def, p))).map((p) => p.y * s).sort((a, b) => a - b);
  const back = backLineOf(w, def).map((p) => p.y * s).sort((a, b) => a - b);
  const med = (a: number[], dflt: number) => (a.length ? a[Math.floor(a.length / 2)] : dflt);
  return { mid: med(mids, 0), back: med(back, HALF_L - 15) };
}

/** the back line out of possession: the men whose defensive slot is the deepest band, left to right (their own left) */
export function backLineOf(w: World, side: Side): Player[] {
  const xi = side === 'us' ? ourXI(w) : themXI(w);
  return (side === 'us' ? w.team : w.opp)
    .filter((p) => !w.sentOff.includes(p) && xi[p.slot] && xi[p.slot].d[1] <= -25)
    .sort((p1, p2) => xi[p1.slot].d[0] - xi[p2.slot].d[0]);
}

function formationSpot(w: World, p: Player, side: Side, phase: 'attack' | 'defend', pressing: boolean) {
  const slot = (side === 'us' ? ourXI(w) : themXI(w))[p.slot];
  if (!slot || !w.match) return null;
  const s = side === 'us' ? 1 : -1;
  const bx = w.ball.x * s, by = w.ball.y * s;
  let x: number, y: number;
  if (phase === 'attack') {
    const byE = clamp(by, -30, 40);
    // in possession the wide men give width: full-backs and wingers near the touchline
    x = slot.a[0] * (slot.role === 'W' || slot.role === 'FB' ? 1.15 : 0.9) + bx * 0.3;
    y = slot.a[1] + byE * 0.75;
    if (slot.role === 'CB') y = Math.min(y, by - 6, 18);
    if (slot.role === 'FB' || slot.role === 'DM') y = Math.min(y, by + 3);
    if (slot.role === 'ST' || slot.role === 'W') y = Math.max(y, by - 4);
    // a winger once the ball is out of the back: high, on the shoulder of their full-back, a few metres
    // short of their back line (onside), so he pins him and gets it facing their goal
    if (slot.role === 'W' && by > -25) { const ln = offsideLine(w, side); y = Math.min(Math.max(y, ln - 7), ln - 1.5); }
  } else {
    // the back line: one unit (see lineInfo)
    const ls = slot.d[1] <= -25 ? lineInfo(w, side).spots.get(p) : undefined;
    if (ls) return ls;
    const byE = clamp(by, -45, 40);
    x = slot.d[0] * 0.8 + bx * 0.5;
    // block height: their system decides how high the block sits (high press / mid-block / low block)
    y = slot.d[1] + byE * 0.7 + (pressing ? 5 : 0) + (side === 'them' ? sys(w).line : 0);
    if (slot.role !== 'ST' && slot.role !== 'AM') y = Math.min(y, by - 2);
    // the lines stay lines: the midfield a few metres in front of the back line (the holding man
    // 7 m, the others 9), the wide men 11, the forwards well up the pitch: nobody drops into the
    // back line (and hides it).
    const L = lineInfo(w, side).L;
    // But never pushed out past the ball: once it's in between the lines (or beyond) the midfield
    // gets back goal side of it, level with it at most (they don't stand and watch from upfield).
    // (a winger on the ball's side tracks back to double up with his full-back on the flank, just in
    // front of him; the far one stays up for the counter)
    const ballSide = slot.d[0] * bx > 0 && Math.abs(bx) > 10;
    const gapIn = slot.role === 'DM' ? 7 : slot.role === 'CM' || slot.role === 'AM' ? 9 : slot.role === 'W' ? (ballSide ? 5 : 6) : 18;
    y = Math.max(y, slot.role === 'ST' ? L + gapIn : Math.min(L + gapIn, by - 1.5));
  }
  // deep down, the lines stay lines: back line, then midfield, then the forwards, a few metres apart
  const back = slot.role === 'CB' || slot.role === 'FB';
  const mid = slot.role === 'DM' || slot.role === 'CM';
  const floor = phase === 'defend' ? (back ? 5 : mid ? 12 : 18) : (back ? 6 : 9);
  y = clamp(y, -HALF_L + floor, HALF_L - 6);
  x = clamp(x, -HALF_W + 2, HALF_W - 2);
  return { x: x * s, y: y * s };
}

/** where he stands while his own keeper has the ball: centre-backs split, the pivot drops in, full-backs push on */
function buildUpSpot(w: World, p: Player, side: Side) {
  const slot = (side === 'us' ? ourXI(w) : themXI(w))[p.slot];
  if (!slot) return null;
  const s = side === 'us' ? 1 : -1;
  return { x: slot.build[0] * s, y: slot.build[1] * s };
}

/** how far he roams from his spot to find space: centre-backs hold, full-backs and the pivot a little, the rest more */
function gapRadius(w: World, p: Player, side: Side) {
  const role = (side === 'us' ? ourXI(w) : themXI(w))[p.slot]?.role;
  return role === 'CB' ? 0 : role === 'FB' || role === 'DM' ? 3 : 5;
}

// ---------------------------------------------------------------------------------------------
// Rovers' tactical systems. Each is a real 2025-27 pattern: a shape with the ball and without it,
// how high the block sits, what sets off the press, how many go, man or zone, how direct they are.
// ---------------------------------------------------------------------------------------------
export type SystemId = 'positional' | 'press' | 'midblock' | 'direct';
export interface TacticalSystem {
  name: string; shape: string; short: string;
  slots: Record<number, Slot>;
  /** block height offset in metres (team frame: + = higher up the pitch) */
  line: number;
  /** how many go at the ball on a trigger */
  pressers: number;
  /** seconds of counter-press after losing it (0 = drop straight into the block) */
  counterPress: number;
  /** the cues this system presses on */
  triggers: string[];
  /** man-to-man jumps once the press is on */
  manJump: boolean;
  /** force play wide and trap it there (the touchline is a full trigger) */
  trapWide: boolean;
  /** 0 = patient circulation, 1 = forward as fast as possible */
  vertical: number;
  /** how long they keep circulating before forcing it (multiplier) */
  patience: number;
  /** chance a goal kick goes long */
  longGK: number;
  longThrows: boolean;
  /** how keen they are on each attacking move (0..1) */
  moves: Record<MoveKind, number>;
}

const SYSTEMS: Record<SystemId, TacticalSystem> = {
  positional: {
    name: 'Positional play', shape: '4-3-3 → 3-2-5', short: '3-2-5',
    // Without the ball a 4-1-4-1 mid/high block. With it: the right-back stays as a third centre-back,
    // the left-back inverts next to the 6 (box midfield), the 8 and 10 sit in the half-spaces, wingers hold the width.
    slots: {
      2: { role: 'CB', a: [15, -20], d: [19, -27], build: [22, -HALF_L + 15] },
      4: { role: 'CB', a: [0, -24], d: [7, -30], build: [11, -HALF_L + 9] },
      5: { role: 'CB', a: [-15, -20], d: [-7, -30], build: [-11, -HALF_L + 9] },
      3: { role: 'DM', a: [-6, -10], d: [-19, -27], build: [-7, -HALF_L + 21] },
      6: { role: 'DM', a: [6, -11], d: [0, -20], build: [6, -HALF_L + 21] },
      8: { role: 'AM', a: [10, 9], d: [8, -12], build: [12, -10] },
      10: { role: 'AM', a: [-10, 9], d: [-8, -12], build: [-12, -10] },
      7: { role: 'W', a: [27, 12], d: [22, -6], build: [27, -2] },
      11: { role: 'W', a: [-27, 12], d: [-22, -6], build: [-27, -2] },
      9: { role: 'ST', a: [0, 17], d: [0, 0], build: [0, 4] },
    },
    line: 3, pressers: 2, counterPress: 4,
    triggers: ['BACK PASS', 'HEAVY TOUCH', 'BACK TO GOAL', 'TOUCHLINE', 'COUNTER-PRESS'],
    manJump: false, trapWide: false, vertical: 0.1, patience: 1.4, longGK: 0.05, longThrows: false,
    moves: { counter: 0.25, blind: 0.3, rotation: 0.6, overload: 0.7, switch: 0.3, isolation: 0, cross: 0.1 },
  },
  press: {
    name: 'Man-to-man press', shape: '4-2-3-1', short: '4-2-3-1',
    // Zonal shape that funnels you wide, then everyone jumps onto a man; high line; straight forward after the regain.
    slots: ROVERS_4231,
    line: 9, pressers: 3, counterPress: 4,
    triggers: ['BACK PASS', 'HEAVY TOUCH', 'BACK TO GOAL', 'TOUCHLINE', 'BALL WIDE', 'COUNTER-PRESS'],
    manJump: true, trapWide: true, vertical: 0.7, patience: 0.8, longGK: 0.35, longThrows: false,
    moves: { counter: 0.55, blind: 0.5, rotation: 0.15, overload: 0.1, switch: 0.15, isolation: 0, cross: 0.2 },
  },
  midblock: {
    name: 'Mid-block & break', shape: '3-4-2-1 / 5-4-1', short: '3-4-2-1',
    // Back three with wing-backs; out of possession a 5-4-1 that waits, lets the two 10s force play wide
    // and jumps on the wing. With the ball: vertical, wing-backs give the width, two narrow 10s, a physical 9.
    slots: {
      2: { role: 'CB', a: [13, -22], d: [9, -30], build: [16, -HALF_L + 12] },
      4: { role: 'CB', a: [0, -24], d: [0, -31], build: [0, -HALF_L + 8] },
      5: { role: 'CB', a: [-13, -22], d: [-9, -30], build: [-16, -HALF_L + 12] },
      7: { role: 'FB', a: [27, 6], d: [21, -27], build: [27, -HALF_L + 30] },
      3: { role: 'FB', a: [-27, 6], d: [-21, -27], build: [-27, -HALF_L + 30] },
      6: { role: 'DM', a: [-6, -9], d: [-5, -18], build: [-7, -HALF_L + 24] },
      8: { role: 'DM', a: [6, -9], d: [5, -18], build: [7, -HALF_L + 24] },
      10: { role: 'AM', a: [9, 10], d: [13, -16], build: [10, -10] },
      11: { role: 'AM', a: [-9, 10], d: [-13, -16], build: [-10, -10] },
      9: { role: 'ST', a: [0, 17], d: [0, -2], build: [0, 2] },
    },
    line: -4, pressers: 2, counterPress: 1.5,
    triggers: ['TOUCHLINE', 'BACK TO GOAL', 'COUNTER-PRESS'],
    manJump: false, trapWide: true, vertical: 0.6, patience: 1, longGK: 0.3, longThrows: false,
    moves: { counter: 0.6, blind: 0.35, rotation: 0.1, overload: 0.15, switch: 0.2, isolation: 0, cross: 0.5 },
  },
  direct: {
    name: 'Direct & set pieces', shape: '4-4-2', short: '4-4-2',
    // The 2025-26 swing back to directness: two strikers, long goal kicks to the target man, win the
    // second ball, long throws into the box, a compact 4-4-2 block a bit deeper.
    slots: {
      2: { role: 'FB', a: [22, -16], d: [19, -29], build: [24, -HALF_L + 18] },
      4: { role: 'CB', a: [9, -24], d: [7, -31], build: [12, -HALF_L + 11] },
      5: { role: 'CB', a: [-9, -24], d: [-7, -31], build: [-12, -HALF_L + 11] },
      3: { role: 'FB', a: [-22, -14], d: [-19, -29], build: [-24, -HALF_L + 18] },
      7: { role: 'W', a: [25, 4], d: [20, -17], build: [26, -8] },
      6: { role: 'DM', a: [-6, -8], d: [-6, -18], build: [-6, -14] },
      8: { role: 'DM', a: [6, -6], d: [6, -18], build: [6, -12] },
      11: { role: 'W', a: [-25, 4], d: [-20, -17], build: [-26, -8] },
      9: { role: 'ST', a: [3, 17], d: [3, -3], build: [3, 4] },
      10: { role: 'ST', a: [-4, 13], d: [-3, -5], build: [-4, 0] },
    },
    line: -6, pressers: 2, counterPress: 2,
    triggers: ['BACK PASS', 'BACK TO GOAL', 'COUNTER-PRESS'],
    manJump: false, trapWide: false, vertical: 1, patience: 0.6, longGK: 0.85, longThrows: true,
    moves: { counter: 0.45, blind: 0.25, rotation: 0.05, overload: 0.1, switch: 0.15, isolation: 0, cross: 0.6 },
  },
};
export const SYSTEM_ORDER: SystemId[] = ['positional', 'press', 'midblock', 'direct'];

function sys(w: World): TacticalSystem { return SYSTEMS[w.oppSystem]; }
function themXI(w: World): Record<number, Slot> { return SYSTEMS[w.oppSystem].slots; }
export function systemInfo(id: SystemId) { const s = SYSTEMS[id]; return { name: s.name, shape: s.shape, short: s.short }; }

/** Rovers switch to their next system (T). Takes effect straight away; their shape re-forms. */
export function cycleSystem(w: World) {
  const i = SYSTEM_ORDER.indexOf(w.oppSystem);
  w.oppSystem = SYSTEM_ORDER[(i + 1) % SYSTEM_ORDER.length];
  w.manMarks.clear(); w.manMarksT = -1;
  say(w, `${w.oppShort}: ${SYSTEMS[w.oppSystem].shape.toUpperCase()}`, 1.6);
}

/**
 * Zonal marking: the back line and the holding midfielder each pick up the man of yours who's in
 * their zone (in front of them, within 9 m of their spot), one each, nearest first (worked out once per step).
 */
function zoneMarkFor(w: World, d: Player): Player | null {
  if (!w.match || w.oppCarrier) return null;
  let z = w.zoneMarks;
  if (!z || z.t !== w.t) {
    z = { t: w.t, map: new Map() };
    w.zoneMarks = z;
    const c = ourCarrier(w);
    const pairs: { d: Player; t: Player; dd: number }[] = [];
    const inLine = new Set(backLineOf(w, 'them'));
    const Lt = lineInfo(w, 'them').L;
    for (const o of w.opp) {
      const role = themXI(w)[o.slot]?.role;
      if (role !== 'CB' && role !== 'FB' && role !== 'DM') continue;
      if (manMarkFor(w, o)) continue;
      const f = formationSpot(w, o, 'them', 'defend', w.oppPressT > 0);
      if (!f) continue;
      for (const t of w.team) {
        if (t === c) continue;
        const dd = len(t.x - f.x, t.y - f.y);
        // (the back line first: a centre-back on the striker, the holding man on whoever drops in front)
        // a pass on its way to him: he follows him further (step in, get tight, stop him turning)
        const coming = w.ball.struck && w.passTarget === t;
        // the back line doesn't leave its line for a man who isn't a danger to it: one standing
        // in an offside position behind it (left there, he's offside), one who has dropped off in
        // front of it (the midfield's man), or one out on the far side from the ball (balance)
        if (inLine.has(o) && !coming) {
          const depth = -t.y; // (their frame)
          if (depth < Lt - 3 && len(t.x - w.ball.x, t.y - w.ball.y) > 15) continue;
          if (depth > Lt + 7) continue;
          if (Math.abs(t.x - w.ball.x) > 26) continue;
        }
        if (dd < (coming ? 15 : 9) && t.y < f.y + 3) pairs.push({ d: o, t, dd: dd - (role === 'CB' ? 2 : 0) - (coming ? 4 : 0) });
      }
    }
    pairs.sort((a, b2) => a.dd - b2.dd);
    const usedT = new Set<Player>();
    for (const p of pairs) if (!z.map.has(p.d) && !usedT.has(p.t)) { z.map.set(p.d, p.t); usedT.add(p.t); }
  }
  return z.map.get(d) ?? null;
}

/** man-to-man press: once it's on, who each of theirs is tight on (worked out once per step) */
function manMarkFor(w: World, d: Player): Player | null {
  const S = sys(w);
  if (!S.manJump || w.oppPressT <= 0) return null;
  if (w.manMarksT !== w.t) {
    w.manMarksT = w.t;
    w.manMarks.clear();
    const free = [...w.team];
    const c = ourCarrier(w);
    // each takes the nearest of yours to his own zone; the back line only if yours is in their half
    const order = w.opp.map((o) => ({ o, f: formationSpot(w, o, 'them', 'defend', true) })).filter((x) => x.f);
    order.sort((a, b2) => (a.f!.y - b2.f!.y)); // forwards first (nearest your goal)
    for (const { o, f } of order) {
      let bi = -1, bd = 18;
      free.forEach((t, i) => {
        if (t === c) return; // the carrier gets pressed, not marked
        const dd = len(t.x - f!.x, t.y - f!.y);
        if (dd < bd) { bd = dd; bi = i; }
      });
      if (bi >= 0) w.manMarks.set(o, free.splice(bi, 1)[0]);
    }
  }
  return w.manMarks.get(d) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Rovers' attacking moves: the patterns the best attacks of 2026 use.
//  counter   — won it in their half against an unsorted defence: forwards sprint, the ball goes forward fast
//  blind     — a runner attacks the space behind your last line from your blind side; through ball into his path
//  rotation  — the striker drops to pull a centre-back out, the far winger runs into the hole he leaves
//  overload  — stack one flank (winger wide, No. 10 in the half-space, striker drifts across, full-back overlaps),
//              then the cutback to a midfielder arriving at the penalty spot, hit first time
//  switch    — your side is crowded: a long diagonal to the winger left 1v1 on the far side (then isolation)
//  isolation — that winger takes his man on and cuts inside to shoot
//  cross     — from wide in the final third into the box; striker near post, far winger far post
// ---------------------------------------------------------------------------------------------
export type MoveKind = 'counter' | 'blind' | 'rotation' | 'overload' | 'switch' | 'isolation' | 'cross';
interface AttackMove {
  kind: MoveKind; t: number; side: number;
  runner: Player | null; dropper: Player | null; overloader: Player | null; arriver: Player | null; overlapper: Player | null;
}
const MOVE_LABEL: Record<MoveKind, string> = {
  counter: 'COUNTER-ATTACK', blind: 'BLIND-SIDE RUN', rotation: 'FALSE 9 ROTATION', overload: 'OVERLOAD', switch: 'SWITCH OF PLAY',
  isolation: '1v1 ISOLATION', cross: 'CROSS',
};

function roleOf(w: World, p: Player) { return themXI(w)[p.slot]?.role ?? 'CM'; }
/** a player's role (CB, FB, DM, CM, AM, W, ST) on either side, for tests and the heat maps */
export function playerRole(w: World, side: Side, p: Player): string { return side === 'us' ? ourXI(w)[p.slot]?.role ?? 'CM' : roleOf(w, p); }
/** your deepest outfield man: the line the runners attack */
function lastLineY(w: World) { let y = Infinity; for (const t of w.team) y = Math.min(y, t.y); return y; }

function startMove(w: World, kind: MoveKind, t: number, side: number, parts: Partial<AttackMove>) {
  w.oppMove = { kind, t, side, runner: null, dropper: null, overloader: null, arriver: null, overlapper: null, ...parts };
  w.moveCounts[kind] = (w.moveCounts[kind] ?? 0) + 1;
  w.moveLabel = MOVE_LABEL[kind] + (kind === 'overload' ? (side > 0 ? ' · YOUR RIGHT' : ' · YOUR LEFT') : '');
  w.moveLabelT = 2.5;
}

/** where an off-ball man goes while a move is on (null = his normal spot) */
function moveSpot(w: World, d: Player): { x: number; y: number; sprint: boolean } | null {
  const m = w.oppMove;
  if (!w.match) return null;
  const b = w.ball;
  // the ball is out wide in the final third: attack the box (striker near post, far winger far post, No. 10 the spot)
  if (w.oppCarrier && w.oppCarrier !== d && Math.abs(b.x) > 15 && b.y < -HALF_L + 32 && (!m || m.kind !== 'counter')) {
    const side = Math.sign(b.x);
    const role = roleOf(w, d);
    if (role === 'ST') return { x: side * 3, y: -HALF_L + 7, sprint: true };
    if (role === 'W' && Math.sign(d.x) !== side) return { x: -side * 6, y: -HALF_L + 8, sprint: true };
    if (role === 'AM' && !(m && d === m.overloader)) return { x: -side * 1, y: -HALF_L + 12, sprint: true };
  }
  if (!m) return null;
  const line = lastLineY(w);
  const behind = (x: number) => ({ x: clamp(x, -20, 20), y: clamp(line - 9, -HALF_L + 6, HALF_L), sprint: true });
  if (d === m.runner && m.kind !== 'isolation') return behind(d.x * 0.5 + m.side * 5);
  if (d === m.dropper) return { x: clamp(b.x * 0.6, -15, 15), y: clamp(b.y + 9, -HALF_L + 15, HALF_L - 10), sprint: false };
  if (d === m.overloader) return { x: m.side * 12, y: clamp(b.y - 5, -HALF_L + 12, HALF_L), sprint: false };
  if (d === m.overlapper) return { x: m.side * 28, y: clamp(b.y - 7, -HALF_L + 5, HALF_L), sprint: true };
  if (d === m.arriver) {
    // the late run: wait outside the box, arrive on the penalty spot as the ball goes wide and deep
    const deep = b.y < -HALF_L + 22 && Math.abs(b.x) > 6;
    return { x: -m.side * 2, y: deep ? -HALF_L + 12 : Math.max(-HALF_L + 22, b.y + 2), sprint: true };
  }
  const role = roleOf(w, d);
  if (m.kind === 'counter' && (role === 'ST' || role === 'W' || role === 'AM')) {
    // everyone forward goes: channels either side of the striker
    const lane = role === 'ST' ? 0 : role === 'AM' ? 4 : Math.sign(d.x || 1) * 14;
    return { x: lane, y: clamp(Math.min(b.y - 14, line - 4), -HALF_L + 8, HALF_L), sprint: true };
  }
  if (m.kind === 'cross' || (m.kind === 'overload' && b.y < -HALF_L + 30)) {
    if (role === 'ST') return { x: m.side * 3, y: -HALF_L + 7, sprint: true }; // near post
    if (role === 'W' && Math.sign(d.x) !== m.side) return { x: -m.side * 6, y: -HALF_L + 8, sprint: true }; // far post
  }
  if (m.kind === 'overload' && role === 'ST') return { x: m.side * 7, y: clamp(b.y - 12, -HALF_L + 8, HALF_L), sprint: false };
  return null;
}

/** pick a move now and then, and play the pass the move is built for; true = he's played it */
function attackMoves(w: World, c: Player, pressure: number, composure: number) {
  const b = w.ball;
  const S = sys(w);
  const W = S.moves;
  const others = w.opp.filter((o) => o !== c);
  const line = lastLineY(w);
  const fastest = (list: Player[]) => list.sort((p1, p2) => topSpeed(p2) - topSpeed(p1))[0] ?? null;

  // 1. the cutback: down at the byline, wide of the posts → back to the man arriving, first time
  //    (the best chance there is: the defenders are facing their own goal)
  if (c.y < -HALF_L + 13 && Math.abs(c.x) > 6) {
    // a short pull-back: only a man right in the lane can stop it
    const t = others.filter((o) => o.y > c.y + 2 && o.y < -HALF_L + 20 && Math.abs(o.x) < 12 && !laneBlocked(w, c.x, c.y, o.x, o.y) && w.team.every((m) => len(m.x - o.x, m.y - o.y) > 1.8))
      .sort((o1, o2) => Math.abs(o1.x) - (roleOf(w, o1) === 'ST' ? 6 : 0) - (Math.abs(o2.x) - (roleOf(w, o2) === 'ST' ? 6 : 0)))[0];
    if (t && (c.y < -HALF_L + 8 || rand(w) < 0.4)) {
      oppPass(w, c, t); w.oneTouchFor = t;
      w.moveCounts.cutback = (w.moveCounts.cutback ?? 0) + 1; w.moveLabel = 'CUTBACK'; w.moveLabelT = 2;
      return true;
    }
  }
  // 2. a cross from wide in the final third
  // (an overload out wide ends in a cross only for a side that crosses; the others work it inside or
  //  pull it back)
  const ovl = w.oppMove?.kind === 'overload' && W.cross >= 0.3;
  const isoCross = w.oppMove?.kind === 'isolation' && W.cross >= 0.5; // a crossing side's winger, once isolated, gets it in
  if (Math.abs(c.x) > 17 && c.y < -HALF_L + (ovl ? 12 : 30) && (w.oppMove?.kind === 'cross' || ovl || isoCross ||
      // (decided every half second, not every frame: a wide man lingering out there doesn't make any side a crossing side)
      (Math.round(w.oppHeldT * 60) % 30 === 0 && rand(w) < W.cross * 0.6))) {
    const box = others.filter((o) => o.y < -HALF_L + 16 && Math.abs(o.x) < 14);
    const t = box.sort((o1, o2) => o2.profile.attrs.heading + (roleOf(w, o2) === 'ST' ? 4 : 0) - o1.profile.attrs.heading - (roleOf(w, o1) === 'ST' ? 4 : 0))[0];
    if (t && w.oppHeldT > 0.4) {
      const err = at11(c.profile.attrs.crossing, 3, 1.5, 0.6) * (has(c, 'Whipped Crosser') ? 0.6 : 1);
      oppPass(w, c, t, true, { x: t.x + (rand(w) - 0.5) * err, y: t.y + (rand(w) - 0.5) * err });
      w.moveCounts.crossBall = (w.moveCounts.crossBall ?? 0) + 1;
      if (!w.oppMove || w.oppMove.kind !== 'cross') startMove(w, 'cross', 3, Math.sign(c.x) || 1, {});
      return true;
    }
  }
  // 3. a runner is going in behind: slide it into his path
  const m = w.oppMove;
  if (m && m.runner && m.runner !== c && (m.kind === 'blind' || m.kind === 'rotation' || m.kind === 'counter')) {
    const r = m.runner;
    if (r.y < line + 5 && r.y < c.y - 6) {
      const lead = 4 + Math.max(0, len(r.vx, r.vy) - 5) * 0.4;
      const px = clamp(r.x + (r.vx / (len(r.vx, r.vy) || 1)) * lead, -HALF_W + 2, HALF_W - 2);
      const py = Math.max(r.y - lead, -HALF_L + 5);
      const vision = c.profile.attrs.vision + (has(c, 'Through-Ball Artist') ? 4 : 0);
      if (rand(w) < 0.1 + vision * 0.02) {
        const safe = passSafe(w, c.x, c.y, px, py);
        // through the lines on the ground if it's on; otherwise a dinked ball over the top
        oppPass(w, c, r, !safe, { x: px, y: py });
        w.oppThroughBalls++; w.lastThrough = { side: 'them', p: r, t: w.t };
        caughtFacing(w.team, r, -1);
        w.moveCounts.through = (w.moveCounts.through ?? 0) + 1; w.moveLabel = 'THROUGH BALL'; w.moveLabelT = 2;
        return true;
      }
    }
  }
  // 4. switch: your side is crowded, their far winger is alone → long diagonal, then he isolates his man
  if (m && m.kind === 'switch' && m.runner && m.runner !== c) {
    const r = m.runner;
    let near = 99; for (const t of w.team) near = Math.min(near, len(t.x - r.x, t.y - r.y));
    if (near > 5 && len(r.x - c.x, r.y - c.y) > 18) {
      oppPass(w, c, r, true);
      startMove(w, 'isolation', 5, Math.sign(r.x) || 1, { runner: r });
      return true;
    }
  }
  // 5. rotation: the striker has dropped short of your line → give it to him, the runner goes beyond
  if (m && m.kind === 'rotation' && m.dropper && m.dropper !== c && pressure > 2) {
    const dpr = m.dropper;
    if (len(dpr.x - c.x, dpr.y - c.y) < 22 && passSafe(w, c.x, c.y, dpr.x, dpr.y)) { oppPass(w, c, dpr); return true; }
  }

  // start a new move?
  const fwd = others.filter((o) => ['W', 'ST', 'AM'].includes(roleOf(w, o)));
  // just won it, in their own half, against a defence that isn't set → counter (decided on the first touch)
  if (!w.oppMove && w.oppHeldT < 1.0 && !w.oppCounterChecked) {
    w.oppCounterChecked = true;
    let behindBall = 0; for (const t of w.team) if (t.y < c.y) behindBall++;
    // "unsorted": few of yours behind the ball, or your back line caught high up the pitch
    if (c.y > -12 && (behindBall <= Math.ceil(w.team.length * 0.7) || lastLineY(w) > -15) && rand(w) < W.counter) {
      startMove(w, 'counter', 6, Math.sign(c.x) || 1, { runner: fastest(fwd.filter((o) => o.y < c.y)) });
      return false;
    }
  }
  // patient sides build first: a few passes before they go for a move
  if (!w.oppMove && w.oppHeldT >= composure && w.seqPasses >= (S.vertical < 0.3 ? 3 : 0)) {
    if (c.y < 22 && rand(w) < 0.03) {
      // which move: weighted by the system
      const side = Math.sign(b.x) || 1;
      let near = 0, far = 0;
      for (const t of w.team) { if (Math.abs(t.x - b.x) < 15 && Math.abs(t.y - b.y) < 20) near++; }
      const farW = fwd.filter((o) => roleOf(w, o) === 'W' && Math.sign(o.x) !== side)[0] ?? null;
      if (farW) { for (const t of w.team) if (len(t.x - farW.x, t.y - farW.y) < 10) far++; }
      const options: [MoveKind, number][] = [
        ['blind', W.blind], ['rotation', W.rotation], ['overload', W.overload],
        ['switch', farW && near >= 4 && far <= 1 ? W.switch * 2 : 0], ['cross', Math.abs(b.x) > 12 ? W.cross : 0],
      ];
      let tot = 0; for (const [, v] of options) tot += v;
      let u = rand(w) * tot, kind: MoveKind = 'blind';
      for (const [k, v] of options) { if (u < v) { kind = k; break; } u -= v; }
      const st = others.find((o) => roleOf(w, o) === 'ST') ?? null;
      const am = others.find((o) => roleOf(w, o) === 'AM') ?? null;
      const cm = others.find((o) => roleOf(w, o) === 'DM' && o !== am) ?? null;
      if (kind === 'blind') {
        // the blind-side runner: a winger or the striker, the quickest of them, starting from wide of your centre-back
        startMove(w, 'blind', 4, side, { runner: fastest(fwd.filter((o) => roleOf(w, o) !== 'AM')) });
      } else if (kind === 'rotation') {
        startMove(w, 'rotation', 5, side, { dropper: st, runner: farW ?? fastest(fwd.filter((o) => o !== st)) });
      } else if (kind === 'overload') {
        const fb = others.find((o) => roleOf(w, o) === 'FB' && Math.sign(o.x) === side) ?? null;
        // the No. 10 on the ball side stacks the half-space; the other central man makes the late run for the cutback
        const ams = others.filter((o) => roleOf(w, o) === 'AM').sort((o1, o2) => Math.abs(o1.x - side * 12) - Math.abs(o2.x - side * 12));
        const over = ams[0] ?? am;
        const late = ams[1] ?? cm;
        startMove(w, 'overload', 9, side, { overloader: over, overlapper: fb, arriver: late });
      } else if (kind === 'switch') {
        startMove(w, 'switch', 3, side, { runner: farW });
      } else {
        startMove(w, 'cross', 5, side, { arriver: cm });
      }
    }
  }
  return false;
}


// ---------------------------------------------------------------------------------------------
// Substitutions (Law 3): up to five changes, made in no more than three stoppages (changes at half
// time don't count as one). A change asked for is made at the next stoppage: the ball out of
// play, a foul, a goal, or half time. A man who comes off can't come back on, and a sent-off man
// can't be replaced. The new man takes the place in the shape of the one he replaces, and comes
// on at the halfway line.
// ---------------------------------------------------------------------------------------------

/** the ball's dead: the referee lets a change happen now */
export function canSubNow(w: World) {
  if (!w.match || w.phase === 'full') return false;
  if (w.phase === 'break') return true;
  // (a set piece being got ready is still a dead ball: the change is made before it's taken)
  return (w.resetT > 0 || !!w.restart || !!w.throwIn || !!w.setPiece) && w.penLive !== 2;
}

/** why a change isn't allowed, or null if it is (not counting the wait for a stoppage) */
export function subProblem(w: World, side: Side, off: Player | 'gk', on: PlayerProfile): string | null {
  const st = w.subs[side];
  const pendingN = st.pending.length;
  if (st.used + pendingN >= MAX_SUBS) return `all ${MAX_SUBS} changes made`;
  if (!st.bench.includes(on) || st.pending.some((q) => q.on === on)) return `${on.name} isn't on the bench`;
  if (off !== 'gk' && !(side === 'us' ? w.team : w.opp).includes(off) && !st.injured.includes(off)) return 'he isn\'t on the pitch';
  if (st.pending.some((q) => q.off === off)) return 'already coming off';
  const atBreak = w.phase === 'break';
  if (!atBreak && st.windows >= MAX_WINDOWS && st.windowAt !== stoppageId(w)) return `no stoppages left for changes (${MAX_WINDOWS} used)`;
  return null;
}

/** ask for a change (made at the next stoppage); returns the reason it can't be, or null */
export function requestSub(w: World, side: Side, off: Player | 'gk', on: PlayerProfile): string | null {
  const why = subProblem(w, side, off, on);
  if (why) return why;
  w.subs[side].pending.push({ off, on });
  return null;
}

/** take back a change that hasn't been made yet */
export function cancelSub(w: World, side: Side, i: number) { w.subs[side].pending.splice(i, 1); }

/** a stoppage's identity: changes made in the same dead ball are one window */
function stoppageId(w: World) {
  const dead = canSubNow(w);
  const r = (w.stopId ??= { id: 0, dead: false });
  if (dead && !r.dead) r.id++;
  r.dead = dead;
  return r.id;
}

function substitutions(w: World) {
  const id = stoppageId(w);
  for (const side of ['us', 'them'] as Side[]) {
    if (side === 'them' || w.autoSubsUs) manager(w, side);
    const st = w.subs[side];
    if (!st.pending.length || !canSubNow(w)) continue;
    const atBreak = w.phase === 'break';
    const newWindow = !atBreak && st.windowAt !== id;
    if (newWindow && st.windows >= MAX_WINDOWS) { st.pending = []; continue; }
    let made = 0;
    for (const q of [...st.pending]) {
      st.pending.splice(st.pending.indexOf(q), 1);
      if (st.used >= MAX_SUBS || !st.bench.includes(q.on)) continue;
      if (q.off !== 'gk' && !(side === 'us' ? w.team : w.opp).includes(q.off) && !st.injured.includes(q.off)) continue;
      // (not the man about to take the set piece: that one waits for the next stoppage)
      if (q.off !== 'gk' && (w.setPiece?.taker === q.off || w.throwIn?.taker === q.off)) { st.pending.push(q); continue; }
      makeSub(w, side, q.off, q.on);
      made++;
    }
    if (made && newWindow) { st.windows++; st.windowAt = id; }
  }
}

function makeSub(w: World, side: Side, off: Player | 'gk', on: PlayerProfile) {
  const st = w.subs[side];
  st.bench.splice(st.bench.indexOf(on), 1);
  st.used++;
  const minute = w.phase === 'break' ? 'HT' : clockLabel(w).min;
  const surname = (n: string) => n.split(' ').slice(-1)[0].toUpperCase();
  if (off === 'gk') {
    const k = side === 'us' ? w.homeKeeper : w.keeper;
    if (!k) return;
    st.log.push({ minute, off: { num: 1, name: k.profile.name }, on: { num: on.shirt ?? 1, name: on.name }, keeper: true });
    k.profile = on; k.ph = physicsFor(on);
    w.events.push('sub');
    say(w, `${side === 'us' ? 'TFC' : w.oppShort} CHANGE · ${surname(on.name)} ON · KEEPER OFF`, 2.2);
    return;
  }
  const list = side === 'us' ? w.team : w.opp;
  const ph = physicsFor(on);
  const p: Player = {
    ...off, num: on.shirt ?? off.num, slot: off.slot, fit: 1, profile: on, ph, energy: ph.staminaSec, turnHeat: 0,
    vx: 0, vy: 0, kickAnim: 0, touchAnim: 0, volleyAnim: 0, headerAnim: 0, throwHold: false, throwAnim: 0, why: 'on',
    tackleCool: 0, stunT: 0, slideAnim: 0, tried: -1, jockeyT: 0, yellow: false, containT: 0,
    // (he's fresh: not the injured man's injury or limp)
    downT: undefined, limpT: undefined,
  };
  // he comes on at the halfway line, on the near touchline (the benches are on your left)
  // (two on together come on a few metres apart)
  p.x = -HALF_W + 0.5; p.y = (st.used % 2 ? 1 : -1) * (1 + (st.used >> 1) * 2.5); p.tgtX = p.x; p.tgtY = p.y;
  // (replacing a man who's been helped off injured: the side is back to its full number)
  if (st.injured.includes(off)) { st.injured.splice(st.injured.indexOf(off), 1); list.push(p); }
  else list[list.indexOf(off)] = p;
  st.off.push(off);
  st.log.push({ minute, off: { num: off.num, name: off.profile.name }, on: { num: p.num, name: on.name }, keeper: false });
  // he walks off to the bench
  off.x = -HALF_W - 3 - st.off.length * 0.8; off.y = (side === 'us' ? -1 : 1) * 4; off.vx = off.vy = 0;
  // nothing in the game still points at the man who's gone (a set piece being set up: he takes
  // the other's spot in it)
  const sp = w.setPiece;
  if (sp) {
    const at = sp.spots.get(off);
    if (at) { sp.spots.delete(off); sp.spots.set(p, at); }
    for (const [k, v] of [...sp.marks]) {
      if (k === off) { sp.marks.delete(k); sp.marks.set(p, v); }
      else if (v === off) sp.marks.set(k, p);
    }
    const wi = sp.wall.indexOf(off);
    if (wi >= 0) sp.wall[wi] = p;
  }
  const ti = w.throwIn;
  if (ti) {
    const r = ti.runners.get(off);
    if (r !== undefined) { ti.runners.delete(off); ti.runners.set(p, r); }
    for (const [k, v] of [...ti.markers]) { if (k === off) { ti.markers.delete(k); ti.markers.set(p, v); } else if (v === off) ti.markers.set(k, p); }
    if (ti.aim === off) ti.aim = p;
  }
  if (w.player === off) { w.player = p; w.switchCool = 0.4; }
  if (w.passTarget === off) w.passTarget = null;
  if (w.oppPassTarget === off) w.oppPassTarget = null;
  if (w.oppCarrier === off) w.oppCarrier = null;
  if (w.kicker === off) w.kicker = null;
  if (w.throwBan === off) w.throwBan = null;
  if (w.fouled?.p === off) w.fouled = null;
  if (w.lastOppShooter === off) w.lastOppShooter = null;
  if (w.lastOppPasser === off) w.lastOppPasser = null;
  w.runBehind = null; w.thirdMan = null; w.oppMove = null;
  w.manMarks.clear();
  w.events.push('sub');
  say(w, `${side === 'us' ? 'TFC' : w.oppShort} CHANGE · #${p.num} ${surname(on.name)} ON · #${off.num} ${surname(off.profile.name)} OFF`, 2.2);
}

/** the role a position in the shape is played as */
const asPos = (r: string): Position => (['CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST'].includes(r) ? r as Position : 'CM');
/** how well a bench player fits a role: 2 his position, 1 a neighbouring one, 0 a stretch */
export function fitsRole(on: PlayerProfile, role: string) {
  const pos = on.pos ?? [];
  if (pos.includes(asPos(role))) return 2;
  const near: Record<string, string[]> = { CB: ['FB', 'DM'], FB: ['CB', 'W'], DM: ['CM', 'CB'], CM: ['DM', 'AM'], AM: ['CM', 'W', 'ST'], W: ['AM', 'FB', 'ST'], ST: ['AM', 'W'] };
  return pos.some((x) => (near[asPos(role)] ?? []).includes(x)) ? 1 : 0;
}

/**
 * The manager on the touchline: from the hour he brings on fresh legs for the tiredest, takes off
 * a booked defender before he gets sent off, and chases the game (a forward for a midfielder) when
 * behind late on, or shores it up (a holding man or a defender for a forward) when ahead. Changes
 * come in twos when he can, and he keeps one for an emergency until the last ten minutes.
 */
function manager(w: World, side: Side) {
  if (w.phase !== 'play' && w.phase !== 'break') return;
  const st = w.subs[side];
  if (st.used >= MAX_SUBS || !st.bench.length) return;
  // an injured man helped off: straight away, the best fit for his place
  for (const inj of st.injured) {
    if (st.pending.some((q) => q.off === inj)) continue;
    const role = playerRole(w, side, inj);
    const q = st.bench.filter((b) => !(b.pos ?? []).includes('GK') && !st.pending.some((x) => x.on === b)).sort((a, b) => fitsRole(b, role) - fitsRole(a, role))[0];
    if (q) requestSub(w, side, inj, q);
  }
  if (st.pending.length) return;
  const min = (w.clock / w.halfLen) * 45;
  // he looks at it once a minute or so (and at half time)
  // (at half time: once)
  const tick = w.phase === 'break' ? -w.half : Math.floor(min);
  const seen = st.seenTick ?? -99;
  if (tick === seen) return;
  st.seenTick = tick;
  if (min < 55 && w.phase !== 'break') return;
  if (st.windows >= MAX_WINDOWS && w.phase !== 'break') return;
  const list = (side === 'us' ? w.team : w.opp).filter((p) => !st.pending.some((q) => q.off === p));
  const goalDiff = side === 'us' ? w.goals - w.against : w.against - w.goals;
  const keep = min < 80 ? 1 : 0; // one kept back for an injury, until late
  let room = MAX_SUBS - st.used - keep;
  const plan: { off: Player; on: PlayerProfile }[] = [];
  const used = new Set<PlayerProfile>();
  const best = (role: string, pref?: (q: PlayerProfile) => number) => st.bench.filter((q) => !used.has(q) && !(q.pos ?? []).includes('GK'))
    .map((q) => ({ q, v: fitsRole(q, role) * 3 + (pref ? pref(q) : 0) })).sort((a, b) => b.v - a.v)[0];
  const role = (p: Player) => playerRole(w, side, p);
  // 1. tired legs: anyone well down on fitness, tiredest first
  for (const p of [...list].sort((a, b) => a.fit - b.fit)) {
    if (room <= 0 || plan.length >= 2) break;
    if (p.fit > (min > 70 ? 0.82 : 0.76)) break;
    const b = best(role(p));
    if (b && b.v >= 3) { plan.push({ off: p, on: b.q }); used.add(b.q); room--; }
  }
  // 2. a booked defender or holding man, from the hour, before he goes in once too often
  for (const p of list) {
    if (room <= 0 || plan.length >= 2 || plan.some((x) => x.off === p)) continue;
    if (p.yellow && ['CB', 'FB', 'DM'].includes(role(p)) && min > 60) {
      const b = best(role(p));
      if (b && b.v >= 3) { plan.push({ off: p, on: b.q }); used.add(b.q); room--; }
    }
  }
  // 3. chasing it: behind from the 65th, a forward on for a midfielder
  if (room > 0 && plan.length < 2 && goalDiff < 0 && min > 65) {
    const mid = list.filter((p) => ['DM', 'CM'].includes(role(p)) && !plan.some((x) => x.off === p)).sort((a, b) => a.fit - b.fit)[0];
    const fwd = st.bench.filter((q) => !used.has(q) && (q.pos ?? []).some((x) => x === 'ST' || x === 'AM' || x === 'W'))
      .sort((a, b) => b.attrs.finishing - a.attrs.finishing)[0];
    if (mid && fwd) { plan.push({ off: mid, on: fwd }); used.add(fwd); room--; }
  }
  // 4. seeing it out: ahead from the 75th, a holding man or a defender on for a forward
  if (room > 0 && plan.length < 2 && goalDiff > 0 && min > 75) {
    const fwd = list.filter((p) => ['ST', 'W', 'AM'].includes(role(p)) && !plan.some((x) => x.off === p)).sort((a, b) => a.fit - b.fit)[0];
    const def = st.bench.filter((q) => !used.has(q) && (q.pos ?? []).some((x) => x === 'DM' || x === 'CB'))[0];
    if (fwd && def) { plan.push({ off: fwd, on: def }); used.add(def); room--; }
  }
  for (const x of plan) requestSub(w, side, x.off, x.on);
}


// ---------------------------------------------------------------------------------------------
// Injuries. A foul can hurt (a slide or a challenge from behind more often): usually a knock he
// runs off, limping for a while and a bit more tired; sometimes he can't carry on. Then the
// referee holds the restart while he's treated, he's helped off, and his side plays a man short
// until he's replaced (the change counts like any other). Tired legs sprinting can pull up with a
// strain too: always a knock.
// ---------------------------------------------------------------------------------------------
/** a hard (fair) challenge can leave a knock too */
function tackleKnock(w: World, c: Player, slide: boolean) {
  if (rand(w) < (slide ? 0.15 : 0.08)) knock(w, c);
}

function maybeInjure(w: World, p: Player, side: Side, slide: boolean) {
  const r = rand(w);
  const chance = slide ? 0.3 : 0.18;
  if (r >= chance) return;
  if (r < chance * 0.4 && (side === 'us' ? w.team : w.opp).length > 7) badInjury(w, p);
  else knock(w, p);
}

/** a bad one: down, treated, helped off (exported for the tests) */
export function badInjury(w: World, p: Player) {
  const side: Side = w.team.includes(p) ? 'us' : 'them';
  {
    p.downT = 3.2;
    w.resetT = Math.max(w.resetT, 3.4);
    w.events.push('injury');
    injuryNews.set(w, { p, side });
    say(w, `INJURY · #${p.num} ${p.profile.name.split(' ').slice(-1)[0].toUpperCase()} CAN'T CARRY ON`, 3);
  }
}

function knock(w: World, p: Player) {
  p.limpT = 25 * (w.halfLen / 150);
  p.fit = Math.max(0.35, p.fit - 0.12);
  w.events.push('knock');
  say(w, `#${p.num} ${p.profile.name.split(' ').slice(-1)[0].toUpperCase()} TAKES A KNOCK`, 1.6);
}

/** the last bad injury (for the pictures and your team sheet) */
export const injuryNews = new WeakMap<World, { p: Player; side: Side }>();

function injuries(w: World) {
  for (const side of ['us', 'them'] as Side[]) {
    const list = side === 'us' ? w.team : w.opp;
    for (const p of [...list]) {
      if (p.limpT && p.limpT > 0) p.limpT -= DT;
      // a strain: sprinting on tired legs
      if (w.phase === 'play' && p.fit < 0.68 && len(p.vx, p.vy) > p.ph.runSpeed * 0.9 && !(p.limpT && p.limpT > 0)) {
        if (rand(w) < DT * 0.004 * (0.68 - p.fit) / 0.3 * (150 / w.halfLen)) knock(w, p);
      }
      if (p.downT && p.downT > 0) {
        p.downT -= DT;
        if (p.downT <= 0) helpOff(w, p, side);
      }
    }
  }
}

function helpOff(w: World, p: Player, side: Side) {
  const list = side === 'us' ? w.team : w.opp;
  const i = list.indexOf(p);
  if (i < 0) return;
  list.splice(i, 1);
  w.subs[side].injured.push(p);
  if (w.oppCarrier === p) w.oppCarrier = null;
  if (w.passTarget === p) w.passTarget = null;
  if (w.oppPassTarget === p) w.oppPassTarget = null;
  if (w.fouled?.p === p) w.fouled = null;
  if (w.player === p) {
    let best = list[0], bd = Infinity;
    for (const t of list) { const d = len(t.x - w.ball.x, t.y - w.ball.y); if (d < bd) { bd = d; best = t; } }
    w.player = best;
  }
  w.manMarks.clear();
  p.x = -HALF_W - 4; p.y = (side === 'us' ? -1 : 1) * 6; p.vx = p.vy = 0;
  w.events.push('injuredOff');
  injuryNews.set(w, { p, side });
}

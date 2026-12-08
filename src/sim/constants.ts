// All simulation units are metres and seconds.
// Pitch coordinates: x runs across the pitch (-34..34), y runs along it (-52.5..52.5).
// The player attacks towards +y. z is height above the grass.

export const PITCH = {
  width: 68,
  length: 105,
  goalWidth: 7.32,
  goalHeight: 2.44,
} as const;

export const HALF_W = PITCH.width / 2;
export const HALF_L = PITCH.length / 2;
/** how far the net runs back behind the goal line */
export const NET_DEPTH = 1.8;
/** collision radius of the ball */
export const BALL_R = 0.11;

/** Fixed simulation step: 60 Hz. Deterministic, which later makes replays and online play easy. */
export const DT = 1 / 60;
export const GRAVITY = 9.81;

/**
 * Everything that decides how the game *feels*. Press G in the game to tune these live.
 */
export const tuning = {
  // movement
  runSpeed: 7.6, // m/s top speed
  accel: 9, // how quickly the player reaches the stick direction (higher = snappier)
  turnRate: 14, // how quickly the facing direction follows the stick

  // dribbling: the ball is not glued to the feet, it is pushed ahead
  dribbleRange: 0.8, // touch distance
  dribblePush: 1.28, // ball speed = player speed x this, after each touch
  dribbleAhead: 0.62, // where the ball sits in front of the feet on a touch
  dribbleSpeed: 0.92, // top speed with the ball at your feet (x your top speed); knock it ahead and you sprint at full

  // kicking: tap = pass, hold = shot
  tapTime: 0.2, // presses shorter than this are passes
  shotRange: 35, // a held button only shoots within this distance of the goal...
  shotAngle: 60, // ...and when you're pointing within this many degrees of it
  shotWide: 7, // ...on a line that reaches the goal line within this many metres of a post
  tapInRange: 18, // within this distance, a short press at goal is a placed finish
  tapInSpeed: 16, // m/s from point-blank (a bit more from further out)
  finishAssist: 0.35, // 0..1: pulls an aim near a post just inside it (never switches sides)
  finishPullRange: 2, // metres outside the post where that pull still applies
  finishError: 0.015, // radians of scuff on every finish (grows with distance and speed)
  shotErrorAt20: 0.1, // extra scuff (radians) on a strike from 20 m; it grows with the square of the distance (small from 11 m, big from 30)
  maxHold: 0.5, // hold longer than this and the shot fires automatically
  passSpeed: 13, // a pass into space (nobody in front of you)
  passAssistAngle: 32, // degrees either side of your stick to look for a teammate
  passFallbackAngle: 60, // if nobody's in the main cone, look this wide
  passMaxRange: 45,
  passArriveSpeed: 6, // m/s the ball still has when it reaches him
  passLead: 0.7, // how far ahead of a forward run to play it (1 = exactly where he'll be)
  passMaxLead: 3, // never lead by more than this many metres
  longPassRange: 28, // longer than this: lofted
  looseSpeed: 5, // a kicked ball rolling slower than this is a loose ball again
  switchMargin: 0.3, // seconds closer another player must be before control jumps to him
  defSwitchMargin: 0.25, // when they have it: how much sooner another man must be able to get in the way
  crossHeight: 1.65, // a cross from the wing arrives at about this height

  // volleys & headers: press as a high ball reaches you
  volleyMinHeight: 0.45, // below this it's an ordinary kick
  headerHeight: 1.35, // at or above this it's a header
  volleyReach: 1.05,
  volleyBuffer: 0.22, // a press this early still counts
  volleySpeed: 28,
  headerSpeed: 21,
  passLift: 0.4,
  shotSpeed: 27,
  shotLiftMin: 3.4,
  shotLiftMax: 7.6,
  noTouchAfterKick: 0.25,

  // aftertouch: steer after the kick
  aftertouchWindow: 0.5, // seconds after a kick that the stick still bends the ball
  aftertouchCurve: 55, // sideways bend strength (m/s² of spin added per second of input)
  aftertouchLift: 7, // pull back = lift
  aftertouchDip: 3, // push forward = dip (gentle, since you're often still holding forward from the run-up)

  // ball physics
  groundFriction: 4.2, // m/s² rolling deceleration
  airDrag: 0.12,
  bounce: 0.5,
  spinDecayAir: 0.5,
  spinDecayGround: 1.5,

  // goalkeeper
  keeperSpeed: 3.6, // shuffling across the line
  keeperReaction: 0.26, // seconds before he reacts to a shot
  keeperReach: 0.7, // standing reach either side
  keeperBodyReach: 0.55, // before he's reacted to a close-range finish, only his body counts
  keeperDiveSpeed: 6,
  keeperDiveReach: 0.7,
  keeperDiveAcross: 1.5, // the most ground a dive covers (body), before his arms
  keeperReadjust: 1.0, // m/s: how fast he corrects his read as a shot bends
  keeperDiveLead: 0.07, // how much earlier than strictly needed he leaves his feet
  keeperCatchSpeed: 19, // harder shots are parried, not held
  keeperRushSpeed: 6.8, // m/s when he comes off his line for a loose ball
  keeperSweepDepth: 19, // how far out (from the goal line) he'll come for loose balls
  keeperRushMargin: 0.1, // seconds: he only goes if he'll win the race by at least this
  keeperClaimReach: 0.9,
  keeperRespectTouch: 1.8, // a ball this close to your player is yours, not a loose ball

  // camera
  camHeight: 30,
  camBack: 10,
};

export type Tuning = typeof tuning;

// Player profiles: body + attributes (1–20) + style + traits → the physics values the sim uses.
// See "Topdown FC — Player Styles & Physics" for the design. Rating 11 reproduces the global
// `tuning` values exactly, so a squad of 11s plays like the game did before profiles.
import { tuning } from './constants';

export type Foot = 'L' | 'R';

export interface Body {
  /** metres */
  height: number;
  /** kg */
  mass: number;
  foot: Foot;
  /** 1–5 stars */
  weakFoot: 1 | 2 | 3 | 4 | 5;
}

export interface Attrs {
  pace: number; acceleration: number; agility: number; strength: number; jumping: number; stamina: number;
  ballControl: number; passing: number; vision: number; crossing: number; shotPower: number;
  finishing: number; heading: number; tackling: number;
  positioning: number; workRate: number;
}

export interface GkAttrs { reflexes: number; diving: number; handling: number; rushing: number }

export const STYLES = [
  'Shot-Stopper', 'Sweeper Keeper', 'Ball-Playing Keeper',
  'Stopper', 'Cover Defender', 'Ball-Playing Defender', 'Aerial Dominator', 'Wide Centre-Back',
  'Defensive Full-back', 'Attacking Wing-back', 'Inverted Full-back', 'Full-back Finisher',
  'Anchor', 'Destroyer', 'Deep-lying Playmaker',
  'Box-to-Box', 'Orchestrator', 'Channel Runner', 'Long Ranger',
  'Classic No. 10', 'Shadow Striker', 'Free Role',
  'Traditional Winger', 'Inside Forward', 'Speedster', 'Wide Playmaker', 'Two-way Winger',
  'Poacher', 'Advanced Striker', 'Target Man', 'False Nine', 'Pressing Forward',
] as const;
export type Style = (typeof STYLES)[number];

export type TraitName =
  | 'Finesse Finisher' | 'Power Striker' | 'Chip Master' | 'Long Ranger' | 'Acrobat' | 'Aerial Threat' | 'Volley Specialist'
  | 'Through-Ball Artist' | 'Whipped Crosser' | 'Long Ball' | 'Tiki-Taka'
  | 'Rapid' | 'Technical' | 'First Touch' | 'Shield'
  | 'Quick Step' | 'Engine' | 'Bruiser'
  | 'Slide Tackler' | 'Interceptor' | 'Jockey' | 'Blocker'
  | 'Cross Claimer' | 'Rush Out' | 'Far Reach' | 'Distributor'
  | 'Long Throw';

export interface Trait { name: TraitName; plus?: boolean }

export interface PlayerProfile {
  name: string;
  style: Style;
  body: Body;
  attrs: Attrs;
  gk?: GkAttrs;
  traits: Trait[];
  /** skin and hair colours for the 3D model */
  look?: { skin: number; hair: number };
  /** a substitute's shirt number (the starters wear their slot's number) */
  shirt?: number;
  /** the positions he can play (a substitute's; the starters play their slot) */
  pos?: Position[];
  /** his age in years (when not given, worked out from his game: see ageOf) */
  age?: number;
}

/**
 * How old he is. Set on the profile, or worked out from his game, the same every time: the quick
 * ones (pace, acceleration) tend to be young, the ones who live on reading the game (positioning,
 * vision) with the legs gone tend to be older, keepers and the old-fashioned roles (an Anchor, a
 * Stopper, a Target Man) older still; his name settles the rest. 17 to 36.
 */
export function ageOf(p: PlayerProfile): number {
  if (p.age) return p.age;
  let h = 17;
  for (const ch of p.name) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const a = p.attrs;
  let age = 21 + (h % 11); // (21–31 to start with)
  const legs = (a.pace + a.acceleration) / 2, head = (a.positioning + a.vision) / 2;
  if (legs >= 15) age -= 3; else if (legs >= 13) age -= 1;
  if (head >= 15 && legs <= 11) age += 4; else if (head >= 14) age += 1;
  if (p.gk) age += 2;
  const OLD = ['Anchor', 'Stopper', 'Target Man', 'Sweeper Keeper', 'Shot-Stopper', 'Orchestrator', 'Classic No. 10'];
  const YOUNG = ['Speedster', 'Inside Forward', 'Attacking Wing-back', 'Shadow Striker'];
  if (OLD.includes(p.style)) age += 2;
  if (YOUNG.includes(p.style)) age -= 2;
  return Math.max(17, Math.min(36, age));
}

export type Position = 'GK' | 'CB' | 'FB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST';

/** Everything the sim reads per player. Built from the profile + the live global tuning. */
export interface Phys {
  runSpeed: number; accel: number; turnRate: number;
  heavyTouchSpeed: number; staminaSec: number;
  headerTop: number; jump: number;
  dribblePush: number; dribbleRange: number; firstTouchPush: number;
  passError: number; passAssistAngle: number; passFallbackAngle: number; passMaxRange: number; passMaxLead: number;
  crossError: number; crossSpeedMax: number;
  shotSpeed: number; volleySpeed: number; tapInSpeed: number; headerSpeed: number; headerError: number;
  finishError: number; finishAssist: number; curlMul: number; shotRange: number; volleyReach: number;
  /** volleys: lowest ball he'll strike (m), how far out a volley at goal is still a shot (m), how forgiving the timing is (m off the sweet spot) */
  volleyMin: number; volleyRange: number; volleyWindow: number;
  foot: Foot; weakFootMul: number;
  // goalkeeper
  reaction: number; diveSpeed: number; diveReach: number; standReach: number; catchSpeed: number;
  sweepDepth: number; rushSpeed: number; claimReach: number; aerialMarginBonus: number;
}

/** Piecewise-linear through three anchors: rating 1 → lo, 11 → mid, 20 → hi. */
export const at = (a: number, lo: number, mid: number, hi: number) => {
  const r = Math.max(1, Math.min(20, a));
  return r <= 11 ? lo + ((mid - lo) * (r - 1)) / 10 : mid + ((hi - mid) * (r - 11)) / 9;
};

const has = (p: PlayerProfile, n: TraitName) => p.traits.find((t) => t.name === n);

export const BASE_HEIGHT = 1.8;
export const BASE_KEEPER_HEIGHT = 1.89;
export const BASE_MASS = 75;

export function physicsFor(p: PlayerProfile): Phys {
  const a = p.attrs;
  const T = tuning;
  const massMul = Math.pow(BASE_MASS / p.body.mass, 0.25);
  const ff = has(p, 'Finesse Finisher'), ps = has(p, 'Power Striker'), lr = has(p, 'Long Ranger');
  const ac = has(p, 'Acrobat'), at2 = has(p, 'Aerial Threat'), wc = has(p, 'Whipped Crosser');
  const rp = has(p, 'Rapid'), te = has(p, 'Technical'), ft = has(p, 'First Touch'), en = has(p, 'Engine');
  const tb = has(p, 'Through-Ball Artist');
  const vs = has(p, 'Volley Specialist');
  const shotMul = at(a.shotPower, 22 / 27, 1, 31 / 27) * (ps ? (ps.plus ? 1.12 : 1.08) : 1);
  const jump = at(a.jumping, 0.25, 0.4, 0.55) + (at2 ? (at2.plus ? 0.2 : 0.12) : 0);
  const g = p.gk ?? { reflexes: 11, diving: 11, handling: 11, rushing: 11 };
  const cc = has(p, 'Cross Claimer'), ro = has(p, 'Rush Out'), fr = has(p, 'Far Reach');
  return {
    runSpeed: T.runSpeed * at(a.pace, 0.87, 1, 1.16),
    accel: T.accel * at(a.acceleration, 0.5, 1, 1.7) * massMul,
    turnRate: T.turnRate * at(a.agility, 9 / 14, 1, 20 / 14) * massMul,
    // above this speed a sharp turn with the ball costs a heavy touch (11 = never at normal top speed)
    heavyTouchSpeed: at(a.agility, 5.6, 7.9, 9.6) + (te ? 1.5 : 0) + (rp ? 3 : 0),
    staminaSec: at(a.stamina, 25, 55, 90) / (en ? (en.plus ? 0.45 : 0.65) : 1),
    jump,
    headerTop: p.body.height + jump + 0.15,
    dribblePush: T.dribblePush * at(a.ballControl, 1.45 / 1.28, 1, 1.12 / 1.28),
    dribbleRange: T.dribbleRange * at(a.ballControl, 0.65 / 0.8, 1, 0.95 / 0.8),
    firstTouchPush: ft ? 0.5 : at(a.ballControl, 2.6, 1.2, 0.7),
    passError: at(a.passing, 0.09, 0, 0),
    passAssistAngle: T.passAssistAngle * at(a.vision, 0.8, 1, 1.05),
    passFallbackAngle: T.passFallbackAngle * at(a.vision, 0.85, 1, 1.05),
    passMaxRange: T.passMaxRange * at(a.vision, 25 / 45, 1, 50 / 45),
    passMaxLead: T.passMaxLead * at(a.vision, 0.7, 1, 1.25) * (tb ? (tb.plus ? 1.8 : 1.5) : 1),
    crossError: at(a.crossing, 0.12, 0, 0) * (wc ? 0.6 : 1),
    crossSpeedMax: 22 * at(a.crossing, 0.75, 1, 1.12) * (wc ? 1.15 : 1),
    shotSpeed: T.shotSpeed * shotMul,
    volleySpeed: T.volleySpeed * Math.sqrt(shotMul) * (vs ? 1.08 : 1),
    tapInSpeed: T.tapInSpeed * Math.sqrt(shotMul),
    headerSpeed: T.headerSpeed * at(a.heading, 15 / 21, 1, 24 / 21) * (at2?.plus ? 1.1 : 1),
    headerError: at(a.heading, 0.2, 0, 0) * (at2 ? 0.7 : 1),
    finishError: T.finishError * at(a.finishing, 0.05 / 0.015, 1, 0.005 / 0.015) * (ff?.plus ? 0.6 : 1),
    finishAssist: T.finishAssist * at(a.finishing, 0.2 / 0.35, 1, 0.5 / 0.35),
    curlMul: ff ? (ff.plus ? 1.5 : 1.3) : 1,
    shotRange: T.shotRange + (lr ? (lr.plus ? 13 : 7) : 0),
    volleyReach: T.volleyReach + (ac ? 0.25 : 0) + (vs ? 0.2 : 0),
    volleyMin: vs ? 0.25 : T.volleyMinHeight,
    volleyRange: vs ? 36 : 30,
    volleyWindow: vs ? 0.9 : 0.6,
    foot: p.body.foot,
    weakFootMul: [0.7, 0.78, 0.85, 0.92, 1][p.body.weakFoot - 1],
    reaction: T.keeperReaction * at(g.reflexes, 0.34 / 0.26, 1, 0.18 / 0.26),
    diveSpeed: T.keeperDiveSpeed * at(g.diving, 4.3 / 6, 1, 8.5 / 6),
    diveReach: T.keeperDiveReach * at(g.diving, 0.5 / 0.7, 1, 1.0 / 0.7) * (p.body.height / BASE_KEEPER_HEIGHT) + (fr ? 0.15 : 0),
    standReach: T.keeperReach * (p.body.height / BASE_KEEPER_HEIGHT),
    catchSpeed: T.keeperCatchSpeed * at(g.handling, 15 / 19, 1, 24 / 19),
    sweepDepth: T.keeperSweepDepth * at(g.rushing, 8 / 19, 1, 24 / 19) + (ro ? 6 : 0),
    rushSpeed: T.keeperRushSpeed * at(g.rushing, 6 / 6.8, 1, 7.6 / 6.8) * (ro ? 1.1 : 1),
    claimReach: T.keeperClaimReach + (cc ? 0.3 : 0),
    aerialMarginBonus: cc ? -0.3 : 0,
  };
}

const ALL = (v: number): Attrs => ({
  pace: v, acceleration: v, agility: v, strength: v, jumping: v, stamina: v,
  ballControl: v, passing: v, vision: v, crossing: v, shotPower: v,
  finishing: v, heading: v, tackling: v, positioning: v, workRate: v,
});

/** A plain average player: every rating 11, average body. Plays exactly like the pre-profile game. */
export function neutralProfile(name = 'Player', style: Style = 'Box-to-Box'): PlayerProfile {
  return { name, style, body: { height: BASE_HEIGHT, mass: BASE_MASS, foot: 'R', weakFoot: 5 }, attrs: ALL(11), traits: [] };
}

export function neutralKeeper(name = 'Keeper'): PlayerProfile {
  return {
    name, style: 'Shot-Stopper', body: { height: BASE_KEEPER_HEIGHT, mass: 86, foot: 'R', weakFoot: 5 },
    attrs: ALL(11), gk: { reflexes: 11, diving: 11, handling: 11, rushing: 11 }, traits: [],
  };
}

const A = (o: Partial<Attrs>): Attrs => ({ ...ALL(11), ...o });

/** Your squad: hand-made, each a clear style. */
export const SQUAD: Record<number, PlayerProfile> = {
  8: {
    name: 'Tomás Reyna', look: { skin: 0xd9a878, hair: 0x2b1a10 }, style: 'Orchestrator',
    body: { height: 1.76, mass: 71, foot: 'R', weakFoot: 4 },
    attrs: A({ passing: 18, vision: 18, ballControl: 16, crossing: 13, pace: 9, acceleration: 10, agility: 13, stamina: 14, finishing: 10, shotPower: 12, heading: 8, positioning: 15 }),
    traits: [{ name: 'Through-Ball Artist', plus: true }, { name: 'First Touch' }],
  },
  7: {
    name: 'Leo Ferrand', look: { skin: 0x8d5a3b, hair: 0x14171c }, style: 'Traditional Winger',
    body: { height: 1.70, mass: 64, foot: 'L', weakFoot: 2 },
    attrs: A({ pace: 18, acceleration: 17, agility: 16, crossing: 17, ballControl: 14, passing: 12, stamina: 15, strength: 7, heading: 6, jumping: 8, finishing: 9, shotPower: 10 }),
    traits: [{ name: 'Rapid' }, { name: 'Whipped Crosser' }],
  },
  11: {
    name: 'Emre Kaya', look: { skin: 0xc98f62, hair: 0x14171c }, style: 'Inside Forward',
    // right-footed on the left: cuts inside onto his stronger foot
    body: { height: 1.75, mass: 70, foot: 'R', weakFoot: 3 },
    attrs: A({ finishing: 16, ballControl: 16, agility: 17, acceleration: 15, pace: 15, shotPower: 15, passing: 12, crossing: 9, heading: 8, strength: 9 }),
    traits: [{ name: 'Finesse Finisher', plus: true }, { name: 'Technical' }],
  },
  9: {
    name: 'Marco Bellini', look: { skin: 0xe8b48a, hair: 0x5a3a1e }, style: 'Poacher',
    body: { height: 1.79, mass: 81, foot: 'R', weakFoot: 4 },
    attrs: A({ finishing: 18, positioning: 17, acceleration: 16, heading: 15, jumping: 14, strength: 15, shotPower: 14, pace: 12, ballControl: 11, passing: 9, vision: 8, stamina: 9, workRate: 7 }),
    traits: [{ name: 'Acrobat' }, { name: 'Aerial Threat' }, { name: 'Volley Specialist' }],
  },
};

export const OPP_KEEPER: PlayerProfile = {
  name: 'Jonas Hallberg', look: { skin: 0xf1c6a0, hair: 0xd9a441 }, style: 'Shot-Stopper',
  body: { height: 1.93, mass: 88, foot: 'R', weakFoot: 3 },
  attrs: A({ pace: 8, acceleration: 9, agility: 12, jumping: 15 }),
  gk: { reflexes: 13, diving: 12, handling: 14, rushing: 8 },
  traits: [{ name: 'Far Reach' }],
};

/**
 * The opposition back line ("Rovers"): three defenders, three different ways of defending.
 *  #4 Stopper   — steps out early and attacks the ball near his box. Wins a lot, fouls a lot.
 *  #5 Cover     — sits deepest, reads the play, cuts out passes; waits for a heavy touch to tackle.
 *  #6 Destroyer — tireless midfield ball-winner: presses everywhere, slides in.
 */
export const OPPONENTS: Record<number, PlayerProfile> = {
  4: {
    name: 'Dario Mancuso', look: { skin: 0xe0ae84, hair: 0x1c1410 }, style: 'Stopper',
    body: { height: 1.88, mass: 85, foot: 'R', weakFoot: 2 },
    attrs: A({ tackling: 17, strength: 17, heading: 16, jumping: 15, positioning: 12, pace: 10, acceleration: 10, agility: 8, ballControl: 8, passing: 8, workRate: 13 }),
    traits: [{ name: 'Bruiser' }, { name: 'Blocker' }],
  },
  5: {
    name: 'Kwame Osei', look: { skin: 0x5e3a24, hair: 0x0e0e10 }, style: 'Cover Defender',
    body: { height: 1.85, mass: 79, foot: 'L', weakFoot: 3 },
    attrs: A({ positioning: 17, pace: 16, acceleration: 14, tackling: 15, vision: 13, strength: 13, heading: 14, agility: 12, ballControl: 11, passing: 12, workRate: 11 }),
    traits: [{ name: 'Interceptor', plus: true }, { name: 'Jockey' }],
  },
  6: {
    name: 'Iker Roldán', look: { skin: 0xd09a70, hair: 0x2b1a10 }, style: 'Destroyer',
    body: { height: 1.78, mass: 76, foot: 'R', weakFoot: 3 },
    attrs: A({ tackling: 16, workRate: 18, stamina: 17, acceleration: 14, pace: 13, strength: 14, agility: 13, positioning: 11, ballControl: 10, passing: 11 }),
    traits: [{ name: 'Slide Tackler' }, { name: 'Engine' }],
  },
  9: {
    name: 'Viktor Lund', look: { skin: 0xf0c8a4, hair: 0xc9a35a }, style: 'Target Man',
    // their outlet up front: holds it up, strong in the air, not quick
    body: { height: 1.91, mass: 88, foot: 'R', weakFoot: 3 },
    attrs: A({ strength: 18, heading: 17, jumping: 15, finishing: 15, shotPower: 16, ballControl: 13, passing: 11, pace: 10, acceleration: 10, agility: 9, tackling: 7, positioning: 14, workRate: 10 }),
    traits: [{ name: 'Power Striker' }, { name: 'Shield' }],
  },
};

/** The rest of your XI (match mode is 11 v 11): a 4-3-3. */
export const SQUAD_XI: Record<number, PlayerProfile> = {
  2: {
    name: 'Jaylen Okafor', look: { skin: 0x5a3824, hair: 0x101010 }, style: 'Attacking Wing-back',
    body: { height: 1.78, mass: 72, foot: 'R', weakFoot: 3 },
    attrs: A({ pace: 17, acceleration: 16, stamina: 17, crossing: 15, workRate: 16, tackling: 13, positioning: 12, passing: 12 }),
    traits: [{ name: 'Engine' }, { name: 'Long Throw' }],
  },
  3: {
    name: 'Mateus Lima', look: { skin: 0xc68a60, hair: 0x231a12 }, style: 'Inverted Full-back',
    body: { height: 1.77, mass: 71, foot: 'L', weakFoot: 3 },
    attrs: A({ passing: 15, vision: 14, ballControl: 15, positioning: 14, tackling: 13, pace: 13, agility: 13 }),
    traits: [{ name: 'Tiki-Taka' }],
  },
  4: {
    name: 'Arne Vos', look: { skin: 0xf1cfae, hair: 0xd9b46a }, style: 'Ball-Playing Defender',
    body: { height: 1.88, mass: 83, foot: 'R', weakFoot: 3 },
    attrs: A({ passing: 16, vision: 14, ballControl: 14, tackling: 15, positioning: 15, strength: 14, heading: 14, pace: 11 }),
    traits: [{ name: 'Long Ball' }],
  },
  5: {
    name: 'Idris Bakr', look: { skin: 0x8a5a3a, hair: 0x101010 }, style: 'Aerial Dominator',
    body: { height: 1.93, mass: 88, foot: 'L', weakFoot: 2 },
    attrs: A({ heading: 18, jumping: 17, strength: 17, tackling: 15, positioning: 14, pace: 10, agility: 8, passing: 10 }),
    traits: [{ name: 'Blocker' }, { name: 'Bruiser' }],
  },
  6: {
    name: 'Sander Holm', look: { skin: 0xf0c8a4, hair: 0x8a5a2b }, style: 'Anchor',
    body: { height: 1.85, mass: 80, foot: 'R', weakFoot: 3 },
    attrs: A({ positioning: 17, tackling: 15, passing: 14, strength: 14, stamina: 14, workRate: 14, vision: 12 }),
    traits: [{ name: 'Interceptor' }],
  },
  10: {
    name: 'Luca Moretti', look: { skin: 0xe0b08a, hair: 0x2b1a10 }, style: 'Box-to-Box',
    body: { height: 1.81, mass: 76, foot: 'R', weakFoot: 3 },
    attrs: A({ stamina: 18, workRate: 17, passing: 14, tackling: 13, shotPower: 15, finishing: 13, pace: 13, ballControl: 14 }),
    traits: [{ name: 'Engine' }, { name: 'Long Ranger' }, { name: 'Volley Specialist' }],
  },
};

/** The rest of the Rovers XI: a 4-2-3-1. */
export const OPPONENTS_XI: Record<number, PlayerProfile> = {
  2: {
    name: 'Pablo Ibarra', look: { skin: 0xd8a47c, hair: 0x1c1410 }, style: 'Defensive Full-back',
    body: { height: 1.80, mass: 76, foot: 'R', weakFoot: 2 },
    attrs: A({ tackling: 15, positioning: 14, strength: 13, pace: 13, stamina: 14, passing: 10, crossing: 10 }),
    traits: [{ name: 'Jockey' }, { name: 'Long Throw' }],
  },
  3: {
    name: 'Theo Lindqvist', look: { skin: 0xf3d2b4, hair: 0xe0c070 }, style: 'Attacking Wing-back',
    body: { height: 1.79, mass: 73, foot: 'L', weakFoot: 2 },
    attrs: A({ pace: 16, stamina: 16, crossing: 16, workRate: 15, acceleration: 15, tackling: 11 }),
    traits: [{ name: 'Whipped Crosser' }],
  },
  8: {
    name: 'Kenji Mori', look: { skin: 0xe8c39c, hair: 0x101010 }, style: 'Box-to-Box',
    body: { height: 1.76, mass: 70, foot: 'R', weakFoot: 4 },
    attrs: A({ stamina: 17, workRate: 17, passing: 14, ballControl: 14, tackling: 13, vision: 13, agility: 14 }),
    traits: [{ name: 'Engine' }, { name: 'Volley Specialist' }],
  },
  7: {
    name: 'Samir Haddad', look: { skin: 0xb07850, hair: 0x101010 }, style: 'Speedster',
    body: { height: 1.72, mass: 66, foot: 'L', weakFoot: 2 },
    attrs: A({ pace: 19, acceleration: 18, agility: 16, ballControl: 13, crossing: 13, finishing: 12 }),
    traits: [{ name: 'Rapid' }],
  },
  10: {
    name: 'Rafael Costa', look: { skin: 0xc98f62, hair: 0x2b1a10 }, style: 'Classic No. 10',
    body: { height: 1.74, mass: 68, foot: 'R', weakFoot: 4 },
    attrs: A({ vision: 18, passing: 17, ballControl: 17, agility: 15, finishing: 13, shotPower: 13, workRate: 9, tackling: 7 }),
    traits: [{ name: 'Through-Ball Artist', plus: true }, { name: 'Technical' }, { name: 'Volley Specialist' }],
  },
  11: {
    name: 'Nico Brandt', look: { skin: 0xf0c8a4, hair: 0x5a3a20 }, style: 'Two-way Winger',
    body: { height: 1.78, mass: 72, foot: 'R', weakFoot: 3 },
    attrs: A({ pace: 15, stamina: 16, workRate: 16, crossing: 14, tackling: 12, ballControl: 13 }),
    traits: [{ name: 'Engine' }],
  },
};

/** Your goalkeeper. */
export const HOME_KEEPER: PlayerProfile = {
  name: 'Ozan Demir', look: { skin: 0xd6a27a, hair: 0x1c1410 }, style: 'Sweeper Keeper',
  body: { height: 1.90, mass: 84, foot: 'R', weakFoot: 3 },
  attrs: A({ pace: 11, acceleration: 12, agility: 14, jumping: 14, passing: 13 }),
  gk: { reflexes: 14, diving: 13, handling: 12, rushing: 15 },
  traits: [{ name: 'Rush Out' }, { name: 'Distributor' }],
};

/** Three-letter headline ratings for the HUD card: the style's best few. */
const SHORT: Record<keyof Attrs, string> = {
  pace: 'PAC', acceleration: 'ACC', agility: 'AGI', strength: 'STR', jumping: 'JMP', stamina: 'STA',
  ballControl: 'CON', passing: 'PAS', vision: 'VIS', crossing: 'CRO', shotPower: 'POW',
  finishing: 'FIN', heading: 'HEA', tackling: 'TAC', positioning: 'POS', workRate: 'WRK',
};
export function headline(p: PlayerProfile, n = 4) {
  return (Object.keys(p.attrs) as (keyof Attrs)[])
    .map((k) => ({ k: SHORT[k], v: p.attrs[k] }))
    .sort((x, y) => y.v - x.v)
    .slice(0, n);
}

/** Your bench: seven, one for every line of the team. */
export const SQUAD_BENCH: PlayerProfile[] = [
  {
    name: 'Felix Navarro', shirt: 13, pos: ['GK'], look: { skin: 0xe2b28a, hair: 0x2b1a10 }, style: 'Shot-Stopper',
    body: { height: 1.92, mass: 86, foot: 'R', weakFoot: 2 },
    attrs: A({ pace: 9, acceleration: 10, agility: 13, jumping: 15, passing: 10 }),
    gk: { reflexes: 15, diving: 13, handling: 13, rushing: 9 },
    traits: [{ name: 'Far Reach' }],
  },
  {
    name: 'Tobias Lehmann', shirt: 15, pos: ['CB'], look: { skin: 0xf2d0b0, hair: 0xb08040 }, style: 'Cover Defender',
    body: { height: 1.87, mass: 82, foot: 'R', weakFoot: 3 },
    attrs: A({ positioning: 16, tackling: 15, pace: 14, acceleration: 12, heading: 14, strength: 13, passing: 12, vision: 12 }),
    traits: [{ name: 'Interceptor' }],
  },
  {
    name: 'Kai Andersen', shirt: 12, pos: ['FB'], look: { skin: 0xf4d6bc, hair: 0xd8b878 }, style: 'Defensive Full-back',
    body: { height: 1.80, mass: 75, foot: 'L', weakFoot: 3 },
    attrs: A({ tackling: 15, positioning: 14, pace: 14, stamina: 15, strength: 13, crossing: 11 }),
    traits: [{ name: 'Jockey' }],
  },
  {
    name: 'Youssef Amrani', shirt: 16, pos: ['DM', 'CM'], look: { skin: 0xa87048, hair: 0x101010 }, style: 'Destroyer',
    body: { height: 1.82, mass: 78, foot: 'R', weakFoot: 3 },
    attrs: A({ tackling: 17, workRate: 17, stamina: 16, strength: 15, positioning: 13, passing: 11 }),
    traits: [{ name: 'Slide Tackler' }, { name: 'Bruiser' }],
  },
  {
    name: 'Hugo Marchetti', shirt: 14, pos: ['CM', 'DM'], look: { skin: 0xe0b08a, hair: 0x3a2414 }, style: 'Deep-lying Playmaker',
    body: { height: 1.79, mass: 73, foot: 'R', weakFoot: 4 },
    attrs: A({ passing: 17, vision: 17, ballControl: 15, positioning: 13, shotPower: 13, pace: 10 }),
    traits: [{ name: 'Long Ball' }, { name: 'Tiki-Taka' }],
  },
  {
    name: 'Diego Salas', shirt: 17, pos: ['W', 'ST'], look: { skin: 0xc68a60, hair: 0x14171c }, style: 'Speedster',
    body: { height: 1.71, mass: 65, foot: 'R', weakFoot: 3 },
    attrs: A({ pace: 19, acceleration: 18, agility: 16, ballControl: 13, finishing: 13, crossing: 12, strength: 7 }),
    traits: [{ name: 'Rapid' }, { name: 'Quick Step' }],
  },
  {
    name: 'Tunde Ajayi', shirt: 19, pos: ['ST'], look: { skin: 0x5a3824, hair: 0x101010 }, style: 'Target Man',
    body: { height: 1.92, mass: 89, foot: 'R', weakFoot: 3 },
    attrs: A({ strength: 18, heading: 17, jumping: 16, finishing: 15, shotPower: 15, ballControl: 12, pace: 10 }),
    traits: [{ name: 'Aerial Threat' }, { name: 'Shield' }],
  },
];

/** The Rovers bench. */
export const OPPONENTS_BENCH: PlayerProfile[] = [
  {
    name: 'Milan Petrović', shirt: 12, pos: ['GK'], look: { skin: 0xf0caa6, hair: 0x2b1a10 }, style: 'Sweeper Keeper',
    body: { height: 1.91, mass: 85, foot: 'L', weakFoot: 3 },
    attrs: A({ pace: 11, acceleration: 12, agility: 13, jumping: 14, passing: 12 }),
    gk: { reflexes: 13, diving: 12, handling: 12, rushing: 14 },
    traits: [{ name: 'Rush Out' }],
  },
  {
    name: 'Lars Eriksen', shirt: 15, pos: ['CB'], look: { skin: 0xf4d8be, hair: 0xe0c080 }, style: 'Aerial Dominator',
    body: { height: 1.94, mass: 90, foot: 'R', weakFoot: 2 },
    attrs: A({ heading: 18, jumping: 16, strength: 17, tackling: 15, positioning: 13, pace: 9, agility: 8 }),
    traits: [{ name: 'Blocker' }],
  },
  {
    name: 'Joel Sousa', shirt: 13, pos: ['FB'], look: { skin: 0xb27a52, hair: 0x14171c }, style: 'Attacking Wing-back',
    body: { height: 1.76, mass: 70, foot: 'R', weakFoot: 3 },
    attrs: A({ pace: 17, stamina: 16, crossing: 15, workRate: 15, acceleration: 16, tackling: 12 }),
    traits: [{ name: 'Engine' }],
  },
  {
    name: 'Andrés Vela', shirt: 16, pos: ['DM', 'CM'], look: { skin: 0xd8a47c, hair: 0x1c1410 }, style: 'Anchor',
    body: { height: 1.84, mass: 80, foot: 'R', weakFoot: 3 },
    attrs: A({ positioning: 17, tackling: 16, strength: 15, passing: 13, stamina: 14 }),
    traits: [{ name: 'Interceptor' }],
  },
  {
    name: 'Olivier Dubois', shirt: 14, pos: ['AM', 'CM'], look: { skin: 0x7a4a30, hair: 0x101010 }, style: 'Shadow Striker',
    body: { height: 1.77, mass: 71, foot: 'L', weakFoot: 3 },
    attrs: A({ finishing: 16, positioning: 16, acceleration: 15, ballControl: 15, passing: 13, agility: 15 }),
    traits: [{ name: 'Finesse Finisher' }],
  },
  {
    name: 'Callum Reid', shirt: 17, pos: ['W'], look: { skin: 0xf4d2b8, hair: 0xa04a20 }, style: 'Inside Forward',
    body: { height: 1.74, mass: 69, foot: 'L', weakFoot: 3 },
    attrs: A({ pace: 17, acceleration: 16, agility: 16, finishing: 15, ballControl: 15, shotPower: 14 }),
    traits: [{ name: 'Technical' }, { name: 'Rapid' }],
  },
  {
    name: 'Mateo Rojas', shirt: 18, pos: ['ST'], look: { skin: 0xd09a70, hair: 0x2b1a10 }, style: 'Poacher',
    body: { height: 1.80, mass: 77, foot: 'R', weakFoot: 4 },
    attrs: A({ finishing: 18, positioning: 17, acceleration: 16, pace: 14, heading: 13, ballControl: 13 }),
    traits: [{ name: 'Volley Specialist' }, { name: 'Finesse Finisher' }],
  },
];

/** what each trait does, in a line (for the profile card) */
export const TRAIT_INFO: Record<TraitName, string> = {
  'Finesse Finisher': 'Places curled finishes into the corners',
  'Power Striker': 'Hits it hard: shots fly, from further out',
  'Chip Master': 'Lifts it over the keeper',
  'Long Ranger': 'Shoots well from distance',
  'Acrobat': 'Overheads and scissor kicks',
  'Aerial Threat': 'Wins headers in the box',
  'Volley Specialist': 'Strikes it first time out of the air',
  'Through-Ball Artist': 'Threads passes between defenders',
  'Whipped Crosser': 'Quick, dipping crosses',
  'Long Ball': 'Accurate long passes and switches',
  'Tiki-Taka': 'Quick short passing, one and two touch',
  'Rapid': 'Top speed above his rating',
  'Technical': 'Tight close control at speed',
  'First Touch': 'Kills any ball dead',
  'Shield': 'Holds it up with his back to goal',
  'Quick Step': 'Bursts away from a standing start',
  'Engine': 'Barely tires, covers every blade',
  'Bruiser': 'Physical in every duel (and fouls more)',
  'Slide Tackler': 'Wins it on the ground from further out',
  'Interceptor': 'Reads passes and steps in',
  'Jockey': 'Stays on his feet, shows you away from goal',
  'Blocker': 'Throws himself in front of shots',
  'Cross Claimer': 'Comes and catches crosses',
  'Rush Out': 'Charges out at a man through on goal',
  'Far Reach': 'Gets a hand to shots in the corners',
  'Distributor': 'Quick, accurate throws and kicks',
  'Long Throw': 'Throws it into the box',
};

/** the attributes, grouped for the profile card */
export const ATTR_GROUPS: { name: string; keys: { k: keyof Attrs; label: string }[] }[] = [
  { name: 'Physical', keys: [{ k: 'pace', label: 'Pace' }, { k: 'acceleration', label: 'Acceleration' }, { k: 'agility', label: 'Agility' }, { k: 'strength', label: 'Strength' }, { k: 'jumping', label: 'Jumping' }, { k: 'stamina', label: 'Stamina' }] },
  { name: 'Technical', keys: [{ k: 'ballControl', label: 'Ball control' }, { k: 'passing', label: 'Passing' }, { k: 'crossing', label: 'Crossing' }, { k: 'shotPower', label: 'Shot power' }, { k: 'finishing', label: 'Finishing' }, { k: 'heading', label: 'Heading' }, { k: 'tackling', label: 'Tackling' }] },
  { name: 'Mental', keys: [{ k: 'vision', label: 'Vision' }, { k: 'positioning', label: 'Positioning' }, { k: 'workRate', label: 'Work rate' }] },
];

/** an overall rating (40–99) for the cards: the attributes his position leans on most */
export function overall(p: PlayerProfile, role: Position): number {
  const a = p.attrs;
  if (role === 'GK' && p.gk) {
    const g = p.gk;
    return Math.round(30 + 3.2 * (g.reflexes * 0.3 + g.diving * 0.25 + g.handling * 0.25 + g.rushing * 0.1 + a.jumping * 0.1));
  }
  const W: Record<Exclude<Position, 'GK'>, Partial<Record<keyof Attrs, number>>> = {
    CB: { tackling: 3, positioning: 3, heading: 2, strength: 2, pace: 1, passing: 1 },
    FB: { pace: 2, tackling: 2, stamina: 2, crossing: 2, positioning: 1, acceleration: 1 },
    DM: { tackling: 3, positioning: 3, passing: 2, strength: 1, stamina: 1, vision: 1 },
    CM: { passing: 3, vision: 2, ballControl: 2, stamina: 1, tackling: 1, workRate: 1 },
    AM: { vision: 3, passing: 2, ballControl: 3, finishing: 2, agility: 1 },
    W: { pace: 3, acceleration: 2, ballControl: 2, crossing: 2, agility: 1, finishing: 1 },
    ST: { finishing: 4, positioning: 2, shotPower: 1, heading: 1, acceleration: 1, ballControl: 1 },
  };
  const w = W[role === 'GK' ? 'CB' : role];
  let sum = 0, tot = 0;
  for (const [k, v] of Object.entries(w) as [keyof Attrs, number][]) { sum += a[k] * v; tot += v; }
  return Math.round(30 + 3.2 * (sum / tot));
}

/** Squad players not in today's 18 unless you pick them. */
export const SQUAD_RESERVES: PlayerProfile[] = [
  {
    name: 'Bruno Teixeira', shirt: 22, pos: ['CB'], look: { skin: 0xc08a62, hair: 0x14171c }, style: 'Ball-Playing Defender',
    body: { height: 1.86, mass: 81, foot: 'L', weakFoot: 3 },
    attrs: A({ passing: 15, vision: 13, tackling: 14, positioning: 14, heading: 13, strength: 13, pace: 12 }),
    traits: [{ name: 'Long Ball' }],
  },
  {
    name: 'Niklas Berg', shirt: 20, pos: ['FB', 'W'], look: { skin: 0xf4d8c0, hair: 0xc89858 }, style: 'Attacking Wing-back',
    body: { height: 1.78, mass: 72, foot: 'L', weakFoot: 3 },
    attrs: A({ pace: 16, acceleration: 15, stamina: 17, crossing: 16, tackling: 11, workRate: 15 }),
    traits: [{ name: 'Whipped Crosser' }, { name: 'Engine' }],
  },
  {
    name: 'Mehdi Ziani', shirt: 18, pos: ['CM', 'AM'], look: { skin: 0xb07850, hair: 0x101010 }, style: 'Box-to-Box',
    body: { height: 1.80, mass: 74, foot: 'R', weakFoot: 4 },
    attrs: A({ stamina: 17, workRate: 16, passing: 14, ballControl: 14, shotPower: 14, tackling: 13, finishing: 12 }),
    traits: [{ name: 'Engine' }, { name: 'Long Ranger' }],
  },
  {
    name: 'Liam Doyle', shirt: 23, pos: ['W', 'AM'], look: { skin: 0xf6dcc6, hair: 0x8a3a18 }, style: 'Traditional Winger',
    body: { height: 1.70, mass: 64, foot: 'L', weakFoot: 2 },
    attrs: A({ agility: 18, ballControl: 17, acceleration: 17, pace: 15, finishing: 12, crossing: 12, strength: 6 }),
    traits: [{ name: 'Technical' }, { name: 'Quick Step' }],
  },
  {
    name: 'Jonas Weber', shirt: 21, pos: ['ST'], look: { skin: 0xf2d0b4, hair: 0x4a3018 }, style: 'Advanced Striker',
    body: { height: 1.85, mass: 80, foot: 'R', weakFoot: 4 },
    attrs: A({ finishing: 15, shotPower: 15, heading: 14, strength: 14, ballControl: 14, passing: 12, pace: 13 }),
    traits: [{ name: 'Power Striker' }],
  },
  {
    name: 'Arjun Mehta', shirt: 31, pos: ['GK'], look: { skin: 0xa8744c, hair: 0x101010 }, style: 'Sweeper Keeper',
    body: { height: 1.88, mass: 82, foot: 'R', weakFoot: 3 },
    attrs: A({ pace: 11, acceleration: 12, agility: 13, jumping: 13, passing: 14 }),
    gk: { reflexes: 12, diving: 12, handling: 12, rushing: 14 },
    traits: [{ name: 'Distributor' }],
  },
];

// the starters wear the number of their place in the side
for (const [k, p] of Object.entries(SQUAD)) p.shirt ??= Number(k);
for (const [k, p] of Object.entries(SQUAD_XI)) p.shirt ??= Number(k);
for (const [k, p] of Object.entries(OPPONENTS)) p.shirt ??= Number(k);
for (const [k, p] of Object.entries(OPPONENTS_XI)) p.shirt ??= Number(k);
HOME_KEEPER.shirt ??= 1; HOME_KEEPER.pos ??= ['GK'];
// the positions they play: their place in the usual 4-3-3 first, then what their style suits
{
  const home: Record<number, Position> = { 2: 'FB', 3: 'FB', 4: 'CB', 5: 'CB', 6: 'DM', 8: 'CM', 10: 'CM', 7: 'W', 11: 'W', 9: 'ST' };
  const also: Partial<Record<Style, Position[]>> = {
    'Orchestrator': ['AM', 'DM'], 'Deep-lying Playmaker': ['DM'], 'Box-to-Box': ['DM', 'AM'], 'Classic No. 10': ['AM'], 'Shadow Striker': ['AM', 'ST'],
    'Anchor': ['CB'], 'Destroyer': ['CM'], 'Inside Forward': ['ST', 'AM'], 'Wide Playmaker': ['AM'], 'Speedster': ['ST'], 'Two-way Winger': ['FB'],
    'Attacking Wing-back': ['W'], 'Inverted Full-back': ['DM'], 'Wide Centre-Back': ['FB'], 'Ball-Playing Defender': ['DM'],
    'Advanced Striker': ['W'], 'False Nine': ['AM'], 'Pressing Forward': ['W'], 'Channel Runner': ['W', 'AM'],
  };
  for (const xi of [SQUAD, SQUAD_XI, OPPONENTS, OPPONENTS_XI]) for (const [k, p] of Object.entries(xi)) {
    const h = home[Number(k)];
    if (!p.pos && h) p.pos = [h, ...(also[p.style] ?? []).filter((x) => x !== h)];
  }
}
OPP_KEEPER.shirt ??= 1; OPP_KEEPER.pos ??= ['GK'];

/** your whole squad: the first XI, the usual bench, and the reserves */
export function squadPool(): PlayerProfile[] {
  const xi = [HOME_KEEPER, ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => SQUAD[n] ?? SQUAD_XI[n])];
  return [...xi, ...SQUAD_BENCH, ...SQUAD_RESERVES];
}

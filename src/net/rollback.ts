// Online play by rollback (the way fighting games and the best sports games do it over the internet).
//
// Both computers run the whole match themselves, the same code with the same inputs giving the same
// result. All that crosses the line is the two sticks and buttons, a few bytes a step. Your own
// input is used straight away (well, two steps later on both computers, which hides most of the
// line); the other player's is guessed (he's still doing what he was last doing) until it arrives.
// When it arrives and the guess was wrong, the game goes back to that step and plays the few steps
// since again with the right input, in a fraction of a millisecond each, before the next picture.
// So nobody waits for the line: a slow or jumpy line shows only as the other player's man now and
// then correcting a step or two.
//
// The engine knows nothing about football: the match is three functions (save, load, step).
import type { InputState } from '../sim/world';
import { hashSaved, type Saved } from './state';

/** a stick and its buttons as one small whole number (the same on both computers, exactly) */
export function pack(i: InputState): number {
  const q = (v: number) => Math.max(-127, Math.min(127, Math.round(v * 127))) + 127;
  return q(i.x) | (q(i.y) << 8) | (i.button ? 1 << 16 : 0) | (i.keeper ? 1 << 17 : 0) | (i.swap ? 1 << 18 : 0);
}
export function unpack(n: number): InputState {
  return { x: ((n & 255) - 127) / 127, y: (((n >> 8) & 255) - 127) / 127, button: !!(n & (1 << 16)), keeper: !!(n & (1 << 17)), swap: !!(n & (1 << 18)) };
}
/** nothing pressed, stick centred */
export const NEUTRAL = pack({ x: 0, y: 0, button: false });

export interface RollbackHooks {
  save(): Saved;
  /** put back the state from before step f */
  load(s: Saved, f: number): void;
  /** play step f with these inputs (TFC's, Rovers'); again: it's being played again after a rollback */
  step(us: number, them: number, again: boolean, f: number): void;
}

/** what goes over the line each step */
export interface InputMsg {
  /** which match (a new one each time the state is sent across) */
  ep: number;
  /** the first step these inputs are for, and the inputs from there on */
  f: number; i: number[];
  /** the last step of the other side's inputs this side has, all the way through */
  a: number;
  /** the step this side is on */
  fr: number;
  /** a fingerprint: [step, hash] */
  h?: [number, number];
}

export class Rollback {
  /** the next step to play */
  frame = 0;
  /** steps of delay on your own input (hides most of a short line without anyone noticing) */
  readonly delay: number;
  /** how far ahead of the other computer we'll get before waiting for him */
  readonly maxAhead = 14;
  private mine = new Map<number, number>();
  private theirs = new Map<number, number>();
  /** every step of theirs up to here has arrived */
  private theirsUpTo = -1;
  /** the input we guessed for them, for each step played on a guess */
  private guessed = new Map<number, number>();
  /** the state before each recent step */
  private snaps = new Map<number, Saved>();
  /** the earliest step that has to be played again (a guess was wrong) */
  private redoFrom: number | null = null;
  /** the furthest step the other side says it's on */
  remoteFrame = -1;
  /** the last of our inputs they have */
  private acked = -1;
  /** fingerprints: ours by step, and theirs waiting to be compared */
  private ourHash = new Map<number, number>();
  private theirHash = new Map<number, number>();
  /** the two copies have drifted apart (at this step) */
  desync: number | null = null;
  /** counts, for the chip and the tests */
  stats = { rollbacks: 0, resteps: 0, stalls: 0, maxDepth: 0, checked: 0 };

  constructor(readonly side: 'us' | 'them', private hooks: RollbackHooks, readonly epoch = 0, delay = 2) {
    this.delay = delay;
    for (let f = 0; f < delay; f++) this.mine.set(f, NEUTRAL);
  }

  /** the other computer's message */
  receive(m: InputMsg) {
    if (m.ep !== this.epoch) return;
    this.remoteFrame = Math.max(this.remoteFrame, m.fr);
    this.acked = Math.max(this.acked, m.a);
    for (let k = 0; k < m.i.length; k++) {
      const f = m.f + k;
      if (this.theirs.has(f)) continue;
      const v = m.i[k];
      this.theirs.set(f, v);
      // already played on a guess, and the guess was wrong: play it again from there
      if (f < this.frame && this.guessed.get(f) !== v) this.redoFrom = Math.min(this.redoFrom ?? f, f);
    }
    while (this.theirs.has(this.theirsUpTo + 1)) this.theirsUpTo++;
    if (m.h) this.theirHash.set(m.h[0], m.h[1]);
    this.checkHashes();
  }

  /** the latest input of theirs we have (what he's doing now, as far as we know) */
  get theirsNow(): number { return this.theirsAt(this.frame).v; }

  /** what to send now: every input of ours they haven't confirmed (up to a second's worth) */
  outgoing(): InputMsg {
    const last = this.frame - 1 + this.delay;
    const from = Math.max(this.acked + 1, last - 60);
    const i: number[] = [];
    for (let f = from; f <= last; f++) i.push(this.mine.get(f) ?? NEUTRAL);
    const m: InputMsg = { ep: this.epoch, f: from, i, a: this.theirsUpTo, fr: this.frame };
    // the newest fingerprint we have for a step both sides have fully played
    let best = -1;
    for (const f of this.ourHash.keys()) if (f > best) best = f;
    if (best >= 0) m.h = [best, this.ourHash.get(best)!];
    return m;
  }

  /** their input for step f: the real one, or a guess (the last one we have) */
  private theirsAt(f: number) {
    const v = this.theirs.get(f);
    if (v !== undefined) return { v, real: true };
    for (let g = f - 1; g >= Math.max(0, f - 120); g--) { const u = this.theirs.get(g); if (u !== undefined) return { v: u, real: false }; }
    return { v: NEUTRAL, real: false };
  }

  private playStep(f: number, again: boolean) {
    this.snaps.set(f, this.hooks.save());
    const mine = this.mine.get(f) ?? NEUTRAL;
    const t = this.theirsAt(f);
    if (t.real) this.guessed.delete(f); else this.guessed.set(f, t.v);
    const [us, them] = this.side === 'us' ? [mine, t.v] : [t.v, mine];
    this.hooks.step(us, them, again, f);
  }

  /** a fingerprint every half second, of a step that's final (both inputs real all the way back to
   *  the start): taken from the state saved just after it */
  private fingerprint() {
    for (let c = Math.floor(Math.min(this.theirsUpTo, this.frame - 2) / 30) * 30; c >= 0 && !this.ourHash.has(c); c -= 30) {
      const s = this.snaps.get(c + 1);
      if (!s) break;
      this.ourHash.set(c, hashSaved(s));
      break;
    }
  }

  /** every input of theirs up to the step we're on has arrived (and been played) */
  get settled() { this.redo(); return this.theirsUpTo >= this.frame - 1; }

  /** a wrong guess found: back to that step and play forward again with what we know now */
  private redo() {
    if (this.redoFrom === null) return;
    const from = this.redoFrom;
    this.redoFrom = null;
    const s = this.snaps.get(from);
    if (!s) return; // (too far back: can't happen inside maxAhead, but never crash)
    this.hooks.load(s, from);
    this.stats.rollbacks++;
    this.stats.maxDepth = Math.max(this.stats.maxDepth, this.frame - from);
    for (let f = from; f < this.frame; f++) { this.playStep(f, true); this.stats.resteps++; }
    this.checkHashes();
  }

  /** how far ahead of the other computer we are (in steps), allowing for the line's delay */
  ahead(rttMs: number) { return this.frame - (this.remoteFrame + (rttMs / 2) / (1000 / 60)); }

  /**
   * One step, if we may: your input goes in (for `delay` steps' time), any wrong guesses are put
   * right, and the next step is played. False: we're too far ahead of him and wait this step.
   */
  advance(local: number): boolean {
    this.redo();
    if (this.frame - this.theirsUpTo > this.maxAhead) { this.stats.stalls++; return false; }
    this.mine.set(this.frame + this.delay, local);
    this.playStep(this.frame, false);
    this.frame++;
    this.fingerprint();
    // forget what's too old to need again
    const keep = Math.min(this.theirsUpTo, this.acked) - 4;
    for (const m of [this.snaps, this.guessed] as Map<number, unknown>[]) for (const f of m.keys()) if (f < keep) m.delete(f);
    for (const f of this.mine.keys()) if (f < this.acked - 4 && f < keep) this.mine.delete(f);
    for (const f of this.theirs.keys()) if (f < keep - 120) this.theirs.delete(f);
    return true;
  }

  /** both have a fingerprint for the same step: they must agree */
  private checkHashes() {
    for (const [f, h] of this.theirHash) {
      const ours = this.ourHash.get(f);
      if (ours === undefined) { if (f < this.frame - 600) this.theirHash.delete(f); continue; }
      this.stats.checked++;
      if (ours !== h && this.desync === null) this.desync = f;
      this.theirHash.delete(f);
    }
    for (const f of this.ourHash.keys()) if (f < this.frame - 600) this.ourHash.delete(f);
  }
}

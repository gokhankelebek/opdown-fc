// Goal replays. Every simulation step we note down the state of everything the picture is drawn
// from (the world's own fields, the ball, both keepers, every player). A replay puts those notes
// back one after another for the scene to draw, in slow motion near the goal, and then puts the
// live state back exactly as it was, so the match carries on untouched.
import type { World } from './sim/world';

type Copy = [obj: object, fields: Record<string, unknown>];
export interface Snap { n: number; copies: Copy[]; events: string[] }

function copyOf(o: object): Copy {
  const f: Record<string, unknown> = {};
  for (const k of Object.keys(o)) f[k] = (o as Record<string, unknown>)[k];
  return [o, f];
}

/** the state of everything drawn, as of now */
export function capture(w: World, n = 0): Snap {
  const objs: object[] = [w, w.ball, w.keeper, ...w.team, ...w.opp];
  if (w.homeKeeper) objs.push(w.homeKeeper);
  return { n, copies: objs.map(copyOf), events: [...w.events] };
}

/** put a noted state back (shallow: only the top-level fields of each object) */
export function apply(s: Snap) {
  for (const [o, f] of s.copies) Object.assign(o, f);
}

export class Recorder {
  private buf: Snap[] = [];
  constructor(private seconds = 10) {}
  record(w: World, n: number) {
    this.buf.push(capture(w, n));
    if (this.buf.length > this.seconds * 60) this.buf.shift();
  }
  clear() { this.buf.length = 0; }
  /** forget step n and after (they're being played again, online, after a late input) */
  dropFrom(n: number) { while (this.buf.length && this.buf[this.buf.length - 1].n >= n) this.buf.pop(); }
  /** the steps from..to (absolute step numbers), as far as we still have them */
  range(from: number, to: number) { return this.buf.filter((s) => s.n >= from && s.n <= to); }
}

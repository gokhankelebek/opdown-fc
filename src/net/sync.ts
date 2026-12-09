// Mirroring the match from the host's computer to the other player's, for online play.
//
// The host runs the one real simulation. Every step it walks everything reachable from the world
// (players, ball, keepers, the clock, stats...) and sends only the fields that changed since the
// last step. Objects are given numbers, so a field that points at a player (who has the ball, who
// the pass is for) arrives as "player 14", and the guest's copy points at its own player 14. The
// guest never simulates: it just keeps an exact copy for its screen to draw from.
//
// Maps are sent whole whenever anything in them changes (the match stats keep one per player);
// Sets, WeakMaps and functions are left out (only the computer players' private planning).

type Prim = number | string | boolean | null;
/** a value on the wire: a primitive, a reference to object n, or a special number */
type Wire = Prim | { r: number } | { u: 1 } | { n: string };
/** one object's changes: id, kind (o object, a array, m map), the changed fields (a map: all its
 *  entries, as "0", "1"... pairs [key, value]), and for arrays the length */
export type ObjPatch = [id: number, kind: 'o' | 'a' | 'm', fields: Record<string, Wire | [Wire, Wire]>, length?: number];
/** k: new field names this patch introduces (name → short code), used from then on instead of the name */
export interface Patch { o: ObjPatch[]; live?: number[]; k?: Record<string, string> }

/**
 * Fields the guest's screen hardly needs to the step: the computer players' planning, fitness,
 * running tallies. Still sent, but at most every SLOW_EVERY steps (so he has them, a moment late).
 * Maps (the match stats) likewise.
 */
const SLOW = new Set(['energy', 'fit', 'turnHeat', 'runDx', 'runDy', 'tgtX', 'tgtY', 'prevBallDist', 'prevBallX', 'prevBallY',
  'rolesT', 'lineSum', 'oppBoxJobs', 'possUs', 'possThem', 'poss', 'oppPassT', 'ourPassT', 'dist', 'sprintT', 'stamina']);
const SLOW_EVERY = 12;
/** how finely the busiest numbers go (per field): positions and facing to the centimetre/hundredth, speeds to 0.1 m/s */
const PREC: Record<string, number> = { x: 100, y: 100, fx: 100, fy: 100, runPhase: 100, lean: 100, vx: 10, vy: 10 };

const skip = (v: unknown) => v instanceof Set || v instanceof WeakMap || v instanceof WeakSet || typeof v === 'function';

function same(a: Wire | undefined, b: Wire): boolean {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if ('r' in a && 'r' in b) return a.r === b.r;
    if ('n' in a && 'n' in b) return a.n === b.n;
    if ('u' in a && 'u' in b) return true;
  }
  return false;
}

export class SyncHost {
  private ids = new WeakMap<object, number>();
  private next = 1;
  /** what the guest has now, per object */
  private shadow = new Map<number, Record<string, Wire>>();
  private steps = 0;
  /** field name → short code (sent once, in the patch that first uses it) */
  private keys = new Map<string, string>();
  private newKeys: Record<string, string> | null = null;
  private key(k: string) {
    let c = this.keys.get(k);
    if (c === undefined) { c = (this.keys.size).toString(36); this.keys.set(k, c); (this.newKeys ??= {})[k] = c; }
    return c;
  }

  constructor(private root: object) { this.ids.set(root, 0); }

  private id(o: object) {
    let n = this.ids.get(o);
    if (n === undefined) { n = this.next++; this.ids.set(o, n); }
    return n;
  }

  private enc(v: unknown, found: object[], k = ''): Wire | undefined {
    if (v === undefined) return { u: 1 };
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v as Prim;
    // (three decimal places: a millimetre on the pitch is plenty for the picture)
    if (typeof v === 'number') { const q = PREC[k] ?? 1e3; return Number.isFinite(v) ? Math.round(v * q) / q : { n: String(v) }; }
    if (typeof v === 'object') {
      if (skip(v)) return undefined;
      found.push(v as object);
      return { r: this.id(v as object) };
    }
    return undefined;
  }

  /** everything that changed since the last call (the first call: everything) */
  diff(): Patch {
    const out: ObjPatch[] = [];
    const slowNow = ++this.steps % SLOW_EVERY === 0;
    this.newKeys = null;
    const seen = new Set<object>();
    const queue: object[] = [this.root];
    const live: number[] = [];
    while (queue.length) {
      const o = queue.pop()!;
      if (seen.has(o)) continue;
      seen.add(o);
      const id = this.id(o);
      live.push(id);
      if (o instanceof Map) {
        // a map goes whole, when any entry changed (keys may be players: references like any other)
        const found: object[] = [];
        const entries: Record<string, [Wire, Wire]> = {};
        let i = 0;
        for (const [k, v] of o) {
          const kw = this.enc(k, found), vw = this.enc(v, found);
          if (kw === undefined || vw === undefined) continue;
          entries[String(i++)] = [kw, vw];
        }
        const sig = JSON.stringify(entries);
        const prev = this.shadow.get(id) as unknown as { sig?: string } | undefined;
        // (a changed map waits for the next slow step, unless it's new)
        if (!prev || (prev.sig !== sig && slowNow)) { out.push([id, 'm', entries]); this.shadow.set(id, { sig } as unknown as Record<string, Wire>); }
        for (const f of found) if (!seen.has(f)) queue.push(f);
        continue;
      }
      const isArr = Array.isArray(o);
      const prev = this.shadow.get(id);
      const fields: Record<string, Wire> = {};
      let changed = false;
      const found: object[] = [];
      const cur: Record<string, Wire> = {};
      for (const k of Object.keys(o)) {
        // (a player's physics are rebuilt from his profile every step: the guest does that itself)
        if (k === 'ph' && !isArr) continue;
        const wv = this.enc((o as Record<string, unknown>)[k], found, isArr ? '' : k);
        if (wv === undefined) continue;
        // (a slow field that changed keeps the guest's old value until the next slow step)
        if (prev && k in prev && !slowNow && !isArr && SLOW.has(k) && typeof wv === 'number') { cur[k] = prev[k]; continue; }
        cur[k] = wv;
        if (!prev || !same(prev[k], wv)) { fields[isArr ? k : this.key(k)] = wv; changed = true; }
      }
      // a field that's gone (deleted, or an array that got shorter)
      if (prev && !isArr) for (const k of Object.keys(prev)) if (!(k in cur)) { fields[this.key(k)] = { u: 1 }; changed = true; }
      const length = isArr ? (o as unknown[]).length : undefined;
      if (isArr && prev && (prev as { length?: Wire }).length !== length) changed = true;
      if (isArr) cur.length = length!;
      if (!prev || changed) out.push(isArr ? [id, 'a', fields, length] : [id, 'o', fields]);
      this.shadow.set(id, cur);
      for (const f of found) if (!seen.has(f)) queue.push(f);
    }
    // now and then: which objects still exist (so the guest can forget the rest)
    const p: Patch = { o: out };
    if (this.newKeys) p.k = this.newKeys;
    if (this.steps % 300 === 0) {
      p.live = live;
      const keep = new Set(live);
      for (const id of this.shadow.keys()) if (!keep.has(id)) this.shadow.delete(id);
    }
    return p;
  }

  /** start again from nothing (a guest has just (re)connected): the next diff is everything */
  reset() { this.shadow.clear(); this.keys.clear(); }
}

const REUSE = new Set(['ball', 'keeper', 'homeKeeper']);

export class SyncGuest {
  private objs = new Map<number, object>();
  private first = true;
  /** short code → field name */
  private names = new Map<string, string>();

  constructor(root: object) { this.objs.set(0, root); }

  private obj(id: number, kind: 'o' | 'a' | 'm') {
    let o = this.objs.get(id);
    if (!o) { o = kind === 'a' ? [] : kind === 'm' ? new Map() : {}; this.objs.set(id, o); }
    return o;
  }

  private dec(v: Wire, parent: object, k: string, kinds: Map<number, 'o' | 'a' | 'm'>): unknown {
    if (v === null || typeof v !== 'object') return v;
    if ('u' in v) return undefined;
    if ('n' in v) return Number(v.n);
    const id = v.r;
    let o = this.objs.get(id);
    if (!o) {
      // the very first picture: re-use the objects this side already has in the same place
      // (so anything already holding on to the ball or a player keeps the right one)
      const here = (parent as Record<string, unknown>)[k];
      const kind = kinds.get(id) ?? 'o';
      // (only the ball and the keepers: anything else may mean something different on each side by now)
      if (this.first && parent === this.objs.get(0) && REUSE.has(k) && here && typeof here === 'object' && !Array.isArray(here) && kind === 'o') o = here as object;
      else o = kind === 'a' ? [] : kind === 'm' ? new Map() : {};
      this.objs.set(id, o);
    }
    return o;
  }

  /** every object the guest has (to fill in what isn't sent, like a player's physics) */
  each(fn: (o: object) => void) { for (const o of this.objs.values()) fn(o); }

  apply(p: Patch) {
    if (p.k) for (const [name, c] of Object.entries(p.k)) this.names.set(c, name);
    const kinds = new Map<number, 'o' | 'a' | 'm'>();
    for (const [id, kind] of p.o) kinds.set(id, kind);
    // parents before children: the first picture is walked from the world downwards, so the
    // objects already here are found in their places
    const order = this.first ? [...p.o].sort((a, b) => a[0] - b[0]) : p.o;
    for (const [id, kind, fields, length] of order) {
      if (kind === 'm') {
        const m = this.obj(id, 'm') as Map<unknown, unknown>;
        m.clear();
        for (const pair of Object.values(fields) as [Wire, Wire][]) m.set(this.dec(pair[0], m, '', kinds), this.dec(pair[1], m, '', kinds));
        continue;
      }
      const o = this.obj(id, kind) as Record<string, unknown>;
      for (const c of Object.keys(fields)) {
        const k = kind === 'a' ? c : this.names.get(c) ?? c;
        const v = this.dec(fields[c] as Wire, o, k, kinds);
        if (v === undefined && !Array.isArray(o)) delete o[k];
        else o[k] = v;
      }
      if (kind === 'a' && length !== undefined) (o as unknown as unknown[]).length = length;
    }
    if (p.live) {
      const keep = new Set(p.live);
      for (const id of this.objs.keys()) if (id !== 0 && !keep.has(id)) this.objs.delete(id);
    }
    this.first = false;
  }
}

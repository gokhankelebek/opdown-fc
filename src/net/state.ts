// The whole match state, three ways, for online play by rollback (see rollback.ts):
//
//  - save / load: a copy of everything reachable from the world, kept in memory every step, and put
//    back exactly (the same objects, so the picture keeps its players) when a late input from the
//    other computer means a few steps have to be played again;
//  - encode / decode: the same, exactly, as text to send to the other computer (when a match starts,
//    after the host has been in his menus or team sheet, or if the two copies ever drift apart);
//  - hash: a fingerprint of the state, for the two computers to check they still agree.
//
// The players' profiles (name, attributes, traits) never change during a match: they're shared, not
// copied. Everything else is: positions, the ball, the clock, the stats, the computer players' plans.

type Rec = [obj: object, copy: unknown];
export type Saved = Rec[];

/** a player's profile, or anything else that doesn't change during a match */
const isFixed = (o: object) => 'attrs' in o && 'style' in o && 'body' in o;

/** a copy of everything reachable from root, as it is now */
export function save(root: object): Saved {
  const out: Saved = [];
  const seen = new Set<object>();
  const stack: object[] = [root];
  const visit = (v: unknown) => { if (v && typeof v === 'object' && !seen.has(v)) stack.push(v); };
  while (stack.length) {
    const o = stack.pop()!;
    if (seen.has(o)) continue;
    seen.add(o);
    if (isFixed(o)) continue;
    if (Array.isArray(o)) { out.push([o, o.slice()]); for (const v of o) visit(v); }
    else if (o instanceof Map) { const e = [...o]; out.push([o, e]); for (const [k, v] of e) { visit(k); visit(v); } }
    else if (o instanceof Set) { const e = [...o]; out.push([o, e]); for (const v of e) visit(v); }
    else if (o instanceof WeakMap || o instanceof WeakSet) continue;
    else {
      const c: Record<string, unknown> = {};
      for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) { const v = (o as Record<string, unknown>)[k]; if (typeof v !== 'function') { c[k] = v; visit(v); } }
      out.push([o, c]);
    }
  }
  return out;
}

/** put a saved state back: every object as it was (objects made since are simply dropped) */
export function load(s: Saved) {
  for (const [o, c] of s) {
    if (Array.isArray(o)) { const a = c as unknown[]; o.length = a.length; for (let i = 0; i < a.length; i++) o[i] = a[i]; }
    else if (o instanceof Map) { o.clear(); for (const [k, v] of c as [unknown, unknown][]) o.set(k, v); }
    else if (o instanceof Set) { o.clear(); for (const v of c as unknown[]) o.add(v); }
    else {
      const r = o as Record<string, unknown>, src = c as Record<string, unknown>;
      for (const k in r) if (Object.prototype.hasOwnProperty.call(r, k) && !(k in src) && typeof r[k] !== 'function') delete r[k];
      for (const k in src) r[k] = src[k];
    }
  }
}

// ---- exactly, as text ----

/** a value: a number exactly (NaN, ±Infinity, -0 spelled out), a string or boolean, a reference, undefined */
type V = number | string | boolean | null | { r: number } | { u: 1 } | { n: string };
type Kind = 'o' | 'a' | 'm' | 's';
/** objects by number (0 is the world), each its kind and contents */
export interface Encoded { o: [Kind, unknown][] }

function num(v: number): V {
  if (Number.isNaN(v)) return { n: 'NaN' };
  if (v === Infinity) return { n: 'Inf' };
  if (v === -Infinity) return { n: '-Inf' };
  if (v === 0 && 1 / v < 0) return { n: '-0' };
  return v;
}
function unnum(s: string) { return s === 'NaN' ? NaN : s === 'Inf' ? Infinity : s === '-Inf' ? -Infinity : -0; }

/** everything reachable from root, exactly, as plain data (numbered in the order it's found) */
export function encode(root: object): Encoded {
  const ids = new Map<object, number>();
  const list: object[] = [];
  const ref = (o: object) => { let n = ids.get(o); if (n === undefined) { n = list.length; ids.set(o, n); list.push(o); } return n; };
  const val = (v: unknown): V | undefined => {
    if (v === undefined) return { u: 1 };
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') return num(v);
    if (typeof v === 'object') { if (v instanceof WeakMap || v instanceof WeakSet) return undefined; return { r: ref(v) }; }
    return undefined; // (functions)
  };
  ref(root);
  const out: [Kind, unknown][] = [];
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (Array.isArray(o)) out.push(['a', o.map((v) => val(v) ?? { u: 1 })]);
    else if (o instanceof Map) out.push(['m', [...o].map(([k, v]) => [val(k), val(v)])]);
    else if (o instanceof Set) out.push(['s', [...o].map((v) => val(v))]);
    else {
      const f: Record<string, V> = {};
      for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) { const e = val((o as Record<string, unknown>)[k]); if (e !== undefined) f[k] = e; }
      out.push(['o', f]);
    }
  }
  return { o: out };
}

const kindOf = (o: unknown): Kind | null => (Array.isArray(o) ? 'a' : o instanceof Map ? 'm' : o instanceof Set ? 's' : o && typeof o === 'object' ? 'o' : null);

/**
 * Make root (and everything under it) exactly what was encoded. Objects already here are kept where
 * they line up (so the picture keeps the same players and ball); a player only ever stays the same
 * man (matched by name), wherever he's moved to in the lists.
 */
export function decode(root: object, e: Encoded) {
  const objs: (object | undefined)[] = [root];
  const used = new Set<object>([root]);
  // the players here, by name (a player is an object with a profile)
  const byName = new Map<string, object>();
  {
    const seen = new Set<object>();
    const st: object[] = [root];
    while (st.length) {
      const o = st.pop()!;
      if (seen.has(o)) continue;
      seen.add(o);
      if (isFixed(o)) continue;
      const prof = (o as { profile?: { name?: string } }).profile;
      if (!Array.isArray(o) && !(o instanceof Map) && !(o instanceof Set) && prof && typeof prof.name === 'string' && !byName.has(prof.name)) byName.set(prof.name, o);
      const vals = Array.isArray(o) ? o : o instanceof Map ? [...o.keys(), ...o.values()] : o instanceof Set ? [...o] : Object.values(o);
      for (const v of vals) if (v && typeof v === 'object' && !seen.has(v)) st.push(v);
    }
  }
  // which encoded objects are players, and their names
  const nameOf = (id: number): string | null => {
    const [k, d] = e.o[id];
    if (k !== 'o') return null;
    const p = (d as Record<string, V>).profile;
    if (!p || typeof p !== 'object' || !('r' in p)) return null;
    const [pk, pd] = e.o[p.r];
    const n = pk === 'o' ? (pd as Record<string, V>).name : null;
    return typeof n === 'string' && 'attrs' in (pd as object) ? n : null;
  };
  /** encoded object id, as an object here (reusing `here` if it fits) */
  const get = (id: number, here: unknown): object => {
    let o = objs[id];
    if (o) return o;
    const k = e.o[id][0];
    const name = nameOf(id);
    if (name) { const p = byName.get(name); if (p && !used.has(p)) o = p; }
    else if (here && typeof here === 'object' && kindOf(here) === k && !used.has(here) && !(name === null && (here as { profile?: unknown }).profile)) o = here;
    if (!o) o = k === 'a' ? [] : k === 'm' ? new Map() : k === 's' ? new Set() : {};
    objs[id] = o; used.add(o);
    return o;
  };
  const dec = (v: V, here: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if ('u' in v) return undefined;
    if ('n' in v) return unnum(v.n);
    return get(v.r, here);
  };
  for (let id = 0; id < e.o.length; id++) {
    const [k, d] = e.o[id];
    const o = get(id, undefined);
    if (k === 'a') {
      const a = o as unknown[], src = d as V[];
      const next = src.map((v, i) => dec(v, a[i]));
      a.length = next.length; for (let i = 0; i < next.length; i++) a[i] = next[i];
    } else if (k === 'm') {
      const m = o as Map<unknown, unknown>, src = d as [V, V][];
      const next = src.map(([a, b]) => [dec(a, undefined), dec(b, m.get(dec(a, undefined)))] as const);
      m.clear(); for (const [a, b] of next) m.set(a, b);
    } else if (k === 's') {
      const s = o as Set<unknown>, src = d as V[];
      const next = src.map((v) => dec(v, undefined));
      s.clear(); for (const v of next) s.add(v);
    } else {
      const r = o as Record<string, unknown>, src = d as Record<string, V>;
      for (const key in r) if (Object.prototype.hasOwnProperty.call(r, key) && !(key in src) && typeof r[key] !== 'function') delete r[key];
      for (const key in src) r[key] = dec(src[key], r[key]);
    }
  }
}

// ---- a fingerprint ----

const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
/** a fingerprint of everything reachable from root (two computers agree on it or they've drifted apart) */
export function hash(root: object): number {
  let h = 0x811c9dc5 >>> 0;
  const mix = (x: number) => { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; };
  const seen = new Set<object>();
  const walk = (v: unknown) => {
    if (typeof v === 'number') { f64[0] = v; mix(u32[0]); mix(u32[1]); return; }
    if (typeof v === 'boolean') { mix(v ? 1 : 2); return; }
    if (typeof v === 'string') { for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i)); return; }
    if (v === null || v === undefined) { mix(3); return; }
    if (typeof v !== 'object' || seen.has(v as object)) return;
    seen.add(v as object);
    if (isFixed(v as object)) { walk((v as { name: string }).name); return; }
    if (Array.isArray(v)) { mix(v.length); for (const x of v) walk(x); return; }
    if (v instanceof Map) { mix(v.size); for (const [a, b] of v) { walk(a); walk(b); } return; }
    if (v instanceof Set) { mix(v.size); for (const a of v) walk(a); return; }
    if (v instanceof WeakMap || v instanceof WeakSet) return;
    // (in name order: two copies can hold the same fields in a different order)
    for (const k of Object.keys(v as object).sort()) { const x = (v as Record<string, unknown>)[k]; if (typeof x === 'function') continue; walk(k); walk(x); }
  };
  walk(root);
  return h;
}

/** the fingerprint of a saved state (the same as hashing the world it was saved from would give,
 *  in the sense that two equal states give equal fingerprints) */
export function hashSaved(s: Saved): number {
  let h = 0x811c9dc5 >>> 0;
  const mix = (x: number) => { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; };
  const index = new Map<object, number>();
  s.forEach(([o], i) => index.set(o, i));
  const one = (v: unknown) => {
    if (typeof v === 'number') { f64[0] = v; mix(u32[0]); mix(u32[1]); return; }
    if (typeof v === 'boolean') { mix(v ? 1 : 2); return; }
    if (typeof v === 'string') { for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i)); return; }
    if (v === null || v === undefined) { mix(3); return; }
    if (typeof v === 'object') {
      const i = index.get(v as object);
      if (i !== undefined) { mix(0x5eed); mix(i); return; }
      const n = (v as { name?: unknown }).name;
      if (typeof n === 'string') one(n);
    }
  };
  for (const [, c] of s) {
    if (Array.isArray(c)) { mix(c.length); for (const v of c) { if (Array.isArray(v)) { one(v[0]); one(v[1]); } else one(v); } }
    else { const r = c as Record<string, unknown>; for (const k of Object.keys(r).sort()) { one(k); one(r[k]); } }
  }
  return h;
}

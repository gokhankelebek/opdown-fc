// The team sheet (P, or the TEAM button). Two modes:
//  - line-up, before kick-off: pick the shape, who starts where, and the seven on the bench, from
//    the whole squad; the pitch shows each man in his place, green where it's his position;
//  - the match: both XIs with fitness, ratings, cards and knocks, the benches, the changes, and a
//    full profile for anyone you pick. You change the shape, swap two men's places, and make
//    substitutions (the man coming off, then the one going on: made at the next stoppage).
// The game waits while it's open.
import { ageOf, ATTR_GROUPS, overall, squadPool, TRAIT_INFO, type PlayerProfile, type Position } from './sim/profile';
import { ratings, type PlayerLine } from './sim/stats';
import {
  BENCH_SIZE, canSubNow, cancelSub, clockLabel, defaultLineup, fitsRole, FORMATION_ORDER, FORMATIONS, formationSpots, lineupProblem, MAX_SUBS, MAX_WINDOWS,
  playerRole, requestSub, setFormation, subProblem, swapPlaces, systemInfo, unavailable, type FormationId, type Lineup, type Player, type Side, type World,
} from './sim/world';
import { CLUBS } from './sim/clubs';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ORDER: Record<string, number> = { GK: 0, FB: 1, CB: 2, DM: 3, CM: 4, AM: 5, W: 6, ST: 7 };
const POS_NAME: Record<string, string> = { GK: 'Goalkeeper', CB: 'Centre-back', FB: 'Full-back', DM: 'Holding midfielder', CM: 'Central midfielder', AM: 'Attacking midfielder', W: 'Winger', ST: 'Striker' };
const asPos = (r: string) => (r in ORDER ? r : 'CM') as Position;
const surname = (n: string) => n.split(' ').slice(-1)[0];
const isGK = (q: PlayerProfile) => (q.pos ?? []).includes('GK');
const LS = 'tfc.lineup';

type Pick = { kind: 'pitch'; p: Player } | { kind: 'gk' } | { kind: 'bench'; q: PlayerProfile } | { kind: 'off'; p: Player } | { kind: 'prof'; q: PlayerProfile }
  | { kind: 'scout'; q: PlayerProfile; role: string; num: number };

/** remember your line-up between visits (by name) */
export function savedLineup(): Lineup {
  const lu = defaultLineup();
  try {
    const raw = JSON.parse(localStorage.getItem(LS) ?? 'null') as { f: FormationId; xi: Record<string, string>; gk: string; bench: string[] } | null;
    if (!raw) return lu;
    const pool = squadPool();
    const by = (n: string) => pool.find((q) => q.name === n);
    const xi: Record<number, PlayerProfile> = {};
    for (const [k, n] of Object.entries(raw.xi)) { const q = by(n); if (q) xi[Number(k)] = q; }
    const cand: Lineup = { formation: FORMATION_ORDER.includes(raw.f) ? raw.f : '4-3-3', xi, gk: by(raw.gk) ?? lu.gk, bench: raw.bench.map(by).filter((q): q is PlayerProfile => !!q) };
    return lineupProblem(cand, true) ? lu : cand;
  } catch { return lu; }
}
/**
 * The cup: anyone suspended or injured is swapped out for the best available man for that place
 * (bench men first, then the rest of the squad). Returns what was changed.
 */
function fixUnavailable(lu: Lineup): string[] {
  const changed: string[] = [];
  const used = () => new Set<PlayerProfile>([lu.gk, ...Object.values(lu.xi), ...lu.bench]);
  const free = (q: PlayerProfile) => !unavailable.has(q.name);
  const candidates = () => { const u = used(); return [...lu.bench.filter(free), ...squadPool().filter((q) => !u.has(q) && free(q))]; };
  if (!free(lu.gk)) {
    const k = candidates().find((q) => isGK(q));
    if (k) { changed.push(`${surname(k.name)} in goal for ${surname(lu.gk.name)}`); lu.bench = lu.bench.filter((q) => q !== k); lu.gk = k; }
  }
  for (const [slot, q] of Object.entries(lu.xi)) {
    if (free(q)) continue;
    const role = FORMATIONS[lu.formation].slots[Number(slot)].role;
    const c = candidates().filter((x) => !isGK(x)).sort((a, b) => fitsRole(b, role) - fitsRole(a, role) || overall(b, asPos(role)) - overall(a, asPos(role)))[0];
    if (!c) continue;
    lu.bench = lu.bench.filter((x) => x !== c);
    lu.xi[Number(slot)] = c;
    changed.push(`${surname(c.name)} for ${surname(q.name)}`);
  }
  lu.bench = lu.bench.filter(free);
  while (lu.bench.length < BENCH_SIZE) { const c = candidates().find((x) => !lu.bench.includes(x)); if (!c) break; lu.bench.push(c); }
  return changed;
}

function saveLineup(lu: Lineup) {
  try {
    const xi: Record<string, string> = {};
    for (const [k, q] of Object.entries(lu.xi)) xi[k] = q.name;
    localStorage.setItem(LS, JSON.stringify({ f: lu.formation, xi, gk: lu.gk.name, bench: lu.bench.map((q) => q.name) }));
  } catch { /* private mode */ }
}

export class TeamSheet {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private w: World | null = null;
  private mode: 'match' | 'lineup' = 'match';
  private view: 'list' | 'pitch' = 'list';
  private tab: Side = 'us';
  private sel: Pick | null = null;
  /** on your side: the man you've picked to come off */
  private offPick: Player | 'gk' | null = null;
  /** match mode, pitch view: the man picked to swap places */
  private swapPick: Player | null = null;
  private note = '';
  /** line-up mode: the draft, what's picked (a key: x9, g, b3, s2), and what to do on kick-off */
  private draft: Lineup | null = null;
  private lpick: string | null = null;
  private onKick: ((lu: Lineup) => void) | null = null;
  /** line-up mode: your side, or a look at theirs */
  private ltab: Side = 'us';

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'teamsheet';
    this.el.innerHTML = '<div class="tspanel"></div>';
    this.body = this.el.querySelector('.tspanel')!;
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  }

  get open() { return this.el.classList.contains('on'); }
  get lineupMode() { return this.open && this.mode === 'lineup'; }

  /** open it (optionally on one of your players' profiles), or close it */
  toggle(w: World, on = !this.open, focus?: Player, note = '') {
    if (!w.match) return;
    if (this.mode === 'lineup' && this.open) { if (!on) this.kick(); return; }
    this.w = w;
    this.mode = 'match';
    this.el.classList.toggle('on', on);
    if (on) {
      this.tab = focus && w.opp.includes(focus) ? 'them' : 'us';
      this.sel = focus ? { kind: 'pitch', p: focus } : null;
      this.offPick = null; this.swapPick = null; this.note = note;
      this.render();
    }
  }

  /** before kick-off: pick the side; onKick gets the line-up when you're done */
  openLineup(w: World, onKick: (lu: Lineup) => void) {
    this.w = w;
    this.mode = 'lineup';
    this.draft = savedLineup();
    this.lpick = null; this.sel = null; this.note = ''; this.ltab = 'us';
    const changed = fixUnavailable(this.draft);
    if (changed.length) this.note = `Missing this match: ${[...unavailable.keys()].map(surname).join(', ')} · changes: ${changed.join(', ')}`;
    this.onKick = onKick;
    this.el.classList.add('on');
    this.render();
  }

  /** Enter: kick off (line-up mode) */
  key(e: KeyboardEvent) {
    if (this.lineupMode && (e.key === 'Enter' || e.key === 'Escape')) { this.kick(); return true; }
    return false;
  }

  private kick() {
    const lu = this.draft!;
    const why = lineupProblem(lu);
    if (why) { this.note = `Can't kick off yet: ${why}`; this.render(); return; }
    saveLineup(lu);
    this.el.classList.remove('on');
    this.mode = 'match';
    const cb = this.onKick; this.onKick = null;
    cb?.(lu);
  }

  // ---------- line-up: what's at a key, and swapping two keys ----------
  private reserves(): PlayerProfile[] {
    const lu = this.draft!;
    const used = new Set<PlayerProfile>([lu.gk, ...Object.values(lu.xi), ...lu.bench]);
    return squadPool().filter((q) => !used.has(q));
  }
  private at(k: string): PlayerProfile | undefined {
    const lu = this.draft!;
    if (k === 'g') return lu.gk;
    const n = Number(k.slice(1));
    if (k[0] === 'x') return lu.xi[n];
    if (k[0] === 'b') return lu.bench[n];
    return this.reserves()[n];
  }
  private put(k: string, q: PlayerProfile | undefined) {
    const lu = this.draft!;
    const n = Number(k.slice(1));
    if (k === 'g') { if (q) lu.gk = q; }
    else if (k[0] === 'x') { if (q) lu.xi[n] = q; }
    else if (k[0] === 'b') { if (q) lu.bench[n] = q; else lu.bench.splice(n, 1); }
  }
  private swap(a: string, b: string) {
    const qa = this.at(a), qb = this.at(b);
    if (!qa || !qb || a === b) return;
    // (keepers: only in goal or on the bench)
    const gkOk = (k: string, q: PlayerProfile) => (k === 'g' ? isGK(q) : k[0] === 'x' ? !isGK(q) : true);
    if (!gkOk(a, qb) || !gkOk(b, qa)) { this.note = a === 'g' || b === 'g' ? 'Only a keeper can go in goal' : 'A keeper can\'t play outfield'; return; }
    if (a[0] === 's' && b[0] === 's') return;
    // the reserve list shifts as soon as one moves, so place the reserve last
    if (a[0] === 's') { this.put(b, qa); }
    else if (b[0] === 's') { this.put(a, qb); }
    else { this.put(a, qb); this.put(b, qa); }
    this.note = `${surname(qb.name)} ⇄ ${surname(qa.name)}`;
  }

  private click(e: Event) {
    const w = this.w;
    if (!w) return;
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!t) { if (e.target === this.el && this.mode === 'match') this.toggle(w, false); return; }
    const act = t.dataset.act!, i = Number(t.dataset.i ?? -1);
    if (act === 'close') { this.toggle(w, false); return; }
    if (act === 'kick') { this.kick(); return; }
    if (act === 'form') {
      const f = t.dataset.f as FormationId;
      if (this.mode === 'lineup') this.draft!.formation = f; else { setFormation(w, f); this.note = `Now ${f}: ${FORMATIONS[f].name.toLowerCase()}`; }
    }
    if (act === 'view') { this.view = t.dataset.v as 'list' | 'pitch'; this.swapPick = null; }
    if (act === 'reset' && this.draft) { this.draft = defaultLineup(); this.lpick = null; this.note = 'Back to the usual XI'; }
    if (act === 'ltab') { this.ltab = t.dataset.side as Side; this.sel = null; this.lpick = null; this.note = ''; }
    if (act === 'scout') {
      // their man: his card
      const all = this.scoutList(w);
      const e = all[i];
      if (e) this.sel = { kind: 'scout', q: e.q, role: e.role, num: e.num };
    }
    if (act === 'lk') {
      // line-up: first tap picks (and shows his profile), second tap swaps the two
      const k = t.dataset.k!;
      const q = this.at(k);
      if (this.lpick && this.lpick !== k) { this.swap(this.lpick, k); this.lpick = null; }
      else { this.lpick = this.lpick === k ? null : k; this.note = this.lpick ? 'Now tap where he goes, or who he swaps with' : ''; }
      if (q) this.sel = { kind: 'prof', q: this.at(k) ?? q };
    }
    if (this.mode === 'match') this.matchClick(w, act, i, t);
    this.render();
    // (on a phone the card is below the lists: bring it into view)
    if (act === 'scout' && innerWidth < 700) this.body.querySelector('.tscol.prof')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private matchClick(w: World, act: string, i: number, t: HTMLElement) {
    const side = this.tab;
    const list = side === 'us' ? w.team : w.opp;
    const st = w.subs[side];
    if (act === 'tab') { this.tab = t.dataset.side as Side; this.sel = null; this.offPick = null; this.swapPick = null; this.note = ''; }
    if (act === 'pitch') {
      const p = list[i];
      this.sel = { kind: 'pitch', p };
      if (side === 'us' && w.phase !== 'full') {
        if (this.view === 'pitch') {
          if (this.swapPick && this.swapPick !== p) { swapPlaces(w, this.swapPick, p); this.note = `${surname(this.swapPick.profile.name)} and ${surname(p.profile.name)} swap places`; this.swapPick = null; }
          else { this.swapPick = this.swapPick === p ? null : p; this.note = this.swapPick ? 'Tap another man to swap places with him, or a bench player to bring on for him' : ''; }
        }
        this.offPick = this.offPick === p ? null : p;
      }
    }
    if (act === 'inj') {
      const p = st.injured[i];
      this.sel = { kind: 'off', p };
      if (side === 'us' && w.phase !== 'full') this.offPick = this.offPick === p ? null : p;
    }
    if (act === 'gk') {
      this.sel = { kind: 'gk' };
      if (side === 'us' && w.phase !== 'full') this.offPick = this.offPick === 'gk' ? null : 'gk';
    }
    if (act === 'off') this.sel = { kind: 'off', p: st.off[i] };
    if (act === 'bench') {
      const q = st.bench[i];
      if (side === 'us' && this.offPick && w.phase !== 'full') {
        if (isGK(q) !== (this.offPick === 'gk')) this.note = isGK(q) ? 'A keeper can only replace the keeper' : 'Only a keeper can replace the keeper';
        else {
          const why = requestSub(w, 'us', this.offPick, q);
          this.note = why ? `Can't make that change: ${why}` : canSubNow(w) ? 'Change made as play restarts' : 'Change made at the next stoppage';
          if (!why) { this.offPick = null; this.swapPick = null; this.sel = { kind: 'bench', q }; }
        }
      } else this.sel = { kind: 'bench', q };
    }
    if (act === 'cancel') { cancelSub(w, 'us', i); this.note = 'Change cancelled'; }
  }

  private render() {
    if (this.mode === 'lineup') this.renderLineup(); else this.renderMatch();
  }

  // ---------- the pitch: each place in the shape, with his chip ----------
  private pitch(f: FormationId, chip: (slot: number, role: string) => string, gk: string) {
    // (in % of the pitch; then nudged apart so no two chips sit on top of each other)
    const pts = formationSpots(f).map((s) => ({ ...s, px: 50 + (s.x / 31) * 42, py: 9 + ((10 - s.y) / 42) * 74 }));
    for (let it = 0; it < 40; it++) {
      for (const a of pts) for (const b of pts) {
        if (a === b) continue;
        const dx = b.px - a.px, dy = b.py - a.py;
        if (Math.abs(dx) < 21 && Math.abs(dy) < 10.5) {
          // push sideways if they're more side by side, else up/down
          if (Math.abs(dx) / 21 >= Math.abs(dy) / 10.5 || Math.abs(dy) < 2) { const m = (21 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1); a.px -= m * 0.5; b.px += m * 0.5; }
          else { const m = (10.5 - Math.abs(dy)) / 2 * (dy >= 0 ? 1 : -1); a.py -= m * 0.5; b.py += m * 0.5; }
        }
      }
      for (const a of pts) { a.px = Math.max(11, Math.min(89, a.px)); a.py = Math.max(6, Math.min(80, a.py)); }
    }
    return `<div class="tpitch"><i class="half"></i><i class="circ"></i><i class="box"></i><i class="box6"></i>
      ${pts.map((s) => `<div class="spot" style="left:${s.px.toFixed(1)}%;top:${s.py.toFixed(1)}%">${chip(s.slot, s.role)}</div>`).join('')}
      <div class="spot" style="left:50%;top:92%">${gk}</div></div>`;
  }

  private formBar(cur: FormationId, enabled: boolean) {
    return `<div class="forms">${FORMATION_ORDER.map((f) => `<button class="fbtn${f === cur ? ' on' : ''}" data-act="form" data-f="${f}" ${enabled ? '' : 'disabled'} title="${esc(FORMATIONS[f].name)}">${f}</button>`).join('')}</div>`;
  }

  /** the two tabs before kick-off: your side, and a look at theirs */
  private ltabs() {
    const w = this.w!;
    return `<div class="tabs"><button class="tab${this.ltab === 'us' ? ' on' : ''}" data-act="ltab" data-side="us"><i class="us"></i>TFC</button>` +
      `<button class="tab${this.ltab === 'them' ? ' on' : ''}" data-act="ltab" data-side="them"><i class="them"></i>${esc(w.oppShort)}</button></div>`;
  }

  /** their XI and bench as the scouting tab lists them: who, where, how good */
  private scoutList(w: World) {
    const xi = [...w.opp].map((p) => ({ q: p.profile, role: playerRole(w, 'them', p), num: p.num, bench: false }))
      .sort((a, b) => (ORDER[a.role] ?? 4) - (ORDER[b.role] ?? 4) || a.num - b.num);
    const gk = w.keeper ? [{ q: w.keeper.profile, role: 'GK', num: 1, bench: false }] : [];
    const bench = w.oppBench.map((q, i) => ({ q, role: (q.pos ?? ['CM'])[0], num: q.shirt ?? 12 + i, bench: true }));
    return [...gk, ...xi, ...bench];
  }

  /** before kick-off: a look at who you're playing (their XI, how they play, the men to watch, the bench) */
  private renderScout() {
    const w = this.w!;
    const all = this.scoutList(w);
    const club = CLUBS.find((c) => c.id === w.oppClub);
    const sys = systemInfo(w.oppSystem);
    const ovr = (e: { q: PlayerProfile; role: string }) => overall(e.q, e.role === 'GK' ? 'GK' : asPos(e.role));
    const starters = all.filter((e) => !e.bench);
    const avg = Math.round(starters.reduce((a, e) => a + ovr(e), 0) / Math.max(1, starters.length));
    const rating = club?.rating ?? 0;
    const strength = rating >= 2 ? 'one of the strongest' : rating === 1 ? 'stronger than most' : rating === 0 ? 'about average' : rating === -1 ? 'weaker than most' : 'one of the weakest';
    const PLAN: Record<string, string> = {
      positional: 'They keep the ball, pass through the thirds and look for a free man between your lines; overloads out wide end in a cut-back.',
      press: 'They press high and hunt the ball in your half; win it and they go straight at goal. Quick passing beats the first wave.',
      midblock: 'They sit in a compact middle block, wait for your mistake and break fast; wing-backs get forward and cross.',
      direct: 'They go long early to a target man, fight for the second ball and get crosses into your box.',
    };
    const watch = starters.filter((e) => e.role !== 'GK').sort((a, b) => ovr(b) - ovr(a)).slice(0, 3);
    const row = (e: typeof all[number]) => {
      const i = all.indexOf(e);
      const pick = this.sel?.kind === 'scout' && this.sel.q === e.q;
      return `<button class="row${pick ? ' offpick' : ''}" data-act="scout" data-i="${i}"><span class="pos">${e.role}</span><span class="num">${e.num}</span><span class="nm">${esc(e.q.name)}</span><span class="age">${ageOf(e.q)}</span><span class="ovr">${ovr(e)}</span><span class="sty">${esc(e.q.style)}</span></button>`;
    };
    const lines: [string, (r: string) => boolean][] = [['Goalkeeper', (r) => r === 'GK'], ['Defence', (r) => r === 'CB' || r === 'FB'], ['Midfield', (r) => r === 'DM' || r === 'CM' || r === 'AM'], ['Attack', (r) => r === 'W' || r === 'ST']];
    const xiRows = lines.map(([name, f]) => { const ps = starters.filter((e) => f(e.role)); return ps.length ? `<h3>${name} <small>${ps.length}</small></h3><div class="rows">${ps.map(row).join('')}</div>` : ''; }).join('');
    const s = this.sel?.kind === 'scout' ? this.sel : null;
    this.body.innerHTML = `
      <div class="tshead">
        ${this.ltabs()}
        <div class="ttl">${esc(w.oppName.toUpperCase())}</div>
        <div class="when">TFC v ${esc(w.oppShort)} · scouting report</div>
        <div class="count">XI rating <b>${avg}</b> · average age <b>${(starters.reduce((a, e) => a + ageOf(e.q), 0) / Math.max(1, starters.length)).toFixed(1)}</b> · ${strength}</div>
      </div>
      <div class="tsgrid">
        <div class="tscol">
          <h3>How they play <small>${esc(sys.name)} · ${esc(sys.shape)}</small></h3>
          <div class="scoutnote">${esc(PLAN[w.oppSystem] ?? '')}</div>
          ${xiRows}
        </div>
        <div class="tscol">
          <h3>Men to watch</h3>
          <div class="watch">${watch.map((e) => `<button class="wcard" data-act="scout" data-i="${all.indexOf(e)}"><b>${ovr(e)}</b><span>${esc(e.q.name)}</span><em>${e.role} · ${ageOf(e.q)} · ${esc(e.q.style)}${e.q.traits.length ? ` · ${esc(e.q.traits.map((t) => t.name).join(', '))}` : ''}</em></button>`).join('')}</div>
          <h3>Bench <small>${all.filter((e) => e.bench).length}</small></h3>
          <div class="rows">${all.filter((e) => e.bench).map(row).join('') || '<div class="empty">No bench</div>'}</div>
        </div>
        <div class="tscol prof">${s ? this.card(s.q, s.role, s.num, null, false, [], 'them') : '<div class="empty big">Tap one of their players to see his profile: his attributes, his traits, his strong foot.</div>'}</div>
      </div>
      <div class="tsfoot"><span class="hint">Their side for this match · pick yours on the TFC tab</span>
        <span class="btns"><button class="ghost" data-act="ltab" data-side="us">◀ Your side</button><button class="kickoff" data-act="kick" ${lineupProblem(this.draft!) ? 'disabled' : ''}>KICK OFF ▶</button></span></div>`;
  }

  private renderLineup() {
    const w = this.w!;
    if (this.ltab === 'them') { this.renderScout(); return; }
    const lu = this.draft!;
    const res = this.reserves();
    const fitCls = (q: PlayerProfile, role: string) => (role === 'GK' ? (isGK(q) ? 'ok' : 'bad') : ['bad', 'meh', 'ok'][fitsRole(q, role)]);
    const chip = (k: string, q: PlayerProfile | undefined, role: string) => !q ? '' : `<button class="pchip ${fitCls(q, role)}${this.lpick === k ? ' pick' : ''}" data-act="lk" data-k="${k}">
        <b>${q.shirt ?? ''}</b><span>${esc(surname(q.name))}</span><em>${role} · ${overall(q, role === 'GK' ? 'GK' : asPos(role))}</em></button>`;
    const pitch = this.pitch(lu.formation, (slot, role) => chip(`x${slot}`, lu.xi[slot], role), chip('g', lu.gk, 'GK'));
    const row = (k: string, q: PlayerProfile) => {
      const pos = (q.pos ?? ['CM'])[0];
      return `<button class="row${this.lpick === k ? ' offpick' : ''}" data-act="lk" data-k="${k}"><span class="pos">${(q.pos ?? []).slice(0, 2).join('/') || '–'}</span><span class="num">${q.shirt ?? ''}</span><span class="nm">${esc(q.name)}</span><span class="age">${ageOf(q)}</span><span class="ovr">${overall(q, pos)}</span><span class="sty">${unavailable.has(q.name) ? `<span class="tag out">${unavailable.get(q.name)!.startsWith('injured') ? 'INJURED' : 'BANNED'}</span>` : esc(q.style)}</span></button>`;
    };
    const why = lineupProblem(lu);
    const xiAvg = Math.round(Object.entries(lu.xi).reduce((a, [k, q]) => a + overall(q, asPos(FORMATIONS[lu.formation].slots[Number(k)].role)), overall(lu.gk, 'GK')) / 11);
    const outOfPos = Object.entries(lu.xi).filter(([k, q]) => fitsRole(q, FORMATIONS[lu.formation].slots[Number(k)].role) === 0).length;
    this.body.innerHTML = `
      <div class="tshead">
        ${this.ltabs()}
        <div class="ttl">MATCHDAY SQUAD</div>
        <div class="when">TFC v ${esc(w.oppShort)}</div>
        ${this.formBar(lu.formation, true)}
        <div class="count">XI rating <b>${xiAvg}</b> · average age <b>${((Object.values(lu.xi).reduce((a, q) => a + ageOf(q), 0) + ageOf(lu.gk)) / 11).toFixed(1)}</b>${outOfPos ? ` · <span class="warn">${outOfPos} out of position</span>` : ''}</div>
      </div>
      <div class="tsgrid">
        <div class="tscol">
          <h3>${lu.formation} <small>${esc(FORMATIONS[lu.formation].name)}</small></h3>
          ${pitch}
          <div class="flegend"><span><i class="ok"></i>his position</span><span><i class="meh"></i>can play there</span><span><i class="bad"></i>out of position</span></div>
        </div>
        <div class="tscol">
          <h3>Bench <small>${lu.bench.length}/${BENCH_SIZE}</small></h3>
          <div class="rows">${lu.bench.map((q, i) => row(`b${i}`, q)).join('')}</div>
          <h3>Not in the squad <small>${res.length}</small></h3>
          <div class="rows">${res.map((q, i) => row(`s${i}`, q)).join('') || '<div class="empty">Everyone is in the squad</div>'}</div>
        </div>
        <div class="tscol prof">${this.sel?.kind === 'prof' ? this.card(this.sel.q, (this.sel.q.pos ?? ['CM'])[0], this.sel.q.shirt ?? 0, null, false, [], 'us') : '<div class="empty big">Tap a player to see his profile.<br><br>Tap one, then another, to swap them: on the pitch, between the pitch and the bench, or with someone not in the squad.</div>'}</div>
      </div>
      <div class="tsfoot"><span class="hint">${esc(this.note || (why ? `To kick off: ${why}` : 'Pick your XI and the bench, then kick off'))}</span>
        <span class="btns"><button class="ghost" data-act="reset">Usual XI</button><button class="kickoff" data-act="kick" ${why ? 'disabled' : ''}>KICK OFF ▶</button></span></div>`;
    void w;
  }

  private renderMatch() {
    const w = this.w!;
    const side = this.tab;
    const st = w.subs[side];
    const list = side === 'us' ? w.team : w.opp;
    const lines = ratings(w);
    const lineOf = (name: string, s: Side) => lines.find((l) => l.side === s && l.name === name);
    const roleOf = (p: Player) => playerRole(w, side, p);
    const pitch = list.map((p, i) => ({ p, i, r: roleOf(p) })).sort((a, b) => (ORDER[a.r] ?? 4) - (ORDER[b.r] ?? 4) || a.p.slot - b.p.slot);
    const keeper = side === 'us' ? w.homeKeeper : w.keeper;
    const mine = side === 'us';
    const live = w.phase !== 'full';
    const pendingOff = (p: Player | 'gk') => st.pending.findIndex((q) => q.off === p);

    const fitBar = (f: number) => {
      const pc = Math.round(f * 100);
      const cls = f > 0.85 ? 'hi' : f > 0.72 ? 'mid' : 'lo';
      return `<span class="fit ${cls}" title="Fitness ${pc}%"><i style="width:${pc}%"></i></span>`;
    };
    const ratingCell = (l?: PlayerLine) => (l ? `<span class="rt">${l.rating.toFixed(1)}</span>` : '<span class="rt dim">–</span>');
    const isSel = (k: Pick['kind'], v?: unknown) => this.sel?.kind === k && (v === undefined || (this.sel as { p?: unknown; q?: unknown }).p === v || (this.sel as { q?: unknown }).q === v);
    const knockTag = (p: Player) => ((p.limpT ?? 0) > 0 ? '<span class="knock" title="Carrying a knock">✚</span>' : '');

    const gkLine = lineOf(keeper?.profile.name ?? '', side) ?? lines.find((l) => l.side === side && l.keeper);
    let first: string;
    if (this.view === 'pitch' && mine) {
      const bySlot = new Map(list.map((p, i) => [p.slot, { p, i }] as const));
      const chip = (slot: number, role: string) => {
        const e = bySlot.get(slot);
        if (!e) return '<span class="pchip empty">–</span>';
        const { p, i } = e;
        const f = Math.round(p.fit * 100);
        return `<button class="pchip ${['bad', 'meh', 'ok'][fitsRole(p.profile, role)]}${this.swapPick === p || this.offPick === p ? ' pick' : ''}" data-act="pitch" data-i="${i}">
          <b>${p.num}</b><span>${esc(surname(p.profile.name))}${knockTag(p)}${p.yellow ? '<i class="cardy"></i>' : ''}</span><em>${role} · ${f}%</em>
          <u style="width:${f}%" class="${p.fit > 0.85 ? 'hi' : p.fit > 0.72 ? 'mid' : 'lo'}"></u></button>`;
      };
      const gkChip = keeper ? `<button class="pchip ok${this.offPick === 'gk' ? ' pick' : ''}" data-act="gk"><b>1</b><span>${esc(surname(keeper.profile.name))}</span><em>GK</em></button>` : '';
      first = `<h3>${w.usFormation} <small>tap two men to swap places</small></h3>${this.pitch(w.usFormation, chip, gkChip)}`;
    } else {
      const rows = [
        keeper ? `<button class="row${isSel('gk') ? ' sel' : ''}${this.offPick === 'gk' && mine ? ' offpick' : ''}" data-act="gk">
          <span class="pos">GK</span><span class="num">${keeper.profile.shirt ?? 1}</span><span class="nm">${esc(keeper.profile.name)}</span>
          <span class="ovr">${overall(keeper.profile, 'GK')}</span><span class="fit hi"><i style="width:100%"></i></span>${ratingCell(gkLine)}
          ${pendingOff('gk') >= 0 ? '<span class="tag out">OFF</span>' : ''}</button>` : '',
        ...pitch.map(({ p, i, r }) => {
          const l = lineOf(p.profile.name, side);
          const bits = `${knockTag(p)}${p.yellow ? '<span class="cardy"></span>' : ''}${l?.goals ? `<span class="g">${'⚽'.repeat(Math.min(3, l.goals))}</span>` : ''}${l?.subOn ? `<span class="tag in">▲ ${esc(l.subOn)}</span>` : ''}`;
          return `<button class="row${isSel('pitch', p) ? ' sel' : ''}${this.offPick === p && mine ? ' offpick' : ''}" data-act="pitch" data-i="${i}">
            <span class="pos">${r}</span><span class="num">${p.num}</span><span class="nm">${esc(p.profile.name)}${w.player === p && mine ? ' <em>you</em>' : ''}</span>
            <span class="ovr">${overall(p.profile, asPos(r))}</span>${fitBar(p.fit)}${ratingCell(l)}${bits}
            ${pendingOff(p) >= 0 ? '<span class="tag out">OFF</span>' : ''}</button>`;
        }),
      ].join('');
      first = `<h3>On the pitch <small>pos · # · name · ovr · fitness · rating</small></h3><div class="rows">${rows}</div>`;
    }

    const injRows = st.injured.map((p, i) => `<button class="row inj${this.offPick === p && mine ? ' offpick' : ''}" data-act="inj" data-i="${i}">
      <span class="pos">✚</span><span class="num">${p.num}</span><span class="nm">${esc(p.profile.name)}</span><span class="tag out">${pendingOff(p) >= 0 ? 'BEING REPLACED' : 'INJURED'}</span></button>`).join('');

    const benchRows = st.bench.map((q, i) => {
      const pend = st.pending.findIndex((x) => x.on === q);
      const pickable = mine && live && !!this.offPick && pend < 0 && !subProblem(w, 'us', this.offPick, q);
      return `<button class="row bench${isSel('bench', q) ? ' sel' : ''}${pickable ? ' can' : ''}" data-act="bench" data-i="${i}">
        <span class="pos">${(q.pos ?? ['–'])[0]}</span><span class="num">${q.shirt ?? ''}</span><span class="nm">${esc(q.name)}</span>
        <span class="ovr">${overall(q, (q.pos ?? ['CM'])[0])}</span><span class="sty">${esc(q.style)}</span>
        ${pend >= 0 ? '<span class="tag in">ON</span>' : pickable ? '<span class="tag go">⇄ ON</span>' : ''}</button>`;
    }).join('') || '<div class="empty">Nobody left on the bench</div>';

    const offRows = st.off.map((p, i) => {
      const l = lineOf(p.profile.name, side);
      return `<button class="row gone${isSel('off', p) ? ' sel' : ''}" data-act="off" data-i="${i}"><span class="pos">▼</span><span class="num">${p.num}</span><span class="nm">${esc(p.profile.name)}</span>${ratingCell(l)}<span class="tag">${esc(l?.subOff ?? '')}</span></button>`;
    }).join('');

    const pend = st.pending.map((q, i) => {
      const offName = q.off === 'gk' ? (keeper?.profile.name ?? 'Keeper') : q.off.profile.name;
      return `<div class="pend"><span>⇄ <b>${esc(q.on.name)}</b> for ${esc(offName)}</span>${mine ? `<button data-act="cancel" data-i="${i}" aria-label="Cancel">✕</button>` : ''}</div>`;
    }).join('');
    const log = st.log.map((r) => `<div class="logl"><span>${esc(r.minute)}</span>▲ #${r.on.num} ${esc(r.on.name)} <i>▼ #${r.off.num} ${esc(r.off.name)}</i></div>`).join('');

    const hint = !mine ? 'Their manager makes his own changes: tired legs from the hour, an injury straight away, and chasing or protecting the result.'
      : !live ? 'Full time.'
      : st.injured.length && !st.pending.length ? `${surname(st.injured[0].profile.name)} is injured: pick him, then someone from the bench to replace him (you're a man short until then)`
      : this.offPick ? 'Now pick who comes on from the bench'
      : `Pick a player on the pitch, then one from the bench · changes are made when the ball's dead`;

    const when = w.phase === 'full' ? 'FULL TIME' : w.phase === 'break' ? 'HALF TIME' : clockLabel(w).min;
    this.body.innerHTML = `
      <div class="tshead">
        <div class="tabs">
          <button class="tab${side === 'us' ? ' on' : ''}" data-act="tab" data-side="us"><i class="us"></i>TFC</button>
          <button class="tab${side === 'them' ? ' on' : ''}" data-act="tab" data-side="them"><i class="them"></i>${esc(w.oppShort)}</button>
        </div>
        <div class="when">${when} · TFC ${w.goals}–${w.against} ${esc(w.oppShort)}</div>
        ${mine ? this.formBar(w.usFormation, live) : ''}
        <div class="count">Changes <b>${st.used}/${MAX_SUBS}</b> · stoppages <b>${st.windows}/${MAX_WINDOWS}</b></div>
        <button class="x" data-act="close" aria-label="Close">✕</button>
      </div>
      <div class="tsgrid">
        <div class="tscol">
          ${mine ? `<div class="views"><button class="${this.view === 'list' ? 'on' : ''}" data-act="view" data-v="list">List</button><button class="${this.view === 'pitch' ? 'on' : ''}" data-act="view" data-v="pitch">Pitch</button></div>` : ''}
          ${first}
          ${injRows ? `<h3>Injured</h3><div class="rows">${injRows}</div>` : ''}
          ${pend ? `<h3>Waiting for a stoppage</h3>${pend}` : ''}
          ${offRows ? `<h3>Come off</h3><div class="rows">${offRows}</div>` : ''}
        </div>
        <div class="tscol">
          <h3>Bench <small>${st.bench.length} left</small></h3>
          <div class="rows">${benchRows}</div>
          ${log ? `<h3>Changes</h3>${log}` : ''}
        </div>
        <div class="tscol prof">${this.profileFor(lines)}</div>
      </div>
      <div class="tsfoot"><span class="hint">${esc(this.note || hint)}</span><span class="keys">P / Esc to close · the game waits</span></div>`;
  }

  /** the card for whoever's picked (or the man you control) */
  private profileFor(lines: PlayerLine[]) {
    const w = this.w!;
    const side = this.tab;
    const s = this.sel ?? (side === 'us' ? { kind: 'pitch' as const, p: w.player } : null);
    if (!s) return '<div class="empty big">Pick a player to see his profile</div>';
    if (s.kind === 'gk') {
      const k = side === 'us' ? w.homeKeeper! : w.keeper;
      return this.card(k.profile, 'GK', k.profile.shirt ?? 1, null, false, lines, side);
    }
    if (s.kind === 'scout') return this.card(s.q, s.role, s.num, null, false, lines, side);
    if (s.kind === 'bench' || s.kind === 'prof') return this.card(s.q, (s.q.pos ?? ['CM'])[0], s.q.shirt ?? 0, null, false, lines, side);
    return this.card(s.p.profile, playerRole(w, side, s.p), s.p.num, s.p.fit, !!s.p.yellow, lines, side, s.kind === 'pitch', s.p);
  }

  private card(prof: PlayerProfile, role: string, num: number, fit: number | null, yellow: boolean, lines: PlayerLine[], side: Side, onPitch = false, p?: Player) {
    const w = this.w!;
    const pos = role === 'GK' ? 'GK' : asPos(role);
    const ovr = overall(prof, pos);
    const b = prof.body;
    const stars = '★'.repeat(b.weakFoot) + '<i>' + '★'.repeat(5 - b.weakFoot) + '</i>';
    const bar = (v: number) => `<span class="ab"><i style="width:${(v / 20) * 100}%" class="${v >= 16 ? 'hi' : v >= 12 ? 'mid' : v >= 8 ? 'lo' : 'vlo'}"></i></span><b>${v}</b>`;
    const groups = ATTR_GROUPS.map((g) => `<div class="ag"><h4>${g.name}</h4>${g.keys.map((k) => `<div class="ar"><span>${k.label}</span>${bar(prof.attrs[k.k])}</div>`).join('')}</div>`).join('');
    const gk = prof.gk ? `<div class="ag"><h4>Goalkeeping</h4>${(['reflexes', 'diving', 'handling', 'rushing'] as const).map((k) => `<div class="ar"><span>${k[0].toUpperCase() + k.slice(1)}</span>${bar(prof.gk![k])}</div>`).join('')}</div>` : '';
    const traits = prof.traits.map((t) => `<div class="tr"><b>${esc(t.name)}${t.plus ? ' +' : ''}</b><span>${esc(TRAIT_INFO[t.name] ?? '')}</span></div>`).join('') || '<div class="tr"><span>No special traits</span></div>';
    const l = lines.find((x) => x.side === side && (x.name === prof.name || (role === 'GK' && x.keeper && x.name.includes(prof.name))));
    const plays = prof.pos ? prof.pos.map((x) => POS_NAME[x]).join(', ') : POS_NAME[pos] ?? pos;
    const fitNote = role !== 'GK' && fitsRole(prof, role) === 0 && onPitch ? `<div class="subnote warn">Playing out of position (${POS_NAME[pos] ?? pos})</div>` : '';
    const match = this.mode === 'lineup' ? '' : l ? `<h3>This match</h3><div class="mstats">
        <div><b>${l.rating.toFixed(1)}</b><span>rating</span></div>
        <div><b>${l.goals}</b><span>goals</span></div><div><b>${l.assists}</b><span>assists</span></div>
        <div><b>${l.shots}</b><span>shots</span></div><div><b>${l.passesDone}/${l.passes}</b><span>passes</span></div>
        ${l.keeper ? `<div><b>${l.saves}</b><span>saves</span></div>` : `<div><b>${l.tacklesWon}</b><span>tackles</span></div><div><b>${l.interceptions}</b><span>interceptions</span></div>`}
      </div>${l.subOn || l.subOff ? `<div class="subnote">${l.subOn ? `Came on ${esc(l.subOn)}` : ''}${l.subOn && l.subOff ? ' · ' : ''}${l.subOff ? `Went off ${esc(l.subOff)}` : ''}</div>` : ''}`
      : `<h3>This match</h3><div class="subnote">${onPitch ? 'No involvement yet' : 'Not played'}</div>`;
    return `
      <div class="phead">
        <div class="pnum ${side}">${num || '–'}</div>
        <div class="pname"><b>${esc(prof.name)}</b><span>${esc(prof.style)} · ${esc(plays)}</span></div>
        <div class="povr"><b>${ovr}</b><span>${pos}</span></div>
      </div>
      <div class="pbody">
        <span><b>${ageOf(prof)}</b> years old</span><span><b>${Math.round(b.height * 100)}</b> cm</span><span><b>${b.mass}</b> kg</span><span>${b.foot === 'R' ? 'Right' : 'Left'}-footed</span><span class="stars" title="Weak foot">Weak foot ${stars}</span>
        ${yellow ? '<span class="bk"><i class="cardy"></i>Booked</span>' : ''}${p && (p.limpT ?? 0) > 0 ? '<span class="bk"><i class="knock">✚</i>Carrying a knock</span>' : ''}
      </div>
      ${fit !== null ? `<div class="pfit"><span>Fitness</span><span class="fitbig"><i style="width:${Math.round(fit * 100)}%" class="${fit > 0.85 ? 'hi' : fit > 0.72 ? 'mid' : 'lo'}"></i></span><b>${Math.round(fit * 100)}%</b></div>` : ''}
      ${fitNote}${match}
      <h3>Attributes <small>1–20</small></h3><div class="attrs">${gk}${groups}</div>
      <h3>Traits</h3><div class="traits">${traits}</div>
      ${onPitch && side === 'us' && w.phase !== 'full' && this.mode === 'match' ? '<div class="subnote">Pick someone on the bench to bring on for him</div>' : ''}`;
  }
}

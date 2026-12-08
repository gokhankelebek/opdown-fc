// The title screen (after the "Menu" artboard in Topdown FC — Look of the Game): the game opens here
// instead of straight into a match. Quick match, and the match settings beside it: the opponent
// (Rovers' four ways of playing, or a surprise), how long, the weather and the time of day; who's
// playing (1P / 2P / online). On the right: the next match, and your last five results.
// Mouse, keyboard (↑↓ choose, ←→ change, Enter play, Esc back) or a gamepad (stick/d-pad, A, B).
import { CLUBS, clubById } from './sim/clubs';
import { SYSTEM_ORDER, systemInfo, HALF_LENGTHS, DIFFICULTIES, type SystemId, type Difficulty } from './sim/world';

export type Time = 'day' | 'sunset' | 'night';
export type Weather = 'clear' | 'rain' | 'snow';
export interface MatchSettings { /** a club's id, or 'random' */ club?: string; /** their way of playing: their own, one you pick, or a surprise */ opp: SystemId | 'random' | 'own'; halfLen: number; time: Time; weather: Weather; level: Difficulty; steer?: Steer }
export type Steer = 'smooth' | '8way';
const STEERS: Steer[] = ['smooth', '8way'];
const STEER_NAME: Record<Steer, string> = { smooth: 'Smooth turns', '8way': '8 directions' };
const LEVEL_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

const TIMES: Time[] = ['day', 'sunset', 'night'];
const WEATHERS: Weather[] = ['clear', 'rain', 'snow'];
const TIME_NAME: Record<Time, string> = { day: 'Afternoon', sunset: 'Sunset', night: 'Night' };
const WX_NAME: Record<Weather, string> = { clear: 'Clear', rain: 'Rain', snow: 'Snow' };
const OPPS: (SystemId | 'random' | 'own')[] = ['own', ...SYSTEM_ORDER, 'random'];
const CLUB_IDS = [...CLUBS.map((c) => c.id), 'random'];
const stars = (r: number) => '★'.repeat(r + 3) + '☆'.repeat(2 - r);
const clubText = (id: string) => (id === 'random' ? 'Surprise me' : `${clubById(id).name} ${stars(clubById(id).rating)}`);
const BLURB: Record<SystemId, string> = {
  positional: 'Keep the ball, build from the back, five across the front when they have it.',
  press: 'Push up and go man for man: lose it in your own half and they are on you.',
  midblock: 'Sit in a block of five and four, then break fast when they win it.',
  direct: 'Long balls up to two strikers, and danger from every set piece.',
};
const oppName = (o: SystemId | 'random' | 'own', club = 'rovers') => (o === 'random' ? 'Surprise me' : o === 'own' ? (club === 'random' ? 'Their usual' : `Their usual · ${systemInfo(clubById(club).system).name}`) : systemInfo(o).name);

type Row = { key: string; label: string; value?: () => string; change?: (d: number) => void; pick?: () => void };

export class MainMenu {
  readonly el: HTMLElement;
  open = false;
  settings: MatchSettings;
  /** "Resume" is offered (a match is on) */
  private canResume = false;
  private sel = 0;
  private rows: Row[] = [];
  private list: HTMLElement;
  private card: HTMLElement;
  private padPrev = { up: false, down: false, left: false, right: false, a: false, b: false };
  onQuickMatch: (s: MatchSettings) => void = () => {};
  onResume: () => void = () => {};
  onPlayers: () => void = () => {};
  onSteer: (s: 'smooth' | '8way') => void = () => {};
  onCup: () => void = () => {};
  /** what the cup row says (the round you're in, or "8 teams · knockout") */
  cupText = () => '8 teams · knockout';
  /** what the 2-players row says (1P / 2P / online code) */
  playersText = () => '1P';

  constructor(root: HTMLElement, saved: MatchSettings) {
    this.settings = { ...saved };
    this.el = document.createElement('div');
    this.el.className = 'mainmenu';
    this.el.innerHTML = `
      <div class="mm-shade"></div><div class="mm-circle"></div><div class="mm-line"></div>
      <div class="mm-title">
        <div class="mm-season"><svg width="40" height="40" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><rect x="2" y="0" width="4" height="8" fill="#fff"/><rect x="0" y="2" width="8" height="4" fill="#fff"/><rect x="1" y="1" width="6" height="6" fill="#fff"/><rect x="3" y="3" width="2" height="2" fill="#14171c"/><rect x="1" y="1" width="1" height="1" fill="#14171c"/><rect x="6" y="6" width="1" height="1" fill="#14171c"/></svg><span>SEASON 2026</span></div>
        <h1>TOPDOWN<br><span>FC</span></h1>
        <p>One button. Aftertouch. Ninety seconds of chaos.</p>
      </div>
      <nav class="mm-list" aria-label="Main menu"></nav>
      <aside class="mm-card"></aside>
      <div class="mm-keys"><span><b>↑↓</b> Choose</span><span><b>←→</b> Change</span><span><b>A</b> / <b>Enter</b> Select</span><span><b>B</b> / <b>Esc</b> Back</span></div>`;
    root.appendChild(this.el);
    this.list = this.el.querySelector('.mm-list')!;
    this.card = this.el.querySelector('.mm-card')!;
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    const poll = () => { if (this.open) this.pollPad(); requestAnimationFrame(poll); };
    requestAnimationFrame(poll);
  }

  private build() {
    const s = this.settings;
    const cycle = <T,>(list: readonly T[], cur: T, d: number) => list[(list.indexOf(cur) + d + list.length) % list.length];
    this.rows = [
      ...(this.canResume ? [{ key: 'resume', label: 'RESUME', value: () => 'back to the match', pick: () => this.onResume() }] : []),
      { key: 'quick', label: 'QUICK MATCH', value: () => (s.club && s.club !== 'random' ? `vs ${clubById(s.club).name}` : s.club === 'random' ? 'vs a surprise' : 'vs Rovers'), pick: () => this.onQuickMatch({ ...this.settings }) },
      { key: 'cup', label: 'CUP', value: () => this.cupText(), pick: () => this.onCup() },
      { key: 'level', label: 'DIFFICULTY', value: () => LEVEL_NAME[s.level], change: (d) => { s.level = cycle(DIFFICULTIES, s.level, d); } },
      { key: 'club', label: 'OPPONENT', value: () => clubText(s.club ?? 'rovers'), change: (d) => { s.club = cycle(CLUB_IDS, s.club ?? 'rovers', d); } },
      { key: 'opp', label: 'TACTICS', value: () => oppName(s.opp, s.club), change: (d) => { s.opp = cycle(OPPS, s.opp, d); } },
      { key: 'len', label: 'MATCH LENGTH', value: () => `${(s.halfLen * 2) / 60} min`, change: (d) => { s.halfLen = cycle(HALF_LENGTHS, s.halfLen, d); } },
      { key: 'wx', label: 'WEATHER', value: () => WX_NAME[s.weather], change: (d) => { s.weather = cycle(WEATHERS, s.weather, d); } },
      { key: 'time', label: 'TIME OF DAY', value: () => TIME_NAME[s.time], change: (d) => { s.time = cycle(TIMES, s.time, d); } },
      { key: 'steer', label: 'KEYBOARD', value: () => STEER_NAME[s.steer ?? 'smooth'], change: (d) => { s.steer = cycle(STEERS, s.steer ?? 'smooth', d); this.onSteer(s.steer); } },
      { key: 'players', label: 'PLAYERS', value: () => this.playersText(), pick: () => this.onPlayers() },
    ];
    this.sel = Math.min(this.sel, this.rows.length - 1);
    this.list.innerHTML = '';
    this.rows.forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'mm-item';
      b.dataset.key = r.key;
      b.innerHTML = r.change
        ? `<span>${r.label}</span><span class="mm-val"><i class="mm-arrow" data-d="-1">‹</i><em></em><i class="mm-arrow" data-d="1">›</i></span>`
        : `<span>${r.label}</span><span class="mm-val"><em></em></span>`;
      b.addEventListener('mouseenter', () => { this.sel = i; this.paint(); });
      b.addEventListener('click', (e) => {
        this.sel = i;
        const d = Number((e.target as HTMLElement).dataset?.d ?? 0);
        if (r.change) r.change(d || 1); else r.pick?.();
        this.paint();
      });
      this.list.appendChild(b);
    });
    this.paint();
  }

  private paint() {
    [...this.list.children].forEach((b, i) => {
      b.classList.toggle('on', i === this.sel);
      b.querySelector('em')!.textContent = this.rows[i].value?.() ?? '';
    });
    const s = this.settings;
    const club = s.club && s.club !== 'random' ? clubById(s.club) : null;
    const sysId = s.opp === 'own' ? club?.system ?? null : s.opp === 'random' ? null : s.opp;
    const info = sysId ? systemInfo(sysId) : null;
    const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
    const results = lastResults();
    this.card.innerHTML = `
      <div class="mm-h">NEXT MATCH</div>
      <div class="mm-vs"><b>TFC</b><span>vs</span><b${club ? ` style="color:${hex(club.kit.shirt === 0x26292f ? club.kit.socks : club.kit.shirt)}"` : ''}>${club ? club.short : '?'}</b></div>
      ${club ? `<div class="mm-meta">Strength <span class="mm-stars">${stars(club.rating)}</span></div>` : '<div class="mm-meta">A club picked at random at kick-off</div>'}
      <div class="mm-sys">${info ? `${info.name} <small>${info.shape}</small>` : 'A way of playing you won\'t know until kick-off'}</div>
      ${sysId ? `<div class="mm-desc">${BLURB[sysId]}</div>` : ''}
      <div class="mm-meta">${LEVEL_NAME[s.level]} · ${TIME_NAME[s.time]} · ${WX_NAME[s.weather]} · ${(s.halfLen * 2) / 60} minutes</div>
      <div class="mm-h mm-h2">LAST RESULTS</div>
      <div class="mm-form">${results.length ? results.map((r) => `<span class="mm-${r.r}" title="${r.score}">${r.r.toUpperCase()}</span>`).join('') : '<em>No matches yet</em>'}</div>
      ${results.length ? `<div class="mm-lastscore">Last time: TFC ${results[results.length - 1].score}</div>` : ''}`;
  }

  show(canResume: boolean) {
    this.canResume = canResume;
    this.sel = 0;
    this.open = true;
    this.el.classList.add('on');
    this.build();
  }
  hide() { this.open = false; this.el.classList.remove('on'); }
  /** refresh what the rows say (e.g. after picking 2 players) */
  refresh() { if (this.open) this.paint(); }

  private move(d: number) { this.sel = (this.sel + d + this.rows.length) % this.rows.length; this.paint(); }
  private change(d: number) { const r = this.rows[this.sel]; if (r.change) { r.change(d); this.paint(); } }
  private select() { const r = this.rows[this.sel]; if (r.change) this.change(1); else r.pick?.(); }
  private back() { if (this.canResume) this.onResume(); }

  /** keys while the menu is up (true: it was the menu's) */
  key(e: KeyboardEvent): boolean {
    if (!this.open) return false;
    const k = e.key;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') this.move(-1);
    else if (k === 'ArrowDown' || k === 's' || k === 'S') this.move(1);
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.change(-1);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') this.change(1);
    else if (k === 'Enter' || k === ' ') this.select();
    else if (k === 'Escape' || k === 'Backspace') this.back();
    else return true; // (everything else is swallowed while the menu is up)
    e.preventDefault();
    return true;
  }

  private pollPad() {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((p) => p && p.connected);
    if (!pad) return;
    const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    const now = {
      up: ay < -0.6 || !!pad.buttons[12]?.pressed, down: ay > 0.6 || !!pad.buttons[13]?.pressed,
      left: ax < -0.6 || !!pad.buttons[14]?.pressed, right: ax > 0.6 || !!pad.buttons[15]?.pressed,
      a: !!pad.buttons[0]?.pressed, b: !!pad.buttons[1]?.pressed,
    };
    const p = this.padPrev;
    if (now.up && !p.up) this.move(-1);
    if (now.down && !p.down) this.move(1);
    if (now.left && !p.left) this.change(-1);
    if (now.right && !p.right) this.change(1);
    if (now.a && !p.a) this.select();
    if (now.b && !p.b) this.back();
    this.padPrev = now;
  }
}

/** your results, oldest first (the last five are shown) */
export function lastResults(): { r: 'w' | 'd' | 'l'; score: string }[] {
  try { return (JSON.parse(localStorage.getItem('tfc.results') ?? '[]') as { r: 'w' | 'd' | 'l'; score: string }[]).slice(-5); } catch { return []; }
}
export function recordResult(goals: number, against: number) {
  try {
    const all = JSON.parse(localStorage.getItem('tfc.results') ?? '[]') as unknown[];
    all.push({ r: goals > against ? 'w' : goals < against ? 'l' : 'd', score: `${goals}–${against}` });
    localStorage.setItem('tfc.results', JSON.stringify(all.slice(-20)));
  } catch { /* private mode */ }
}

export function loadSettings(def: MatchSettings): MatchSettings {
  try {
    const s = JSON.parse(localStorage.getItem('tfc.settings') ?? 'null') as Partial<MatchSettings> | null;
    if (!s) return def;
    return {
      opp: OPPS.includes(s.opp as SystemId) ? (s.opp as MatchSettings['opp']) : def.opp,
      club: CLUB_IDS.includes(s.club ?? '') ? s.club : 'rovers',
      halfLen: HALF_LENGTHS.includes(s.halfLen ?? 0) ? s.halfLen! : def.halfLen,
      time: TIMES.includes(s.time as Time) ? (s.time as Time) : def.time,
      weather: WEATHERS.includes(s.weather as Weather) ? (s.weather as Weather) : def.weather,
      level: DIFFICULTIES.includes(s.level as Difficulty) ? (s.level as Difficulty) : def.level,
      steer: STEERS.includes(s.steer as Steer) ? (s.steer as Steer) : 'smooth',
    };
  } catch { return def; }
}
export function saveSettings(s: MatchSettings) { try { localStorage.setItem('tfc.settings', JSON.stringify(s)); } catch { /* private mode */ } }

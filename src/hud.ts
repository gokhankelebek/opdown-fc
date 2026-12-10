import { HALF_L, HALF_W, PITCH, tuning } from './sim/constants';
import { ageOf, headline } from './sim/profile';
import { clockLabel, cycleSystem, FK_FULL, FK_NAMES, PEN_FULL, passLengthFor, systemInfo, type World } from './sim/world';
import { StatsView } from './statsView';
import { TeamSheet } from './teamSheet';

export class Hud {
  private score: HTMLElement;
  private opp: HTMLElement;
  private oppHtml = '';
  private banner: HTMLElement;
  private throwHint: HTMLElement;
  private lastHint = '';
  private power: HTMLElement;
  private powerFill: HTMLElement;
  private powerLabel!: HTMLElement;
  readonly stick: HTMLElement;
  readonly knob: HTMLElement;
  readonly kick: HTMLElement;
  readonly gk: HTMLElement;
  readonly swap: HTMLElement;
  private radar: HTMLCanvasElement;
  private rctx: CanvasRenderingContext2D;
  /** M toggles the radar */
  radarOn = true;
  private lastMsg = '';
  private card: HTMLElement;
  private cardFor = '';
  private energyFill: HTMLElement | null = null;
  /** full-time stats (I opens it mid-match) */
  readonly stats: StatsView;
  /** the team sheet: line-ups, benches, changes, profiles (P / TEAM) */
  readonly team: TeamSheet;
  /** the 👥 chip: who's playing (set by main) */
  onPlayTap: () => void = () => {};
  /** the ☰ chip: the title screen (set by main) */
  onMenuTap: () => void = () => {};
  setPlayers(text: string) { this.root.querySelector('.playchip')!.textContent = text; }
  /** CPU vs CPU on/off (set by main) */
  onCpuToggle: () => void = () => {};
  setCpu(on: boolean) { this.root.classList.toggle('cpu', on); }
  /** H: open / close the controls */
  toggleHelp: (on?: boolean) => void = () => {};
  /** what the stats screen's button does (set by main) */
  onStatsClose: () => void = () => {};
  /** the time-of-day and weather chips */
  onTimeTap: () => void = () => {};
  onWeatherTap: () => void = () => {};
  onCamTap: () => void = () => {};
  /** the ⇅ chip: every camera turned round (set by main) */
  onFlipTap: () => void = () => {};
  setFlip(on: boolean) { this.root.querySelector('.flipchip')!.classList.toggle('on', on); this.radar?.classList.toggle('flip', on); }
  onQualityTap: () => void = () => {};
  onSoundTap: () => void = () => {};
  setSound(on: boolean) { this.root.querySelector('.sndchip')!.textContent = on ? '🔊 Sound' : '🔇 Muted'; }
  setQuality(text: string) { this.root.querySelector('.qchip')!.textContent = `⚙ ${text}`; }
  setCam(label: string) { this.root.querySelector('.camchip')!.textContent = label; }
  /** a note under the chips for a moment: the camera you've just picked or adjusted */
  camNote(text: string) {
    let n = this.root.querySelector<HTMLElement>('.camnote');
    if (!n) { n = document.createElement('div'); n.className = 'camnote'; this.root.appendChild(n); }
    n.textContent = text;
    n.classList.toggle('on', !!text);
    clearTimeout(this.camNoteT);
    if (text) this.camNoteT = window.setTimeout(() => n!.classList.remove('on'), 1800);
  }
  private camNoteT = 0;
  setReplay(on: boolean) { this.root.classList.toggle('replaying', on); }
  showIntro(on: boolean, sub = '', away = '') {
    this.root.classList.toggle('introing', on);
    if (away) this.root.querySelector('.ititle .away')!.textContent = away;
    if (sub) this.root.querySelector('.isub')!.textContent = sub;
  }
  private l3Timer = 0;
  /** a TV-style caption along the bottom: the score after a goal */
  lowerThird(top: string, sub: string, side: 'us' | 'them') {
    const el = this.root.querySelector<HTMLElement>('.lower3')!;
    el.querySelector('.l3top')!.innerHTML = top;
    el.querySelector('.l3sub')!.textContent = sub;
    el.classList.toggle('them', side === 'them');
    el.classList.add('on');
    clearTimeout(this.l3Timer);
    this.l3Timer = window.setTimeout(() => el.classList.remove('on'), 4500);
  }
  setLook(time: string, weather: string) {
    const t = { day: '☀ Day', sunset: '🌇 Sunset', night: '🌙 Night' }[time] ?? time;
    const w = { clear: 'Clear', rain: '🌧 Rain', snow: '❄ Snow' }[weather] ?? weather;
    this.root.querySelector('.timechip')!.textContent = t;
    this.root.querySelector('.wxchip')!.textContent = w;
  }

  constructor(private root: HTMLElement, isTouch: boolean) {
    root.innerHTML = `
      <div class="score"></div>
      <div class="opp"></div>
      <div class="banner"></div>
      <div class="throwhint"><b>THROW-IN</b> aim with the stick · <b>tap</b> to his feet · <b>hold</b> long throw</div>
      <div class="looks"><button class="qchip" aria-label="Quality"></button><button class="camchip" aria-label="Camera"></button><button class="flipchip" aria-label="Turn the camera round" title="Turn the camera round (B)">⇅</button><button class="timechip" aria-label="Time of day"></button><button class="wxchip" aria-label="Weather"></button><button class="sndchip" aria-label="Sound"></button><button class="playchip" aria-label="Players">👥 1P</button><button class="menuchip" aria-label="Menu">☰ Menu</button></div>
      <div class="replaybadge"><b>REPLAY</b><span>${isTouch ? 'tap to skip' : 'Space to skip'}</span></div>
      <div class="intro"><div class="ititle"><span class="t home">TOPDOWN FC</span><span class="vs">vs</span><span class="t away">ROVERS</span></div><div class="isub"></div><div class="iskip">${isTouch ? 'tap to skip' : 'Space to skip'}</div></div>
      <div class="lower3"><div class="l3top"></div><div class="l3sub"></div></div>
      <button class="helpchip" aria-label="Controls">${isTouch ? '?' : '<b>H</b> help'}</button>
      <div class="help">${isTouch
        ? '<h3>Controls</h3><ul><li><b>Left thumb</b> run</li><li><b>KICK</b> tap = pass · hold = shoot (or a longer pass)</li><li>Steer right after a shot to curl it</li><li><b>GK</b> take the keeper</li><li><b>SWAP</b> change player (when they have it: the one best placed to win it back)</li><li><b>TEAM</b> line-ups, profiles and substitutions (or tap the player card)</li><li>Tap the Rovers bar to change their system · tap the radar to enlarge it</li><li>The chips at the top: time of day and weather</li></ul><p>Tap <b>?</b> to close</p>'
        : '<h3>Controls</h3><ul><li><b>Arrows / WASD</b> run</li><li><b>Space</b> (or <b>K</b> / <b>Enter</b>) tap = pass · hold = shoot, or away from goal a longer pass (the longer you hold, the longer it goes)</li><li>Steer right after a shot = <b>aftertouch</b></li><li>After a pass you control the receiver</li><li>Running, <b>tap</b> a side key = a small turn that stays (hold it = the diagonal; title screen <b>KEYBOARD</b>: smooth / 8 directions)</li><li><b>E</b> (pad X / LB) change player: when they have it, the one best placed to win it back</li><li>Run into their man, or press near him, to tackle</li><li>Press as a high ball arrives = <b>volley / header</b></li></ul><ul class="keys"><li><b>Q</b> keeper</li><li><b>C</b> CPU vs CPU</li><li><b>I</b> stats</li><li><b>P</b> team sheet &amp; subs</li><li><b>U</b> sound on / off</li><li><b>1–6</b> camera: top, TV, low TV, end-on, tactical, player · <b>V</b> next · <b>B</b> from the other end · <b>Y</b> set-piece camera on / off</li><li><b>-</b> / <b>=</b> zoom · <b>[</b> / <b>]</b> tilt · <b>,</b> / <b>.</b> turn · <b>0</b> reset</li><li><b>L</b> match length</li><li><b>T</b> Rovers system</li><li><b>M</b> radar</li><li><b>O</b> quality</li><li><b>N</b> day / sunset / night</li><li><b>F</b> clear / rain / snow</li><li><b>R</b> new match</li><li><b>G</b> tuning</li></ul><p class="keytest">Keys you’re holding: <span class="held">none</span><br><small>Passing on the run diagonally doesn’t work? Hold the two keys and your kick key here. If one doesn’t light up, your keyboard can’t read those three at once (many can’t): kick with <b>K</b> or <b>Enter</b> instead.</small></p><p>Press <b>H</b> to close</p>'}</div>
      <div class="card"></div>
      <canvas class="radar" width="240" height="360" aria-label="Radar"></canvas>
      <div class="power"><span>SHOT</span><div class="bar"><div class="fill"></div></div></div>
      <div class="stick" aria-hidden="true"><div class="knob"></div></div>
      <button class="kick" aria-label="Kick">KICK</button>
      <button class="gk" aria-label="Switch to goalkeeper">GK</button>
      <button class="swapbtn" aria-label="Change player">SWAP</button>
      <button class="statsbtn" aria-label="Match stats">STATS</button>
      <button class="teambtn" aria-label="Team sheet">${isTouch ? 'TEAM' : '<b>P</b> team'}</button>
      <button class="cpubtn" aria-label="CPU vs CPU">CPU</button>
      <div class="cpubadge">CPU vs CPU <span>press C to take over</span></div>
    `;
    // the controls: a small chip; H (or tapping ?) opens the full list, which shows by itself the first time only
    const help = root.querySelector<HTMLElement>('.help')!;
    const chip = root.querySelector<HTMLElement>('.helpchip')!;
    this.toggleHelp = (on?: boolean) => {
      const open = on ?? !help.classList.contains('open');
      help.classList.toggle('open', open);
      try { localStorage.setItem('tfc.helpSeen', '1'); } catch { /* private mode */ }
    };
    let seen = false;
    try { seen = !!localStorage.getItem('tfc.helpSeen'); } catch { /* private mode */ }
    if (!seen) { help.classList.add('open'); setTimeout(() => this.toggleHelp(false), 9000); }
    chip.addEventListener('click', () => this.toggleHelp());
    // the key check: what the keyboard is telling the game you're holding, live
    const heldEl = help.querySelector('.held') as HTMLElement | null;
    if (heldEl) {
      const held = new Set<string>();
      const name = (e: KeyboardEvent) => ({ ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter' } as Record<string, string>)[e.key] ?? e.key.toUpperCase();
      const show = () => { heldEl.innerHTML = held.size ? [...held].map((k) => `<kbd>${k}</kbd>`).join(' ') : 'none'; };
      addEventListener('keydown', (e) => { held.add(name(e)); show(); });
      addEventListener('keyup', (e) => { held.delete(name(e)); show(); });
      addEventListener('blur', () => { held.clear(); show(); });
    }
    chip.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.toggleHelp(); }, { passive: false });
    this.score = root.querySelector('.score')!;
    this.opp = root.querySelector('.opp')!;
    // tap their line (touch) to change Rovers' system
    this.opp.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (this.world?.match) cycleSystem(this.world); }, { passive: false });
    this.banner = root.querySelector('.banner')!;
    this.throwHint = root.querySelector('.throwhint')!;
    this.power = root.querySelector('.power')!;
    this.card = root.querySelector('.card')!;
    this.powerFill = root.querySelector('.fill')!;
    this.powerLabel = root.querySelector('.power span')!;
    this.stick = root.querySelector('.stick')!;
    this.knob = root.querySelector('.knob')!;
    this.kick = root.querySelector('.kick')!;
    this.gk = root.querySelector('.gk')!;
    this.swap = root.querySelector('.swapbtn')!;
    this.radar = root.querySelector('.radar')!;
    this.rctx = this.radar.getContext('2d')!;
    // tap the radar (touch) to make it bigger / smaller
    this.radar.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.radar.classList.toggle('big'); }, { passive: false });
    if (isTouch) root.classList.add('touch');
    this.stats = new StatsView(root, () => this.onStatsClose());
    this.team = new TeamSheet(root);
    const tb = root.querySelector<HTMLElement>('.teambtn')!;
    const openTeam = (focus?: boolean) => { if (this.world?.match) this.team.toggle(this.world, undefined, focus ? this.world.player : undefined); };
    tb.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); openTeam(); }, { passive: false });
    tb.addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); openTeam(); });
    // tap the player card: his profile
    this.card.addEventListener('click', () => openTeam(true));
    this.card.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); openTeam(true); }, { passive: false });
    const cb = root.querySelector<HTMLElement>('.cpubtn')!;
    cb.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.onCpuToggle(); }, { passive: false });
    cb.addEventListener('click', () => this.onCpuToggle());
    for (const [sel, fn] of [['.qchip', () => this.onQualityTap()], ['.camchip', () => this.onCamTap()], ['.flipchip', () => this.onFlipTap()], ['.timechip', () => this.onTimeTap()], ['.wxchip', () => this.onWeatherTap()], ['.sndchip', () => this.onSoundTap()], ['.playchip', () => this.onPlayTap()], ['.menuchip', () => this.onMenuTap()]] as const) {
      const el = root.querySelector<HTMLElement>(sel)!;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); fn(); }, { passive: false });
      el.addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); fn(); });
    }
    const sb = root.querySelector<HTMLElement>('.statsbtn')!;
    sb.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.stats.manual = !this.stats.manual; }, { passive: false });
  }

  /**
   * Radar: the whole pitch from above, your attack going up the screen like the main view.
   * Blue = you (gold ring = the man you control), orange = Rovers, purple / lime = keepers,
   * white = the ball (bigger and with a shadow offset when it's in the air).
   */
  private drawRadar(w: World) {
    const c = this.rctx;
    const W = this.radar.width, H = this.radar.height;
    const pad = 8;
    const sx = (W - pad * 2) / PITCH.width, sy = (H - pad * 2) / PITCH.length;
    const X = (x: number) => W / 2 + x * sx;
    const Y = (y: number) => H / 2 - y * sy;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(16, 60, 30, 0.82)';
    c.beginPath(); c.roundRect(0, 0, W, H, 10); c.fill();
    // markings
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.5;
    c.strokeRect(X(-HALF_W), Y(HALF_L), PITCH.width * sx, PITCH.length * sy);
    c.beginPath(); c.moveTo(X(-HALF_W), Y(0)); c.lineTo(X(HALF_W), Y(0)); c.stroke();
    c.beginPath(); c.arc(X(0), Y(0), 9.15 * sx, 0, Math.PI * 2); c.stroke();
    for (const e of [1, -1]) {
      c.strokeRect(X(-20.16), e > 0 ? Y(HALF_L) : Y(-HALF_L + 16.5), 40.32 * sx, 16.5 * sy);
      c.strokeRect(X(-9.16), e > 0 ? Y(HALF_L) : Y(-HALF_L + 5.5), 18.32 * sx, 5.5 * sy);
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.fillRect(X(-PITCH.goalWidth / 2), e > 0 ? Y(HALF_L) - 3 : Y(-HALF_L), PITCH.goalWidth * sx, 3);
    }
    const dot = (x: number, y: number, r: number, fill: string, ring?: string) => {
      c.beginPath(); c.arc(X(x), Y(y), r, 0, Math.PI * 2);
      c.fillStyle = fill; c.fill();
      if (ring) { c.lineWidth = 3; c.strokeStyle = ring; c.stroke(); }
    };
    // where your pass is going
    if (w.passTarget && w.ball.struck) {
      c.setLineDash([3, 3]); c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(X(w.ball.x), Y(w.ball.y)); c.lineTo(X(w.passTarget.x), Y(w.passTarget.y)); c.stroke();
      c.setLineDash([]);
    }
    // their runner in behind: where he's going
    const mv = w.oppMove;
    if (mv && mv.runner && (mv.kind === 'blind' || mv.kind === 'rotation' || mv.kind === 'counter')) {
      c.setLineDash([4, 3]); c.strokeStyle = 'rgba(240,138,36,0.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(X(mv.runner.x), Y(mv.runner.y)); c.lineTo(X(mv.runner.x + mv.runner.vx * 0.8), Y(mv.runner.y + mv.runner.vy * 0.8)); c.stroke();
      c.setLineDash([]);
    }
    for (const o of w.opp) dot(o.x, o.y, 6.5, o === w.oppCarrier ? '#ffffff' : '#' + w.oppKit.shirt.toString(16).padStart(6, '0'), w.oppPressT > 0 && o.stunT <= 0 && Math.hypot(o.x - w.ball.x, o.y - w.ball.y) < 6 ? '#ffffff' : undefined);
    if (w.keeper) dot(w.keeper.x, w.keeper.y, 6.5, '#c6e03a');
    if (w.homeKeeper) dot(w.homeKeeper.x, w.homeKeeper.y, 6.5, '#8a4fe0', w.gkActive ? '#ffd23f' : undefined);
    for (const t of w.team) dot(t.x, t.y, 6.5, '#3b82f6', t === w.player && !w.gkActive ? '#ffd23f' : undefined);
    // the ball: its shadow on the ground, and the ball lifted by its height
    const b = w.ball;
    if (b.z > 0.4) dot(b.x, b.y, 3, 'rgba(0,0,0,0.5)');
    dot(b.x + b.z * 0.3, b.y + b.z * 0.6, 4.5 + Math.min(3, b.z * 0.6), '#ffffff', '#111');
  }

  private world: World | null = null;

  update(w: World) {
    this.world = w;
    this.radar.style.display = this.radarOn ? '' : 'none';
    if (this.radarOn) this.drawRadar(w);
    if (w.match) {
      const mm = clockLabel(w);
      const so = w.shootout;
      const dots = (k: boolean[]) => k.map((x) => `<i class="${x ? 'in' : 'miss'}"></i>`).join('') + '<i></i>'.repeat(Math.max(0, 5 - k.length));
      const pens = so ? `<span class="pens">${dots(so.us)}<b>${so.us.filter(Boolean).length}–${so.them.filter(Boolean).length}</b>${dots(so.them)}</span>` : '';
      const when = w.phase === 'pens' ? 'PENS' : w.phase === 'full' ? (so ? 'PENS' : 'FT') : w.phase === 'break' ? 'HT' : mm.min + (mm.added > 0 ? ` <span class="added">+${mm.added}</span>` : '');
      this.score.innerHTML = `<span class="chip"></span>TFC <b>${w.goals}</b><span class="dash">–</span><b>${w.against}</b> ${w.oppShort}<span class="chip away"></span>` +
        `<span class="clock">${when}</span>${pens}<span class="dim"${so ? ' style="display:none"' : ''}>possession ${Math.round((100 * w.possUs) / Math.max(1e-6, w.possUs + w.possThem))}% · shots ${w.shots}–${w.oppShots} · passes ${w.passesDone}/${w.passes}</span>` +
        (w.ourPressT > 0.5 ? '<span class="press us">PRESS</span>' : '') + `<span class="me">${w.gkActive ? 'GK' : '#' + w.player.num}</span>`;
    } else {
      this.score.innerHTML = `<span class="chip"></span>TFC <b>${w.goals}</b><span class="dim">goals · ${w.shots} shots · ${w.saves} saved · passes ${w.passesDone}/${w.passes}</span><span class="me">#${w.player.num}</span>`;
    }

    // the opposition: their numbers, and who's on you right now
    if (w.opp.length) {
      let near = null as (typeof w.opp)[number] | null, nd = 6;
      for (const d of w.opp) { const dd = Math.hypot(d.x - w.player.x, d.y - w.player.y); if (dd < nd) { nd = dd; near = d; } }
      const on = near ? `<span class="on">#${near.num} ${near.profile.name.split(' ').pop()} <i>${near.profile.style}</i></span>` : '';
      const pressing = w.match && w.oppPressT > 0.3 ? `<span class="press">${w.oppShort} PRESS · ${w.pressWhy}</span>` : '';
      const si = systemInfo(w.oppSystem);
      const label = w.match ? `${w.oppShort} <span class="sys" title="T to change">${si.shape} · ${si.name}</span>` : w.oppShort;
      const move = w.match && w.moveLabelT > 0 ? `<span class="move">${w.moveLabel}</span>` : '';
      const html = `<span class="chip"></span>${label}${pressing}${move}<span class="dim">tackles ${w.tacklesWon}/${w.tackles} · intercepted ${w.interceptions} · blocked ${w.blocks} · fouls ${w.fouls}</span>${on}`;
      if (html !== this.oppHtml) { this.opp.innerHTML = html; this.oppHtml = html; }
    }

    // player card for whoever you control
    const hk = w.gkActive ? w.homeKeeper : null;
    const pl = hk ?? w.player;
    if (this.cardFor !== pl.profile.name) {
      this.cardFor = pl.profile.name;
      const pr = pl.profile;
      const gkStats = pr.gk ? [['REF', pr.gk.reflexes], ['DIV', pr.gk.diving], ['HAN', pr.gk.handling], ['RUS', pr.gk.rushing]] : null;
      const stats = (gkStats ? gkStats.map(([k, v]) => ({ k, v })) : headline(pr)).map((h) => `<span class="stat"><i>${h.k}</i>${h.v}</span>`).join('');
      const traits = pr.traits.map((t) => `<span class="trait">${t.name}${t.plus ? '+' : ''}</span>`).join('');
      const foot = pr.body.foot === 'L' ? 'Left' : 'Right';
      this.card.innerHTML = `<div class="top"><b>#${hk ? 1 : w.player.num}</b> ${pr.name}${hk ? ' <span class="gktag">GK</span>' : ''}</div>
        <div class="style">${pr.style} · ${ageOf(pr)} · ${Math.round(pr.body.height * 100)} cm · ${foot}-footed</div>
        <div class="stats">${stats}</div><div class="traits">${traits}</div>
        <div class="energy"><div class="efill"></div></div>`;
      this.energyFill = this.card.querySelector('.efill');
    }
    if (this.energyFill) this.energyFill.style.width = hk ? '100%' : `${Math.round((w.player.energy / w.player.ph.staminaSec) * 100)}%`;

    this.stats.update(w);
    const msg = w.match && w.phase === 'full' ? '' : w.messageT > 0 && !this.stats.open ? w.message : '';
    if (msg !== this.lastMsg) {
      this.banner.textContent = msg;
      this.banner.classList.toggle('on', !!msg);
      this.lastMsg = msg;
    }

    const ch = w.gkCharging ? w.gkCharge : w.charge;
    const on = w.charging || w.gkCharging;
    // a penalty or a free kick at goal: a power bar of its own (a penalty's has a red line: past it, it flies)
    const spUs = w.setPiece && w.setPiece.team === 'us' ? w.setPiece : null;
    const penBar = !w.gkCharging && spUs?.kind === 'penalty';
    const fkBar = !w.gkCharging && spUs?.kind === 'free' && (w.fkType === 'curl' || w.fkType === 'driven');
    const full = penBar ? PEN_FULL : fkBar ? FK_FULL : tuning.maxHold;
    const p = on ? Math.min(1, ch / (penBar ? PEN_FULL * 1.25 : fkBar ? FK_FULL * 1.15 : full)) : 0;
    this.power.classList.toggle('on', on);
    this.power.classList.toggle('pen', penBar);
    this.powerFill.style.width = `${p * 100}%`;
    this.powerFill.classList.toggle('shot', ch >= tuning.tapTime && (w.gkCharging || w.chargeKind === 'shot'));
    this.powerFill.classList.toggle('long', ch >= tuning.tapTime && !w.gkCharging && w.chargeKind === 'pass');
    // what letting go now will do: a pass (tap), a long ball (held, no shot on), or a shot
    const label = !on ? '' : penBar ? (ch < tuning.tapTime ? 'CHIP' : ch < PEN_FULL * 0.55 ? 'PLACED' : ch < PEN_FULL * 0.85 ? 'HARD' : 'TOO HARD!')
      : fkBar ? (ch < tuning.tapTime ? 'PASS' : `${w.fkType === 'curl' ? 'CURL' : 'DRIVEN'} ${Math.round(Math.min(1.15, ch / FK_FULL) * 100)}%`)
      : ch < tuning.tapTime ? 'PASS' : w.gkCharging || w.chargeKind === 'shot' ? 'SHOT' : `LONG ${Math.round(passLengthFor(ch) ?? 0)} m`;
    if (label && label !== this.powerLabel.textContent) this.powerLabel.textContent = label;
    this.gk.classList.toggle('active', w.gkActive);
    // how to take the set piece you're on
    const sp = w.setPiece && w.setPiece.team === 'us' ? w.setPiece : null;
    let hint = '';
    if (w.throwIn && w.throwIn.team === 'us') hint = '<b>THROW-IN</b> aim with the stick · <b>tap</b> to his feet · <b>hold</b> long throw';
    else if (sp?.kind === 'free') {
      const t = w.fkType;
      const how = t === 'curl' ? 'aim wide of the post, it bends in · <b>hold</b>: power, watch the line'
        : t === 'driven' ? 'low and hard, under a jumping wall · <b>hold</b>: power'
        : t === 'cross' ? 'aim at a man · <b>press</b> to loft it to him'
        : '<b>tap</b> a pass · <b>hold</b> a long ball';
      hint = `<b>FREE KICK · ${FK_NAMES[t]}</b> ${how} · <b>switch</b>: another kick`;
    } else if (sp?.kind === 'penalty') hint = '<b>PENALTY</b> move the <b>target</b> with the stick · <b>hold</b> for power (past the red line it flies) · <b>tap</b> to chip it';
    else if (w.setPiece?.kind === 'penalty' && w.setPiece.team === 'them' && w.homeKeeper) {
      const d = w.penDive;
      const now = !d ? 'your keeper guesses' : d.side === 0 ? 'STANDING TALL' : `DIVE ${d.side < 0 ? 'LEFT' : 'RIGHT'} ${d.high ? 'HIGH' : 'LOW'}`;
      const habit = w.penHabit ? ` · ${w.penHabit.name.split(' ').pop()} usually goes ${w.penHabit.side < 0 ? 'left' : 'right'}` : '';
      hint = `<b>SAVE IT</b> hold the <b>stick</b> the way you'll dive · <b>+ button</b> high · <b>button</b> alone: stay up · <b>${now}</b>${habit}`;
    }
    else if (sp?.kind === 'corner') hint = '<b>CORNER</b> aim at a man in the box · <b>tap</b> cross it to him · aim up the line for the short one';
    else if (sp?.kind === 'kickoff') hint = '<b>KICK-OFF</b> it has to be kicked: aim and <b>tap</b>';
    else if (w.goalKick === 'us') hint = '<b>GOAL KICK</b> aim · <b>tap</b> short to a centre-back · <b>hold</b> long';
    if (hint !== this.lastHint) { this.throwHint.innerHTML = hint; this.lastHint = hint; }
    this.throwHint.classList.toggle('on', !!hint && !this.stats.open);
  }
}

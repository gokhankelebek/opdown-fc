// Sound: the crowd, the ball, the referee.
//
// Recorded sounds (made with ElevenLabs, in public/sfx) for the crowd bed, its reactions and the
// ball, mixed live with Web Audio:
//  - the crowd: a looping bed whose level and brightness follow the play (louder and brighter as
//    you get into their half, up again near their box; a nervous hush when Rovers are near yours),
//    a chant that comes and goes, rising anticipation on an attack, "ooh" at a near miss, the roar
//    of a goal (a groan when you concede), boos at a foul, applause for a change and at the whistle;
//  - the ball: kicks (harder the faster it goes), passes and touches, headers, the keeper's gloves,
//    the post, the net;
//  - the referee: his whistle at fouls, offsides, penalties and kick-offs, and at half and full time.
// Rain adds the hiss of rain; in the snow the crowd's muffled. Browsers start sound only after a
// key or a tap, so it starts with the first one. U (or the chip) turns it off and on; remembered.
import type { World } from './sim/world';
import { HALF_L } from './sim/constants';

const FILES = ['crowd', 'chant', 'rising', 'goal', 'groan', 'ooh', 'boo', 'applause', 'kick', 'pass', 'catch', 'post', 'net', 'whistle', 'fulltime'] as const;
type Name = (typeof FILES)[number];
const LS = 'tfc.sound';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private crowdBus!: GainNode;
  private buf = new Map<Name, AudioBuffer>();
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private chantGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private on: boolean;
  /** the crowd's mood: 0 bored … 1 on its feet (smoothed) */
  private hype = 0.3;
  /** a burst on top (a goal), decays */
  private roar = 0;
  private hush = 0;
  private weather: 'clear' | 'rain' | 'snow' = 'clear';
  // what happened lately
  private shotAt = -99;
  private shotBy: 'us' | 'them' | null = null;
  private lastV = { x: 0, y: 0, z: 0 };
  private lastRising = -99;
  private lastChant = -40;
  private lastBoo = -99;
  private lastTouch = -99;
  private phase = '';
  private kickoffWhistled = false;
  private t = 0;
  onChange: (on: boolean) => void = () => {};
  /** how many times each sound has played (for the tests) */
  readonly played: Partial<Record<Name, number>> = {};
  get loaded() { return this.buf.size; }
  get state() { return this.ctx?.state ?? 'none'; }

  constructor() {
    let saved: string | null = null;
    try { saved = localStorage.getItem(LS); } catch { /* private mode */ }
    this.on = saved !== 'off';
    // browsers only allow sound after a gesture: start on the first one
    const start = () => { this.unlock(); };
    for (const ev of ['keydown', 'pointerdown', 'touchstart']) addEventListener(ev, start, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend(); else if (this.on) void this.ctx.resume();
    });
  }

  get enabled() { return this.on; }

  toggle(on = !this.on) {
    this.on = on;
    try { localStorage.setItem(LS, on ? 'on' : 'off'); } catch { /* private mode */ }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(on ? 0.9 : 0, now, 0.08);
      if (on) void this.ctx.resume();
    }
    if (on) this.unlock();
    this.onChange(on);
  }

  private unlock() {
    if (this.ctx) { if (this.on && this.ctx.state !== 'running') void this.ctx.resume(); return; }
    if (!this.on) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    // master → a gentle compressor (the roar of a goal shouldn't clip) → out
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.master);
    this.crowdBus = ctx.createGain(); this.crowdBus.gain.value = 1; this.crowdBus.connect(this.master);
    this.makeRain();
    void this.load();
  }

  private async load() {
    const ctx = this.ctx!;
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    await Promise.all(FILES.map(async (n) => {
      try {
        const r = await fetch(`${base}sfx/${n}.mp3`);
        if (!r.ok) return;
        const data = await r.arrayBuffer();
        this.buf.set(n, await ctx.decodeAudioData(data));
      } catch { /* a missing sound is just silent */ }
    }));
    this.startBeds();
  }

  /** the crowd's bed and the chant: always running, their levels follow the play */
  private startBeds() {
    const ctx = this.ctx!;
    const loop = (name: Name, gain: number) => {
      const b = this.buf.get(name);
      if (!b) return null;
      const src = ctx.createBufferSource();
      src.buffer = b; src.loop = true;
      // (skip the encoder's padding at the ends, so the loop doesn't tick)
      src.loopStart = 0.03; src.loopEnd = b.duration - 0.03;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g);
      src.start(0, Math.random() * b.duration * 0.8);
      return { src, g };
    };
    const bed = loop('crowd', 0.0);
    if (bed) {
      this.crowdFilter = ctx.createBiquadFilter();
      this.crowdFilter.type = 'lowpass'; this.crowdFilter.frequency.value = 5000; this.crowdFilter.Q.value = 0.4;
      bed.g.connect(this.crowdFilter); this.crowdFilter.connect(this.crowdBus);
      this.crowdGain = bed.g;
      bed.g.gain.setTargetAtTime(0.5, ctx.currentTime, 1.2);
    }
    const chant = loop('chant', 0);
    if (chant) { chant.g.connect(this.crowdFilter ?? this.crowdBus); this.chantGain = chant.g; }
  }

  /** rain: filtered noise */
  private makeRain() {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 2;
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(this.rainGain); this.rainGain.connect(this.master);
    src.start();
    this.setWeather(this.weather);
  }

  setWeather(w: 'clear' | 'rain' | 'snow') {
    this.weather = w;
    if (!this.ctx || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(w === 'rain' ? 0.07 : 0, this.ctx.currentTime, 0.8);
  }

  /** one sound, now: gain, a little random pitch so repeats don't sound the same, and a pan */
  private play(name: Name, gain: number, opts: { rate?: number; pan?: number; bus?: 'sfx' | 'crowd'; fadeAfter?: number; offset?: number } = {}) {
    const ctx = this.ctx;
    const b = this.buf.get(name);
    if (!ctx || !b || !this.on || gain <= 0.001) return;
    this.played[name] = (this.played[name] ?? 0) + 1;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = (opts.rate ?? 1) * (0.96 + Math.random() * 0.08);
    const g = ctx.createGain(); g.gain.value = gain;
    let node: AudioNode = g;
    src.connect(g);
    if (opts.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      g.connect(p); node = p;
    }
    node.connect(opts.bus === 'crowd' ? this.crowdBus : this.sfx);
    const now = ctx.currentTime;
    if (opts.fadeAfter) { g.gain.setValueAtTime(gain, now + opts.fadeAfter); g.gain.linearRampToValueAtTime(0, now + opts.fadeAfter + 0.8); }
    src.start(now, opts.offset ?? 0);
    if (opts.fadeAfter) src.stop(now + opts.fadeAfter + 0.9);
  }

  /** after each step of the match: what happened, and what it sounds like */
  step(w: World) {
    if (!this.ctx || !this.on) return;
    this.t = w.t;
    const ev = w.events;
    const b = w.ball;
    const has = (e: string) => (ev as string[]).includes(e);
    const pan = (x: number) => (x / 34) * 0.5;
    const speed = Math.hypot(b.vx, b.vy, b.vz);

    // the ball
    let kicked = false;
    if (has('shot') || has('volley') || has('oppShot')) {
      this.play('kick', 0.55 + Math.min(0.45, speed / 60), { pan: pan(b.x), rate: 0.95 });
      this.shotAt = w.t; this.shotBy = has('oppShot') ? 'them' : 'us';
      kicked = true;
    } else if (has('header')) { this.play('pass', 0.7, { rate: 0.72, pan: pan(b.x) }); kicked = true; }
    else if (has('cross') || has('clear') || has('hclear')) { this.play('kick', 0.35 + Math.min(0.3, speed / 70), { rate: 1.1, pan: pan(b.x) }); kicked = true; }
    else if (has('pass') || has('oppPass')) { this.play('pass', 0.45 + Math.min(0.35, speed / 40), { pan: pan(b.x) }); kicked = true; }
    if (has('save') || has('hsave')) this.play('catch', 0.8, { pan: pan(b.x) });
    else if (has('claim') || has('hclaim')) this.play('catch', 0.45, { rate: 1.08, pan: pan(b.x) });
    if (has('block')) this.play('pass', 0.6, { rate: 0.8, pan: pan(b.x) });
    if (has('post')) this.play('post', 0.85, { pan: pan(b.x) });
    // a touch on the ball that isn't an event (dribbling, a first touch): it suddenly changed pace
    const dv = Math.hypot(b.vx - this.lastV.x, b.vy - this.lastV.y);
    if (!kicked && dv > 2.2 && b.z < 0.6 && w.t - this.lastTouch > 0.12 && !has('post') && !has('goal') && !has('conceded')) {
      this.play('pass', Math.min(0.35, 0.12 + dv / 30), { rate: 1.15, pan: pan(b.x) });
      this.lastTouch = w.t;
    }
    // a bounce off the turf after a high ball
    if (this.lastV.z < -4 && b.vz > 0 && b.z < 0.3) this.play('pass', Math.min(0.4, -this.lastV.z / 25), { rate: 0.6, pan: pan(b.x) });
    this.lastV = { x: b.vx, y: b.vy, z: b.vz };

    // goals
    if (has('goal') || has('sogoal')) {
      this.play('net', 0.9, { pan: pan(b.x) });
      this.play('goal', 1.0, { bus: 'crowd' });
      this.roar = 1; this.shotAt = -99;
    }
    if (has('conceded') || has('soconceded')) {
      this.play('net', 0.75, { pan: pan(b.x) });
      this.play('groan', 0.85, { bus: 'crowd' });
      this.hush = 1; this.shotAt = -99;
    }
    // a shot of yours that didn't go in: "ooh" (louder off the woodwork)
    if (this.shotBy === 'us' && w.t - this.shotAt < 3 && (has('save') || has('hsave') || has('out') || has('post') || has('block'))) {
      const near = has('post') ? 1 : Math.abs(b.x) < 9 ? 0.85 : 0.6;
      this.play('ooh', 0.75 * near, { bus: 'crowd' });
      this.shotAt = -99;
    }
    // Rovers' shot saved or wide: relief, a little applause
    if (this.shotBy === 'them' && w.t - this.shotAt < 3 && (has('save') || has('hsave') || has('claim') || has('hclaim') || has('out') || has('block'))) {
      this.play('applause', 0.35, { bus: 'crowd', fadeAfter: 1.3 });
      this.shotAt = -99;
    }

    // the referee
    if (has('foul') || has('offside') || has('penalty')) {
      this.play('whistle', has('penalty') ? 0.85 : 0.65, { rate: has('penalty') ? 0.97 : 1.03 });
      const ourFreeKick = w.restart?.team === 'us';
      if (w.t - this.lastBoo > 4 && !has('offside')) {
        // (a home crowd: they boo Rovers' fouls, and the referee's calls against their own)
        this.play('boo', ourFreeKick ? 0.55 : 0.35, { bus: 'crowd' });
        this.lastBoo = w.t;
      }
      if (has('penalty') && ourFreeKick) this.play('rising', 0.7, { bus: 'crowd' });
    }
    if (has('yellow') || has('red')) {
      const theirs = w.restart?.team === 'us';
      if (theirs) this.play('applause', 0.45, { bus: 'crowd', fadeAfter: 1.6 });
      else if (w.t - this.lastBoo > 2) { this.play('boo', 0.6, { bus: 'crowd' }); this.lastBoo = w.t; }
    }
    if (has('won') || has('intercept')) { if (Math.random() < 0.35) this.play('applause', 0.18, { bus: 'crowd', fadeAfter: 0.9 }); }
    if (has('sub')) this.play('applause', 0.5, { bus: 'crowd', fadeAfter: 2.5 });
    if (has('injury')) this.hush = Math.max(this.hush, 0.6);
    // a kick-off: the whistle as it's taken
    const ko = w.setPiece?.kind === 'kickoff';
    if (ko && !this.kickoffWhistled && w.t - w.setPiece!.t > 0.6) { this.play('whistle', 0.6); this.kickoffWhistled = true; }
    if (!ko) this.kickoffWhistled = false;
    // half time, full time
    if (w.phase !== this.phase) {
      if (w.phase === 'break' || w.phase === 'full') {
        this.play('fulltime', 0.85);
        this.play('applause', w.phase === 'full' ? 0.8 : 0.6, { bus: 'crowd' });
      }
      this.phase = w.phase;
    }
  }

  /** every frame: the crowd's level follows the play */
  frame(w: World, dt: number, paused: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.crowdGain || !this.on) return;
    const b = w.ball;
    // where the ball is, in your attacking direction (+1 = their goal line)
    const fwd = b.y / HALF_L;
    const ours = !w.oppCarrier && w.lastTouch === 'us';
    let target = 0.32;
    if (w.match && w.phase === 'play') {
      if (ours || !w.oppCarrier) target += Math.max(0, fwd) * 0.35 + (fwd > 0.55 && Math.abs(b.x) < 22 ? 0.2 : 0);
      else target += fwd < -0.5 ? -0.05 : 0; // (a nervous hush as Rovers come at your goal)
      if (w.setPiece?.kind === 'corner' && w.setPiece.team === 'us') target += 0.2;
      if (w.setPiece?.kind === 'penalty') target += w.setPiece.team === 'us' ? 0.3 : -0.1;
    }
    if (paused) target *= 0.8;
    target = target * (1 - this.hush * 0.6) + this.roar * 0.6;
    this.hype += (target - this.hype) * Math.min(1, dt * 1.6);
    this.roar = Math.max(0, this.roar - dt / 9);
    this.hush = Math.max(0, this.hush - dt / 6);
    const now = ctx.currentTime;
    const snow = this.weather === 'snow';
    this.crowdGain.gain.setTargetAtTime(0.28 + this.hype * 0.7, now, 0.25);
    this.crowdFilter?.frequency.setTargetAtTime((snow ? 1400 : 2600) + this.hype * (snow ? 1800 : 5500), now, 0.3);
    // anticipation as you break into their final third
    if (ours && fwd > 0.45 && w.phase === 'play' && w.t - this.lastRising > 9) { this.play('rising', 0.55, { bus: 'crowd' }); this.lastRising = w.t; }
    // the chant: now and then, for 10–20 s, more when you're on top or after a goal
    if (this.chantGain) {
      const since = this.t - this.lastChant;
      const singing = since < 16;
      if (!singing && since > 35 && Math.random() < dt * (this.roar > 0.3 ? 0.5 : 0.05)) this.lastChant = this.t;
      this.chantGain.gain.setTargetAtTime(singing && this.hush < 0.3 ? 0.32 : 0, now, singing ? 1.5 : 2.5);
    }
  }
}

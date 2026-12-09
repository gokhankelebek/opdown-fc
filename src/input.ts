import type { InputState } from './sim/world';

/**
 * Keyboard (arrows / WASD + Space or K), gamepad (left stick + A), and touch
 * (left half = floating stick, right half = kick button).
 * A press is latched so a very quick tap is never lost between simulation steps.
 */

/**
 * Keyboard steering: a keyboard only gives eight directions. With this on, a quick tap of a key
 * at right angles to the one you're holding turns you part of the way (about 45° in 0.2 s, so a
 * short tap is 10-20°), and you keep that angle when you let it go; hold it and you get the full
 * diagonal. Big changes (more than about 60°) are instant, so turning round never lags. Letting
 * go of all the keys starts afresh. (Gamepad sticks and the touch stick are analog already.)
 */
export class KeySteer {
  private ang = 0;
  private active = false;
  private keys = 0;
  private last = 0;
  /** the straight line you're keeping an angle off (after a tap), or NaN */
  private kept = NaN;
  /** degrees a second the heading turns towards a held diagonal */
  rate = 230;
  apply(x: number, y: number, keysDown: number, step?: number): { x: number; y: number } {
    const now = performance.now();
    const dt = step ?? Math.min(0.05, this.last ? (now - this.last) / 1000 : 1 / 60);
    this.last = now;
    if (x === 0 && y === 0) { this.active = false; this.keys = 0; this.kept = NaN; return { x, y }; }
    const raw = Math.atan2(y, x);
    if (raw !== this.kept) this.kept = NaN;
    const diff = Math.atan2(Math.sin(raw - this.ang), Math.cos(raw - this.ang));
    const deg = Math.abs(diff) * 180 / Math.PI;
    const fewer = keysDown < this.keys;
    this.keys = keysDown;
    if (!this.active || deg > 62) { this.ang = raw; this.active = true; }
    else if (raw === this.kept) { /* still on the same keys: keep the angle */ }
    else if (fewer && deg < 40) this.kept = raw; // you let go of the side key part-way: keep the angle you'd reached
    else if (fewer) this.ang = raw; // you'd gone all the way to the diagonal: back to the straight line
    else {
      const stepR = (this.rate * Math.PI / 180) * dt;
      this.ang += Math.abs(diff) <= stepR ? diff : Math.sign(diff) * stepR;
    }
    const l = Math.hypot(x, y);
    return { x: Math.cos(this.ang) * l, y: Math.sin(this.ang) * l };
  }
}

export class Input {
  private keys = new Set<string>();
  /** physical keys (to tell the right Shift from the left) */
  private codes = new Set<string>();
  /**
   * Two players on one computer: player 1 on WASD + Space (Q: keeper), player 2 on the arrows +
   * Enter or right Shift. Gamepads: with two, the first is player 1's and the second player 2's;
   * with one, it's player 2's (player 1 on the keyboard).
   */
  versus = false;
  /** when each key went down; which held keys a read has seen; quick taps a read hasn't (seconds held) */
  private downAt = new Map<string, number>();
  private seen = new Set<string>();
  private taps = new Map<string, number>();
  /** the direction keys as a read sees them: those held, plus any tapped since the last read
   *  (on a slow machine a quick tap can start and end between two frames); and how long the
   *  shortest such tap lasted */
  private dirKeys(names: string[]): { k: Set<string>; tap?: number } {
    const k = new Set<string>();
    let tap: number | undefined;
    for (const n of names) {
      if (this.keys.has(n)) { k.add(n); this.seen.add(n); }
      const t = this.taps.get(n);
      if (t !== undefined) { if (!this.keys.has(n)) { k.add(n); tap = Math.min(tap ?? 1, t); } this.taps.delete(n); }
    }
    return { k, tap };
  }
  private p2Latched = false;
  private p2WasDown = false;
  private touchStick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private touchButtonIds = new Set<number>();
  private latchedPress = false;
  private wasDown = false;
  private gkTouch = false;
  private latchedGk = false;
  private gkWasDown = false;
  private swapTouch = false;
  /** smooth keyboard steering (the title screen's KEYBOARD row) */
  smoothKeys = true;
  private steer1 = new KeySteer();
  private steer2 = new KeySteer();
  private latchedSwap = false;
  private swapWasDown = false;

  readonly isTouch = matchMedia('(pointer: coarse)').matches;

  constructor(private stickEl: HTMLElement, private knobEl: HTMLElement, private kickEl: HTMLElement, gkEl?: HTMLElement, swapEl?: HTMLElement) {
    if (swapEl) {
      swapEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.swapTouch = true; this.latchedSwap = true; }, { passive: false });
      swapEl.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); this.swapTouch = false; }, { passive: false });
    }
    if (gkEl) {
      gkEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.gkTouch = true; this.latchedGk = true; }, { passive: false });
      gkEl.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); this.gkTouch = false; }, { passive: false });
    }
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (this.versus && (e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'NumpadEnter')) e.preventDefault();
      const key = e.key.toLowerCase();
      if (!this.keys.has(key)) { this.downAt.set(key, performance.now()); this.seen.delete(key); }
      this.keys.add(key);
      this.codes.add(e.code);
    });
    addEventListener('keyup', (e) => {
      const key = e.key.toLowerCase();
      // a tap that came and went between two frames: it still counts, for as long as it was held
      const t0 = this.downAt.get(key);
      if (t0 !== undefined && !this.seen.has(key)) this.taps.set(key, Math.max(0.005, (performance.now() - t0) / 1000));
      this.keys.delete(key); this.codes.delete(e.code);
    });
    addEventListener('blur', () => { this.keys.clear(); this.codes.clear(); this.taps.clear(); });

    const opts = { passive: false } as const;
    addEventListener('touchstart', (e) => this.onTouch(e, 'start'), opts);
    addEventListener('touchmove', (e) => this.onTouch(e, 'move'), opts);
    addEventListener('touchend', (e) => this.onTouch(e, 'end'), opts);
    addEventListener('touchcancel', (e) => this.onTouch(e, 'end'), opts);
  }

  private onTouch(e: TouchEvent, kind: 'start' | 'move' | 'end') {
    if ((e.target as HTMLElement)?.closest?.('.lil-gui, .gk, .opp')) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const left = t.clientX < innerWidth / 2;
      if (kind === 'start') {
        if (left && !this.touchStick.active) {
          Object.assign(this.touchStick, { active: true, id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 });
          this.stickEl.style.left = `${t.clientX - 60}px`;
          this.stickEl.style.top = `${t.clientY - 60}px`;
          this.stickEl.classList.add('on');
        } else if (!left) {
          this.touchButtonIds.add(t.identifier);
          this.kickEl.classList.add('down');
        }
      } else if (kind === 'move') {
        if (t.identifier === this.touchStick.id) {
          const dx = t.clientX - this.touchStick.ox;
          const dy = t.clientY - this.touchStick.oy;
          const r = 55;
          const l = Math.hypot(dx, dy);
          const k = l > r ? r / l : 1;
          this.touchStick.x = (dx * k) / r;
          this.touchStick.y = (-dy * k) / r;
          this.knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        }
      } else {
        if (t.identifier === this.touchStick.id) {
          Object.assign(this.touchStick, { active: false, id: -1, x: 0, y: 0 });
          this.knobEl.style.transform = '';
          this.stickEl.classList.remove('on');
        }
        if (this.touchButtonIds.delete(t.identifier) && this.touchButtonIds.size === 0) {
          this.kickEl.classList.remove('down');
        }
      }
    }
  }

  /** Call once per animation frame, before stepping the simulation. */
  poll() {
    const down = this.rawButton();
    if (down && !this.wasDown) this.latchedPress = true;
    this.wasDown = down;
    const gk = this.rawGk();
    if (gk && !this.gkWasDown) this.latchedGk = true;
    this.gkWasDown = gk;
    const sw = this.rawSwap();
    if (sw && !this.swapWasDown) this.latchedSwap = true;
    this.swapWasDown = sw;
    const d2 = this.rawP2Button();
    if (d2 && !this.p2WasDown) this.p2Latched = true;
    this.p2WasDown = d2;
  }

  /** is either player's button down (to skip a replay, start a rematch)? */
  peekAny() { return this.peekButton() || (this.versus && (this.rawP2Button() || this.p2Latched)); }

  /** player 2 (two players on one computer): the arrows + Enter / right Shift, or his gamepad */
  readP2(): InputState {
    let x = 0, y = 0;
    const { k, tap } = this.dirKeys(['arrowleft', 'arrowright', 'arrowup', 'arrowdown']);
    if (k.has('arrowleft')) x -= 1;
    if (k.has('arrowright')) x += 1;
    if (k.has('arrowup')) y += 1;
    if (k.has('arrowdown')) y -= 1;
    if (this.smoothKeys && (x || y)) ({ x, y } = this.steer2.apply(x, y, ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].filter((c) => k.has(c)).length, tap));
    else if (!x && !y) this.steer2.apply(0, 0, 0);
    const pad = this.pads()[1];
    if (pad) {
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      if (Math.hypot(ax, ay) > 0.2) { x = ax; y = -ay; }
      if (pad.buttons[14]?.pressed) x = -1;
      if (pad.buttons[15]?.pressed) x = 1;
      if (pad.buttons[12]?.pressed) y = 1;
      if (pad.buttons[13]?.pressed) y = -1;
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    const button = this.rawP2Button() || this.p2Latched;
    this.p2Latched = false;
    return { x, y, button };
  }

  private rawP2Button() {
    const c = this.codes;
    return c.has('Enter') || c.has('NumpadEnter') || c.has('ShiftRight') || !!this.pads()[1]?.buttons[0]?.pressed;
  }

  /** the gamepads: [player 1's, player 2's] (either may be missing) */
  pads(): [Gamepad | null, Gamepad | null] {
    const all = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
    if (!this.versus) return [all[0] ?? null, null];
    if (all.length >= 2) return [all[0], all[1]];
    return [null, all[0] ?? null];
  }

  /** is the button down (or tapped since the last read)? without using up the tap */
  peekButton() { return this.rawButton() || this.latchedPress; }

  read(): InputState {
    let x = 0, y = 0;
    const arrows = !this.versus;
    const { k, tap } = this.dirKeys(['a', 'd', 'w', 's', ...(arrows ? ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'] : [])]);
    if ((arrows && k.has('arrowleft')) || k.has('a')) x -= 1;
    if ((arrows && k.has('arrowright')) || k.has('d')) x += 1;
    if ((arrows && k.has('arrowup')) || k.has('w')) y += 1;
    if ((arrows && k.has('arrowdown')) || k.has('s')) y -= 1;

    if (this.smoothKeys && (x || y)) {
      const n = ['a', 'd', 'w', 's', ...(arrows ? ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'] : [])].filter((c) => k.has(c)).length;
      ({ x, y } = this.steer1.apply(x, y, n, tap));
    } else if (!x && !y) this.steer1.apply(0, 0, 0);
    const pad = this.pad();
    if (pad) {
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      if (Math.hypot(ax, ay) > 0.2) { x = ax; y = -ay; }
      // d-pad
      if (pad.buttons[14]?.pressed) x = -1;
      if (pad.buttons[15]?.pressed) x = 1;
      if (pad.buttons[12]?.pressed) y = 1;
      if (pad.buttons[13]?.pressed) y = -1;
    }
    if (this.touchStick.active) { x = this.touchStick.x; y = this.touchStick.y; }

    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }

    // a latched press counts as "down" for one read even if already released
    const button = this.rawButton() || this.latchedPress;
    this.latchedPress = false;
    const keeper = this.rawGk() || this.latchedGk;
    this.latchedGk = false;
    const swap = this.rawSwap() || this.latchedSwap;
    this.latchedSwap = false;
    return { x, y, button, keeper, swap };
  }

  private rawButton() {
    const k = this.keys;
    const pad = this.pad();
    return k.has(' ') || k.has('k') || (!this.versus && k.has('enter')) || this.touchButtonIds.size > 0 || !!pad?.buttons[0]?.pressed;
  }

  /** E, gamepad X or LB, or the SWITCH button on touch: change player */
  private rawSwap() {
    const pad = this.pad();
    return this.keys.has('e') || this.swapTouch || !!pad?.buttons[2]?.pressed || !!pad?.buttons[4]?.pressed;
  }

  /** Q, gamepad Y, or the GK button on touch: switch to / from your keeper */
  private rawGk() {
    return this.keys.has('q') || this.gkTouch || !!this.pad()?.buttons[3]?.pressed;
  }

  private pad(): Gamepad | null { return this.pads()[0]; }
}

import type { InputState } from './sim/world';

/**
 * Keyboard (arrows / WASD + Space or K), gamepad (left stick + A), and touch
 * (left half = floating stick, right half = kick button).
 * A press is latched so a very quick tap is never lost between simulation steps.
 */
export class Input {
  private keys = new Set<string>();
  private touchStick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private touchButtonIds = new Set<number>();
  private latchedPress = false;
  private wasDown = false;
  private gkTouch = false;
  private latchedGk = false;
  private gkWasDown = false;

  readonly isTouch = matchMedia('(pointer: coarse)').matches;

  constructor(private stickEl: HTMLElement, private knobEl: HTMLElement, private kickEl: HTMLElement, gkEl?: HTMLElement) {
    if (gkEl) {
      gkEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.gkTouch = true; this.latchedGk = true; }, { passive: false });
      gkEl.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); this.gkTouch = false; }, { passive: false });
    }
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());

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
  }

  /** is the button down (or tapped since the last read)? without using up the tap */
  peekButton() { return this.rawButton() || this.latchedPress; }

  read(): InputState {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('arrowleft') || k.has('a')) x -= 1;
    if (k.has('arrowright') || k.has('d')) x += 1;
    if (k.has('arrowup') || k.has('w')) y += 1;
    if (k.has('arrowdown') || k.has('s')) y -= 1;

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
    return { x, y, button, keeper };
  }

  private rawButton() {
    const k = this.keys;
    const pad = this.pad();
    return k.has(' ') || k.has('k') || k.has('enter') || this.touchButtonIds.size > 0 || !!pad?.buttons[0]?.pressed;
  }

  /** Q, gamepad Y, or the GK button on touch: switch to / from your keeper */
  private rawGk() {
    return this.keys.has('q') || this.gkTouch || !!this.pad()?.buttons[3]?.pressed;
  }

  private pad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }
}

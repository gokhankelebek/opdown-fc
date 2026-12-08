// "Play": who's playing. One player against the computer; two players on one computer (keyboard
// halves or two gamepads); or online: host a match (you get a code) or join one with a code.
export type Mode = 'solo' | 'local' | 'host' | 'guest';

export class PlayMenu {
  readonly el: HTMLElement;
  open = false;
  onPick: (mode: Mode, code?: string) => void = () => {};
  private status: HTMLElement;
  private pads: HTMLElement;
  private host: HTMLElement;
  private codeIn: HTMLInputElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'playmenu';
    this.el.innerHTML = `
      <div class="pm-card">
        <h2>Who's playing?</h2>
        <button data-m="solo"><b>1 player</b><span>You are TFC against the computer</span></button>
        <button data-m="local"><b>2 players · this computer</b><span>Player 1 TFC: <kbd>WASD</kbd> + <kbd>Space</kbd> · Player 2 Rovers: <kbd>arrows</kbd> + <kbd>Enter</kbd><br>Gamepads: with two, one each; with one, it's player 2's</span></button>
        <div class="pm-pads"></div>
        <button data-m="host"><b>Online · host a match</b><span>You are TFC. You get a code and a link to send to the other player</span></button>
        <div class="pm-host"><div class="pm-code"></div><div class="pm-link"><input readonly spellcheck="false"><button class="pm-copy">Copy link</button></div><p>Send the link (or the code) to player 2. When he's in, pick <b>Quick match</b> to kick off.</p></div>
        <div class="pm-join"><input maxlength="4" placeholder="CODE" autocapitalize="characters" spellcheck="false"><button data-m="guest"><b>Online · join</b><span>Type the code you were sent. You are Rovers</span></button></div>
        <p class="pm-status"></p>
        <p class="pm-note">Player 2 is always on the Rovers man nearest the ball (or with it): tap to pass the way you point, hold to shoot, press next to the man on the ball to tackle. The computer runs the rest of Rovers.</p>
        <button class="pm-close">Close</button>
      </div>`;
    root.appendChild(this.el);
    this.status = this.el.querySelector('.pm-status')!;
    this.pads = this.el.querySelector('.pm-pads')!;
    this.host = this.el.querySelector('.pm-host')!;
    const codeIn = this.codeIn = this.el.querySelector('.pm-join input')!;
    const linkIn = this.host.querySelector('input')!;
    this.host.querySelector('.pm-copy')!.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(linkIn.value); this.setStatus('Link copied: paste it in a message to player 2'); }
      catch { linkIn.select(); this.setStatus('Select the link and copy it (Cmd/Ctrl+C)'); }
    });
    linkIn.addEventListener('focus', () => linkIn.select());
    codeIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.pick('guest', codeIn.value); });
    codeIn.addEventListener('keyup', (e) => e.stopPropagation());
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button[data-m]')) {
      b.addEventListener('click', () => this.pick(b.dataset.m as Mode, codeIn.value));
    }
    this.el.querySelector('.pm-close')!.addEventListener('click', () => this.toggle(false));
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    addEventListener('gamepadconnected', () => this.showPads());
    addEventListener('gamepaddisconnected', () => this.showPads());
  }

  private pick(m: Mode, code: string) {
    if (m === 'guest' && code.trim().length !== 4) { this.setStatus('Type the 4-letter code first'); return; }
    this.onPick(m, code);
  }

  private showPads() {
    const n = Array.from(navigator.getGamepads?.() ?? []).filter((p) => p && p.connected).length;
    this.pads.textContent = n ? `🎮 ${n} gamepad${n > 1 ? 's' : ''} connected` : '🎮 No gamepad yet: plug one in and press a button on it';
  }

  setStatus(text: string) { this.status.textContent = text; }

  /** hosting: the code, big, and the link that joins straight away (null: not hosting) */
  showHost(code: string | null, link = '') {
    this.host.classList.toggle('on', !!code);
    if (!code) return;
    this.host.querySelector('.pm-code')!.textContent = code;
    (this.host.querySelector('input') as HTMLInputElement).value = link;
  }

  /** joining from a link: the code already filled in */
  setCode(code: string) { this.codeIn.value = code; }

  toggle(on = !this.open) {
    this.open = on;
    this.el.classList.toggle('on', on);
    if (on) this.showPads();
  }
}

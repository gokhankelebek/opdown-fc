// The cup screen: the bracket (quarter-finals, semi-finals, final), your next tie, team news
// (who's suspended, injured or still tired), and Play / New cup / Back.
// Mouse, keyboard (←→ choose a button, Enter, Esc) or a gamepad (A, B, d-pad).
import { clubById } from './sim/clubs';
import { systemInfo } from './sim/world';
import { newCup, ourOpponent, ourTie, ROUND_NAMES, saveCup, teamName, US, type CupState, type Tie } from './cup';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const stars = (r: number) => '★'.repeat(r + 3) + '☆'.repeat(5 - (r + 3));

export class CupView {
  readonly el: HTMLElement;
  open = false;
  state: CupState | null = null;
  onPlay: () => void = () => {};
  onBack: () => void = () => {};
  private sel = 0;
  private confirmNew = false;
  private padPrev = { left: false, right: false, a: false, b: false };

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'cupview';
    root.appendChild(this.el);
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (b) this.act(b.dataset.act!);
    });
    const poll = () => { if (this.open) this.pollPad(); requestAnimationFrame(poll); };
    requestAnimationFrame(poll);
  }

  show(state: CupState | null) {
    this.state = state ?? newCup();
    saveCup(this.state);
    this.open = true; this.sel = 0; this.confirmNew = false;
    this.el.classList.add('on');
    this.render();
  }
  hide() { this.open = false; this.el.classList.remove('on'); }

  private buttons(): { act: string; label: string }[] {
    const s = this.state!;
    const t = ourTie(s);
    return [
      ...(t ? [{ act: 'play', label: `PLAY THE ${ROUND_NAMES[s.round].toUpperCase()} ▶` }] : [{ act: 'new', label: 'NEW CUP ▶' }]),
      ...(t ? [{ act: 'new', label: this.confirmNew ? 'SURE? START AGAIN' : 'NEW CUP' }] : []),
      { act: 'back', label: 'BACK' },
    ];
  }

  private act(a: string) {
    if (a === 'play') { if (ourTie(this.state!)) this.onPlay(); return; }
    if (a === 'new') {
      if (ourTie(this.state!) && !this.confirmNew) { this.confirmNew = true; this.render(); return; }
      this.state = newCup(); saveCup(this.state); this.confirmNew = false; this.sel = 0; this.render(); return;
    }
    if (a === 'back') { this.hide(); this.onBack(); }
  }

  key(e: KeyboardEvent): boolean {
    if (!this.open) return false;
    const n = this.buttons().length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { this.sel = (this.sel + n - 1) % n; this.render(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { this.sel = (this.sel + 1) % n; this.render(); }
    else if (e.key === 'Enter' || e.key === ' ') this.act(this.buttons()[this.sel].act);
    else if (e.key === 'Escape' || e.key === 'Backspace') this.act('back');
    else return true;
    e.preventDefault();
    return true;
  }

  private pollPad() {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((p) => p && p.connected);
    if (!pad) return;
    const ax = pad.axes[0] ?? 0;
    const now = { left: ax < -0.6 || !!pad.buttons[14]?.pressed, right: ax > 0.6 || !!pad.buttons[15]?.pressed, a: !!pad.buttons[0]?.pressed, b: !!pad.buttons[1]?.pressed };
    const p = this.padPrev, n = this.buttons().length;
    if (now.left && !p.left) { this.sel = (this.sel + n - 1) % n; this.render(); }
    if (now.right && !p.right) { this.sel = (this.sel + 1) % n; this.render(); }
    if (now.a && !p.a) this.act(this.buttons()[this.sel].act);
    if (now.b && !p.b) this.act('back');
    this.padPrev = now;
  }

  private tie(t: Tie | undefined, round: number) {
    if (!t) return `<div class="cv-tie tbd"><div class="cv-t">To be decided</div><div class="cv-t">To be decided</div></div>`;
    const side = (id: string, g: number | undefined, p: number | undefined) => {
      const kit = id === US ? '#2f6fd8' : hex(clubById(id).kit.shirt);
      const cls = `cv-t${id === US ? ' us' : ''}${t.winner ? (t.winner === id ? ' win' : ' lose') : ''}`;
      return `<div class="${cls}"><i style="background:${kit}"></i><span>${esc(teamName(id))}</span><b>${g ?? ''}${p !== undefined ? `<small> (${p})</small>` : ''}</b></div>`;
    };
    const next = this.state && !this.state.done && round === this.state.round && (t.a === US || t.b === US);
    return `<div class="cv-tie${next ? ' next' : ''}">${side(t.a, t.ga, t.pens?.[0])}${side(t.b, t.gb, t.pens?.[1])}</div>`;
  }

  render() {
    const s = this.state!;
    const opp = ourOpponent(s);
    const cols = ROUND_NAMES.map((name, r) => {
      const n = 4 >> r;
      const ties = Array.from({ length: n }, (_, i) => this.tie(s.rounds[r]?.[i], r)).join('');
      return `<div class="cv-col"><h3>${name}${r < 2 ? 's' : ''}</h3><div class="cv-ties">${ties}</div></div>`;
    }).join('');
    const champ = s.rounds[2]?.[0]?.winner;
    let head: string;
    if (s.done && s.won) head = `<div class="cv-big win">🏆 YOU WON THE CUP!</div><div class="cv-sub">Three matches, three wins. Start a new cup to defend it.</div>`;
    else if (s.done) head = `<div class="cv-big">OUT OF THE CUP</div><div class="cv-sub">${champ ? `${esc(teamName(champ))} went on to win it.` : ''} Start a new cup to try again.</div>`;
    else if (opp) {
      const si = systemInfo(opp.system);
      head = `<div class="cv-h">NEXT: ${ROUND_NAMES[s.round].toUpperCase()}</div>
        <div class="cv-vs"><b>TFC</b><span>vs</span><b style="color:${hex(opp.kit.shirt === 0xf2f2f2 ? 0xffffff : opp.kit.shirt)}">${esc(opp.name.toUpperCase())}</b></div>
        <div class="cv-sub">${esc(si.name)} <small>${esc(si.shape)}</small> · strength <span class="cv-stars">${stars(opp.rating)}</span></div>`;
    } else head = '';
    const out = Object.entries(s.out);
    const news = [
      ...s.news.map((n) => `<li>${esc(n)}</li>`),
      ...(!s.news.length && out.length ? out.map(([n, why]) => `<li>${esc(n)}: ${esc(why)}</li>`) : []),
    ];
    const btns = this.buttons().map((b, i) => `<button class="cv-btn${i === this.sel ? ' on' : ''}${b.act === 'play' || (b.act === 'new' && !ourTie(s)) ? ' main' : ''}" data-act="${b.act}">${b.label}</button>`).join('');
    this.el.innerHTML = `
      <div class="mm-shade"></div>
      <div class="cv-wrap">
        <div class="cv-title">THE TOPDOWN CUP <small>8 teams · knockout · draws go to penalties</small></div>
        <div class="cv-bracket">${cols}</div>
        <div class="cv-side">
          ${head}
          ${news.length ? `<div class="cv-h cv-h2">TEAM NEWS</div><ul class="cv-news">${news.join('')}</ul>` : ''}
          <div class="cv-btns">${btns}</div>
        </div>
      </div>`;
  }
}

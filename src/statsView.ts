// The full-time stats screen (also opens mid-match with I / the STATS button).
import { HALF_L, HALF_W, PITCH } from './sim/constants';
import { ratings, tally, type PlayerLine, type ShotRec, type TeamStats } from './sim/stats';
import { clockLabel, systemInfo, type World } from './sim/world';

const BLUE = '#3b82f6';
/** who you played (set each time the view is drawn) */
let ORANGE = '#f08a24', THEM = 'Rovers', THEM_UP = 'ROVERS';

const MOVES: [string, string][] = [
  ['counter', 'Counter-attacks'], ['blind', 'Runs in behind'], ['through', 'Through balls'], ['rotation', 'False-9 rotations'],
  ['overload', 'Flank overloads'], ['cutback', 'Cutbacks'], ['switch', 'Switches'], ['isolation', '1v1 isolations'], ['crossBall', 'Crosses'],
];
const SHOT_KEY: Record<string, string> = { crossBall: 'cross' };

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const surname = (n: string) => n.split(' ').slice(-1)[0];
const pct = (a: number, b: number) => Math.round((100 * a) / Math.max(1e-9, a + b));

export class StatsView {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private sig = '';
  /** opened by hand (I) rather than by the final whistle */
  manual = false;
  private refreshT = 0;

  constructor(root: HTMLElement, private onClose: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'ftstats';
    this.el.innerHTML = '<div class="ftpanel"><div class="ftbody"></div></div>';
    this.body = this.el.querySelector('.ftbody')!;
    root.appendChild(this.el);
    // touch: tap the panel's button
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-act="close"]')) this.onClose();
    });
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  }

  get open() { return this.el.classList.contains('on'); }

  update(w: World) {
    const show = w.match && (w.phase === 'full' || this.manual);
    this.el.classList.toggle('on', show);
    if (!show) { this.sig = ''; return; }
    // full time: draw once; open mid-match: refresh twice a second
    const full = w.phase === 'full';
    const sig = `${full}-${w.goals}-${w.against}-${w.stats.shots.length}`;
    this.refreshT -= 1 / 60;
    if (sig === this.sig && (full || this.refreshT > 0)) return;
    this.sig = sig; this.refreshT = 0.5;
    this.render(w);
  }

  private render(w: World) {
    THEM = w.oppName; THEM_UP = w.oppShort; ORANGE = '#' + w.oppKit.shirt.toString(16).padStart(6, '0');
    const s = w.stats;
    tally(s);
    const players = s.players.length && w.phase === 'full' ? s.players : ratings(w);
    const full = w.phase === 'full';
    const when = full ? 'FULL TIME' : w.phase === 'break' ? 'HALF TIME' : `${clockLabel(w).min} · LIVE`;
    const si = systemInfo(w.oppSystem);
    const us = s.us, th = s.them;
    const goalsFor = (side: 'us' | 'them') => s.goals.filter((g) => g.side === side)
      .map((g) => `<div class="g"><span>${g.minute}'</span>${esc(surname(g.scorer))}${g.penalty ? ' (pen)' : ''}${g.assist ? `<i>${esc(surname(g.assist))}</i>` : ''}</div>`).join('');

    const bar = (label: string, a: number, b: number, fa: string = String(a), fb: string = String(b), lowerBetter = false) => {
      const tot = a + b, pa = tot > 0 ? (100 * a) / tot : 50;
      const lead = lowerBetter ? (a < b ? 'a' : b < a ? 'b' : '') : (a > b ? 'a' : b > a ? 'b' : '');
      return `<div class="row"><b class="${lead === 'a' ? 'lead' : ''}">${fa}</b><span class="lbl">${label}</span><b class="${lead === 'b' ? 'lead' : ''}">${fb}</b>
        <div class="split"><i style="width:${pa}%"></i><i style="width:${100 - pa}%"></i></div></div>`;
    };
    const acc = (t: TeamStats) => (t.passes ? Math.round((100 * t.passesDone) / t.passes) : 0);
    const rows = [
      bar('Expected goals (xG)', us.xg, th.xg, us.xg.toFixed(2), th.xg.toFixed(2)),
      bar('Possession', us.poss, th.poss, `${pct(us.poss, th.poss)}%`, `${pct(th.poss, us.poss)}%`),
      bar('Shots', us.shots, th.shots),
      bar('On target', us.onTarget, th.onTarget),
      bar('Big chances', us.bigChances, th.bigChances),
      bar('Passes completed', us.passesDone, th.passesDone, `${us.passesDone}<small>/${us.passes}</small>`, `${th.passesDone}<small>/${th.passes}</small>`),
      bar('Pass accuracy', acc(us), acc(th), `${acc(us)}%`, `${acc(th)}%`),
      bar('Longest passing move', us.longestMove, th.longestMove),
      // passes through the other side's midfield or back line (FIFA's "line breaks")
      bar('Line-breaking passes', w.lineBreaks.us, w.lineBreaks.them),
      bar('Corners', us.corners, th.corners),
      bar('Free kicks won', us.freeKicks, th.freeKicks),
      bar('Throw-ins (kept)', us.throwIns, th.throwIns, `${us.throwIns}<small> (${us.throwInsKept})</small>`, `${th.throwIns}<small> (${th.throwInsKept})</small>`),
      bar('Tackles won', us.tacklesWon, th.tacklesWon),
      bar('Interceptions', us.interceptions, th.interceptions),
      bar('Keeper saves', us.saves, th.saves),
      bar('Fouls', us.fouls, th.fouls, undefined, undefined, true),
      bar('Cards (yellow / red)', us.yellows + us.reds, th.yellows + th.reds, `${us.yellows} / ${us.reds}`, `${th.yellows} / ${th.reds}`, true),
    ].join('');

    // player of the match + ratings
    const potm = players[0];
    const potmLine = potm ? this.potmText(potm) : '';
    const rateCls = (r: number) => (r >= 8 ? 'r8' : r >= 7 ? 'r7' : r >= 6 ? 'r6' : 'r5');
    const plist = (side: 'us' | 'them') => players.filter((p) => p.side === side).map((p) => {
      const bits = [p.goals ? `${'⚽'.repeat(Math.min(3, p.goals))}${p.goals > 3 ? p.goals : ''}` : '', p.assists ? `<em>A${p.assists > 1 ? p.assists : ''}</em>` : '', p.keeper && p.saves ? `<em>${p.saves} sv</em>` : ''].join('');
      return `<div class="pl${p === potm ? ' potm' : ''}"><span class="n">${p.keeper ? 'GK' : p.num}</span><span class="nm">${esc(surname(p.name))}</span><span class="bits">${bits}</span><span class="rt ${rateCls(p.rating)}">${p.rating.toFixed(1)}</span></div>`;
    }).join('');

    // Rovers' attacking moves
    const moves = MOVES.filter(([k]) => (w.moveCounts[k] ?? 0) > 0).map(([k, label]) => {
      const sk = SHOT_KEY[k] ?? k;
      const sh = w.moveShots[sk] ?? 0, g = w.moveGoals[sk] ?? 0;
      return `<span class="mv">${label} <b>${w.moveCounts[k]}</b>${sh ? ` · ${sh} shot${sh > 1 ? 's' : ''}` : ''}${g ? ` · <u>${g} goal${g > 1 ? 's' : ''}</u>` : ''}</span>`;
    }).join('');

    const verdict = !full ? '' : this.verdict(w);

    this.body.innerHTML = `
      <div class="fthead">
        <div class="when">${when}</div>
        <div class="scoreline"><span class="team us"><i></i>TFC</span><b>${us.goals}</b><span class="dash">–</span><b>${th.goals}</b><span class="team them">${THEM_UP}<i></i></span></div>
        <div class="sys">${THEM} played ${si.shape} · ${si.name}${verdict ? ` &nbsp;—&nbsp; <span class="verdict">${verdict}</span>` : ''}</div>
        <div class="scorers"><div class="side us">${goalsFor('us')}</div><div class="side them">${goalsFor('them')}</div></div>
      </div>
      <div class="ftgrid">
        <section class="teamstats"><h3>Team stats</h3>${rows}</section>
        <section class="charts">
          <h3>xG race</h3><canvas class="xgrace" width="640" height="260"></canvas>
          <div class="maprow">
            <div><h3>Shot map</h3><canvas class="shotmap" width="300" height="440"></canvas></div>
            <div class="legend">
              <div><i class="lg goal"></i>Goal</div><div><i class="lg saved"></i>Saved</div><div><i class="lg off"></i>Off target</div><div><i class="lg blocked">×</i>Blocked</div>
              <div class="small">Bigger circle = better chance (higher xG). Your shots go up, theirs come down.</div>
              ${this.shotLists(s.shots)}
            </div>
          </div>
        </section>
        <section class="players">
          <h3>Player ratings</h3>
          ${potm ? `<div class="potmcard"><div class="t">PLAYER OF THE MATCH</div><div class="who"><span class="${potm.side}"></span>${esc(potm.name)}<b>${potm.rating.toFixed(1)}</b></div><div class="why">${potmLine}</div></div>` : ''}
          <div class="cols"><div><div class="ch us">TFC</div>${plist('us')}</div><div><div class="ch them">${THEM_UP}</div>${plist('them')}</div></div>
        </section>
      </div>
      ${moves ? `<div class="moves"><h3>How ${THEM} attacked</h3>${moves}</div>` : ''}
      <div class="ftfoot"><span>${full ? '<b>Space</b> or <b>KICK</b> for a new match' : '<b>I</b> or <b>Esc</b>: back to the game (paused)'}</span><button data-act="close">${full ? 'NEW MATCH' : 'CLOSE'}</button></div>`;
    this.drawRace(w);
    this.drawShotMap(w);
  }

  private shotLists(shots: ShotRec[]) {
    const pick = (side: 'us' | 'them') => shots.filter((x) => x.side === side).sort((a, b) => b.xg - a.xg)[0];
    const best = (['us', 'them'] as const).map((side) => {
      const b = pick(side);
      if (!b) return '';
      const res = { goal: 'scored', saved: 'saved', off: 'missed', blocked: 'blocked', woodwork: 'hit the woodwork' }[b.result ?? 'off'];
      return `<div class="best ${side}">Best chance: <b>${esc(surname(b.who))}</b> ${b.minute}' (xG ${b.xg.toFixed(2)}) — ${res}</div>`;
    }).join('');
    return best;
  }

  private potmText(p: PlayerLine) {
    const parts: string[] = [];
    if (p.goals) parts.push(`${p.goals} goal${p.goals > 1 ? 's' : ''}`);
    if (p.assists) parts.push(`${p.assists} assist${p.assists > 1 ? 's' : ''}`);
    if (p.keeper) { if (p.saves) parts.push(`${p.saves} save${p.saves > 1 ? 's' : ''}`); if (!p.conceded) parts.push('clean sheet'); }
    if (p.tacklesWon) parts.push(`${p.tacklesWon} tackle${p.tacklesWon > 1 ? 's' : ''} won`);
    if (p.interceptions) parts.push(`${p.interceptions} interception${p.interceptions > 1 ? 's' : ''}`);
    if (p.keyPasses) parts.push(`${p.keyPasses} chance${p.keyPasses > 1 ? 's' : ''} created`);
    if (p.passes >= 5) parts.push(`${p.passesDone}/${p.passes} passes`);
    return `${esc(p.role)} · ${parts.slice(0, 4).join(' · ') || 'a steady game'}`;
  }

  /** one line on how the game went, from the numbers */
  private verdict(w: World) {
    const s = w.stats, us = s.us, th = s.them;
    const d = us.goals - th.goals, dx = us.xg - th.xg;
    if (d > 0 && dx < -0.4) return `A smash-and-grab: ${THEM} made the better chances (${th.xg.toFixed(1)} xG to ${us.xg.toFixed(1)}), but you took yours.`;
    if (d < 0 && dx > 0.4) return `Unlucky: you made the better chances (${us.xg.toFixed(1)} xG to ${th.xg.toFixed(1)}), ${THEM} were more clinical.`;
    if (d > 0) return `A deserved win: ${us.xg.toFixed(1)} xG to ${th.xg.toFixed(1)}.`;
    if (d < 0) return `${THEM} deserved it: ${th.xg.toFixed(1)} xG to ${us.xg.toFixed(1)}.`;
    return Math.abs(dx) < 0.4 ? 'Honours even, and the chances were too.' : `A draw, but ${dx > 0 ? 'you' : THEM} had the better chances.`;
  }

  /** cumulative xG over the 90 minutes, a step for every shot, a dot for every goal */
  private drawRace(w: World) {
    const cv = this.body.querySelector<HTMLCanvasElement>('.xgrace');
    if (!cv) return;
    const c = cv.getContext('2d')!;
    const W = cv.width, H = cv.height, L = 44, R = 16, T = 16, B = 34;
    const s = w.stats;
    const endMin = w.phase === 'full' ? 90 : Math.max(10, Math.min(90, Math.floor((w.clock / w.halfLen) * 45)));
    const maxXg = Math.max(1, s.us.xg, s.them.xg) * 1.12;
    const X = (m: number) => L + ((W - L - R) * m) / 90;
    const Y = (v: number) => H - B - ((H - B - T) * v) / maxXg;
    c.clearRect(0, 0, W, H);
    c.font = '600 18px "Space Grotesk", system-ui';
    c.fillStyle = 'rgba(255,255,255,.5)'; c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1;
    for (let m = 0; m <= 90; m += 15) {
      c.beginPath(); c.moveTo(X(m), T); c.lineTo(X(m), H - B); c.stroke();
      c.textAlign = 'center'; c.fillText(`${m}'`, X(m), H - 10);
    }
    const step = maxXg > 3 ? 1 : 0.5;
    for (let v = 0; v <= maxXg; v += step) {
      c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(W - R, Y(v)); c.stroke();
      c.textAlign = 'right'; c.fillText(v.toFixed(1), L - 8, Y(v) + 6);
    }
    // half time
    c.setLineDash([5, 5]); c.strokeStyle = 'rgba(255,255,255,.35)';
    c.beginPath(); c.moveTo(X(45), T); c.lineTo(X(45), H - B); c.stroke(); c.setLineDash([]);
    const ends: { side: 'us' | 'them'; v: number; col: string }[] = [];
    for (const [side, col] of [['us', BLUE], ['them', ORANGE]] as const) {
      let v = 0;
      c.strokeStyle = col; c.lineWidth = 4; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(X(0), Y(0));
      const goals: [number, number][] = [];
      for (const sh of s.shots) {
        if (sh.side !== side) continue;
        c.lineTo(X(sh.minute), Y(v));
        v += sh.xg;
        c.lineTo(X(sh.minute), Y(v));
        if (sh.result === 'goal') goals.push([sh.minute, v]);
      }
      c.lineTo(X(endMin), Y(v));
      c.stroke();
      for (const [m, gv] of goals) {
        c.beginPath(); c.arc(X(m), Y(gv), 9, 0, Math.PI * 2);
        c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke();
      }
      // own goals have no shot: mark them on the axis
      for (const g of s.goals) if (g.side === side && g.scorer === 'Own goal') {
        c.beginPath(); c.arc(X(g.minute), H - B, 7, 0, Math.PI * 2); c.fillStyle = col; c.fill();
      }
      ends.push({ side, v, col });
    }
    // end labels, nudged apart when the lines finish close together
    c.font = '700 18px "Space Grotesk", system-ui'; c.textAlign = 'right';
    const [hi, lo] = ends[0].v >= ends[1].v ? [ends[0], ends[1]] : [ends[1], ends[0]];
    let yHi = Y(hi.v) - 10, yLo = Y(lo.v) + 24;
    if (yLo > H - B - 4) { yLo = H - B - 4; }
    if (yLo - yHi < 22) yHi = yLo - 22;
    for (const [e, y] of [[hi, yHi], [lo, yLo]] as const) {
      c.fillStyle = e.col;
      c.fillText(`${e.side === 'us' ? 'TFC' : THEM} ${e.v.toFixed(2)}`, X(endMin) - 6, Math.max(T + 16, y));
    }
  }

  /** both teams' shots on one pitch: you attack up, Rovers come down */
  private drawShotMap(w: World) {
    const cv = this.body.querySelector<HTMLCanvasElement>('.shotmap');
    if (!cv) return;
    const c = cv.getContext('2d')!;
    const W = cv.width, H = cv.height, pad = 10;
    const sx = (W - pad * 2) / PITCH.width, sy = (H - pad * 2) / PITCH.length;
    const X = (x: number) => W / 2 + x * sx;
    const Y = (y: number) => H / 2 - y * sy;
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#1d5a33'; c.beginPath(); c.roundRect(0, 0, W, H, 12); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2;
    c.strokeRect(X(-HALF_W), Y(HALF_L), PITCH.width * sx, PITCH.length * sy);
    c.beginPath(); c.moveTo(X(-HALF_W), Y(0)); c.lineTo(X(HALF_W), Y(0)); c.stroke();
    c.beginPath(); c.arc(X(0), Y(0), 9.15 * sx, 0, Math.PI * 2); c.stroke();
    for (const e of [1, -1]) {
      c.strokeRect(X(-20.16), e > 0 ? Y(HALF_L) : Y(-HALF_L + 16.5), 40.32 * sx, 16.5 * sy);
      c.strokeRect(X(-9.16), e > 0 ? Y(HALF_L) : Y(-HALF_L + 5.5), 18.32 * sx, 5.5 * sy);
      c.fillStyle = '#fff'; c.fillRect(X(-PITCH.goalWidth / 2), e > 0 ? Y(HALF_L) - 4 : Y(-HALF_L), PITCH.goalWidth * sx, 4);
    }
    // goals on top
    const shots = [...w.stats.shots].sort((a, b) => (a.result === 'goal' ? 1 : 0) - (b.result === 'goal' ? 1 : 0));
    for (const sh of shots) {
      const col = sh.side === 'us' ? BLUE : ORANGE;
      const r = 4 + Math.sqrt(sh.xg) * 14;
      const x = X(sh.x), y = Y(sh.y);
      c.lineWidth = 2.5;
      if (sh.result === 'blocked') {
        c.strokeStyle = col; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x - 5, y - 5); c.lineTo(x + 5, y + 5); c.moveTo(x + 5, y - 5); c.lineTo(x - 5, y + 5); c.stroke();
        continue;
      }
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
      if (sh.result === 'goal') { c.fillStyle = col; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke(); }
      else if (sh.result === 'saved') { c.fillStyle = col + '88'; c.fill(); c.strokeStyle = col; c.stroke(); }
      else { c.strokeStyle = col; c.stroke(); }
    }
  }
}

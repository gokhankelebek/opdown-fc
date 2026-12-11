import GUI from 'lil-gui';
import { Hud } from './hud';
import { Input } from './input';
import { CAM_ORDER, CAM_PRESETS, GameScene, type CamPreset } from './render/scene';
import { GameAudio } from './audio';
import { DT, tuning } from './sim/constants';
import { cpuInput, newAutopilot } from './sim/autopilot';
import { Recorder, capture, apply, type Snap } from './replay';
import { PlayMenu, type Mode } from './playMenu';
import { CupView } from './cupView';
import { loadCup, ourOpponent, ourTie, recordOurs, ROUND_NAMES, saveCup, shootout, type MatchReport } from './cup';
import { CLUBS, clubById, ROVERS } from './sim/clubs';
import { MainMenu, loadSettings, recordResult, saveSettings, type MatchSettings } from './mainMenu';
import { SYSTEM_ORDER } from './sim/world';
import { OnlineGuest, OnlineHost } from './net/online';
import { pack, Rollback, unpack, type RollbackHooks } from './net/rollback';
import { decode, encode, load as loadState, save as saveState, type Encoded, type Saved } from './net/state';
import type { InputState } from './sim/world';
import { applyFitness, applyOpponent, unavailable, applyLineup, clockLabel, createWorld, cycleSystem, injuryNews, HALF_LENGTHS, resetPositions, restartMatch, setMatchLength, step } from './sim/world';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud')!;

const isTouch = matchMedia('(pointer: coarse)').matches;
const hud = new Hud(hudRoot, isTouch);
const input = new Input(hud.stick, hud.knob, hud.kick, hud.gk, hud.swap);
const scene = new GameScene(canvas);
// sound: the crowd, the ball and the referee (M, or the chip, to turn it off)
const audio = new GameAudio();
const world = createWorld();
// the stats screen's button: a new match at full time, otherwise back to the game
hud.onStatsClose = () => { if (world.phase === 'full' && !cupView.open && mode !== 'guest') afterFullTime(); hud.stats.manual = false; };

// ---- live tuning panel (G) ----
const gui = new GUI({ title: 'Feel tuning (G)' });
const f1 = gui.addFolder('Movement');
f1.add(tuning, 'runSpeed', 4, 11, 0.1);
f1.add(tuning, 'accel', 2, 25, 0.5);
f1.add(tuning, 'turnRate', 3, 30, 0.5);
const f2 = gui.addFolder('Dribbling');
f2.add(tuning, 'dribbleRange', 0.3, 1.2, 0.01);
f2.add(tuning, 'dribblePush', 1, 2, 0.01);
f2.add(tuning, 'dribbleAhead', 0.2, 1, 0.01);
f2.add(tuning, 'dribbleSpeed', 0.8, 1, 0.01);
const f3 = gui.addFolder('Kicking');
f3.add(tuning, 'tapTime', 0.08, 0.3, 0.01);
f3.add(tuning, 'maxHold', 0.25, 1, 0.01);
f3.add(tuning, 'passSpeed', 8, 30, 0.5);
f3.add(tuning, 'passAssistAngle', 0, 60, 1);
f3.add(tuning, 'passFallbackAngle', 0, 90, 1);
f3.add(tuning, 'passArriveSpeed', 3, 12, 0.5);
f3.add(tuning, 'passLead', 0, 1.5, 0.05);
f3.add(tuning, 'passMaxLead', 0, 8, 0.5);
f3.add(tuning, 'shotSpeed', 12, 40, 0.5);
f3.add(tuning, 'shotLiftMin', 0, 8, 0.1);
f3.add(tuning, 'shotLiftMax', 2, 12, 0.1);
const f4 = gui.addFolder('Aftertouch');
f4.add(tuning, 'aftertouchWindow', 0, 1.2, 0.01);
const f7 = gui.addFolder('Finishing');
f7.add(tuning, 'finishAssist', 0, 1, 0.05);
f7.add(tuning, 'finishPullRange', 0, 5, 0.25);
f7.add(tuning, 'finishError', 0, 0.1, 0.005);
f4.add(tuning, 'aftertouchCurve', 0, 80, 1);
f4.add(tuning, 'aftertouchLift', 0, 30, 0.5);
f4.add(tuning, 'aftertouchDip', 0, 30, 0.5);
const f5 = gui.addFolder('Ball & keeper');
f5.add(tuning, 'groundFriction', 0.5, 10, 0.1);
f5.add(tuning, 'airDrag', 0, 0.6, 0.01);
f5.add(tuning, 'bounce', 0, 0.9, 0.01);
f5.add(tuning, 'keeperSpeed', 0, 10, 0.1);
f5.add(tuning, 'keeperReach', 0.4, 2, 0.05);
f5.add(tuning, 'keeperReaction', 0, 0.6, 0.01);
f5.add(tuning, 'keeperDiveLead', 0, 0.4, 0.01);
f5.add(tuning, 'keeperReadjust', 0, 10, 0.1);
f5.add(tuning, 'keeperRushSpeed', 3, 10, 0.1);
f5.add(tuning, 'keeperSweepDepth', 0, 30, 0.5);
f5.add(tuning, 'keeperRushMargin', -0.5, 1, 0.05);
const f6 = gui.addFolder('Camera');
f6.add(tuning, 'camHeight', 8, 60, 0.5);
f6.add(tuning, 'camBack', 0, 40, 0.5);
gui.hide();

// ---- time of day and weather (N, F, or the chips); remembered ----
const TIMES = ['day', 'sunset', 'night'] as const;
const WEATHERS = ['clear', 'rain', 'snow'] as const;
// the weather changes how the ball runs: it skids on and keeps going on a wet pitch, it dies in the snow
const BASE_BALL = { groundFriction: tuning.groundFriction, bounce: tuning.bounce };
/** online, which end of the line we are ('' when not online): set with the mode, readable from the start */
let netRole: '' | 'host' | 'guest' = '';
function setLook(time: (typeof TIMES)[number], weather: (typeof WEATHERS)[number], fromHost = false) {
  // (online, the look changes how the ball runs too: the guest's follows the host's)
  if (netRole === 'guest' && !fromHost) return;
  hostEdited();
  scene.setLook(time, weather);
  hud.setLook(time, weather);
  audio.setWeather(weather);
  const f = { clear: [1, 1], rain: [0.78, 0.82], snow: [1.45, 0.6] }[weather];
  tuning.groundFriction = BASE_BALL.groundFriction * f[0];
  tuning.bounce = BASE_BALL.bounce * f[1];
  try { localStorage.setItem('tfc.look', `${time},${weather}`); } catch { /* private mode */ }
}
const nextTime = () => setLook(TIMES[(TIMES.indexOf(scene.time) + 1) % 3], scene.weather);
const nextWeather = () => setLook(scene.time, WEATHERS[(WEATHERS.indexOf(scene.weather) + 1) % 3]);
hud.onTimeTap = nextTime;
hud.onWeatherTap = nextWeather;
{
  let t: (typeof TIMES)[number] = 'day', wx: (typeof WEATHERS)[number] = 'clear';
  try {
    const [a, b] = (localStorage.getItem('tfc.look') ?? '').split(',');
    if ((TIMES as readonly string[]).includes(a)) t = a as typeof t;
    if ((WEATHERS as readonly string[]).includes(b)) wx = b as typeof wx;
  } catch { /* private mode */ }
  setLook(t, wx);
}

addEventListener('keydown', (e) => {
  // the title screen has the keys while it's up
  if (cupView.open) { cupView.key(e); return; }
  if (mainMenu.open) { if (!menu.open) mainMenu.key(e); return; }
  // Esc with nothing else up (no intro, replay, team sheet, stats or help): the title screen
  if (e.key === 'Escape' && intro < 0 && !replay && !hud.team.open && !hud.stats.manual && !document.querySelector('.help.open') && !menu.open && mode !== 'guest') { openMainMenu(); return; }
  // online, on the other player's computer: the host runs the match (restarts, line-ups, length...)
  if (mode === 'guest' && /^[rRtTcCpPlLiInNfFgG]$/.test(e.key)) return;
  if (e.key === 'n' || e.key === 'N') nextTime();
  if (e.key === 'f' || e.key === 'F') nextWeather();
  if (e.key === 'g' || e.key === 'G') gui._hidden ? gui.show() : gui.hide();
  if (e.key === 'r' || e.key === 'R') { hostEdited(); if (world.match) newMatch(); else { resetPositions(world); world.resetT = 0; } }
  if (e.key === 'o' || e.key === 'O') nextQuality();
  if (e.key === 'm' || e.key === 'M') hud.radarOn = !hud.radarOn;
  if ((e.key === 't' || e.key === 'T') && world.match) { cycleSystem(world); hostEdited(); }
  if ((e.key === 'i' || e.key === 'I') && world.match && world.phase !== 'full') hud.stats.manual = !hud.stats.manual;
  if (hud.team.key(e)) return;
  if (e.key === 'u' || e.key === 'U') audio.toggle();
  if (/^[1-6]$/.test(e.key)) setCam(CAM_ORDER[Number(e.key) - 1]);
  adjustCam(e.key);
  if ((e.key === 'p' || e.key === 'P') && world.match) hud.team.toggle(world);
  if (e.key === 'Escape') { hud.stats.manual = false; hud.toggleHelp(false); if (hud.team.open) hud.team.toggle(world, false); skipShow(); }
  if (e.key === 'v' || e.key === 'V') nextCam();
  if (e.key === 'b' || e.key === 'B') flipCam();
  if (e.key === 'y' || e.key === 'Y') toggleSetPieceCam();
  if (e.key === 'h' || e.key === 'H' || e.key === '?') hud.toggleHelp();
  if ((e.key === 'c' || e.key === 'C') && world.match) toggleCpu();
  // L: match length 5 / 8 / 12 minutes (remembered)
  if ((e.key === 'l' || e.key === 'L') && world.match) {
    const i = (HALF_LENGTHS.indexOf(world.halfLen) + 1) % HALF_LENGTHS.length;
    setMatchLength(world, HALF_LENGTHS[i]); hostEdited();
    try { localStorage.setItem('tfc.halfLen', String(HALF_LENGTHS[i])); } catch { /* private mode */ }
  }
});
try {
  const saved = Number(localStorage.getItem('tfc.halfLen'));
  if (HALF_LENGTHS.includes(saved)) world.halfLen = saved;
} catch { /* private mode */ }

// ---- camera: six presets (1–6, V or the chip cycles them), and your zoom (- / =), tilt ([ / ])
// and turn (, / .) on top of whichever is on; 0 puts the preset back as it was. Remembered.
function saveCam() {
  try {
    localStorage.setItem('tfc.cam', scene.camMode); localStorage.setItem('tfc.camAdj', JSON.stringify(scene.camAdj));
    // (online on the other player's computer the camera turns round by itself: that isn't kept)
    if (mode !== 'guest') localStorage.setItem('tfc.camFlip', scene.camFlip ? '1' : '');
  } catch { /* private mode */ }
}
function camNote() {
  const a = scene.camAdj, P = CAM_PRESETS[scene.camMode];
  const bits = [`${P.icon} ${P.name}${scene.camFlip ? ' · from Rovers\' end' : ''}`];
  if (Math.abs(a.zoom - 1) > 0.01) bits.push(`zoom ${a.zoom < 1 ? 'in' : 'out'} ${Math.round(Math.abs(1 / a.zoom - 1) * 100)}%`);
  if (a.tilt) bits.push(`tilt ${a.tilt > 0 ? '+' : ''}${a.tilt}°`);
  if (a.turn) bits.push(`turned ${a.turn > 0 ? '+' : ''}${a.turn}°`);
  hud.camNote(bits.join(' · '));
}
function setCam(m: CamPreset, reset = true) {
  scene.camMode = m; hud.setCam(`${CAM_PRESETS[m].icon} ${CAM_PRESETS[m].name}`);
  if (reset) scene.camAdj = { zoom: 1, tilt: 0, turn: 0 };
  saveCam(); camNote();
}
const nextCam = () => setCam(CAM_ORDER[(CAM_ORDER.indexOf(scene.camMode) + 1) % CAM_ORDER.length]);
function adjustCam(k: string) {
  const a = scene.camAdj;
  if (k === '-' || k === '_') a.zoom = Math.min(2.5, a.zoom * 1.12);
  else if (k === '=' || k === '+') a.zoom = Math.max(0.45, a.zoom / 1.12);
  else if (k === '[') a.tilt = Math.max(-60, a.tilt - 5);
  else if (k === ']') a.tilt = Math.min(40, a.tilt + 5);
  else if (k === ',' || k === '<') a.turn = ((a.turn - 15 + 540) % 360) - 180;
  else if (k === '.' || k === '>') a.turn = ((a.turn + 15 + 540) % 360) - 180;
  else if (k === '0') scene.camAdj = { zoom: 1, tilt: 0, turn: 0 };
  else return false;
  saveCam(); camNote();
  return true;
}
hud.onCamTap = nextCam;
/** B or the ⇅ chip: every camera turned round, from the other end (Rovers attack up the screen) */
function flipCam(on = !scene.camFlip) {
  scene.camFlip = on;
  hud.setFlip(on);
  saveCam(); camNote();
}
hud.onFlipTap = () => flipCam();
/** Y: the set-piece camera (behind the taker at a penalty or a free kick at goal) on or off. Remembered. */
function toggleSetPieceCam(on = !scene.setPieceCam) {
  scene.setPieceCam = on;
  try { localStorage.setItem('tfc.spCam', on ? '' : 'off'); } catch { /* private mode */ }
  hud.camNote(`🎬 set-piece camera ${on ? 'on' : 'off'}`);
}
try { if (localStorage.getItem('tfc.spCam') === 'off') scene.setPieceCam = false; } catch { /* private mode */ }
try { if (localStorage.getItem('tfc.camFlip') === '1') { scene.camFlip = true; hud.setFlip(true); } } catch { /* private mode */ }
try {
  const m = localStorage.getItem('tfc.cam') as CamPreset | null;
  setCam(m && CAM_ORDER.includes(m) ? m : 'top');
  const adj = JSON.parse(localStorage.getItem('tfc.camAdj') ?? 'null');
  if (adj && typeof adj.zoom === 'number') scene.camAdj = { zoom: adj.zoom, tilt: adj.tilt ?? 0, turn: adj.turn ?? 0 };
  hud.camNote('');
} catch { setCam('top'); }

// ---- quality (O, or the chip, which also shows the frame rate); remembered ----
// Auto starts on high (low on a phone or tablet) and steps down a level if the game runs under
// 40 frames a second for a few seconds.
type Q = 'auto' | 'low' | 'medium' | 'high';
const QS: Q[] = ['auto', 'low', 'medium', 'high'];
let quality: Q = 'auto';
let fps = 60, fpsFrames = 0, fpsT = 0, slowFor = 0, settle = 4;
function applyQuality(q: Q) {
  quality = q;
  scene.setQuality(q === 'auto' ? (isTouch ? 'low' : 'high') : q);
  settle = 4; slowFor = 0;
  try { localStorage.setItem('tfc.quality', q); } catch { /* private mode */ }
  showQuality();
}
function showQuality() {
  const name = { low: 'Low', medium: 'Med', high: 'High' }[scene.quality];
  hud.setQuality(`${quality === 'auto' ? 'Auto ' : ''}${name} · ${Math.round(fps)} fps`);
}
const nextQuality = () => applyQuality(QS[(QS.indexOf(quality) + 1) % QS.length]);
hud.onQualityTap = nextQuality;
try { const q = localStorage.getItem('tfc.quality') as Q; applyQuality(QS.includes(q) ? q : 'auto'); } catch { applyQuality('auto'); }
function countFrame(dt: number) {
  fpsFrames++; fpsT += dt;
  if (fpsT < 0.5) return;
  fps = fpsFrames / fpsT; fpsFrames = 0; fpsT = 0;
  showQuality();
  // auto: too slow for a few seconds, a level down
  settle -= 0.5;
  if (quality !== 'auto' || settle > 0 || intro >= 0 || replay) return;
  slowFor = fps < 40 ? slowFor + 0.5 : 0;
  if (slowFor >= 3 && scene.quality !== 'low') {
    scene.setQuality(scene.quality === 'high' ? 'medium' : 'low');
    settle = 4; slowFor = 0;
  }
}

// ---- presentation: the match intro, goal replays, the goal caption ----
const rec = new Recorder(8);
let stepN = 0;
/** a goal was scored at step goalN: its replay starts at step startN (after the live celebration) */
let pendingReplay: { goalN: number; startN: number } | null = null;
let replay: { frames: Snap[]; pos: number; goalIdx: number; saved: Snap; exact?: Saved } | null = null;
let intro = -1; // seconds into the intro, or -1
let firstFrame = true;
/** a new match (R, a rematch): 0–0 again, and the intro */
function newMatch() {
  restartMatch(world);
  world.pensIfLevel = cupMatch; // (a cup tie level at full time goes to a shootout you play)
  rec.clear(); pendingReplay = null; endReplay();
  shownGoals = [0, 0];
  pickSide();
}
/** before kick-off: the matchday squad (the line-up you pick is remembered for next time) */
function pickSide() {
  hud.team.openLineup(world, (lu) => { applyLineup(world, lu); if (cupMatch) applyFitness(world, cupView.state?.fit ?? {}); startIntro(); });
}
function startIntro(text?: string) {
  intro = 0;
  const look = `${{ day: 'Afternoon', sunset: 'Sunset', night: 'Under the lights' }[scene.time]} · ${{ clear: 'Clear', rain: 'Rain', snow: 'Snow' }[scene.weather]} · ${world.halfLen * 2 / 60} minutes`;
  const line = text ?? (cupMatch && cupView.state ? `${ROUND_NAMES[cupView.state.round]} · ${look}` : look);
  hud.showIntro(true, line, world.oppShort);
  scene.shot = 'intro';
  // online: the other computer gets the new match now, and its intro with it
  if (mode === 'host' && hostNet?.ready) sendState(true, line);
}
function endIntro(fromNet = false) { if (intro >= 0 && !fromNet) tellSkip(); intro = -1; hud.showIntro(false); scene.shot = 'live'; acc = 0; }
function endReplay(fromNet = false) {
  if (!replay) return;
  if (!fromNet) tellSkip();
  // (online, the match carries on exactly where it was: both computers must agree to the last bit)
  if (replay.exact) loadState(replay.exact); else apply(replay.saved);
  replay = null; scene.shot = 'live'; hud.setReplay(false); acc = 0;
}
/** online: the intro or replay is over here, so it's over on the other computer too (neither waits for the other's) */
function tellSkip() {
  if (netRole === 'host' && hostNet?.connected) hostNet.sendCtl({ t: 'skip' });
  if (netRole === 'guest' && guestNet?.connected) guestNet.sendCtl({ t: 'skip' });
}
function skippedThere() { if (intro >= 0) endIntro(true); endReplay(true); }
/** Space / Escape / a tap: skip the intro or the replay */
function skipShow() { if (intro >= 0) endIntro(); if (replay) endReplay(); }
let showBtn = true;


/** the events of this frame's steps (for the pictures: smoke, flashes, the camera) */
const frameEvents: string[] = [];
/** goals already captioned this match */
let shownGoals: [number, number] = [0, 0];
/**
 * One step of the match, f its number. Online, a step can be played again (again: true) when
 * the other player's input turns out not to be what we guessed: the match is put right silently,
 * so the sounds, captions and team-sheet prompts only go with a step's first playing.
 */
function oneStep(moved: InputState, p2: InputState | null, again: boolean, f: number) {
  step(world, moved, p2);
  stepN = f;
  rec.dropFrom(f);
  rec.record(world, f);
  // a goal: the caption, and its replay once the celebration's been seen live
  if (world.goals < shownGoals[0] || world.against < shownGoals[1]) shownGoals = [world.goals, world.against];
  if (world.match && (world.goals > shownGoals[0] || world.against > shownGoals[1])) {
    const us = world.goals > shownGoals[0];
    shownGoals = [world.goals, world.against];
    pendingReplay = { goalN: f, startN: f + 150 };
    const sc = world.celebrate?.scorer;
    hud.lowerThird(`TFC <b>${world.goals}–${world.against}</b> ${world.oppShort}`, `${sc ? `#${sc.num} ${sc.profile.name}` : 'Own goal'} · ${clockLabel(world).min}`, us ? 'us' : 'them');
  }
  if (again) return;
  frameEvents.push(...world.events);
  audio.step(world);
  // your man's been helped off injured: the team sheet, to pick his replacement (unless the
  // computer's running your side; online, the other player's side is run by his own picks)
  if (world.match && world.events.includes('injuredOff') && !cpu && mode !== 'guest') {
    const n = injuryNews.get(world);
    if (n && n.side === 'us' && !hud.team.open) hud.team.toggle(world, true, undefined, `${n.p.profile.name} can't carry on: pick him, then his replacement from the bench`);
  }
  // a substitution: a caption along the bottom, like the TV
  if (world.match && world.events.includes('sub')) {
    for (const side of ['us', 'them'] as const) {
      const r = world.subs[side].log[world.subs[side].log.length - 1];
      if (r && !shownSubs.has(r)) {
        shownSubs.add(r);
        hud.lowerThird(`${side === 'us' ? 'TFC' : world.oppShort} · <b>CHANGE</b>`, `▲ ${r.keeper ? '' : `#${r.on.num} `}${r.on.name}   ▼ ${r.keeper ? 'keeper ' : `#${r.off.num} `}${r.off.name} · ${r.minute}`, side);
      }
    }
  }
}
/** the goal's replay, when it's due: true if it starts now */
function maybeReplay(): boolean {
  if (!pendingReplay || stepN < pendingReplay.startN) return false;
  const frames = rec.range(pendingReplay.goalN - 220, pendingReplay.goalN + 40);
  const goalIdx = frames.findIndex((fr) => fr.n === pendingReplay!.goalN);
  pendingReplay = null;
  if (frames.length <= 60 || goalIdx <= 0) return false;
  replay = { frames, pos: 0, goalIdx, saved: capture(world), exact: rb ? saveState(world) : undefined };
  scene.shot = 'replay'; hud.setReplay(true);
  return true;
}

// ---- online: both computers run the match (rollback) ----
/** the match as both computers play it; null when not online (or the other player's not in) */
let rb: Rollback | null = null;
let epoch = 0;
/** the host changed the match outside play (a menu, the team sheet, a key): send it over again */
let needSync = false;
function hostEdited() { if (netRole === 'host') needSync = true; }
/** when we started waiting for the other computer (0: we're not) */
let stalledSince = 0;
let driftN = 0;
/** what the host's game is waiting for (the guest sees it) */
let hostWait = '';
let sentWait = '\u0000';
let askedResync = false;
const rbHooks: RollbackHooks = {
  save: () => saveState(world),
  load: (s, f) => { loadState(s); rec.dropFrom(f); },
  step: (us, them, again, f) => oneStep(unpack(us), unpack(them), again, f),
};
function startRollback(ep: number) {
  epoch = ep;
  rb = new Rollback(mode === 'host' ? 'us' : 'them', rbHooks, ep);
  rec.clear(); pendingReplay = null; stepN = 0;
  shownGoals = [world.goals, world.against];
  stalledSince = 0; askedResync = false; acc = 0;
}
/** the host: the match as it stands goes to the other computer, and both start from it together */
function sendState(withIntro: boolean, text?: string) {
  if (!hostNet?.ready) return;
  needSync = false;
  endReplay(true);
  hostNet.sendCtl({ t: 'state', ep: epoch + 1, enc: encode(world), look: [scene.time, scene.weather], intro: withIntro, introText: text });
  startRollback(epoch + 1);
}
const netRtt = () => (mode === 'host' ? hostNet?.rtt : guestNet?.rtt) ?? 0;
/** once a frame, online: our inputs across, what we're waiting for, the copies still agreeing */
function netFrame() {
  if (mode === 'host' && hostNet) {
    // he's gone: the computer plays Rovers until he's back
    if (rb && !hostNet.ready) { rb = null; acc = 0; }
    if (!hostNet.connected) return;
    const wait = mainMenu.open ? 'Waiting for the host to start the match' : hud.team.open ? 'The host is picking his team' : cupView.open ? 'The host is looking at the cup' : hud.stats.manual && world.phase !== 'full' ? 'The host is looking at the stats' : world.match && world.phase === 'full' && !replay ? 'Full time: either of you presses the button for a rematch' : '';
    if (wait !== sentWait) { sentWait = wait; hostNet.sendCtl({ t: 'wait', text: wait }); }
    // (the two copies have drifted apart: start him again from ours)
    if (rb?.desync != null) needSync = true;
    if (rb) hostNet.sendInput(rb.outgoing());
  }
  if (mode === 'guest' && guestNet) {
    if (rb && !guestNet.connected) rb = null;
    if (rb) {
      guestNet.sendInput(rb.outgoing());
      if (rb.desync != null && !askedResync) { askedResync = true; guestNet.sendCtl({ t: 'resync' }); }
    }
  }
  // what we're waiting for: his menus, or a line that's gone quiet
  if (mode === 'host' || mode === 'guest') {
    const net = mode === 'host' ? hostNet : guestNet;
    const quiet = stalledSince && performance.now() - stalledSince > 600 ? (mode === 'host' ? "Waiting for player 2's game…" : "Waiting for the host's game…") : '';
    const text = net?.connected ? (mode === 'guest' ? hostWait : '') || quiet : '';
    if (net?.connected && text !== shownWait) { shownWait = text; showNet(text, '', 0); }
  }
}
let shownWait = '';

// ---- fixed-step loop ----
let last = performance.now();
let acc = 0;
/** CPU vs CPU: the computer plays your team too (C, or the CPU button) */
let cpu = false;
const pilot = newAutopilot();
function toggleCpu() {
  if (mode === 'guest') return;
  cpu = !cpu;
  hostEdited();
  world.autoSubsUs = cpu; // (the computer manages your team too)
  hud.setCpu(cpu);
  Object.assign(pilot, newAutopilot());
}
hud.onCpuToggle = toggleCpu;
const shownSubs = new WeakSet<object>();
/** when the final whistle went (so a held button doesn't skip straight past the stats) */
let fullAt = -1;
function frame(now: number) {
  frameInner(now);
  netFrame();
}
let awayShown = -1;
function frameInner(now: number) {
  // (the away colours follow whoever they're playing: on the other computer online too)
  if (world.oppKit.shirt !== awayShown) { awayShown = world.oppKit.shirt; awayColours(); }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  countFrame(dt);
  input.poll();
  // online, on the other computer, before the host has sent the match: just the picture
  if (mode === 'guest' && !rb) { scene.update(world, dt, []); hud.update(world); requestAnimationFrame(frame); return; }
  audio.frame(world, dt, intro >= 0 || !!replay || hud.team.open || mainMenu.open || (hud.stats.manual && world.phase !== 'full'));
  // the first match: the intro
  if (firstFrame) { firstFrame = false; if (world.match && mode !== 'guest') mainMenu.show(false); }
  // the button skips the intro or a replay (once it's been let go of since)
  const btn = intro >= 0 || replay ? input.peekAny() : true;
  if ((intro >= 0 || replay) && btn && !showBtn) { skipShow(); input.read(); }
  showBtn = btn;

  if (intro >= 0) {
    intro += dt; scene.introT = intro;
    if (intro > 5.2) endIntro();
    scene.update(world, dt);
    hud.update(world);
    requestAnimationFrame(frame);
    return;
  }
  if (replay) {
    // slow motion around the goal: half speed on the build-up, a third for the finish
    const near = replay.pos > replay.goalIdx - 70 && replay.pos < replay.goalIdx + 25;
    const speed = near ? 0.35 : 0.8;
    const from = Math.floor(replay.pos);
    replay.pos += dt * 60 * speed;
    const to = Math.min(replay.frames.length - 1, Math.floor(replay.pos));
    const events: string[] = [];
    for (let i = from + 1; i <= to; i++) events.push(...replay.frames[i].events);
    if (replay.pos >= replay.frames.length - 1) endReplay();
    else {
      apply(replay.frames[to]);
      scene.update(world, dt * speed, events);
      hud.update(world);
      requestAnimationFrame(frame);
      return;
    }
  }

  acc += dt;
  frameEvents.length = 0;
  while (acc >= DT) {
    const human = input.read();
    const inp = cpu ? cpuInput(world, pilot) : human;
    // the second player: on this computer, or online (his latest input, as far as we know)
    const p2raw = mode === 'local' ? input.readP2() : mode === 'host' && rb ? unpack(rb.theirsNow) : null;
    // full time: the kick button starts a rematch (works on touch too; online, the host's game decides)
    if (world.phase === 'full') { if (fullAt < 0) { fullAt = world.t; if (world.match && mode !== 'guest') { recordResult(world.goals, world.against); if (cupMatch) cupResult(); } } } else fullAt = -1;
    if (mode !== 'guest' && world.match && world.phase === 'full' && !cupView.open && !mainMenu.open && world.t - fullAt > 1.2 && ((human.button && !world.prevButton) || ((mode === 'local' || mode === 'host') && p2raw?.button && !world.p2Prev))) { afterFullTime(); hud.stats.manual = false; }
    // the game waits while you look at the stats mid-match
    // (online, the other player's game never waits for his menus: only the host's does)
    if (mode !== 'guest' && ((hud.stats.manual && world.phase !== 'full') || hud.team.open || mainMenu.open || cupView.open)) { hostEdited(); world.prevButton = inp.button; acc -= DT; continue; }
    // the TV camera looks at the pitch side-on: your stick turns with it
    const yaw = scene.photoMode === 0 && !cpu ? scene.stickYaw : 0;
    const moved = turnStick(inp, yaw);
    if (rb) {
      // online: the match after anything the host changed outside play goes over first
      if (mode === 'host' && needSync) sendState(false);
      // (a step ahead of the other computer: let him catch up a little)
      if (rb.ahead(netRtt()) > 3 && ++driftN % 6 === 0) { acc -= DT; continue; }
      const ok = rb!.advance(pack(moved));
      if (!ok) { acc = Math.min(acc, DT); if (!stalledSince) stalledSince = performance.now(); break; }
      stalledSince = 0;
      acc -= DT;
    } else {
      const p2 = p2raw && mode === 'local' ? turnStick(p2raw, scene.photoMode === 0 ? scene.stickYaw : 0) : null;
      oneStep(moved, p2, false, stepN + 1);
      acc -= DT;
    }
    if (maybeReplay()) { acc = 0; break; }
  }
  scene.update(world, dt, frameEvents);
  hud.update(world);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** a stick turned with the camera (the TV camera looks at the pitch side-on) */
function turnStick(i: InputState, yaw: number): InputState {
  return Math.abs(yaw) > 0.01 ? { ...i, x: i.x * Math.cos(yaw) - i.y * Math.sin(yaw), y: i.x * Math.sin(yaw) + i.y * Math.cos(yaw) } : i;
}

// ---- who's playing: 1 player, 2 on this computer, or online (host / join with a code) ----
let mode: Mode = 'solo';
let hostNet: OnlineHost | null = null;
let guestNet: OnlineGuest | null = null;
const menu = new PlayMenu(hudRoot);
hud.onPlayTap = () => menu.toggle();
hud.onMenuTap = () => { if (mode !== 'guest') openMainMenu(); };

// ---- the title screen: quick match and the match settings ----
const mainMenu = new MainMenu(hudRoot, loadSettings({ club: 'rovers', opp: 'own', halfLen: world.halfLen, time: scene.time, weather: scene.weather, level: 'normal' }));
world.difficulty = mainMenu.settings.level;
input.smoothKeys = mainMenu.settings.steer !== '8way';
mainMenu.onSteer = (st) => { input.smoothKeys = st !== '8way'; saveSettings(mainMenu.settings); };
mainMenu.playersText = () => (mode === 'local' ? '2 players · this computer' : mode === 'host' ? (hostNet?.connected ? 'Online · player 2 is in ✓' : `Online · waiting · code ${hostNet?.code ?? ''}`) : '1 player vs CPU');
mainMenu.onPlayers = () => menu.toggle(true);
mainMenu.onResume = () => mainMenu.hide();
mainMenu.onQuickMatch = (s: MatchSettings) => {
  saveSettings(s);
  // a friendly against the club you picked (out of the cup, if you were in it: nothing is recorded)
  cupMatch = false; unavailable.clear();
  const club = !s.club || s.club === 'rovers' ? ROVERS : s.club === 'random' ? CLUBS[Math.floor(Math.random() * CLUBS.length)] : clubById(s.club);
  applyOpponent(world, club); awayColours();
  world.difficulty = s.level;
  setLook(s.time, s.weather);
  setMatchLength(world, s.halfLen);
  try { localStorage.setItem('tfc.halfLen', String(s.halfLen)); } catch { /* private mode */ }
  // their own way of playing, or the one you picked
  const id = s.opp === 'own' ? club.system : s.opp === 'random' ? SYSTEM_ORDER[Math.floor(Math.random() * SYSTEM_ORDER.length)] : s.opp;
  for (let i = 0; i < SYSTEM_ORDER.length && world.oppSystem !== id; i++) cycleSystem(world);
  mainMenu.hide();
  if (cpu) toggleCpu();
  newMatch();
};
// ---- the cup ----
const cupView = new CupView(hudRoot);
/** this match is your cup tie (its result goes into the cup) */
let cupMatch = false;
mainMenu.cupText = () => {
  if (mode !== 'solo') return 'one player only';
  const s = loadCup();
  if (!s) return '8 teams · knockout';
  const o = ourOpponent(s);
  return s.done ? (s.won ? 'Winners! · new cup' : 'Knocked out · new cup') : `${ROUND_NAMES[s.round]} vs ${o?.name ?? ''}`;
};
mainMenu.onCup = () => { if (mode !== 'solo') return; mainMenu.hide(); cupView.show(loadCup()); };
cupView.onBack = () => { mainMenu.show(world.match && world.phase !== 'full' && !firstFrame); };
cupView.onPlay = () => {
  const st = cupView.state!;
  const opp = ourOpponent(st);
  if (!opp) return;
  const s = mainMenu.settings;
  saveSettings(s);
  world.difficulty = s.level;
  setLook(s.time, s.weather);
  setMatchLength(world, s.halfLen);
  unavailable.clear();
  for (const [n, why] of Object.entries(st.out)) unavailable.set(n, why);
  applyOpponent(world, opp); awayColours();
  cupMatch = true;
  cupView.hide(); mainMenu.hide();
  if (cpu) toggleCpu();
  newMatch();
};
/** the away colours in the scoreboard, captions and charts */
function awayColours() {
  const k = world.oppKit;
  document.documentElement.style.setProperty('--away', '#' + k.shirt.toString(16).padStart(6, '0'));
  document.documentElement.style.setProperty('--away-ink', k.ink);
}
/** your cup tie is over: penalties if it's level, then into the cup (bans, injuries, tired legs) */
function cupResult() {
  const st = cupView.state ?? loadCup();
  if (!st || !ourTie(st)) return;
  let pens: [number, number] | undefined;
  if (world.goals === world.against) {
    const takers = (list: typeof world.team) => [...list].sort((a, b) => b.profile.attrs.finishing - a.profile.attrs.finishing).slice(0, 5).map((p) => p.profile.attrs.finishing);
    const so = world.shootout;
    // the shootout you played (or, if there wasn't one, the old reckoning)
    pens = so?.winner ? [so.us.filter(Boolean).length, so.them.filter(Boolean).length]
      : shootout(takers(world.team), takers(world.opp), world.homeKeeper?.profile.gk?.reflexes ?? 12, world.keeper.profile.gk?.reflexes ?? 12);
    hud.lowerThird(`TFC <b>${world.goals}–${world.against}</b> ${world.oppShort}`, `${pens[0] > pens[1] ? 'TFC win' : `${world.oppName} win`} ${Math.max(...pens)}–${Math.min(...pens)} on penalties`, pens[0] > pens[1] ? 'us' : 'them');
  }
  const ours = new Set([...world.team, ...world.subs.us.off, ...world.subs.us.injured, ...world.sentOff.filter((p) => world.sentOffSide.get(p) !== 'them')]);
  const r: MatchReport = { gf: world.goals, ga: world.against, pens, played: {}, yellows: [], reds: [], injured: [] };
  for (const p of ours) {
    const n = p.profile.name;
    r.played[n] = p.fit;
    if (world.sentOff.includes(p)) r.reds.push(n);
    else if (p.yellow) r.yellows.push(n);
    if (p.downT !== undefined) r.injured.push(n);
  }
  recordOurs(st, r);
  saveCup(st);
  cupView.state = st;
}
/** after full time: a rematch, or (a cup tie) back to the cup */
function afterFullTime() {
  if (!cupMatch) { newMatch(); return; }
  cupMatch = false; unavailable.clear();
  cupView.show(cupView.state ?? loadCup());
}

function openMainMenu() {
  if (intro >= 0) endIntro();
  endReplay();
  if (hud.team.open) hud.team.toggle(world, false);
  hud.stats.manual = false;
  // the match carries on from where it was if you resume (not once it's over)
  mainMenu.show(world.match && world.phase !== 'full' && !firstFrame);
}
menu.onPick = (m, code) => { void setMode(m, code); };
async function setMode(m: Mode, code?: string) {
  // leaving a match you joined: your own game again, from scratch
  if (mode === 'guest') { guestNet?.stop(); location.reload(); return; }
  if (mode === 'host' && m !== 'host') { hostNet?.stop(); hostNet = null; }
  if (m === 'solo' || m === 'local') {
    mode = m; netRole = '';
    input.versus = m === 'local';
    hud.setPlayers(m === 'local' ? '👥 2P' : '👥 1P');
    menu.setStatus(m === 'local' ? 'Two players: player 2 (light blue ring) is Rovers' : '');
    menu.toggle(false);
    mainMenu.refresh();
    return;
  }
  input.versus = false;
  if (m === 'host') {
    if (hostNet) { menu.showHost(hostNet.code, hostNet.link); menu.setStatus(hostNet.connected ? 'Player 2 is in: he plays Rovers' : 'Waiting for player 2…'); return; }
    menu.setStatus('Setting up…');
    const h = new OnlineHost();
    h.onInput = (m) => rb?.receive(m);
    h.onCtl = (m) => { if (m.t === 'resync') needSync = true; if (m.t === 'skip') skippedThere(); };
    h.onJoin = () => {
      // he gets the match as it stands, and both computers play it from there
      sentWait = '\u0000';
      sendState(false);
      // he's in: if you're on the title screen, it says so; mid-match, it carries on and he joins it
      mainMenu.refresh();
      showNet(mainMenu.open ? '' : 'Player 2 is in', 'he plays Rovers (light blue ring)', 3);
    };
    h.onStatus = (t, on) => { menu.setStatus(t); mainMenu.refresh(); if (!on) showNet('Player 2 dropped out', 'the computer plays Rovers until he is back', 4); };
    try {
      await h.start();
      hostNet = h; mode = 'host'; netRole = 'host';
      menu.showHost(h.code, h.link);
      menu.setStatus('Waiting for player 2…');
      mainMenu.refresh();
    } catch (e) { menu.setStatus(`Couldn't start an online match: ${(e as Error).message ?? e}`); h.stop(); }
    return;
  }
  // join
  menu.setStatus('Looking for the match…');
  menu.showHost(null);
  const g = new OnlineGuest();
  g.onStatus = (t, on) => {
    menu.setStatus(t);
    if (mode === 'guest') { if (on) showNet('', '', 0); else showNet(t, g.reconnecting ? 'your game keeps trying for a minute and a half' : 'open the 👥 panel to join again', g.reconnecting ? 0 : 8); }
  };
  try {
    await g.join(code ?? '');
    guestNet = g; mode = 'guest'; netRole = 'guest';
    if (hud.team.open) hud.team.toggle(world, false);
    endReplay(); if (intro >= 0) endIntro();
    if (cpu) toggleCpu();
    hud.stats.manual = false;
    g.onInput = (m) => rb?.receive(m);
    g.onCtl = (m) => {
      if (m.t === 'wait') { hostWait = m.text; return; }
      if (m.t === 'skip') { skippedThere(); return; }
      if (m.t !== 'state') return;
      // the host's match: both computers play it from here
      endReplay(true);
      if (intro >= 0) endIntro(true);
      setLook(m.look[0] as (typeof TIMES)[number], m.look[1] as (typeof WEATHERS)[number], true);
      decode(world, m.enc as Encoded);
      startRollback(m.ep);
      if (m.intro) startIntro(m.introText);
    };
    // he plays Rovers: his cameras from Rovers' end, so he attacks up his screen too (B turns it back)
    flipCam(true);
    menu.toggle(false);
    mainMenu.hide();
    hud.setPlayers('👥 Rovers');
  } catch (e) { menu.setStatus(`${(e as Error).message ?? e}`); g.stop(); }
}

/** a message across the top of the screen for online play (secs 0: until replaced) */
const netNote = document.createElement('div');
netNote.className = 'netnote';
hudRoot.appendChild(netNote);
let netNoteT = 0;
function showNet(text: string, sub = '', secs = 0) {
  netNote.innerHTML = text ? `${text}${sub ? `<small>${sub}</small>` : ''}` : '';
  netNote.classList.toggle('on', !!text);
  netNoteT = secs > 0 ? performance.now() + secs * 1000 : 0;
}
// the 👥 chip: who's playing, and online how quick the line is
let lastStall = 0;
setInterval(() => {
  if (netNoteT && performance.now() > netNoteT) showNet('');
  const ms = (r: number) => (r ? ` · ${r} ms` : '');
  // (the line: round trip, direct or through a relay, and on the guest's side how much smoothing it needs)
  const via = (r: string) => (r ? ` · ${r}` : '');
  // (⚠: we've had to wait for his game in the last few seconds)
  const warn = stalledSince || performance.now() - lastStall < 3000 ? ' ⚠' : '';
  if (stalledSince) lastStall = performance.now();
  if (mode === 'host' && hostNet) hud.setPlayers(hostNet.connected ? `👥 Online${ms(Math.round(hostNet.rtt))}${via(hostNet.route)}${hostNet.shaky ? ' ⚠' : warn}` : `👥 ${hostNet.code}`);
  if (mode === 'guest' && guestNet) hud.setPlayers(guestNet.connected ? `👥 Rovers${ms(Math.round(guestNet.rtt))}${via(guestNet.route)}${warn}` : '👥 Reconnecting');
}, 500);

// a join link (…?join=CODE): straight into that match
{
  const code = new URLSearchParams(location.search).get('join');
  if (code && /^[A-Za-z0-9]{4}$/.test(code)) {
    menu.setCode(code.toUpperCase());
    menu.toggle(true);
    void setMode('guest', code).then(() => {
      // (out of the address bar, so a reload doesn't try again)
      try { const q = new URLSearchParams(location.search); q.delete('join'); history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`); } catch { /* fine */ }
    });
  }
}

// handy for debugging in the browser console
Object.assign(window as unknown as Record<string, unknown>, { world, tuning, scene, step, audio, net: { get host() { return hostNet; }, get guest() { return guestNet; }, get mode() { return mode; }, get rb() { return rb; } }  });

// ---- sound chip ----
hud.onSoundTap = () => audio.toggle();
audio.onChange = (on) => hud.setSound(on);
hud.setSound(audio.enabled);

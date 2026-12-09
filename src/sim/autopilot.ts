// The CPU playing your team: it drives the same stick and button you do, so it plays by exactly the
// same rules (set pieces, throw-ins, aftertouch-free passes, the keeper on his own timer).
// Turn on CPU vs CPU with C to watch the two AIs play each other.
import { HALF_L, HALF_W } from './constants';
import type { InputState, Player, World } from './world';
import { throughSpot, breaksLines, canTurn, lineBreakValue, offsideNow, oppLines, pastZone, playerRole } from './world';

/** what it's in the middle of: a held button, and when it last decided */
export interface Autopilot {
  holdLeft: number;
  /** a penalty: the spot in the goal it's moving the target to */
  penAt?: { x: number; z: number } | null;
  aim: { x: number; y: number };
  release: boolean;
  frame: number;
  lastPass: number;
  /** who made the last pass (for the one-two: give it and go, then get it back) */
  lastPasser: Player | null;
  /** when the last one-two was played (not one after another: that's just ping-pong) */
  oneTwoAt: number;
  /** what it chose, for tests (one-twos, through balls, cut-backs...) */
  log?: Record<string, number>;
  /** a winger's plan while he has it: cut inside, or down the line (chosen once, when he gets it) */
  wing?: { p: Player; plan: 'in' | 'line'; go: boolean; at: number };
}

export const newAutopilot = (): Autopilot => ({ holdLeft: 0, aim: { x: 0, y: 1 }, release: false, frame: 0, lastPass: -999, lastPasser: null, oneTwoAt: -999 });

const len = (x: number, y: number) => Math.hypot(x, y);
const unit = (x: number, y: number) => { const l = len(x, y) || 1; return { x: x / l, y: y / l }; };
const idle: InputState = { x: 0, y: 0, button: false };
const note = (m: Autopilot, k: string) => { if (m.log) m.log[k] = (m.log[k] ?? 0) + 1; };

/** a repeatable wobble (no Math.random, so a CPU match replays the same way) */
const wob = (m: Autopilot, k: number) => { const x = Math.sin(m.frame * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

/** how free a teammate is: the nearest Rovers player to him */
function freeOf(w: World, t: Player) {
  let f = Infinity;
  for (const o of w.opp) f = Math.min(f, len(o.x - t.x, o.y - t.y));
  return f;
}

/** is anyone of theirs standing in the line from a to b? */
function laneBlocked(w: World, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, d = len(dx, dy) || 1;
  for (const o of w.opp) {
    const along = ((o.x - ax) * dx + (o.y - ay) * dy) / d;
    if (along < 1 || along > d - 1) continue;
    const off = Math.abs((o.x - ax) * dy - (o.y - ay) * dx) / d;
    // a defender can lunge a metre and step across the further the ball has to travel to him
    if (off < 2.1 + along * 0.08) return true;
  }
  return false;
}

/** the best teammate to pass to: free, in a clear lane, further forward is better */
function bestPass(w: World, p: Player, minGain = -6, onlyBreaks = false): Player | null {
  let best: Player | null = null, bs = -Infinity;
  const L = oppLines(w, 'us');
  for (const t of w.team) {
    if (t === p) continue;
    const d = len(t.x - p.x, t.y - p.y);
    if (d < 5 || d > 26) continue;
    const gain = t.y - p.y;
    if (gain < minGain) continue;
    const f = Math.min(freeOf(w, t), 8);
    if (f < 2.5 || laneBlocked(w, p.x, p.y, t.x, t.y)) continue;
    // (not to a man standing offside: he looks before he plays it)
    if (offsideNow(w, 'us', t)) continue;
    if (onlyBreaks && (!breaksLines(p.y, t.y, L) || f < 3.5)) continue;
    // the striker in or near their box, free: the pass that leads to goals
    const st = playerRole(w, 'us', t) === 'ST' && t.y > HALF_L - 25 ? 2.5 : 0;
    // through their midfield (or their back line) to a free man: what the build-up is for
    const lb = lineBreakValue(p.y, t.y, L, f, canTurn(w, 'us', t), 0.3);
    const sc = f + gain * 0.18 - d * 0.04 + st + lb;
    if (sc > bs) { bs = sc; best = t; }
  }
  return best;
}

/** start a button press: tap (1 frame) or hold (n frames) with the stick at `aim` */
function press(m: Autopilot, aim: { x: number; y: number }, frames: number): InputState {
  m.aim = aim; m.holdLeft = frames; m.release = false;
  return { x: aim.x, y: aim.y, button: true };
}

export function cpuInput(w: World, m: Autopilot): InputState {
  m.frame++;
  // finishing a press: hold for as long as planned, then let go for a frame
  if (m.holdLeft > 0) {
    m.holdLeft--;
    if (m.holdLeft > 0) return { x: m.aim.x, y: m.aim.y, button: true };
    m.release = true;
    return { x: m.aim.x, y: m.aim.y, button: false };
  }
  if (m.release) { m.release = false; return { x: m.aim.x, y: m.aim.y, button: false }; }
  if (w.phase !== 'play' || w.resetT > 0) return idle;
  const p = w.player, b = w.ball;

  // ---- dead balls ----
  if (w.throwIn) {
    const tw = w.throwIn;
    if (tw.team !== 'us' || tw.t < 1.5) return idle;
    const t = bestPass(w, tw.taker, -10);
    const aim = t ? unit(t.x - tw.taker.x, t.y - tw.taker.y) : { x: -Math.sign(tw.x) * 0.4, y: 0.9 };
    return press(m, aim, 1);
  }
  if (w.setPiece) {
    const sp = w.setPiece;
    if (sp.team !== 'us' || sp.t < 1.5) return idle;
    const gd = len(b.x, HALF_L - b.y);
    if (sp.kind === 'penalty') {
      // move the target to a corner (low, or now and then high), then 55–80% power
      if (!m.penAt) m.penAt = { x: (wob(m, 3) > 0.5 ? 1 : -1) * (2.4 + wob(m, 6) * 0.7), z: wob(m, 7) < 0.7 ? 0.4 : 1.7 };
      const dx = m.penAt.x - w.penAim.x, dz = m.penAt.z - w.penAim.z;
      if (Math.abs(dx) > 0.1 || Math.abs(dz) > 0.1) return { x: Math.max(-1, Math.min(1, dx * 4)), y: Math.max(-1, Math.min(1, dz * 4)), button: false };
      m.penAt = null;
      return press(m, { x: 0, y: 0 }, Math.round((0.55 + wob(m, 4) * 0.25) * 60));
    }
    if (sp.kind === 'free' && gd < 26 && Math.abs(b.x) < 14) {
      // curled: aimed just outside the far post, it bends back in over the wall (about half power)
      return press(m, unit((b.x > 0 ? -5.2 : 5.2) - b.x, HALF_L - b.y), 30);
    }
    if (sp.kind === 'corner' || (sp.kind === 'free' && gd < 40)) {
      // the best header in the box
      const box = w.team.filter((t) => t.y > HALF_L - 17 && Math.abs(t.x) < 16 && t !== p);
      const t = box.sort((a, c) => c.profile.attrs.heading - a.profile.attrs.heading)[0];
      if (t) return press(m, unit(t.x - b.x, t.y - b.y), 1);
    }
    if (sp.kind === 'kickoff') {
      const back = w.team.filter((t) => t !== p && t.y < -3).sort((a, c) => len(a.x, a.y) - len(c.x, c.y))[0];
      return press(m, back ? unit(back.x, back.y) : { x: 0.5, y: -1 }, 1);
    }
    const t = bestPass(w, p, -15);
    return press(m, t ? unit(t.x - b.x, t.y - b.y) : { x: 0, y: 1 }, 1);
  }
  if (w.gkActive) return idle; // the keeper plays it out on his own timer
  // a Volley Specialist meets a dropping or bouncing ball near goal first time
  {
    const db = len(b.x - p.x, b.y - p.y);
    if (p.profile.traits.some((t) => t.name === 'Volley Specialist') && !w.oppCarrier && b.z >= p.ph.volleyMin && b.z < 1.4 &&
        db < p.ph.volleyReach && HALF_L - p.y < p.ph.volleyRange && Math.abs(p.x) < 22) {
      return press(m, unit((p.x > 0 ? -1 : 1) * (1.5 + wob(m, 5) * 1.8) - p.x, HALF_L - p.y), 1);
    }
  }
  // your pass on its way: leave the stick, he meets it
  if (w.passTarget === p && b.struck) {
    // a ball in the air to him near goal: attack it, a header or a volley at the far post
    const gd = len(p.x, HALF_L - p.y);
    const db = len(b.x - p.x, b.y - p.y);
    if (w.loftedToYou && gd < 15 && b.z > 0.9 && db < 1.6 && Math.abs(p.x) < 12) {
      return press(m, unit((p.x > 0 ? -1 : 1) * (1.5 + wob(m, 5) * 1.8) - p.x, HALF_L - p.y), 1);
    }
    return idle;
  }

  const toBall = len(b.x - p.x, b.y - p.y);
  const ours = !b.struck && !w.oppCarrier && toBall < 1.3 && b.z < 0.5;
  if (ours) {
    const gx = -p.x, gy = HALF_L - p.y, gd = len(gx, gy);
    // the nearest of theirs in front of him
    let press1 = Infinity;
    for (const o of w.opp) { if (o.y > p.y - 1) press1 = Math.min(press1, len(o.x - p.x, o.y - p.y)); }
    // in range and in front of goal: shoot for the far corner
    // (a defender standing off him at the edge of the box doesn't stop a shot: he'll bend it round him;
    //  inside the box he just hits it, through bodies if he has to)
    // (a winger who has cut inside onto his stronger foot doesn't wait for a clear lane: from the edge of
    //  the box he bends it round the defender towards the far post, the shot he cut in for)
    const curler = m.wing?.p === p && m.wing.plan === 'in' && gd < 25 && Math.abs(p.x) < 19 && gy > 10 && press1 > 0.9;
    if (curler || (gd < 22 && Math.abs(p.x) < 15 && gy > 6 && (!laneBlocked(w, p.x, p.y, 0, HALF_L) || gd < 16 || (gd < 19 && press1 > 1.6 && wob(m, 8) < 0.6)))) {
      if (curler) note(m, 'cut inside and shoot');
      // not always the perfect corner, not always the right power, sometimes wide
      const tx = (p.x > 0 ? -1 : 1) * (0.3 + wob(m, 1) * 4.6);
      return press(m, unit(tx - p.x, gy), 10 + Math.floor(wob(m, 2) * 22));
    }
    const since0 = m.frame - m.lastPass;
    // a winger: room ahead of him, or just his full-back to beat (one man within 8 m, nobody else within 12)
    const isW = playerRole(w, 'us', p) === 'W';
    const near8 = w.opp.filter((o) => len(o.x - p.x, o.y - p.y) < 8).length;
    const near12 = w.opp.filter((o) => len(o.x - p.x, o.y - p.y) < 12).length;
    const roomAhead = near8 <= 1 && near12 <= 2;
    // (and then he mostly takes his man on himself rather than slipping the runner in every time)
    // (his plan is made once, when he gets it: cut inside or down the line, and whether he goes himself)
    // (a new plan each time he gets it: a pass by anyone since the last one means a new possession)
    if (isW && (m.wing?.p !== p || m.lastPass > m.wing.at)) {
      const inverted = (p.ph.foot === 'R') === (p.x < 0);
      m.wing = { p, plan: wob(m, 15) < (inverted ? 0.7 : 0.4) ? 'in' : 'line', go: wob(m, 17) < 0.7, at: m.frame };
    }
    const ownGo = isW && ((!!m.wing?.go && Math.abs(p.x) > 11 && p.y > -15 && roomAhead) || (m.wing?.plan === 'in' && p.y > HALF_L - 40));
    // the one-two: he gave it and went; if he's now free ahead of you, give it straight back
    const g = m.lastPasser;
    // (only to get past someone: he's run beyond a defender who was between them, he's still
    //  going, it's in their half or near it, and not straight after another one)
    const wentPast = !!g && w.opp.some((o) => o.y > p.y + 0.5 && o.y < g.y - 0.5 && Math.abs(o.x - (p.x + g.x) / 2) < 8);
    if (g && g !== p && since0 > 6 && since0 < 75 && m.frame - m.oneTwoAt > 240 && p.y > -12 && g.vy > 2.5 && wentPast &&
        g.y > p.y + 3 && len(g.x - p.x, g.y - p.y) < 22 && freeOf(w, g) > 3 &&
        !laneBlocked(w, p.x, p.y, g.x + g.vx * 0.5, g.y + g.vy * 0.5)) {
      m.lastPass = m.frame; m.lastPasser = p; m.oneTwoAt = m.frame; note(m, 'one-two');
      return press(m, unit(g.x + g.vx * 0.5 - p.x, g.y + g.vy * 0.5 - p.y), 1);
    }
    // a run in behind: slide it into his path before he's past their line
    // (played the moment he goes, while he's still onside: into the space beyond their line, so the
    //  lane that matters is the one to that space, past the midfield, not to the runner among them)
    const rb = w.runBehind;
    if (rb && rb.p !== p && !ownGo && since0 > 10 && w.t - rb.t > 0.12 && rb.p.y > p.y + 4 && !offsideNow(w, 'us', rb.p) && press1 > 1.8) {
      if (throughSpot(w, p, rb.p, rb.x).margin > 0) {
        m.lastPass = m.frame; m.lastPasser = p; note(m, 'through ball');
        return press(m, unit(rb.p.x - p.x, rb.p.y - p.y), 1);
      }
    }
    // a winger with it, wide in their half: an early cross if a man is attacking the box; otherwise
    // the inverted winger (his stronger foot on the inside: a right-footer on the left) cuts inside onto
    // it for a shot from the edge of the box (Salah, Saka, Robben); the others go down the line for the
    // cut-back or the cross at the byline. (The plan is made once, when he gets the ball.)
    let cutIn = false;
    if (playerRole(w, 'us', p) === 'W' && Math.abs(p.x) > 9 && p.y > HALF_L - 40) {
      cutIn = m.wing?.p === p && m.wing.plan === 'in';
      // the early cross: from wide, level with the box or a little short of it, to a man in it who's free
      if (Math.abs(p.x) > 13 && p.y > HALF_L - 30 && p.y < HALF_L - 6) {
        const pref = (t: Player) => freeOf(w, t) + (playerRole(w, 'us', t) === 'ST' ? 1.5 : 0);
        const box = w.team.filter((t) => t !== p && t.y > HALF_L - 17 && t.y < HALF_L - 2 && Math.abs(t.x) < 11 && freeOf(w, t) > 2.2 && !offsideNow(w, 'us', t))
          .sort((a, c) => pref(c) - pref(a));
        // (more likely the further on he is and the more men he has in there; less for the one cutting in)
        const chance = 0.1 * box.length * (p.y > HALF_L - 20 ? 1.6 : 1);
        if (!cutIn && box[0] && since0 > 10 && wob(m, 16) < chance) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'early cross'); return press(m, unit(box[0].x - p.x, box[0].y - p.y), 1); }
      }
    }
    // through their lines: the moment a man is free between their midfield and their back line (or
    // beyond it), with the lane open, that's the pass (after a look up). Everything before it was
    // patience: keep the ball moving until this is on.
    // (a winger cutting inside keeps it: he's going for the shot. And a winger who gets it wide with
    //  grass in front of him runs with it, down the line at their full-back: that's his job, rather
    //  than giving it straight back inside)
    const goingIn = (cutIn && p.y > HALF_L - 36) || (isW && Math.abs(p.x) > 11 && p.y > -15 && p.y < HALF_L - 12 && roomAhead);
    if (since0 > 18 && !goingIn) {
      const t = bestPass(w, p, 2, true);
      if (t) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'line break'); return press(m, unit(t.x - p.x, t.y - p.y), 1); }
    }
    // the ball out to the winger: from midfield, a winger high and wide on their full-back's shoulder
    // and free, with the lane open, that's the pass (often a diagonal, switching the play): he gets it
    // facing their goal with his man to beat, rather than with everyone in front of him
    if (since0 > 12 && !goingIn && p.y > -25 && p.y < HALF_L - 30) {
      const wg = w.team.filter((t) => t !== p && playerRole(w, 'us', t) === 'W' && t.y > p.y + 10 && Math.abs(t.x) > 12
        && len(t.x - p.x, t.y - p.y) < 42 && freeOf(w, t) > 3 && !offsideNow(w, 'us', t) && !laneBlocked(w, p.x, p.y, t.x, t.y))
        .sort((a, c) => freeOf(w, c) - freeOf(w, a))[0];
      if (wg && wob(m, 11) < 0.6) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'to the winger'); return press(m, unit(wg.x - p.x, wg.y - p.y), 1); }
    }
    // at the byline: pull it back (the cut-back) to someone arriving around the penalty spot
    if (p.y > HALF_L - 9 && Math.abs(p.x) > 5 && Math.abs(p.x) < HALF_W - 1) {
      // (the striker first if he's free: a real No. 9 lives on cut-backs and crosses)
      const pref = (t: Player) => freeOf(w, t) + (playerRole(w, 'us', t) === 'ST' ? 2 : 0);
      const back = w.team.filter((t) => t !== p && t.y > HALF_L - 17 && t.y < HALF_L - 3 && Math.abs(t.x) < 10 && freeOf(w, t) > 1.4)
        .sort((a, c) => pref(c) - pref(a))[0];
      if (back && !laneBlocked(w, p.x, p.y, back.x, back.y)) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'cut-back'); return press(m, unit(back.x - p.x, back.y - p.y), 1); }
    }
    // wide in the final third: cross it to someone in the box
    // (a cross is a low-percentage ball, the last resort: at the byline with no cut-back on, a man
    //  clearly free in the box; further out he'd rather come inside, or wait for the cut-back)
    if (Math.abs(p.x) > 15 && p.y > HALF_L - 3 && wob(m, 9) < 0.5) {
      const box = w.team.filter((t) => t !== p && t.y > HALF_L - 16 && Math.abs(t.x) < 12);
      const t = box.sort((a, c) => freeOf(w, c) + (playerRole(w, 'us', c) === 'ST' ? 1.5 : 0) - freeOf(w, a) - (playerRole(w, 'us', a) === 'ST' ? 1.5 : 0))[0];
      if (t && freeOf(w, t) > 2.8 && wob(m, 6) < 0.35) { note(m, 'cross'); return press(m, unit(t.x - p.x, t.y - p.y), 1); }
    }
    // the striker outside the final third: hold it up, lay it off, and go again (he doesn't dribble
    // through midfield; his touches belong in and around the box)
    if (playerRole(w, 'us', p) === 'ST' && p.y < HALF_L - 35 && m.frame - m.lastPass > 12) {
      const t = bestPass(w, p, -14);
      if (t) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'lay-off'); return press(m, unit(t.x - p.x, t.y - p.y), 1); }
    }
    // at the far end of his zone (a centre-back past halfway, a full-back nearing the box): move it on
    if (pastZone(w, 'us', p) && m.frame - m.lastPass > 20 && !goingIn) {
      const t = bestPass(w, p, -12);
      if (t) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'end of his zone'); return press(m, unit(t.x - p.x, t.y - p.y), 1); }
    }
    // closed down (a man facing him up, even at a jockeying distance), or a runner's free ahead: pass
    const since = m.frame - m.lastPass;
    // a centre-back with open grass in front of him in his own half steps into midfield with it
    // (the way Van Dijk carries it to halfway): no man within 9 m ahead, so he keeps going
    // (in his own third he doesn't dribble: he moves it on to a midfielder or full-back)
    const cb = playerRole(w, 'us', p) === 'CB';
    if (cb && p.y < -HALF_L / 3 && since > 12) {
      const t = bestPass(w, p, 0);
      if (t) { m.lastPass = m.frame; m.lastPasser = p; return press(m, unit(t.x - p.x, t.y - p.y), 1); }
    }
    const stepIn = cb && p.y >= -HALF_L / 3 && p.y < -2 && !w.opp.some((o) => o.y > p.y - 1 && len(o.x - p.x, o.y - p.y) < 9);
    if (stepIn && press1 > 4) return { x: -p.x * 0.02, y: 1, button: false };
    // (cutting in, he takes his man on: he only gives it up when he's right on him)
    if ((goingIn ? press1 < 1.6 : press1 < 3.2) || since > 90) {
      const t = bestPass(w, p, press1 < 3.2 ? -12 : 4);
      if (t && since > 20) { m.lastPass = m.frame; m.lastPasser = p; note(m, press1 < 3.2 ? 'closed down' : 'waited'); return press(m, unit(t.x - p.x, t.y - p.y), 1); }
      // nothing on and he's being closed down: back to a free centre-back stepping up in midfield,
      // who starts it again (how real sides recycle it rather than force it)
      if (press1 < 3.2 && since > 20 && p.y > -HALF_L / 3) {
        const cb = w.team.filter((c) => c !== p && playerRole(w, 'us', c) === 'CB' && c.y > -HALF_L / 3 && len(c.x - p.x, c.y - p.y) < 30 && freeOf(w, c) > 5 && !laneBlocked(w, p.x, p.y, c.x, c.y))
          .sort((a, c) => freeOf(w, c) - freeOf(w, a))[0];
        if (cb) { m.lastPass = m.frame; m.lastPasser = p; note(m, 'recycle'); return press(m, unit(cb.x - p.x, cb.y - p.y), 1); }
      }
    }
    // otherwise carry it at goal, round whoever's in the way
    // a wide man short of the final third goes down the line; otherwise towards goal
    // (and in the final third he keeps going down the line to the byline, for the pull-back)
    let ax = Math.abs(p.x) > 14 && p.y < HALF_L - 25 ? 0 : Math.abs(p.x) > 12 && p.y < HALF_L - 7 ? 0 : gx * 0.4, ay = gy;
    // cutting inside: across the front of the box, diagonally, towards the edge of the D on his side
    // (the shot comes from the "in range and in front of goal" check above, once he's there)
    if (cutIn && p.y > HALF_L - 36) {
      const tx = Math.sign(p.x) * 11, ty = Math.max(p.y + 3, HALF_L - 19);
      ax = (tx - p.x) * 1.2; ay = ty - p.y;
    }
    for (const o of w.opp) {
      const dx = p.x - o.x, dy = p.y - o.y, d = len(dx, dy);
      if (d < 6 && o.y > p.y) ax += (dx / d) * 10;
      // a man facing him up at jockey distance: take him on, a sharp cut to the side he's left open
      if (d < 3.6 && d > 1.2 && o.y > p.y) {
        const open = Math.abs(dx) > 0.3 ? Math.sign(dx) : wob(m, 7) < 0.5 ? -1 : 1;
        ax += open * 22 * (Math.floor(m.frame / 25) % 3 === 0 ? -1 : 1); // (a feint the other way first, now and then)
      }
    }
    if (Math.abs(p.x) > HALF_W - 4) ax -= Math.sign(p.x) * 6;
    const a = unit(ax, ay);
    return { x: a.x, y: a.y, button: false };
  }
  // their ball or a loose one: get to it (a step ahead of where it's going), and tackle when close
  const lead = Math.min(0.3, toBall / 20);
  const a = unit(b.x + b.vx * lead - p.x, b.y + b.vy * lead - p.y);
  const tackle = !!w.oppCarrier && toBall < 1.6 && m.frame % 75 === 0;
  return { x: a.x, y: a.y, button: tackle };
}

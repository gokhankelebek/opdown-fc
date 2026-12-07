// Goalkeepers in a match: they leave their own team's ball alone, never take back a ball they've
// just released, stay in their area unless they have to come out to beat an attacker (and then
// clear it with their feet), and only use their hands where the Laws allow (Law 12).
import { HALF_L } from '../src/sim/constants';
import { createWorld, step, SYSTEM_ORDER, type InputState, type SystemId, type World } from '../src/sim/world';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) failures++; };
const idle: InputState = { x: 0, y: 0, button: false };
const inYourArea = (x: number, y: number) => y < -HALF_L + 16.5 + 0.3 && Math.abs(x) < 20.16 + 0.3;
const inTheirArea = (x: number, y: number) => y > HALF_L - 16.5 - 0.3 && Math.abs(x) < 20.16 + 0.3;

function fresh() {
  const w = createWorld({ match: true });
  w.setPiece = null; // scenario tests start from open play, not the kick-off
  for (let i = 0; i < 30; i++) step(w, idle);
  return w;
}
/** everybody of one side far away from a point */
const clearOut = (list: { x: number; y: number }[], y: number) => { for (const p of list) { p.y = y; } };

// ---- 1. your keeper releases it: he never takes it back, and doesn't follow it out ----
{
  let regrab = 0, far = 0;
  for (let k = 0; k < 6; k++) {
    const w = fresh();
    w.rng = 300 + k;
    const hk = w.homeKeeper!;
    clearOut(w.opp, 20); // Rovers back in their half: nobody pressing
    hk.x = (k - 3) * 2; hk.y = -HALF_L + 3; hk.holding = true; hk.holdT = 1;
    w.ball.x = hk.x; w.ball.y = hk.y;
    let released = false, rel = 0;
    for (let i = 0; i < 60 * 8; i++) {
      step(w, idle);
      if (!hk.holding && !released) { released = true; rel = i; }
      if (released && hk.holding && i - rel < 60 * 6) { regrab++; break; }
      if (released) far = Math.max(far, hk.y + HALF_L);
    }
  }
  check(regrab === 0, `after rolling it out he never picks it up again (${regrab} of 6)`);
  check(far < 17, `and stays in his area (furthest ${far.toFixed(1)} m from his line)`);
}

// ---- 2. one of yours dribbling near your box, no Rovers around: the keeper stays put ----
{
  const w = fresh();
  const hk = w.homeKeeper!;
  clearOut(w.opp, 25);
  const p = w.player;
  p.x = 6; p.y = -HALF_L + 20; w.ball.x = 6.5; w.ball.y = -HALF_L + 20; w.ball.vx = 0; w.ball.vy = 0; w.ball.struck = false;
  w.lastTouch = 'us';
  let maxOut = 0;
  for (let i = 0; i < 60 * 4; i++) { step(w, { x: 0.3, y: -0.2, button: false }); maxOut = Math.max(maxOut, hk.y + HALF_L); }
  check(maxOut < 4 && !hk.holding, `your keeper leaves your own dribbler alone (came ${maxOut.toFixed(1)} m out)`);
}

// ---- 3. back pass: a teammate's pass to him can't be picked up ----
{
  let handled = 0, cleared = 0, tries = 0;
  for (const near of [false, true]) {
    for (let k = 0; k < 3; k++) {
      const w = fresh();
      const hk = w.homeKeeper!;
      clearOut(w.opp, 25);
      hk.x = 0; hk.y = -HALF_L + 4;
      // one of yours passes it back towards him from 18 m
      const b = w.ball;
      b.x = (k - 1) * 4; b.y = -HALF_L + 22; b.z = 0; b.vx = -b.x * 0.4; b.vy = -12; b.vz = 0; b.struck = true;
      w.lastTouch = 'us'; w.lastKick = 'pass'; w.passTarget = null;
      for (const t of w.team) if (Math.hypot(t.x - b.x, t.y - b.y) < 10) t.x += 15;
      if (near) { const o = w.opp[0]; o.x = b.x + 2; o.y = -HALF_L + 14; } // a Rovers striker chasing it
      tries++;
      let did = false;
      for (let i = 0; i < 60 * 4; i++) {
        step(w, idle);
        if (hk.holding) { handled++; break; }
        if (w.events.includes('hclear')) { cleared++; did = true; break; }
      }
      void did;
    }
  }
  check(handled === 0, `a back pass is never picked up (${handled} of ${tries})`);
  check(cleared >= 2, `with a striker chasing it he comes and kicks it clear (${cleared} clearances)`);
}

// ---- 4. their through ball into your box: he still comes and gathers it ----
{
  let held = 0;
  for (let k = 0; k < 4; k++) {
    const w = fresh();
    const hk = w.homeKeeper!;
    hk.x = 0; hk.y = -HALF_L + 1;
    const b = w.ball;
    b.x = (k - 1.5) * 3; b.y = -HALF_L + 24; b.vx = 0; b.vy = -13; b.z = 0; b.vz = 0; b.struck = true;
    w.lastTouch = 'them'; w.lastKick = 'pass'; w.oppCarrier = null;
    const o = w.opp[0]; o.x = b.x + 1; o.y = -HALF_L + 30; // striker chasing from behind
    for (const t of w.team) if (Math.hypot(t.x - b.x, t.y - b.y) < 14) t.x += 20;
    for (let i = 0; i < 60 * 3 && !hk.holding; i++) step(w, idle);
    if (hk.holding && inYourArea(hk.x, hk.y)) held++;
  }
  check(held >= 3, `a through ball from Rovers into your box: he comes and gathers it (${held}/4)`);
}

// ---- 5. full matches: hands only in the area, no re-grabs, no wandering ----
{
  let outsideHands = 0, regrabs = 0, holds = 0, maxOutUs = 0, maxOutThem = 0, wandering = 0, clears = 0;
  for (let m = 0; m < 4; m++) {
    const w = createWorld({ match: true });
    w.oppSystem = SYSTEM_ORDER[m] as SystemId;
    w.rng = 900 + m;
    let s = 0;
    let hkWas = false, kWas = false;
    let lastRelease: Record<string, number> = { us: -1e9, them: -1e9 };
    while (w.phase !== 'full' && s < 60 * 60 * 10) {
      const p = w.player, b = w.ball;
      let inp: InputState;
      if (w.throwIn) inp = w.throwIn.team === 'us' && w.throwIn.t > 1.2 ? { x: 0, y: 1, button: (s % 20) < 3 } : idle;
      else if (w.setPiece) inp = w.setPiece.team === 'us' && w.setPiece.t > 1.2 ? { x: 0.1, y: 1, button: (s % 20) < 3 } : idle;
      else if (w.passTarget === p && b.struck) inp = idle;
      else { const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1; inp = { x: dx / l, y: dy / l, button: !b.struck && l < 1.3 && s % 50 < 3 }; }
      const hk = w.homeKeeper!, k = w.keeper;
      step(w, inp); s++;
      if (hk.holding && !hkWas) { holds++; if (!inYourArea(hk.x, hk.y) && w.resetT <= 0) outsideHands++; if (s - lastRelease.us < 60 * 1.5) regrabs++; }
      if (k.holding && !kWas) { holds++; if (!inTheirArea(k.x, k.y) && w.resetT <= 0) outsideHands++; if (s - lastRelease.them < 60 * 1.5) regrabs++; }
      if (!hk.holding && hkWas) lastRelease.us = s;
      if (!k.holding && kWas) lastRelease.them = s;
      hkWas = hk.holding; kWas = k.holding;
      maxOutUs = Math.max(maxOutUs, hk.y + HALF_L);
      maxOutThem = Math.max(maxOutThem, HALF_L - k.y);
      if (hk.y + HALF_L > 17 && !hk.rushing) wandering++;
      if (w.events.includes('hclear')) clears++;
    }
  }
  console.log(`4 matches: ${holds} catches/claims, ${clears} clearances by your keeper; furthest out: yours ${maxOutUs.toFixed(1)} m, theirs ${maxOutThem.toFixed(1)} m`);
  check(outsideHands === 0, `no keeper ever handles it outside his area (${outsideHands})`);
  check(regrabs === 0, `no keeper grabs it straight back after releasing it (${regrabs})`);
  check(wandering === 0, 'your keeper never hangs around outside his area');
}

console.log(failures ? `\n${failures} problems` : '\nall keeper checks passed');
process.exit(failures ? 1 : 0);

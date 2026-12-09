// Every animation runs out: no player is left frozen in a volley, a header, a touch or a
// throw-in's follow-through (Rovers men used to run about with a leg and both arms in the air,
// and a thrower kept his arms up after the throw). Two CPU matches, every player every step.
//   npm run anims
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { createWorld, step, type World } from '../src/sim/world';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
const KEYS = ['kickAnim', 'touchAnim', 'volleyAnim', 'headerAnim', 'slideAnim', 'throwAnim'] as const;
const longest: Record<string, number> = {};
const seen: Record<string, number> = {};
for (let m = 0; m < 2; m++) {
  const w = createWorld({ match: true }) as World; w.rng = 77 + m * 31; w.halfLen = 150;
  const pilot = newAutopilot();
  const held = new Map<string, number>();
  const prev = new Map<string, number>();
  while (w.phase !== 'full') {
    step(w, cpuInput(w, pilot));
    for (const p of [...w.team, ...w.opp]) for (const k of KEYS) {
      const id = `${w.team.includes(p) ? 'us' : 'them'}${p.num}${k}`;
      // (stuck = still on and not counting down; a touch restarted every stride while dribbling is fine)
      if (p[k] > 0) seen[k] = (seen[k] ?? 0) + 1;
      if (p[k] > 0 && prev.get(id) === p[k]) { held.set(id, (held.get(id) ?? 0) + 1 / 60); longest[k] = Math.max(longest[k] ?? 0, held.get(id)!); }
      else held.delete(id);
      prev.set(id, p[k]);
    }
  }
}
for (const k of KEYS) {
  const l = longest[k] ?? 0;
  // (frozen for a moment is fine: a set piece or a stoppage pauses everyone; for ever isn't)
  check(l < 1.5, `${k.replace('Anim', '')}: never frozen part-way (longest ${l.toFixed(2)} s without moving on, ${seen[k] ?? 0} player-steps)`);
}
// a throw-in's follow-through in open play: it runs out within half a second
{
  const w = createWorld({ match: true }) as World; w.setPiece = null; w.throwIn = null;
  const us = w.team[3], them = w.opp[3];
  us.throwAnim = 0.4; them.throwAnim = 0.4; w.player.throwAnim = 0.4;
  for (let i = 0; i < 40; i++) step(w, { x: 0, y: 0, button: false });
  check(us.throwAnim <= 0 && them.throwAnim <= 0 && w.player.throwAnim <= 0, `after a throw-in, the arms come down in open play (left: ${Math.max(us.throwAnim, them.throwAnim, w.player.throwAnim).toFixed(2)} s)`);
}
// a slide tackle in open play (yours, a teammate's, theirs): back on his feet within the slide's time
{
  const w = createWorld({ match: true }) as World; w.setPiece = null; w.throwIn = null;
  const mate = w.team.find((t) => t !== w.player)!, them = w.opp[3];
  w.player.slideAnim = 0.55; mate.slideAnim = 0.55; them.slideAnim = 0.55;
  for (let i = 0; i < 40; i++) step(w, { x: 0, y: 1, button: false });
  const left = Math.max(w.player.slideAnim, mate.slideAnim, them.slideAnim);
  check(left <= 0, `after a slide tackle, everyone gets up in open play (left: ${left.toFixed(2)} s)`);
}
process.exit(bad ? 1 : 0);

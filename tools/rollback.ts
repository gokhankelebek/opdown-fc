// Online play by rollback, both computers in one process over a pretend line: a delay each way,
// jitter, and lost packets. Both run the whole match from the same start; each plays its own side
// (TFC by the computer's autopilot, Rovers by a wandering stick that presses now and then). At the
// end both copies must be exactly the same, all the way through (no drift), with neither ever
// having waited long.
//   npx tsx tools/rollback.ts
import { createWorld, step, type World } from '../src/sim/world';
import { cpuInput, newAutopilot } from '../src/sim/autopilot';
import { decode, encode, hash, load, save } from '../src/net/state';
import { NEUTRAL, pack, Rollback, unpack, type InputMsg } from '../src/net/rollback';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };

function run(name: string, oneWayMs: number, jitterMs: number, loss: number, seconds = 60, seed = 1) {
  let r = seed;
  const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
  const host = createWorld({ match: true }) as World; host.halfLen = 240; host.rng = 777 + seed;
  const guest = createWorld({ match: true }) as World;
  decode(guest, JSON.parse(JSON.stringify(encode(host))));
  const pilot = newAutopilot();
  const mk = (w: World, side: 'us' | 'them') => new Rollback(side, {
    save: () => save(w), load: (s) => load(s), step: (us, them) => step(w, unpack(us), unpack(them)),
  });
  const H = mk(host, 'us'), G = mk(guest, 'them');
  // the line: messages in flight with their arrival times
  const wire: { at: number; to: Rollback; m: InputMsg }[] = [];
  const send = (now: number, to: Rollback, m: InputMsg) => { if (rnd() < loss) return; wire.push({ at: now + oneWayMs + rnd() * jitterMs, to, m: JSON.parse(JSON.stringify(m)) }); };
  // the two computers' clocks run at 60 steps a second (the guest started a moment later)
  const total = seconds * 60;
  let gx = 0, gy = 0;
  let t = 0;
  const tick = 1000 / 120;
  let hAcc = 0, gAcc = -7; // (ms)
  while (H.frame < total || G.frame < total) {
    t += tick;
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= t) { wire[i].to.receive(wire[i].m); wire.splice(i, 1); }
    hAcc += tick; gAcc += tick;
    while (hAcc >= 1000 / 60 && H.frame < total) {
      hAcc -= 1000 / 60;
      // (the host's input is worked out from his own copy, like a player looking at his screen)
      const inp = pack(cpuInput(host, pilot));
      if (H.advance(inp)) send(t, G, H.outgoing()); else send(t, G, H.outgoing());
    }
    while (gAcc >= 1000 / 60 && G.frame < total) {
      gAcc -= 1000 / 60;
      if (G.frame % 20 === 0) { gx = Math.max(-1, Math.min(1, gx + (rnd() - 0.5))); gy = Math.max(-1, Math.min(1, gy + (rnd() - 0.5))); }
      const inp = pack({ x: gx, y: gy, button: G.frame % 47 < 3 });
      G.advance(inp);
      send(t, H, G.outgoing());
    }
    if (t > (seconds + 20) * 1000) break;
  }
  // both stop at the same step; the last messages land (resent until they do) and the last
  // corrections are made
  const end = Math.max(H.frame, G.frame) + 4;
  for (let k = 0; k < 4000 && !(H.frame === end && G.frame === end && H.settled && G.settled); k++) {
    t += tick;
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= t) { wire[i].to.receive(wire[i].m); wire.splice(i, 1); }
    if (H.frame < end) H.advance(NEUTRAL);
    if (G.frame < end) G.advance(NEUTRAL);
    send(t, G, H.outgoing()); send(t, H, G.outgoing());
  }
  const same = H.frame === G.frame && H.settled && G.settled && hash(host) === hash(guest);
  console.log(`     ${name}: host ${H.frame} steps · rollbacks ${H.stats.rollbacks}/${G.stats.rollbacks} · deepest ${H.stats.maxDepth}/${G.stats.maxDepth} steps · waits ${H.stats.stalls}/${G.stats.stalls} · score ${host.goals}–${host.against}`);
  return { same, H, G, host, guest };
}

// the copies agree all the way: the fingerprints every half second matched, and no drift found
for (const [name, ms, jit, loss] of [['same Wi-Fi', 4, 6, 0], ['across town', 25, 15, 0.01], ['a bad line', 60, 50, 0.05], ['far away', 110, 40, 0.02]] as const) {
  const r = run(name, ms, jit, loss);
  check(r.H.desync === null && r.G.desync === null && r.H.stats.checked > 50, `${name}: the two copies never drift apart (${r.H.stats.checked} fingerprints compared)`);
  check(r.same, `${name}: and at the end they're exactly the same`);
  const waits = (r.H.stats.stalls + r.G.stats.stalls) / 2;
  check(waits < 60 * (ms > 80 ? 4 : 1), `${name}: hardly any waiting (${waits} steps of a minute)`);
}
console.log(bad ? `\n${bad} problems` : '\nall rollback checks passed');
process.exit(bad ? 1 : 0);

// The guest's smoothing (src/net/playout.ts), on a made-up unsteady line: the host sends ~30
// pictures a second; they arrive 15–40 ms later, and now and then the line stalls (a lost packet:
// everything waits up to 250 ms, then arrives in a bunch). Shown on arrival, the picture freezes
// and jumps; played out by the host's clock it should move evenly, a little later.
//   npm run netsmooth
import { Playout } from '../src/net/playout';
import type { HostMsg } from '../src/net/online';

let bad = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK ' : 'BAD'} ${msg}`); if (!ok) bad++; };
let seed = 3;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function run(smooth: boolean, stallMs: number) {
  // when each picture (sent at h) arrives
  const arrivals: { h: number; at: number }[] = [];
  let stallUntil = 0;
  for (let h = 0; h < 30000; h += 33) {
    let at = h + 500 /* the clocks differ */ + 15 + rand() * 25;
    if (rand() < 0.03) stallUntil = at + stallMs * (0.5 + rand() * 0.5);
    if (at < stallUntil) at = stallUntil;
    arrivals.push({ h, at });
  }
  const po = new Playout();
  const inbox: HostMsg[] = [];
  let k = 0, shown = -1, worstJump = 0, frozen = 0, lag = 0, frames = 0;
  for (let now = 600; now < 30500; now += 1000 / 60) {
    while (k < arrivals.length && arrivals[k].at <= now) { inbox.push({ p: { o: [] }, ev: [], m: {} as HostMsg['m'], h: arrivals[k].h, at: arrivals[k].at }); k++; }
    const due = smooth ? po.take(inbox, now) : inbox.splice(0);
    if (due.length) {
      const h = due[due.length - 1].h!;
      if (shown >= 0) worstJump = Math.max(worstJump, h - shown);
      shown = h;
    } else if (shown >= 0) frozen++;
    if (shown >= 0) { lag += now - 500 - shown; frames++; }
  }
  return { worstJump, lag: lag / frames, frozenShare: frozen / frames, delay: po.delay };
}
for (const stall of [0, 120, 250]) {
  const a = run(false, stall), b = run(true, stall);
  console.log(`stalls up to ${stall} ms: on arrival: biggest jump ${a.worstJump.toFixed(0)} ms, behind ${a.lag.toFixed(0)} ms · smoothed: biggest jump ${b.worstJump.toFixed(0)} ms, behind ${b.lag.toFixed(0)} ms (keeps ${b.delay.toFixed(0)} ms)`);
  if (stall === 0) check(b.lag < 90, `a steady line costs little delay (${b.lag.toFixed(0)} ms behind)`);
  if (stall === 120) check(b.worstJump < a.worstJump * 0.6, `short stalls are smoothed out (biggest jump ${b.worstJump.toFixed(0)} vs ${a.worstJump.toFixed(0)} ms)`);
  if (stall === 250) check(b.lag < 330, `long stalls: smoothing grows, but stays within reason (${b.lag.toFixed(0)} ms behind)`);
}
process.exit(bad ? 1 : 0);

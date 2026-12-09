// The guest's side of online play: smoothing out an unsteady line.
//
// Pictures from the host arrive unevenly (Wi-Fi bunches them up, a lost packet holds the rest back
// for a moment). Shown the moment they land, the match freezes and jumps. Instead the guest keeps
// them a short while and plays them out by the host's own clock, evenly: a little later, but
// smooth. How long it keeps them follows how unsteady the line has been lately (20–200 ms).
// Between pictures (the host sends about 30 a second), everyone keeps moving at the speed they
// were going, so the screen still moves every frame.
import type { HostMsg } from './online';

interface Moving { x: number; y: number; vx: number; vy: number; z?: number; vz?: number }

export class Playout {
  /** the smallest (arrival − host clock) seen lately: the line's best time plus the clocks' difference */
  private off = Infinity;
  /** how much later than that pictures have been arriving lately (ms) */
  jitter = 0;
  /** how long pictures are kept before they're shown (ms) */
  delay = 40;
  /** pictures that arrived too late to be shown on time, lately (a share, 0–1) */
  late = 0;
  private last = 0;
  private seen = 0;

  /** the pictures due by now, from the front of the queue (the rest stay queued) */
  take(inbox: HostMsg[], now = performance.now()): HostMsg[] {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    // (the best time may drift up a little: a new route, the clocks drifting)
    this.off += dt * 2;
    this.jitter *= Math.pow(0.85, dt);
    this.late *= Math.pow(0.9, dt);
    for (let i = Math.min(this.seen, inbox.length); i < inbox.length; i++) {
      const m = inbox[i];
      if (m.h === undefined || m.at === undefined) continue;
      const d = m.at - m.h;
      if (d < this.off) this.off = d;
      this.jitter = Math.max(this.jitter, d - this.off);
    }
    this.delay = Math.max(20, Math.min(200, this.jitter * 1.1 + 12));
    const out: HostMsg[] = [];
    const target = now - this.off - this.delay;
    while (inbox.length) {
      const m = inbox[0];
      // (an old host that doesn't stamp them: straight away)
      if (m.h !== undefined && m.h > target && inbox.length < 30) break;
      if (m.h !== undefined && m.at !== undefined && m.at - this.off - m.h > this.delay + 30) this.late = Math.min(1, this.late + 0.05);
      out.push(inbox.shift()!);
    }
    this.seen = inbox.length;
    return out;
  }
  reset() { this.off = Infinity; this.jitter = 0; this.late = 0; this.seen = 0; this.last = 0; }
}

/** keeps the players and the ball moving between pictures, then puts them back exactly before the next */
export class Coast {
  private auth: [Moving, number, number, number | undefined][] = [];
  private at = 0;
  /** a picture is about to be applied: back to exactly where the last one put everyone */
  restore() {
    for (const [o, x, y, z] of this.auth) { o.x = x; o.y = y; if (z !== undefined) o.z = z; }
    this.auth = [];
  }
  /** a picture has just been applied: remember where it put them */
  mark(objs: Moving[], now = performance.now()) {
    this.auth = objs.filter(Boolean).map((o) => [o, o.x, o.y, o.z]);
    this.at = now;
  }
  /** between pictures: carry on at their speed (a tenth of a second at most) */
  coast(now = performance.now()) {
    const e = Math.min(0.1, (now - this.at) / 1000);
    for (const [o, x, y, z] of this.auth) {
      o.x = x + (o.vx || 0) * e; o.y = y + (o.vy || 0) * e;
      if (z !== undefined && o.vz) o.z = Math.max(0, z + o.vz * e - 4.9 * e * e);
    }
  }
}

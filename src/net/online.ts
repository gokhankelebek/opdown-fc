// Online play between two computers: a direct browser-to-browser link (WebRTC, through PeerJS's free
// matchmaking server), so nothing of ours has to run anywhere. The host makes a 4-letter code; the
// other player types it in. Both computers then run the match themselves, by rollback (see
// rollback.ts): what crosses the line each step is just the two players' sticks and buttons, on a
// channel of its own where a lost or late packet never holds up the next one. A second, orderly
// channel carries the rest: the whole match state when a match starts (and after the host has been
// in his menus or team sheet), and what the guest is waiting for.
import type { DataConnection, Peer as PeerT } from 'peerjs';
import type { InputMsg } from './rollback';
const PREFIX = 'topdownfc-v1-';
// (PeerJS won't send a message over 16 KB as JSON, and the first picture of a match is about 40 KB:
//  we send plain text instead, in pieces: 'P' a piece with more to come, 'E' the last one)
const PIECE = 5000;
function sendText(c: DataConnection, m: unknown) {
  const s = JSON.stringify(m);
  for (let i = 0; i < s.length; i += PIECE) c.send((i + PIECE < s.length ? 'P' : 'E') + s.slice(i, i + PIECE));
  if (!s.length) c.send('E');
}
function receiver(fn: (m: unknown) => void) {
  let buf = '';
  return (d: unknown) => {
    if (typeof d !== 'string') return;
    buf += d.slice(1);
    if (d[0] === 'E') { const s = buf; buf = ''; try { fn(JSON.parse(s)); } catch { /* a broken message: skip it */ } }
  };
}
/**
 * How the two computers are joined: 'direct' (straight to each other, on the same Wi-Fi or across
 * the internet) or 'relay' (through PeerJS's free relay server, slower). '' until known.
 */
async function routeOf(c: DataConnection | null): Promise<string> {
  const pc = (c as unknown as { peerConnection?: RTCPeerConnection })?.peerConnection;
  if (!pc) return '';
  try {
    const st = await pc.getStats();
    let pair: { localCandidateId?: string; remoteCandidateId?: string } | undefined;
    st.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
    if (!pair) st.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (!pair) return '';
    const types = [st.get(pair.localCandidateId!)?.candidateType, st.get(pair.remoteCandidateId!)?.candidateType];
    return types.includes('relay') ? 'relay' : 'direct';
  } catch { return ''; }
}

// (no 0/O, 1/I/L: read out over the phone)
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** the orderly channel: the match state (to start from), what the guest is waiting for, a request to start again from the host's state */
export type CtlMsg =
  | { t: 'state'; ep: number; enc: unknown; look: [string, string]; intro: boolean; introText?: string }
  | { t: 'wait'; text: string }
  | { t: 'resync' }
  /** the intro or a goal's replay was skipped (or ran out) on one computer: the other skips it too, so neither waits */
  | { t: 'skip' };

/** the round trip: each input message carries our clock and echoes theirs */
export interface Timed { pg?: number; pe?: number }

async function makePeer(id?: string): Promise<PeerT> {
  const { Peer } = await import('peerjs');
  return new Promise((resolve, reject) => {
    // (?peer=host:port: a matchmaking server of your own, for testing)
    const at = new URLSearchParams(location.search).get('peer');
    const opts = at ? { debug: 0, host: at.split(':')[0], port: Number(at.split(':')[1] ?? 9000), path: '/', secure: false } : { debug: 0 };
    const peer = id ? new Peer(id, opts) : new Peer(opts);
    const t = setTimeout(() => reject(new Error('Could not reach the matchmaking server: check the internet connection')), 15000);
    peer.on('open', () => { clearTimeout(t); resolve(peer); });
    peer.on('error', (e) => { clearTimeout(t); reject(e); });
  });
}

/** the link that joins a match straight away (the code in it) */
export function joinLink(code: string) {
  const q = new URLSearchParams(location.search);
  q.delete('join');
  q.set('join', code);
  return `${location.origin}${location.pathname}?${q.toString()}`;
}

export class OnlineHost {
  code = '';
  /** the round trip to the guest and back (ms, smoothed) */
  rtt = 0;
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;
  /** the inputs channel (unordered: a late packet never holds up the next) */
  private inConn: DataConnection | null = null;
  /** when we last heard from the guest (he sends 60 times a second) */
  private heard = 0;
  private echo = 0;
  /** (when it came: the time we hold it before sending it back isn't the line's) */
  private echoAt = 0;
  /** 'direct' or 'relay' (see routeOf) */
  route = '';
  private routeAt = 0;
  /** a guest has just arrived (or come back): send him the match */
  onJoin: () => void = () => {};
  onStatus: (text: string, connected: boolean) => void = () => {};
  onInput: (m: InputMsg) => void = () => {};
  onCtl: (m: CtlMsg) => void = () => {};
  get link() { return joinLink(this.code); }
  get connected() {
    // (quiet for 6 s: he's gone. A short blip on his Wi-Fi is ridden out)
    if (this.conn?.open && this.heard && performance.now() - this.heard > 6000) this.drop(this.conn);
    return !!this.conn?.open;
  }
  /** both channels are up: we can play */
  get ready() { return this.connected && !!this.inConn?.open; }
  /** connected, but nothing from him for a second or more: his line is struggling */
  get shaky() { return this.connected && performance.now() - this.heard > 1000; }

  private drop(c: DataConnection) {
    if (this.conn !== c) return;
    this.conn = null; this.heard = 0; this.rtt = 0;
    try { c.close(); } catch { /* already gone */ }
    try { this.inConn?.close(); } catch { /* gone */ }
    this.inConn = null;
    this.onStatus(`Player 2 dropped out. He can rejoin with code ${this.code} (his game tries again by itself)`, false);
  }

  async start() {
    for (let tries = 0; tries < 4; tries++) {
      this.code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      try { this.peer = await makePeer(PREFIX + this.code); break; } catch (e) {
        if ((e as { type?: string }).type !== 'unavailable-id' || tries === 3) throw e;
      }
    }
    this.peer!.on('connection', (c) => {
      // the inputs channel: his second connection
      if (c.label === 'in') {
        c.on('open', () => { if (this.conn && c.peer === this.conn.peer) { try { this.inConn?.close(); } catch { /* gone */ } this.inConn = c; this.onJoin(); } else c.close(); });
        c.on('data', (d) => {
          if (c !== this.inConn || typeof d !== 'string') return;
          let m: InputMsg & Timed;
          try { m = JSON.parse(d); } catch { return; }
          const now = performance.now();
          this.heard = now;
          if (m.pe) { const r = now - m.pe; if (r >= 0 && r < 5000) this.rtt = this.rtt ? this.rtt * 0.85 + r * 0.15 : r; }
          if (m.pg) { this.echo = m.pg; this.echoAt = now; }
          this.onInput(m);
        });
        return;
      }
      // one guest at a time; but one that's gone quiet (he's reconnecting) gives up his place
      if (this.conn?.open && performance.now() - this.heard < 1500) { c.on('open', () => { sendText(c, { full: true }); setTimeout(() => c.close(), 500); }); return; }
      if (this.conn) { const old = this.conn; this.conn = null; try { old.close(); } catch { /* gone */ } }
      this.conn = c;
      c.on('open', () => { this.heard = performance.now(); this.onStatus('Player 2 is in: he plays Rovers', true); });
      c.on('data', receiver((d) => { this.heard = performance.now(); this.onCtl(d as CtlMsg); }));
      c.on('close', () => this.drop(c));
      c.on('error', () => {});
    });
    this.peer!.on('disconnected', () => { this.peer?.reconnect(); });
    this.onStatus(`Waiting for player 2 · code ${this.code}`, false);
  }

  /** this step's inputs (and the clock, for the round trip) */
  sendInput(m: InputMsg) {
    if (!this.inConn?.open) return;
    const now = performance.now();
    if (now - this.routeAt > 3000) { this.routeAt = now; void routeOf(this.inConn).then((r) => { this.route = r; }); }
    const t: InputMsg & Timed = m;
    t.pg = now; if (this.echo) { t.pe = this.echo + (now - this.echoAt); this.echo = 0; }
    try { this.inConn.send(JSON.stringify(t)); } catch { /* the line's gone: the connection drop will tell us */ }
  }
  sendCtl(m: CtlMsg) { if (this.conn?.open) sendText(this.conn, m); }
  stop() { this.conn?.close(); this.inConn?.close(); this.peer?.destroy(); this.conn = null; this.inConn = null; this.peer = null; }
}

export class OnlineGuest {
  code = '';
  /** the round trip (ms, smoothed) */
  rtt = 0;
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;
  private inConn: DataConnection | null = null;
  private stopped = false;
  private echo = 0;
  /** (when it came: the time we hold it before sending it back isn't the line's) */
  private echoAt = 0;
  /** we lost the host and are trying again */
  reconnecting = false;
  /** came back after a drop (the host sends the match again) */
  onBack: () => void = () => {};
  onStatus: (text: string, connected: boolean) => void = () => {};
  onInput: (m: InputMsg) => void = () => {};
  onCtl: (m: CtlMsg) => void = () => {};
  get connected() { return !!this.conn?.open; }

  private connect(): Promise<void> {
    const code = this.code;
    return new Promise<void>((resolve, reject) => {
      const peer = this.peer!;
      const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw', label: 'ctl' });
      const t = setTimeout(() => { off(); reject(new Error(`No match found with code ${code}. Check the code, and that the host's game is still open`)); }, 12000);
      const onErr = (e: unknown) => {
        clearTimeout(t); off();
        reject((e as { type?: string }).type === 'peer-unavailable' ? new Error(`No match found with code ${code}. Check the code, and that the host's game is still open`) : e);
      };
      const off = () => peer.off('error', onErr);
      peer.on('error', onErr);
      c.on('open', () => {
        clearTimeout(t); off(); this.conn = c;
        // the inputs channel: unordered, so a late packet never holds up the next
        const ic = peer.connect(PREFIX + code, { reliable: false, serialization: 'raw', label: 'in' });
        ic.on('open', () => { this.inConn = ic; });
        ic.on('data', (d) => {
          if (typeof d !== 'string') return;
          let m: InputMsg & Timed;
          try { m = JSON.parse(d); } catch { return; }
          const now = performance.now();
          if (m.pe) { const r = now - m.pe; if (r >= 0 && r < 5000) this.rtt = this.rtt ? this.rtt * 0.85 + r * 0.15 : r; }
          if (m.pg) { this.echo = m.pg; this.echoAt = now; }
          this.onInput(m);
        });
        ic.on('error', () => {});
        resolve();
      });
      c.on('data', receiver((d) => {
        if ((d as { full?: boolean }).full) { this.stopped = true; this.onStatus('That match already has two players', false); return; }
        this.onCtl(d as CtlMsg);
      }));
      c.on('close', () => { if (this.conn === c) { this.conn = null; try { this.inConn?.close(); } catch { /* gone */ } this.inConn = null; void this.retry(); } });
      c.on('error', () => {});
    });
  }

  async join(code: string) {
    this.code = code.trim().toUpperCase();
    this.stopped = false;
    this.peer = await makePeer();
    this.peer.on('disconnected', () => { if (!this.stopped) this.peer?.reconnect(); });
    await this.connect();
    this.onStatus(`Connected · you are Rovers (code ${this.code})`, true);
  }

  /** the line dropped: try again every couple of seconds for a minute and a half */
  private async retry() {
    if (this.stopped || this.reconnecting) return;
    this.reconnecting = true;
    const until = performance.now() + 90000;
    while (!this.stopped && performance.now() < until) {
      this.onStatus('Lost the host: reconnecting…', false);
      await new Promise((r) => setTimeout(r, 2000));
      if (this.stopped) break;
      try {
        if (this.peer?.disconnected) this.peer.reconnect();
        await this.connect();
        this.reconnecting = false;
        this.onBack();
        this.onStatus(`Back in · you are Rovers (code ${this.code})`, true);
        return;
      } catch { /* not yet */ }
    }
    this.reconnecting = false;
    if (!this.stopped) this.onStatus('The host has gone: the match is over', false);
  }

  route = '';
  private routeAt = 0;
  sendInput(m: InputMsg) {
    if (!this.inConn?.open) return;
    const now = performance.now();
    if (now - this.routeAt > 3000) { this.routeAt = now; void routeOf(this.inConn).then((r) => { this.route = r; }); }
    const t: InputMsg & Timed = m;
    t.pg = now; if (this.echo) { t.pe = this.echo + (now - this.echoAt); this.echo = 0; }
    try { this.inConn.send(JSON.stringify(t)); } catch { /* the line's gone */ }
  }
  sendCtl(m: CtlMsg) { if (this.conn?.open) sendText(this.conn, m); }
  stop() { this.stopped = true; this.conn?.close(); this.inConn?.close(); this.peer?.destroy(); this.conn = null; this.inConn = null; this.peer = null; }
}

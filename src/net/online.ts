// Online play between two computers: a direct browser-to-browser link (WebRTC, through PeerJS's free
// matchmaking server), so nothing of ours has to run anywhere. The host makes a 4-letter code; the
// other player types it in. The host's computer plays the match (it's player 1, TFC); the other
// computer sends its stick and button 60 times a second (player 2, Rovers) and gets the match back
// as changes to the world (see sync.ts).
import type { DataConnection, Peer as PeerT } from 'peerjs';
import type { InputState } from '../sim/world';
import type { Patch } from './sync';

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

/** what the host sends each frame: the changes, the sounds' events, and what the screen is showing */
export interface HostMsg {
  p: Patch; ev: string[];
  /** the host's clock when it was sent (ms): the guest plays them out evenly by it */
  h?: number;
  /** (guest side) when it arrived */
  at?: number;
  /** its number: the guest says which he's had, so the host never gets far ahead of him */
  s?: number;
  m: {
    shot: string; introT: number; replay: boolean; look: [string, string];
    /** what the guest is waiting for, if anything ('' = playing) */
    wait: string;
    /** the host's clock, now and then: the guest sends it back so the host can time the round trip */
    ping?: number;
    /** the round trip as the host last measured it (ms) */
    rtt: number;
  };
}
/** what the guest sends: his stick and button (and the host's clock sent back) */
export interface GuestMsg { x: number; y: number; b: boolean; e?: number; /** the last picture he's had */ a?: number }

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
  private latest: GuestMsg = { x: 0, y: 0, b: false };
  private pressed = false;
  /** when we last heard from the guest (he sends 60 times a second) */
  private heard = 0;
  private pingAt = 0;
  /** 'direct' or 'relay' (see routeOf) */
  route = '';
  /** pictures sent, and the last one the guest says he's had */
  private sent = 0;
  private acked = 0;
  private routeAt = 0;
  /** a guest has just arrived (or come back): send him everything */
  onJoin: () => void = () => {};
  onStatus: (text: string, connected: boolean) => void = () => {};
  get link() { return joinLink(this.code); }
  get connected() {
    // (quiet for 6 s: he's gone. A short blip on his Wi-Fi is ridden out)
    if (this.conn?.open && this.heard && performance.now() - this.heard > 6000) this.drop(this.conn);
    return !!this.conn?.open;
  }
  /** connected, but nothing from him for a second or more: his line is struggling */
  get shaky() { return this.connected && performance.now() - this.heard > 1000; }

  private drop(c: DataConnection) {
    if (this.conn !== c) return;
    this.conn = null; this.heard = 0; this.rtt = 0;
    this.latest = { x: 0, y: 0, b: false };
    try { c.close(); } catch { /* already gone */ }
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
      // one guest at a time; but one that's gone quiet (he's reconnecting) gives up his place
      if (this.conn?.open && performance.now() - this.heard < 1500) { c.on('open', () => { sendText(c, { full: true }); setTimeout(() => c.close(), 500); }); return; }
      if (this.conn) { const old = this.conn; this.conn = null; try { old.close(); } catch { /* gone */ } }
      this.conn = c;
      c.on('open', () => { this.heard = performance.now(); this.sent = 0; this.acked = 0; this.onStatus('Player 2 is in: he plays Rovers', true); this.onJoin(); });
      c.on('data', receiver((d) => {
        const m = d as GuestMsg;
        const now = performance.now();
        this.heard = now;
        if (m.e) { const r = now - m.e; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; }
        if (m.a !== undefined && m.a <= this.sent) this.acked = Math.max(this.acked, m.a);
        this.latest = m;
        if (m.b) this.pressed = true;
      }));
      c.on('close', () => this.drop(c));
      c.on('error', () => {});
    });
    this.peer!.on('disconnected', () => { this.peer?.reconnect(); });
    this.onStatus(`Waiting for player 2 · code ${this.code}`, false);
  }

  /** player 2's stick and button for this step (a quick tap is never lost between messages) */
  input(): InputState | null {
    if (!this.connected) return null;
    const b = this.latest.b || this.pressed;
    this.pressed = false;
    return { x: this.latest.x, y: this.latest.y, button: b };
  }

  /** not too much queued up on a slow line: otherwise wait (the next send carries every change) */
  canSend() {
    const dc = (this.conn as unknown as { dataChannel?: RTCDataChannel })?.dataChannel;
    // never more than a few pictures ahead of what he's had (about a quarter of a second): queuing
    // more on a slow line only adds delay, and the next one carries every change anyway
    return this.connected && this.sent - this.acked <= 8 && (!dc || dc.bufferedAmount < 512 * 1024);
  }
  send(m: HostMsg) {
    if (!this.connected) return;
    const now = performance.now();
    if (now - this.pingAt > 500) { this.pingAt = now; m.m.ping = now; }
    if (now - this.routeAt > 3000) { this.routeAt = now; void routeOf(this.conn).then((r) => { this.route = r; }); }
    m.m.rtt = Math.round(this.rtt);
    m.s = ++this.sent;
    sendText(this.conn!, m);
  }
  stop() { this.conn?.close(); this.peer?.destroy(); this.conn = null; this.peer = null; }
}

export class OnlineGuest {
  code = '';
  /** the round trip (ms), as the host measured it */
  rtt = 0;
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;
  private stopped = false;
  private echo = 0;
  /** we lost the host and are trying again */
  reconnecting = false;
  readonly inbox: HostMsg[] = [];
  /** came back after a drop: the next picture from the host is everything again */
  onBack: () => void = () => {};
  onStatus: (text: string, connected: boolean) => void = () => {};
  get connected() { return !!this.conn?.open; }

  private connect(): Promise<void> {
    const code = this.code;
    return new Promise<void>((resolve, reject) => {
      const peer = this.peer!;
      const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
      const t = setTimeout(() => { off(); reject(new Error(`No match found with code ${code}. Check the code, and that the host's game is still open`)); }, 12000);
      const onErr = (e: unknown) => {
        clearTimeout(t); off();
        reject((e as { type?: string }).type === 'peer-unavailable' ? new Error(`No match found with code ${code}. Check the code, and that the host's game is still open`) : e);
      };
      const off = () => peer.off('error', onErr);
      peer.on('error', onErr);
      c.on('open', () => { clearTimeout(t); off(); this.conn = c; resolve(); });
      c.on('data', receiver((d) => {
        if ((d as { full?: boolean }).full) { this.stopped = true; this.onStatus('That match already has two players', false); return; }
        const m = d as HostMsg;
        if (m.m?.ping) this.echo = m.m.ping;
        if (m.m) this.rtt = m.m.rtt;
        if (m.s) this.got = m.s;
        m.at = performance.now();
        this.inbox.push(m);
      }));
      c.on('close', () => { if (this.conn === c) { this.conn = null; void this.retry(); } });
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
        this.inbox.length = 0;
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
  /** the last picture's number */
  private got = 0;
  send(m: GuestMsg) {
    if (!this.connected) return;
    const now = performance.now();
    if (now - this.routeAt > 3000) { this.routeAt = now; void routeOf(this.conn).then((r) => { this.route = r; }); }
    if (this.echo) { m.e = this.echo; this.echo = 0; }
    m.a = this.got;
    sendText(this.conn!, m);
  }
  stop() { this.stopped = true; this.conn?.close(); this.peer?.destroy(); this.conn = null; this.peer = null; }
}

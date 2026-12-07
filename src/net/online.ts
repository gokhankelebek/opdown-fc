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
// (no 0/O, 1/I/L: read out over the phone)
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** what the host sends each frame: the changes, the sounds' events, and what the screen is showing */
export interface HostMsg { p: Patch; ev: string[]; m: { shot: string; introT: number; replay: boolean; look: [string, string] } }
/** what the guest sends: his stick and button */
export interface GuestMsg { x: number; y: number; b: boolean }

async function makePeer(id?: string): Promise<PeerT> {
  const { Peer } = await import('peerjs');
  return new Promise((resolve, reject) => {
    // (?peer=host:port: a matchmaking server of your own, for testing)
    const at = new URLSearchParams(location.search).get('peer');
    const opts = at ? { debug: 0, host: at.split(':')[0], port: Number(at.split(':')[1] ?? 9000), path: '/', secure: false } : { debug: 0 };
    const peer = id ? new Peer(id, opts) : new Peer(opts);
    const t = setTimeout(() => reject(new Error('Could not reach the matchmaking server')), 15000);
    peer.on('open', () => { clearTimeout(t); resolve(peer); });
    peer.on('error', (e) => { clearTimeout(t); reject(e); });
  });
}

export class OnlineHost {
  code = '';
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;
  private latest: GuestMsg = { x: 0, y: 0, b: false };
  private pressed = false;
  /** when we last heard from the guest (he sends 60 times a second: quiet for 4 s, he's gone) */
  private heard = 0;
  /** a guest has just arrived (or come back): send him everything */
  onJoin: () => void = () => {};
  onStatus: (text: string, connected: boolean) => void = () => {};
  get connected() {
    if (this.conn?.open && this.heard && performance.now() - this.heard > 4000) this.drop(this.conn);
    return !!this.conn?.open;
  }

  private drop(c: DataConnection) {
    if (this.conn !== c) return;
    this.conn = null; this.heard = 0;
    this.latest = { x: 0, y: 0, b: false };
    try { c.close(); } catch { /* already gone */ }
    this.onStatus(`Player 2 left · code ${this.code}`, false);
  }

  async start() {
    for (let tries = 0; tries < 4; tries++) {
      this.code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      try { this.peer = await makePeer(PREFIX + this.code); break; } catch (e) {
        if ((e as { type?: string }).type !== 'unavailable-id' || tries === 3) throw e;
      }
    }
    this.peer!.on('connection', (c) => {
      if (this.conn?.open) { c.on('open', () => { sendText(c, { full: true }); setTimeout(() => c.close(), 500); }); return; }
      this.conn = c;
      c.on('open', () => { this.heard = performance.now(); this.onStatus('Connected: player 2 is Rovers', true); this.onJoin(); });
      c.on('data', receiver((d) => {
        const m = d as GuestMsg;
        this.heard = performance.now();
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
    return this.connected && (!dc || dc.bufferedAmount < 512 * 1024);
  }
  send(m: HostMsg) { if (this.connected) sendText(this.conn!, m); }
  stop() { this.conn?.close(); this.peer?.destroy(); this.conn = null; this.peer = null; }
}

export class OnlineGuest {
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;
  readonly inbox: HostMsg[] = [];
  onStatus: (text: string, connected: boolean) => void = () => {};
  get connected() { return !!this.conn?.open; }

  async join(code: string) {
    code = code.trim().toUpperCase();
    this.peer = await makePeer();
    await new Promise<void>((resolve, reject) => {
      const c = this.peer!.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
      const t = setTimeout(() => reject(new Error(`No match found with code ${code}`)), 15000);
      this.peer!.on('error', (e) => { clearTimeout(t); reject((e as { type?: string }).type === 'peer-unavailable' ? new Error(`No match found with code ${code}`) : e); });
      c.on('open', () => { clearTimeout(t); this.conn = c; this.onStatus(`Connected · you are Rovers (code ${code})`, true); resolve(); });
      c.on('data', receiver((d) => {
        if ((d as { full?: boolean }).full) { this.onStatus('That match already has two players', false); return; }
        this.inbox.push(d as HostMsg);
      }));
      c.on('close', () => { this.conn = null; this.onStatus('The host has left the match', false); });
    });
  }

  send(m: GuestMsg) { if (this.connected) sendText(this.conn!, m); }
  stop() { this.conn?.close(); this.peer?.destroy(); this.conn = null; this.peer = null; }
}

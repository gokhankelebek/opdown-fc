import * as THREE from 'three';
import { HALF_L, HALF_W, PITCH, tuning } from '../sim/constants';
import type { Keeper, Player, World } from '../sim/world';
import { openPocketMen } from '../sim/world';
import { makePlayer, showDetails, showOutline, PlayerAnimator, type Kit, type PlayerModel } from './playerModel';
import { BASE_HEIGHT, BASE_KEEPER_HEIGHT } from '../sim/profile';
import { Stadium, type TimeOfDay, type Weather } from './stadium';

// Simulation (x, y, z) → three.js (x, z, -y): y-up, the attacked goal is "into the screen".
const toThree = (x: number, y: number, z = 0) => new THREE.Vector3(x, z, -y);

/** a round shadow with a soft edge */
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const BALL_R = 0.2; // drawn ~1.8x real size so it reads at this distance
const PLAYER_SCALE = 1.15;
const TRAIL_MAX = 70;
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const len2 = (x: number, y: number) => Math.hypot(x, y);

/**
 * How much a man is jockeying (0..1): close to the other side's man on the ball (inside 4 m),
 * facing him, not sprinting. Defenders on TV stand low and side-on there, not upright.
 */
function guardOf(w: World, pl: Player, away: boolean) {
  if (w.setPiece || w.throwIn || w.phase !== 'play') return 0;
  const b = w.ball;
  // whoever has it on the other side
  const carrier = away ? (!b.struck && len2(b.x - w.player.x, b.y - w.player.y) < 1.3 && w.lastTouch === 'us' ? w.player : null) : w.oppCarrier;
  if (!carrier || carrier === pl) return 0;
  const d = len2(carrier.x - pl.x, carrier.y - pl.y);
  if (d > 4.5) return 0;
  const facing = (pl.fx * (carrier.x - pl.x) + pl.fy * (carrier.y - pl.y)) / (d || 1);
  if (facing < 0.3) return 0;
  return Math.min(1, (4.5 - d) / 2.5) * Math.min(1, (facing - 0.3) / 0.4);
}

/**
 * The ball's dead (a set piece being set up, a throw-in, the pause after it goes out) and he's
 * not in it: hands on hips, or hands on knees if he's tired. Not the men in the wall, marking,
 * taking it or the one you control.
 */
function restOf(w: World, pl: Player): 'hips' | 'knees' | null {
  const sp = w.setPiece;
  const dead = (sp && sp.kind !== 'kickoff' && sp.kind !== 'penalty') || w.throwIn || w.resetT > 0;
  if (!dead || pl === w.player) return null;
  if (sp && (sp.taker === pl || sp.wall.includes(pl) || sp.marks.has(pl) || [...sp.marks.values()].includes(pl))) return null;
  if (len2(w.ball.x - pl.x, w.ball.y - pl.y) < 14) return null;
  // (the same men every time: about one in three, the tired ones bent over)
  if ((pl.num * 7 + (pl.slot ?? 0)) % 3) return null;
  return pl.fit < 0.7 ? 'knees' : 'hips';
}

export const KITS = {
  home: { shirt: 0x2f6fd8, shorts: 0xf4f4f4, socks: 0x2f6fd8, skin: 0xc98f62, hair: 0x2b1a10, number: 9, numberColor: '#ffffff' },
  away: { shirt: 0xf08a24, shorts: 0x1d2229, socks: 0xf08a24, skin: 0xc98f62, hair: 0x2b1a10, number: 4, numberColor: '#1d2229' },
  homeKeeper: { shirt: 0x8a4fe0, shorts: 0x1d2229, socks: 0x8a4fe0, skin: 0xd6a27a, hair: 0x1c1410, number: 1, numberColor: '#ffffff' },
  keeper: { shirt: 0xc6e03a, shorts: 0x1d2229, socks: 0x14171c, skin: 0xe8b48a, hair: 0x5a3a1e, number: 1, numberColor: '#14171c' },
};

/**
 * The classic football: 12 black pentagons and 20 white hexagons (a truncated icosahedron), with dark
 * seams between the panels. Every texel takes the colour of the nearest panel centre, so the panels
 * come out exactly the shape they are on a real ball; you can see it spin.
 */
function makeBallMaterial(hex: number[] = [250, 250, 248], pent: number[] = [26, 30, 44]) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  const P = (1 + Math.sqrt(5)) / 2, iP = 1 / P;
  const norm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const centres: { v: number[]; pent: boolean }[] = [];
  // pentagons: the 12 vertices of an icosahedron
  for (const a of [-1, 1]) for (const b of [-P, P]) {
    centres.push({ v: norm([0, a, b]), pent: true }, { v: norm([a, b, 0]), pent: true }, { v: norm([b, 0, a]), pent: true });
  }
  // hexagons: the 20 vertices of a dodecahedron
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) centres.push({ v: norm([a, b, d]), pent: false });
  for (const a of [-iP, iP]) for (const b of [-P, P]) {
    centres.push({ v: norm([0, a, b]), pent: false }, { v: norm([a, b, 0]), pent: false }, { v: norm([b, 0, a]), pent: false });
  }
  for (let y = 0; y < H; y++) {
    const th = ((y + 0.5) / H) * Math.PI;
    for (let x = 0; x < W; x++) {
      const ph = ((x + 0.5) / W) * Math.PI * 2;
      // the same mapping as three.js's SphereGeometry
      const dx = -Math.cos(ph) * Math.sin(th), dy = Math.cos(th), dz = Math.sin(ph) * Math.sin(th);
      let b1 = -2, b2 = -2, isPent = false;
      for (const ce of centres) {
        const d = dx * ce.v[0] + dy * ce.v[1] + dz * ce.v[2];
        if (d > b1) { b2 = b1; b1 = d; isPent = ce.pent; } else if (d > b2) b2 = d;
      }
      const seam = b1 - b2 < 0.012;
      const k = (y * W + x) * 4;
      const col = seam ? [88, 92, 104] : isPent ? pent : hex;
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.32, // a little sheen on the panels
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.4, // stays bright even on its shadowed side
    depthTest: false,
    // drawn in the transparent pass (with renderOrder 10) so it lands after the shadow dot, ring and trail
    transparent: true,
  });
}

/** keepers' gloves: white for one, black for the other */
const kk_gloves = (kit: { shirt: number }) => (kit.shirt === KITS.keeper.shirt ? 0xf4f4f4 : 0x1d2229);

/** a player's own look, the same every match: hair style and boots from his name */
function lookFor(name: string) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 16777619); }
  h >>>= 0;
  const boots = [0x14171c, 0x14171c, 0xf2f2f2, 0xffd23f, 0xe0313b, 0x2ec4ff, 0xff7ad9];
  return { hairStyle: h % 5, boots: boots[(h >>> 4) % boots.length] };
}

/** Scale a model to a player's real build: taller is taller, heavier is broader. */
function sizeModel(m: PlayerModel, height: number, mass: number, baseHeight: number) {
  const hs = height / baseHeight;
  const bulk = Math.max(0.85, Math.min(1.2, Math.sqrt(mass / 75 / hs)));
  m.root.scale.set(PLAYER_SCALE * bulk, PLAYER_SCALE * hs, PLAYER_SCALE * bulk);
}

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  private sun: THREE.DirectionalLight;
  /** one model + animator per outfield player, created on first sight */
  private squad = new Map<Player, { model: PlayerModel; anim: PlayerAnimator }>();
  private controlledModel: PlayerModel | null = null;
  private targetMarker: THREE.Mesh;
  /** after an offside call: the line where the second-last defender (or the ball) was when it was played */
  private offsideLine: THREE.Mesh;
  /** under a team-mate who's free between their lines while you have the ball: the pass is on */
  private pocketMarks: THREE.Mesh[] = [];
  private keeper: PlayerModel;
  private ball: THREE.Mesh;
  private ring: THREE.Mesh;
  /** who your switch button would give you: a faint broken ring under him */
  private nextMark: THREE.Mesh;
  /** a high ball: where it'll come down */
  private dropMark: THREE.Mesh;
  /** player 2's man (two players): a light blue ring */
  private ring2: THREE.Mesh;
  private trail: THREE.Line;
  /** a penalty: the target you're aiming at in the goal mouth */
  private aimRing: THREE.Group;
  /** a free kick: the dotted line it would take */
  private fkDots: THREE.Points;
  private trailPts: THREE.Vector3[] = [];
  private camTarget = new THREE.Vector3(0, 0, -10);
  private keeperViews = new Map<Keeper, { model: PlayerModel; anim: PlayerAnimator; prevX: number; tilt: number; lift?: number }>();
  private placeholderKeeper: PlayerModel | null;
  private clock = 0;
  /** P cycles: 0 = match camera, 1 = close camera on the player, 2 = close camera on the keeper */
  photoMode = 0;
  private started = false;
  /** the match camera: high behind (top), or side-on like TV (tv). Replays and the intro have their own. */
  camMode: CamPreset = 'top';
  /** the lens for every camera but the broadcast one (which zooms its own) */
  private baseFov = 38;
  /** the broadcast camera: where it's pointing, and its lens (eased) */
  private bcLook = new THREE.Vector3();
  private bcStarted = false;
  private bcFov = 0;
  /** every camera turned round 180°: from Rovers' end (Rovers attack up the screen) */
  camFlip = false;
  /** your adjustments to the camera: zoom (×), tilt (degrees up or down) and turn (degrees round) */
  camAdj = { zoom: 1, tilt: 0, turn: 0 };
  /** the camera as it is right now (eased towards the preset plus your adjustments) */
  private camCur = { dist: 31.6, el: 71.6, yaw: 0 };
  /** which way the camera faces, in radians round from behind your goal: the stick turns with it */
  get camYaw() { return (this.camCur.yaw * Math.PI) / 180; }
  /** the set-piece camera (behind the taker, or behind your goal for their penalty) is on */
  setPieceCam = true;
  /** where the set-piece camera is looking, how far its blend has got (0 off, 1 on), and the yaw it's
   *  turning to (the stick follows that straight away, so aiming doesn't swing while it turns) */
  private spLook = new THREE.Vector3();
  private spMix = 0;
  private spYaw: number | null = null;
  private spHold = 0;
  private spLast: { yaw: number; dist: number; el: number; x: number; z: number } | null = null;
  /** which way the stick turns: the camera's, or the set-piece camera's as soon as it's chosen */
  get stickYaw() { return this.spYaw !== null ? (this.spYaw * Math.PI) / 180 : this.camYaw; }
  /** the set-piece camera for this moment, or null: your penalty, their penalty, your free kick at goal */
  private setPieceShot(w: World, frameDt: number) {
    const sp = w.setPiece;
    let want: { yaw: number; dist: number; el: number; x: number; z: number } | null = null;
    if (this.setPieceCam && sp && w.match !== undefined) {
      if (sp.kind === 'penalty' && sp.team === 'us') {
        // behind the taker, low, looking at the goal (the target and the keeper in the middle of the picture)
        want = { yaw: 0, dist: 15.5, el: 15, x: w.penAim.x * 0.25, z: -(HALF_L - 3) };
      } else if (sp.kind === 'penalty' && sp.team === 'them' && w.homeKeeper) {
        // behind your goal, through the net, looking out at the taker
        want = { yaw: 0, dist: 15, el: 17, x: 0, z: -(-HALF_L + 7) };
      } else if (sp.kind === 'free' && sp.team === 'us' && (w.fkType === 'curl' || w.fkType === 'driven')) {
        // behind the ball, on the line to the middle of the goal; the wall and the goal in front
        const gx = -sp.x, gy = HALF_L - sp.y, l = Math.hypot(gx, gy) || 1;
        const lx = sp.x + gx * 0.42, ly = sp.y + gy * 0.42;
        want = { yaw: (Math.atan2(-gx, gy) * 180) / Math.PI, dist: l * 0.42 + 10, el: 16, x: lx, z: -ly };
      }
    }
    if (want) { this.spLast = want; this.spHold = 1.6; }
    else if (this.spHold > 0) {
      // it's been struck: stay for the flight (unless play's moved on to something else)
      this.spHold -= frameDt;
      if (!w.ball.struck || w.setPiece || w.throwIn) this.spHold = 0;
    }
    this.spYaw = want ? want.yaw : null;
    return want ?? (this.spHold > 0 ? this.spLast : null);
  }
  /** set by the game for a replay or the match intro */
  shot: 'live' | 'replay' | 'intro' = 'live';
  introT = 0;
  private zoom = 1;
  private tvZ = 0;
  // ---- effects ----
  private goals: THREE.Group[] = [];
  private nets: { uHit: THREE.Vector3; uAmp: { value: number } }[] = [];
  private shake = [0, 0];
  private wasInNet = false;
  private bits: THREE.Points;
  private bitVel: Float32Array;
  private bitLife: Float32Array;
  private bitNext = 0;
  private prevSlide = new Map<object, number>();
  private ballBlob: THREE.Mesh;
  private facing: THREE.Mesh;
  // ---- the stadium and the look (time of day, weather) ----
  readonly stadium: Stadium;
  private hemi: THREE.HemisphereLight;
  private pitchMat!: THREE.MeshStandardMaterial;
  private outerMat!: THREE.MeshStandardMaterial;
  private pitchDry!: THREE.CanvasTexture;
  private pitchSnow: THREE.CanvasTexture | null = null;
  private puddles: THREE.CanvasTexture | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private boardMats: THREE.MeshStandardMaterial[] = [];
  private ballWhite = makeBallMaterial();
  private ballOrange: THREE.Material | null = null;
  private sunOffset = new THREE.Vector3(-14, 40, 12);
  quality: 'low' | 'medium' | 'high' = 'high';
  time: TimeOfDay = 'day';
  weather: Weather = 'clear';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // (with a radius: soft edges without the soft map's grain)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // filmic tone mapping: highlights roll off instead of clipping flat (kits, the ball, the lines)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;

    this.scene.fog = new THREE.Fog(0xb9d3e6, 90, 240);

    // light: soft sky + one sun for crisp shadows (both re-set by setLook)
    this.hemi = new THREE.HemisphereLight(0xe4f0ff, 0x2c4a22, 1.5);
    this.scene.add(this.hemi);
    // a warm afternoon sun (the shadows fall long enough to read, soft-edged)
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);

    this.buildPitch();
    this.buildGoal(1);
    this.buildGoal(-1);
    this.buildBoards();
    this.stadium = new Stadium(softDot());
    this.scene.add(this.stadium.group);

    this.keeper = makePlayer({ ...KITS.keeper, gloves: 0xf4f4f4 });
    this.keeper.root.scale.setScalar(PLAYER_SCALE);
    this.keeper.root.rotation.order = 'ZYX'; // so the dive tilt is sideways on screen
    this.scene.add(this.keeper.root);
    this.placeholderKeeper = this.keeper;

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), this.ballWhite);
    // arcade rule: the ball is always visible, even "behind" a player's head
    this.ball.renderOrder = 10;
    this.ball.castShadow = true;
    this.scene.add(this.ball);

    // blob shadow straight under the ball: the clearest height cue from overhead
    this.ballBlob = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_R * 1.5, 24),
      new THREE.MeshBasicMaterial({ map: softDot(), color: 0x0a140a, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.ballBlob.rotation.x = -Math.PI / 2;
    this.scene.add(this.ballBlob);

    // gold ring under the controlled player
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.53, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.scene.add(this.ring);
    this.ring2 = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.53, 40),
      new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring2.rotation.x = -Math.PI / 2;
    this.ring2.visible = false;
    this.scene.add(this.ring2);
    // the next man (broken ring, faint) and where a high ball lands (a white ring with a dot)
    const segs = new THREE.BufferGeometry();
    {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) parts.push(new THREE.RingGeometry(0.44, 0.51, 8, 1, (i / 6) * Math.PI * 2, (Math.PI * 2) / 6 * 0.6));
      const pos: number[] = [];
      for (const g of parts) { const gi = g.toNonIndexed(); pos.push(...(gi.getAttribute('position').array as Float32Array)); }
      segs.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    }
    this.nextMark = new THREE.Mesh(segs, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    this.nextMark.rotation.x = -Math.PI / 2;
    this.nextMark.visible = false;
    this.scene.add(this.nextMark);
    this.dropMark = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.8, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    this.dropMark.add(new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })));
    this.dropMark.rotation.x = -Math.PI / 2;
    this.dropMark.visible = false;
    this.scene.add(this.dropMark);
    // which way he's facing: a small arrowhead just outside the ring
    const arrow = new THREE.Shape();
    arrow.moveTo(0, 0.86); arrow.lineTo(-0.2, 0.6); arrow.lineTo(0, 0.67); arrow.lineTo(0.2, 0.6); arrow.closePath();
    this.facing = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthWrite: false }));
    this.facing.rotation.x = -Math.PI / 2;
    this.facing.rotation.order = 'YXZ';
    this.scene.add(this.facing);

    // where your pass is going: a white ring under the receiver
    this.targetMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.72, 32, 1, 0, Math.PI * 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
    this.targetMarker.rotation.x = -Math.PI / 2;
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);
    this.offsideLine = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, depthWrite: false }));
    this.offsideLine.rotation.x = -Math.PI / 2;
    this.offsideLine.visible = false;
    this.scene.add(this.offsideLine);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 3, 1), new THREE.MeshBasicMaterial({ color: 0x7ee0ff, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 9;
      this.scene.add(m);
      this.pocketMarks.push(m);
    }

    // aftertouch trail
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(TRAIL_MAX * 3), 3));
    this.trail = new THREE.Line(
      trailGeo,
      new THREE.LineDashedMaterial({ color: 0xffd23f, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.9 }),
    );
    this.scene.add(this.trail);

    // the penalty target (in the plane of the goal) and the free kick's dotted line
    this.aimRing = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide });
    this.aimRing.add(new THREE.Mesh(new THREE.RingGeometry(0.34, 0.45, 32), ringMat));
    for (const [w2, h2] of [[0.9, 0.06], [0.06, 0.9]]) this.aimRing.add(new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), ringMat));
    this.aimRing.renderOrder = 5;
    this.aimRing.children.forEach((c) => (c.renderOrder = 5));
    this.aimRing.visible = false;
    this.scene.add(this.aimRing);
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
    this.fkDots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ color: 0xfff3b0, size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0.9, depthTest: false }));
    this.fkDots.renderOrder = 5;
    this.fkDots.frustumCulled = false;
    this.fkDots.visible = false;
    this.scene.add(this.fkDots);

    // bits of grass (or snow, or spray) kicked up by shots and slides
    const NB = 400;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NB * 3).fill(-999), 3));
    bg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NB * 3), 3));
    this.bits = new THREE.Points(bg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, sizeAttenuation: true }));
    this.bits.frustumCulled = false;
    this.bitVel = new Float32Array(NB * 3);
    this.bitLife = new Float32Array(NB);
    this.scene.add(this.bits);

    this.resize();
    addEventListener('resize', () => this.resize());
    this.setLook('day', 'clear');
  }

  /**
   * Time of day and weather. Day: a warm afternoon sun. Sunset: low orange sun, long shadows, the
   * stands throw their shadow across the pitch. Night: the floodlights (four faint shadows each).
   * Rain: a darker, wet pitch that shines, with puddles. Snow: a white pitch, blue lines, an orange ball.
   */
  setLook(time: TimeOfDay, weather: Weather) {
    this.time = time; this.weather = weather;
    const L = {
      day: { sky: 0x5f9be0, horizon: 0xcfe3f2, hemiSky: 0xe4f0ff, hemiGround: 0x2c4a22, hemi: 1.5, sun: 0xfff4e0, sunI: 2.6, off: [-14, 40, 12], exp: 0.95, crowd: [1, 1, 1], boards: 0.35 },
      sunset: { sky: 0x34407e, horizon: 0xff9a5a, hemiSky: 0xffc39a, hemiGround: 0x3b3020, hemi: 1.4, sun: 0xffa25a, sunI: 2.5, off: [-58, 22, 20], exp: 1.0, crowd: [1, 0.8, 0.64], boards: 0.6 },
      night: { sky: 0x04060d, horizon: 0x18203a, hemiSky: 0x9fb4ff, hemiGround: 0x1a2418, hemi: 0.32, sun: 0xeef3ff, sunI: 1.6, off: [4, 60, 3], exp: 1.0, crowd: [0.42, 0.45, 0.58], boards: 1.4 },
    }[time];
    const sky = new THREE.Color(L.sky), horizon = new THREE.Color(L.horizon);
    let sunI = L.sunI, hemiI = L.hemi, exp = L.exp, fogNear = 90, fogFar = 240;
    if (weather === 'rain') {
      // overcast: a flat grey sky, the sun behind cloud
      const grey = new THREE.Color(time === 'night' ? 0x0a0d14 : 0x7d858e);
      sky.lerp(grey, 0.75); horizon.lerp(grey, 0.6);
      if (time !== 'night') { sunI *= 0.45; hemiI *= 1.05; }
      fogNear = 50; fogFar = 170;
    } else if (weather === 'snow') {
      const grey = new THREE.Color(time === 'night' ? 0x12151d : 0xc4ccd6);
      sky.lerp(grey, 0.7); horizon.lerp(grey, 0.7);
      if (time !== 'night') sunI *= 0.6;
      exp *= 0.8; // the white pitch would glare
      // (a light haze over the stands only: the play itself stays clear)
      fogNear = 75; fogFar = 210;
    }
    this.renderer.toneMappingExposure = exp;
    this.hemi.color.setHex(L.hemiSky); this.hemi.groundColor.setHex(weather === 'snow' ? 0xb9c2cc : L.hemiGround); this.hemi.intensity = hemiI;
    this.sun.color.setHex(L.sun); this.sun.intensity = sunI;
    this.sun.castShadow = time !== 'night'; // under the lights: four faint shadows instead (the stadium draws them)
    this.sunOffset.set(L.off[0], L.off[1], L.off[2]);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(horizon); fog.near = fogNear; fog.far = fogFar;
    for (const m of this.boardMats) m.emissiveIntensity = L.boards;
    this.stadium.setLook(time, weather, { top: sky.getHex(), horizon: horizon.getHex() }, new THREE.Color(L.crowd[0], L.crowd[1], L.crowd[2]));

    // the pitch
    const pm = this.pitchMat;
    if (weather === 'snow') {
      this.pitchSnow ??= this.drawPitch(true);
      pm.map = this.pitchSnow; pm.color.setHex(0xffffff); pm.roughness = 0.85; pm.roughnessMap = null; pm.envMapIntensity = 0;
      this.outerMat.color.setHex(0xdfe5ec);
    } else if (weather === 'rain') {
      this.puddles ??= this.drawPuddles();
      pm.map = this.pitchDry; pm.color.setHex(time === 'night' ? 0xaab6aa : 0x8d9c8d); // wet grass is darker (less so under the lights)
      pm.roughness = 0.7; pm.roughnessMap = this.puddles; pm.envMapIntensity = time === 'night' ? 0.6 : 0.8;
      this.outerMat.color.setHex(0x23561f);
    } else {
      pm.map = this.pitchDry; pm.color.setHex(0xffffff); pm.roughness = 1; pm.roughnessMap = null; pm.envMapIntensity = 0;
      this.outerMat.color.setHex(0x2c6a2a);
    }
    // beyond the lines the floodlights fall off
    if (time === 'night') this.outerMat.color.multiplyScalar(0.55);
    // what the wet pitch reflects
    if (weather === 'rain' && this.quality !== 'low') {
      const pm2 = new THREE.PMREMGenerator(this.renderer);
      this.envTarget?.dispose();
      this.envTarget = pm2.fromScene(this.stadium.envScene(), 0, 0.5, 1000);
      pm2.dispose();
      pm.envMap = this.envTarget.texture;
    } else pm.envMap = null;
    pm.needsUpdate = true;

    // snow: the orange ball, so you can see it
    if (weather === 'snow') this.ballOrange ??= makeBallMaterial([255, 122, 24], [30, 34, 48]);
    this.ball.material = weather === 'snow' ? this.ballOrange! : this.ballWhite;
  }

  /**
   * Quality. High: full resolution (up to 2× on sharp screens), big soft shadows, the whole crowd,
   * outlines, reflections on a wet pitch. Medium: 1.5×, two thirds of the crowd. Low (phones): 1×,
   * a smaller shadow map with hard edges, a third of the crowd, no outlines or reflections, less rain.
   */
  setQuality(q: 'low' | 'medium' | 'high') {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1));
    const size = q === 'low' ? 1024 : 2048;
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); sh.map?.dispose(); sh.map = null; }
    sh.radius = q === 'low' ? 1 : q === 'medium' ? 2 : 3;
    this.stadium.setQuality(q);
    this.setLook(this.time, this.weather); // (the wet pitch's reflections)
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // portrait phones need a wider view
    this.baseFov = w < h ? 58 : 38;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  private buildPitch() {
    const M = 6, W = PITCH.width + 2 * M, L = PITCH.length + 2 * M;
    this.pitchDry = this.drawPitch(false);
    this.pitchMat = new THREE.MeshStandardMaterial({ map: this.pitchDry, roughness: 1 });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(W, L), this.pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    // the grass beyond the pitch, out to the stands
    this.outerMat = new THREE.MeshStandardMaterial({ color: 0x2c6a2a, roughness: 1 });
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(W + 80, L + 80), this.outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.02;
    outer.receiveShadow = true;
    this.scene.add(outer);
  }

  /** the pitch texture: grass, or covered in snow (with the lines painted blue so you can see them) */
  private drawPitch(snow: boolean) {
    const M = 6; // grass margin around the lines, metres
    const ppm = 20; // texture pixels per metre
    const W = PITCH.width + 2 * M, L = PITCH.length + 2 * M;
    const pal = snow
      ? { base: '#cdd5de', stripe: '#c1cad4', dark: '100,118,140', light: '240,244,248', wear: '92,118,78', wear2: '120,135,110', line: 'rgba(20,70,200,1)', scuff: '190,200,212' }
      // (a broadcast pitch: a deeper, less saturated green, the mown stripes a gentle step lighter)
      : { base: '#3f8433', stripe: '#4c943e', dark: '30,70,25', light: '160,200,120', wear: '122,104,58', wear2: '110,110,55', line: 'rgba(250,252,245,0.9)', scuff: '70,120,60' };
    const c = document.createElement('canvas');
    c.width = W * ppm; c.height = L * ppm;
    const g = c.getContext('2d')!;
    // mowing stripes across the pitch
    const bands = 22;
    const bh = (PITCH.length / bands) * ppm;
    g.fillStyle = pal.base;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = pal.stripe;
    for (let i = 0; i < bands; i += 2) g.fillRect(0, M * ppm + i * bh, c.width, bh);
    // and, as on a Champions League night, mown across as well round each penalty area: a
    // chequerboard of squares from the goal line out past the arc
    if (!snow) {
      const cols = 9, cw = (40.32 / cols) * ppm; // squares as wide as the box is wide / 9
      for (const end of [1, -1]) {
        const y0 = end > 0 ? M * ppm : c.height - M * ppm - 5 * bh;
        for (let r = 0; r < 5; r++) for (let k = 0; k < cols; k++) {
          if ((r + k) % 2) continue;
          g.fillStyle = 'rgba(255,255,255,0.045)';
          g.fillRect((M + PITCH.width / 2 - 20.16) * ppm + k * cw, y0 + r * bh, cw, bh);
        }
      }
    }
    // grass isn't one flat colour: fine speckle, a little lighter and darker blade by blade
    // (a fixed seed so the pitch looks the same every time)
    let seed = 1234567;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 160000; i++) {
      const x = rnd() * c.width, y = rnd() * c.height, v = rnd();
      g.fillStyle = v < 0.5 ? `rgba(${pal.dark},${0.04 + v * 0.06})` : `rgba(${pal.light},${0.02 + (v - 0.5) * 0.06})`;
      g.fillRect(x, y, 1, 1 + rnd() * 1.5);
    }
    // worn patches where the play is heaviest: the goalmouths, the penalty spots, the centre circle
    const X0 = (x: number) => (x + HALF_W + M) * ppm, Y0 = (y: number) => (HALF_L + M - y) * ppm;
    const wear = (x: number, y: number, rx: number, ry: number, a: number) => {
      const gr = g.createRadialGradient(X0(x), Y0(y), 0, X0(x), Y0(y), rx * ppm);
      gr.addColorStop(0, `rgba(${pal.wear},${a})`); gr.addColorStop(0.6, `rgba(${pal.wear2},${a * 0.5})`); gr.addColorStop(1, `rgba(${pal.wear2},0)`);
      g.save(); g.translate(X0(x), Y0(y)); g.scale(1, ry / rx); g.translate(-X0(x), -Y0(y));
      g.fillStyle = gr; g.beginPath(); g.arc(X0(x), Y0(y), rx * ppm, 0, Math.PI * 2); g.fill(); g.restore();
    };
    for (const e of [1, -1]) {
      wear(0, e * (HALF_L - 2.5), 6, 3, 0.42); // the goalmouth, where the keeper lives
      wear(0, e * (HALF_L - 11), 1.6, 1.6, 0.35); // the penalty spot
      wear(0, e * (HALF_L - 7), 9, 6, 0.12);
    }
    wear(0, 0, 3, 3, 0.18);

    const X = (x: number) => (x + HALF_W + M) * ppm;
    const Y = (y: number) => (HALF_L + M - y) * ppm;
    g.strokeStyle = pal.line;
    g.fillStyle = pal.line;
    g.lineWidth = 0.14 * ppm;
    const rect = (x0: number, y0: number, x1: number, y1: number) => g.strokeRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1));
    const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) => {
      g.beginPath(); g.arc(X(x), Y(y), r * ppm, a0, a1); g.stroke();
    };
    const spot = (x: number, y: number) => { g.beginPath(); g.arc(X(x), Y(y), 0.13 * ppm, 0, Math.PI * 2); g.fill(); };

    rect(-HALF_W, -HALF_L, HALF_W, HALF_L);
    g.beginPath(); g.moveTo(X(-HALF_W), Y(0)); g.lineTo(X(HALF_W), Y(0)); g.stroke();
    circle(0, 0, 9.15); spot(0, 0);
    const arcHalf = Math.acos(5.5 / 9.15);
    for (const end of [1, -1]) {
      const gl = end * HALF_L;
      rect(-20.16, end > 0 ? gl - 16.5 : gl, 20.16, end > 0 ? gl : gl + 16.5);
      rect(-9.16, end > 0 ? gl - 5.5 : gl, 9.16, end > 0 ? gl : gl + 5.5);
      const sy = gl - end * 11;
      spot(0, sy);
      // canvas angles: +y is down, so the arc towards the centre is at 90° for the far end
      const mid = end > 0 ? Math.PI / 2 : -Math.PI / 2;
      // the arc: the part of the 9.15 m circle round the spot that lies outside the box
      // (points within arcHalf of the line towards the centre are beyond the 16.5 m line)
      circle(0, sy, 9.15, mid - arcHalf, mid + arcHalf);
    }
    // corner arcs: a quarter circle of 1 m, inside the pitch only
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
      const a = Math.atan2(cy, -cx); // canvas direction into the pitch (canvas y is world -y)
      circle(cx * HALF_W, cy * HALF_L, 1, a - Math.PI / 4, a + Math.PI / 4);
    }
    // painted lines wear where boots go: scuff the paint here and there
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * c.width, y = rnd() * c.height;
      g.fillStyle = `rgba(${pal.scuff},${0.1 + rnd() * 0.15})`;
      g.fillRect(x, y, 1, 1 + rnd());
    }
    g.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  /** puddles for a wet pitch: a roughness map, shiny where the water lies */
  private drawPuddles() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 384;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgb(150,150,150)'; g.fillRect(0, 0, 256, 384);
    let seed = 99;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * 256, y = rnd() * 384, r = 3 + rnd() * 12;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(60,60,60,0.75)'); gr.addColorStop(1, 'rgba(60,60,60,0)');
      g.fillStyle = gr; g.save(); g.translate(x, y); g.scale(1, 0.5 + rnd()); g.beginPath(); g.arc(0, 0, r, 0, 7); g.restore(); g.fill();
    }
    // the goalmouths and the middle hold the most water
    for (const y of [384 * 0.08, 384 * 0.92, 192]) {
      const gr = g.createRadialGradient(128, y, 0, 128, y, 30);
      gr.addColorStop(0, 'rgba(55,55,55,0.7)'); gr.addColorStop(1, 'rgba(55,55,55,0)');
      g.fillStyle = gr; g.fillRect(0, y - 30, 256, 60);
    }
    return new THREE.CanvasTexture(c);
  }

  private buildGoal(end: number) {
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const r = 0.06, hw = PITCH.goalWidth / 2, h = PITCH.goalHeight, depth = 1.8;
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), white);
      post.position.set(s * hw, h / 2, 0);
      post.castShadow = true;
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, PITCH.goalWidth + 2 * r, 10), white);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = h;
    bar.castShadow = true;
    g.add(bar);

    // net as a grid of thin lines
    const pts: number[] = [];
    const step = 0.25;
    const push = (a: THREE.Vector3, b: THREE.Vector3) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (let x = -hw; x <= hw + 1e-6; x += step) {
      push(new THREE.Vector3(x, h, 0), new THREE.Vector3(x, h * 0.85, -depth)); // roof
      push(new THREE.Vector3(x, h * 0.85, -depth), new THREE.Vector3(x, 0, -depth)); // back
    }
    for (let y = 0; y <= h * 0.85 + 1e-6; y += step) push(new THREE.Vector3(-hw, y, -depth), new THREE.Vector3(hw, y, -depth));
    for (const s of [-1, 1]) {
      for (let y = 0; y <= h + 1e-6; y += step) {
        const d = y <= h * 0.85 ? depth : depth * (1 - (y - h * 0.85) / (h * 0.15));
        push(new THREE.Vector3(s * hw, y, 0), new THREE.Vector3(s * hw, Math.min(y, h * 0.85), -d));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    // the net billows out where the ball hits it
    const net = { uHit: new THREE.Vector3(0, 1, -1.8), uAmp: { value: 0 } };
    const netMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
    netMat.onBeforeCompile = (sh) => {
      sh.uniforms.uHit = { value: net.uHit };
      sh.uniforms.uAmp = net.uAmp;
      sh.vertexShader = 'uniform vec3 uHit; uniform float uAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float give = clamp(-position.z / 0.6, 0.0, 1.0);          // fixed where it meets the frame
        float near = exp(-dot(position.xy - uHit.xy, position.xy - uHit.xy) / 0.9);
        transformed.z -= uAmp * near * give;
        transformed.y -= uAmp * near * give * 0.25;`);
    };
    g.add(new THREE.LineSegments(geo, netMat));
    this.nets.push(net);

    g.position.copy(toThree(0, end * HALF_L));
    if (end < 0) g.rotation.y = Math.PI;
    this.goals.push(g);
    this.scene.add(g);
  }

  private buildBoards() {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#14171c';
    g.fillRect(0, 0, c.width, c.height);
    g.font = '28px "Press Start 2P", monospace';
    g.textBaseline = 'middle';
    const words: [string, string][] = [['TOPDOWN FC', '#ffd23f'], ['PLAY ONLINE', '#ffffff'], ['ONE BUTTON', '#7fd1ff'], ['AFTERTOUCH', '#ffffff'], ['SEASON 26', '#ff9b4a']];
    let x = 40;
    for (let i = 0; i < 8; i++) {
      const [t, col] = words[i % words.length];
      g.fillStyle = col;
      g.fillText(t, x, 34);
      x += g.measureText(t).width + 90;
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    const mk = (length: number, repeat: number, flip = false) => {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(repeat, 1);
      // the board behind your goal faces away from the camera: its words would be upside down on
      // screen, so they're turned round to read from up here (as broadcasters' camera-side boards do)
      if (flip) { t.center.set(0.5, 0.5); t.rotation = Math.PI; }
      const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 });
      this.boardMats.push(mat);
      // leaned well back from the pitch, so from the high camera you see the face of it, not a strip
      const board = new THREE.Mesh(new THREE.BoxGeometry(length, 0.9, 0.12), mat);
      const lean = flip ? -0.95 : 0.95;
      board.rotation.x = -lean;
      board.position.set(0, 0.45 * Math.cos(lean) - 0.45, -0.45 * Math.sin(lean));
      board.castShadow = true;
      const grp = new THREE.Group();
      grp.add(board);
      return grp;
    };
    const off = 4.5;
    for (const end of [1, -1]) {
      const b = mk(PITCH.width + 10, 1.4, end < 0);
      b.position.copy(toThree(0, end * (HALF_L + off), 0.45));
      if (end < 0) b.rotation.y = Math.PI;
      this.scene.add(b);
    }
    for (const side of [1, -1]) {
      const b = mk(PITCH.length + 10, 2.2);
      b.position.copy(toThree(side * (HALF_W + off), 0, 0.45));
      b.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.scene.add(b);
    }
  }

  private keeperView(k: Keeper, kit: Kit) {
    let v = this.keeperViews.get(k);
    if (!v) {
      if (this.placeholderKeeper) { this.scene.remove(this.placeholderKeeper.root); this.placeholderKeeper = null; }
      const look = k.profile.look;
      const model = makePlayer({ ...kit, ...(look ? { skin: look.skin, hair: look.hair } : {}), ...lookFor(k.profile.name), gloves: kk_gloves(kit) });
      model.root.rotation.order = 'ZYX'; // so the dive tilt is sideways on screen
      sizeModel(model, k.profile.body.height, k.profile.body.mass, BASE_KEEPER_HEIGHT);
      this.scene.add(model.root);
      v = { model, anim: new PlayerAnimator(model), prevX: k.x, tilt: 0 };
      this.keeperViews.set(k, v);
    }
    return v;
  }

  /** a spray of turf (or snow) from the ground at world x, y */
  private burst(x: number, y: number, n: number, power: number, dirX = 0, dirY = 0) {
    if (this.quality === 'low') n = Math.ceil(n / 2);
    const pos = this.bits.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.bits.geometry.getAttribute('color') as THREE.BufferAttribute;
    const snow = this.weather === 'snow', wet = this.weather === 'rain';
    const c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const i = this.bitNext; this.bitNext = (this.bitNext + 1) % this.bitLife.length;
      pos.setXYZ(i, x + (Math.random() - 0.5) * 0.3, 0.05, -(y + (Math.random() - 0.5) * 0.3));
      const a = Math.random() * Math.PI * 2, sp = (0.6 + Math.random()) * power;
      this.bitVel[i * 3] = Math.cos(a) * sp + dirX * power * 0.8;
      this.bitVel[i * 3 + 1] = (1.2 + Math.random() * 1.6) * power;
      this.bitVel[i * 3 + 2] = Math.sin(a) * sp - dirY * power * 0.8;
      this.bitLife[i] = 0.6 + Math.random() * 0.5;
      if (snow) c.setHSL(0.6, 0.15, 0.85 + Math.random() * 0.15);
      else if (wet && k % 3 === 0) c.setHSL(0.58, 0.3, 0.8); // spray
      else c.setHSL(0.27 + Math.random() * 0.05, 0.55, 0.22 + Math.random() * 0.15);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  private stepEffects(w: World, dt: number, events: readonly string[]) {
    const b = w.ball;
    // turf flies up on shots and volleys, and on tackles
    for (const e of events) {
      if (e === 'shot' || e === 'volley' || e === 'oppShot') this.burst(b.x, b.y, 14, 1.3, b.vx * 0.05, b.vy * 0.05);
      if (e === 'tackle' || e === 'steal') this.burst(b.x, b.y, 8, 0.9);
      if (e === 'post') {
        const end = b.y > 0 ? 0 : 1;
        this.shake[end] = 1;
      }
    }
    // a slide: turf the moment he goes to ground, and a little more as he skids
    for (const pl of [...w.team, ...w.opp]) {
      const prev = this.prevSlide.get(pl) ?? 0;
      if (pl.slideAnim > 0 && prev <= 0) this.burst(pl.x, pl.y, 16, 1.1, pl.vx * 0.1, pl.vy * 0.1);
      else if (pl.slideAnim > 0.2 && Math.random() < dt * 20) this.burst(pl.x + pl.fx * 0.5, pl.y + pl.fy * 0.5, 1, 0.6);
      this.prevSlide.set(pl, pl.slideAnim);
    }
    // the ball hits the net
    if (b.inNet && !this.wasInNet) {
      const end = b.y > 0 ? 0 : 1;
      const net = this.nets[end];
      net.uHit.set(end === 0 ? b.x : -b.x, Math.max(0.3, b.z), 0);
      net.uAmp.value = Math.min(0.7, 0.25 + Math.hypot(b.vx, b.vy, b.vz) * 0.02);
    }
    this.wasInNet = b.inNet;
    for (const n of this.nets) n.uAmp.value *= Math.exp(-dt * 2.2);
    // the frame shudders when the ball hits the post or the bar
    this.goals.forEach((g, i) => {
      this.shake[i] *= Math.exp(-dt * 7);
      g.position.x = Math.sin(this.clock * 55) * 0.035 * this.shake[i];
    });
    // move the bits
    const pos = this.bits.geometry.getAttribute('position') as THREE.BufferAttribute;
    let live = false;
    for (let i = 0; i < this.bitLife.length; i++) {
      if (this.bitLife[i] <= 0) continue;
      live = true;
      this.bitLife[i] -= dt;
      this.bitVel[i * 3 + 1] -= 9.8 * dt;
      let y = pos.getY(i) + this.bitVel[i * 3 + 1] * dt;
      if (y < 0.01) { y = 0.01; this.bitVel[i * 3] *= 0.5; this.bitVel[i * 3 + 2] *= 0.5; this.bitVel[i * 3 + 1] = 0; }
      pos.setXYZ(i, pos.getX(i) + this.bitVel[i * 3] * dt, y, pos.getZ(i) + this.bitVel[i * 3 + 2] * dt);
      if (this.bitLife[i] <= 0) pos.setY(i, -999);
    }
    if (live) pos.needsUpdate = true;
  }

  update(w: World, frameDt: number, events: readonly string[] = []) {
    const p = w.player, k = w.keeper, b = w.ball;

    this.clock += frameDt;

    // your team
    let throwerModel: PlayerModel | null = null;
    // (a man who's been substituted or sent off isn't drawn)
    const onPitch = new Set([...w.team, ...w.opp]);
    for (const [pl, e] of this.squad) e.model.root.visible = onPitch.has(pl);
    for (const pl of [...w.team, ...w.opp]) {
      const away = w.opp.includes(pl);
      let e = this.squad.get(pl);
      if (!e) {
        const look = pl.profile.look;
        const model = makePlayer({ ...(away ? { ...KITS.away, shirt: w.oppKit.shirt, shorts: w.oppKit.shorts, socks: w.oppKit.socks, numberColor: w.oppKit.ink } : KITS.home), number: pl.num, ...(look ? { skin: look.skin, hair: look.hair } : {}), ...lookFor(pl.profile.name) });
        sizeModel(model, pl.profile.body.height, pl.profile.body.mass, BASE_HEIGHT);
        this.scene.add(model.root);
        e = { model, anim: new PlayerAnimator(model) };
        this.squad.set(pl, e);
      }
      e.model.root.position.copy(toThree(pl.x, pl.y));
      showDetails(e.model, this.photoMode > 0 || this.shot === 'replay');
      showOutline(e.model, this.quality !== 'low');
      // (badly hurt: he stays down until he's helped off)
      const fo = (pl.downT ?? 0) > 0 ? 0.45 : w.fouled && w.fouled.p === pl ? (w.t - w.fouled.t) / 1.6 : undefined;
      let cel: { kind: 'scorer' | 'mate' | 'dejected'; t: number } | null = null;
      if (w.celebrate && w.t - w.celebrate.t < 2.2) {
        const mine = (w.celebrate.side === 'us') !== away;
        cel = { kind: !mine ? 'dejected' : pl === w.celebrate.scorer ? 'scorer' : 'mate', t: w.t - w.celebrate.t };
      }
      e.anim.update({
        fallen: fo, celebrate: cel,
        dt: frameDt, t: this.clock + pl.num * 0.7,
        yaw: Math.atan2(pl.fx, -pl.fy),
        speed: Math.hypot(pl.vx, pl.vy),
        phase: pl.runPhase,
        kick: Math.max(0, pl.kickAnim / 0.28),
        // (your man drawing his leg back while you hold the button with the ball at his feet)
        windup: pl === p && w.charging && !pl.throwHold && !w.gkActive && len2(w.ball.x - pl.x, w.ball.y - pl.y) < 2.2 ? Math.min(1, w.charge / tuning.maxHold) : 0,
        touch: Math.max(0, pl.touchAnim / 0.18),
        volley: Math.max(0, pl.volleyAnim / 0.3),
        header: Math.max(0, pl.headerAnim / 0.35),
        slide: Math.max(0, pl.slideAnim / 0.55),
        // (a stumble is for a man who's just been beaten or knocked off it: not one running with the ball)
        stumble: away && pl.slideAnim <= 0 && pl !== w.oppCarrier ? Math.min(1, pl.stunT * 2) : 0,
        throwHold: pl.throwHold ? (w.charging && pl === p ? Math.min(1, w.charge / tuning.maxHold) : 0) : null,
        throwT: Math.max(0, pl.throwAnim / 0.4),
        guard: guardOf(w, pl, away),
        wall: !!w.setPiece?.wall.includes(pl),
        rest: restOf(w, pl),
      });
      if (pl.throwHold) throwerModel = e.model;
      if (pl === p) this.controlledModel = e.model;
    }
    // a man sent off leaves the pitch (and is back for the next match)
    // (only the men on the pitch: not the sent-off, the substituted or the injured)
    for (const [pl, e] of this.squad) e.model.root.visible = onPitch.has(pl);
    const ringAt = w.gkActive && w.homeKeeper ? w.homeKeeper : p;
    this.ring.position.set(ringAt.x, 0.02, -ringAt.y);
    const ringCol = w.charging || w.gkCharging ? 0xffffff : 0xffd23f;
    (this.ring.material as THREE.MeshBasicMaterial).color.set(ringCol);
    // (up close the ring would fill the picture: smaller there)
    const rs = this.photoMode > 0 ? 0.7 : 1;
    this.ring.scale.setScalar(rs);
    const m2 = w.p2 ? w.p2Man : null;
    this.ring2.visible = !!m2;
    if (m2) {
      this.ring2.position.set(m2.x, 0.021, -m2.y);
      this.ring2.scale.setScalar(rs);
      (this.ring2.material as THREE.MeshBasicMaterial).color.set(w.p2Charge >= 0 ? 0xffffff : 0x5fd0ff);
    }
    this.facing.scale.setScalar(rs);
    this.facing.position.set(ringAt.x, 0.022, -ringAt.y);
    this.facing.rotation.set(-Math.PI / 2, Math.atan2(-ringAt.fx, ringAt.fy), 0);
    (this.facing.material as THREE.MeshBasicMaterial).color.set(ringCol);
    // the man a switch would give you, and where a high ball comes down
    const nm = this.shot === 'live' && !w.setPiece && !w.throwIn ? w.nextMan : null;
    this.nextMark.visible = !!nm && nm !== p;
    if (nm) { this.nextMark.position.set(nm.x, 0.019, -nm.y); this.nextMark.rotation.z = this.clock * 0.8; this.nextMark.scale.setScalar(rs); }
    const da = this.shot === 'live' ? w.dropAt : null;
    this.dropMark.visible = !!da;
    if (da) { this.dropMark.position.set(da.x, 0.023, -da.y); this.dropMark.scale.setScalar(1 + Math.sin(this.clock * 10) * 0.06); }
    // your throw-in: the marker shows who you're aiming at
    const tgt = w.throwIn && w.throwIn.team === 'us' ? w.throwIn.aim : w.passTarget;
    this.targetMarker.visible = !!tgt && (b.struck || !!w.throwIn);
    if (tgt) {
      this.targetMarker.position.set(tgt.x, 0.021, -tgt.y);
      const pulse = 1 + Math.sin(this.clock * 12) * 0.08;
      this.targetMarker.scale.setScalar(pulse);
    }

    // team-mates free between their lines (the line-breaking pass is on): a small cyan triangle under
    // each, pointing up the pitch, fading in and out
    const pk = this.shot === 'live' ? openPocketMen(w) : [];
    this.pocketMarks.forEach((m, i) => {
      const t = pk[i];
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity += ((t ? 0.85 : 0) - mat.opacity) * Math.min(1, frameDt * 10);
      m.visible = mat.opacity > 0.02;
      if (t) { m.position.set(t.x, 0.024, -t.y); m.rotation.z = Math.PI / 2; }
    });

    // offside call: a red line across the pitch where he had to be level with, for a couple of seconds
    const oc = w.offsideCall;
    const ocAge = oc ? w.t - oc.t : 99;
    this.offsideLine.visible = ocAge < 2.6;
    if (oc && this.offsideLine.visible) {
      this.offsideLine.position.set(0, 0.025, -oc.lineY);
      (this.offsideLine.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.min(1, (2.6 - ocAge) * 2);
    }

    // keepers: theirs (lime) and, in a match, yours (purple); dressed and sized from their profiles
    let holderModel: PlayerModel | null = null;
    for (const kk of [k, w.homeKeeper]) {
      if (!kk) continue;
      const v = this.keeperView(kk, kk === k ? KITS.keeper : KITS.homeKeeper);
      if (kk === k) this.keeper = v.model;
      v.model.root.position.copy(toThree(kk.x, kk.y));
      showDetails(v.model, this.photoMode > 0 || this.shot === 'replay');
      showOutline(v.model, this.quality !== 'low');
      const shuffle = Math.min(1, Math.abs(kk.x - v.prevX) / Math.max(frameDt, 1e-4) / 3);
      v.prevX = kk.x;
      // dive: tip the whole body over sideways (world axis)
      // (a penalty dive you chose: high, he flies up towards the top corner; low, he goes down flat)
      const hi = kk.dive !== 0 && kk.recoverT <= 0 ? kk.diveHigh ?? 0 : 0;
      const tilt = kk.dive !== 0 ? -kk.dive * (kk.recoverT > 0 ? 1.45 : hi > 0 ? 0.95 : hi < 0 ? 1.4 : 1.15) : 0;
      v.tilt += (tilt - v.tilt) * (1 - Math.exp(-18 * frameDt));
      v.model.root.rotation.z = v.tilt;
      v.lift = (v.lift ?? 0) + ((hi > 0 ? 0.6 : 0) - (v.lift ?? 0)) * (1 - Math.exp(-14 * frameDt));
      v.model.root.position.y = Math.abs(v.tilt) * 0.12 + v.lift;
      v.anim.update({
        dt: frameDt, t: this.clock + (kk === k ? 1.3 : 2.9),
        yaw: Math.atan2(kk.fx, -kk.fy),
        speed: kk.rushing ? tuning.keeperRushSpeed : 0, phase: kk.runPhase, kick: 0, touch: 0,
        keeper: { dive: kk.dive, holding: kk.holding && !w.goalKick, shuffle, rushing: kk.rushing },
      });
      // a goal kick: the ball's on the ground, not in his hands
      if (kk.holding && !w.goalKick) holderModel = v.model;
    }

    // ball: position + roll
    const prev = this.ball.position.clone();
    // match camera: ball drawn ~1.8x real size so it reads; close-up cameras: real size
    const closeUp = this.photoMode > 0;
    const ballScale = closeUp ? 0.56 : 1 + Math.min(b.z, 6) * 0.1;
    this.ball.scale.setScalar(ballScale);
    const hm = holderModel as PlayerModel | null;
    if (hm) {
      // sit it in his arms, against the chest
      hm.root.updateMatrixWorld(true);
      // resting on the level forearms (chest-local units are scaled by PLAYER_SCALE)
      const r = (BALL_R * ballScale) / PLAYER_SCALE;
      hm.chest.localToWorld(this.ball.position.set(0, 0.12 + 0.05 + r * 0.9, 0.17 + r * 0.6));
    } else if (throwerModel) {
      // in his hands, over his head
      const tm = throwerModel as PlayerModel;
      tm.root.updateMatrixWorld(true);
      const hl = tm.elL.localToWorld(new THREE.Vector3(0, -0.25, 0));
      const hr = tm.elR.localToWorld(new THREE.Vector3(0, -0.25, 0));
      this.ball.position.copy(hl.add(hr).multiplyScalar(0.5));
    } else {
      this.ball.position.copy(toThree(b.x, b.y, b.z + BALL_R * ballScale));
    }
    this.ballBlob.visible = !hm;
    this.ballBlob.position.set(b.x, 0.015, -b.y);
    this.ballBlob.scale.setScalar(1 / (1 + b.z * 0.25));
    (this.ballBlob.material as THREE.MeshBasicMaterial).opacity = 0.45 / (1 + b.z * 0.35);
    const moved = this.ball.position.clone().sub(prev);
    moved.y = 0;
    const dist = moved.length();
    if (dist > 1e-4 && dist < 3) {
      const axis = new THREE.Vector3(moved.z, 0, -moved.x).normalize();
      this.ball.rotateOnWorldAxis(axis, dist / BALL_R);
    }

    // trail: shows the bend of the last kick while it's in the air / just after
    const showTrail = w.aftertouchT > 0 || (b.inFlightT > 0 && b.inFlightT < 1.6 && !hm);
    if (showTrail) {
      this.trailPts.push(this.ball.position.clone());
      if (this.trailPts.length > TRAIL_MAX) this.trailPts.shift();
    } else if (this.trailPts.length) {
      this.trailPts.shift();
      this.trailPts.shift();
    }
    if (this.trailPts.length > 1) {
      const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      this.trailPts.forEach((v, i) => pos.setXYZ(i, v.x, v.y, v.z));
      pos.needsUpdate = true;
      this.trail.geometry.setDrawRange(0, this.trailPts.length);
      this.trail.computeLineDistances();
      this.trail.visible = true;
    } else this.trail.visible = false;

    // a penalty you're taking: the target; a free kick: the line it would take
    const sp = w.setPiece;
    const pen = !!sp && sp.kind === 'penalty' && sp.team === 'us';
    this.aimRing.visible = pen;
    if (pen) {
      this.aimRing.position.set(w.penAim.x, w.penAim.z, -HALF_L + 0.06);
      const pulse = 1 + Math.sin(this.clock * 6) * 0.06 + (w.charging ? Math.min(1, w.charge) * 0.25 : 0);
      this.aimRing.scale.setScalar(pulse);
    }
    const line = sp && sp.team === 'us' ? w.fkLine : null;
    this.fkDots.visible = !!line && line.length > 1;
    if (line && line.length > 1) {
      const pos = this.fkDots.geometry.getAttribute('position') as THREE.BufferAttribute;
      const n = Math.min(64, line.length);
      for (let i = 0; i < n; i++) pos.setXYZ(i, line[i].x, line[i].z + BALL_R, -line[i].y);
      pos.needsUpdate = true;
      this.fkDots.geometry.setDrawRange(0, n);
    }

    // camera: follows the ball, leaning towards the goal you're attacking
    // look ahead along the ball's travel, and lean towards the goal in the final third
    const ahead = Math.max(-6, Math.min(9, b.vy * 0.3));
    const goalPull = Math.max(0, b.y - 22) * 0.3 + Math.min(0, b.y + 22) * 0.3;
    const ty = clampN(b.y + 2.5 + ahead + goalPull, -HALF_L + 4, HALF_L - 7);
    const tx = (b.x + Math.max(-4, Math.min(4, b.vx * 0.2))) * 0.75;
    const target = new THREE.Vector3(tx, 0, -Math.max(ty, -HALF_L + 2));
    const lerp = 1 - Math.exp(-6 * frameDt);
    this.camTarget.lerp(target, lerp);
    const portrait = innerWidth < innerHeight;
    // a shot on goal: ease in a little closer
    const shotOn = b.struck && w.lastKick === 'shot' && Math.abs(b.y) > HALF_L - 34 && Math.sign(b.vy) === Math.sign(b.y) && Math.hypot(b.vx, b.vy) > 12;
    this.zoom += ((shotOn ? 0.84 : 1) - this.zoom) * (1 - Math.exp(-(shotOn ? 4 : 1.5) * frameDt));
    const look = new THREE.Vector3(b.x, Math.min(b.z, 3) * 0.5, -b.y);
    if (this.shot === 'intro') {
      // the match intro: a slow sweep round the stadium, settling on the centre spot
      const t = Math.min(1, this.introT / 5);
      const e = t * t * (3 - 2 * t);
      const a = -2.2 + e * 2.2;
      const r = 92 - e * 50, h = 46 - e * 20;
      this.camera.position.set(Math.sin(a) * r, h, Math.cos(a) * r);
      this.camera.lookAt(0, 0, -e * 6);
      this.started = false;
    } else if (this.shot === 'replay') {
      // replays: low on the touchline like a TV close-up, tracking the ball
      this.tvZ += (-b.y - this.tvZ) * (1 - Math.exp(-3 * frameDt));
      const want = new THREE.Vector3(HALF_W + 9, 7.5, this.tvZ + 7);
      this.camera.position.lerp(want, this.started ? 1 - Math.exp(-3 * frameDt) : 1);
      this.started = true;
      this.camera.lookAt(look.x * 0.6, look.y, look.z);
    } else if (this.photoMode >= 1) {
      const pp = (this.photoMode === 2 ? this.keeper : (this.controlledModel ?? this.keeper)).root.position;
      const want = new THREE.Vector3(pp.x + 4.2, 1.9, pp.z + 3.2);
      this.camera.position.lerp(want, this.started ? lerp : 1);
      this.started = true;
      this.camera.lookAt(pp.x, 0.95, pp.z);
    } else {
      // the live camera: one of the presets (1–6), plus your zoom, tilt and turn, orbiting the
      // point it follows; it eases between settings so a change glides rather than cuts
      this.started = false;
      const P = CAM_PRESETS[this.camMode];
      let wantDist = P.dist * this.camAdj.zoom * (portrait ? 1.15 : 1) * this.zoom;
      let wantEl = clampN(P.el + this.camAdj.tilt, 6, 89);
      let wantYaw = P.yaw + this.camAdj.turn + (this.camFlip ? 180 : 0);
      // a penalty or a free kick at goal: the camera goes behind the taker (like television), then back
      const sc = this.setPieceShot(w, frameDt);
      if (sc) { wantDist = sc.dist * (portrait ? 1.25 : 1); wantEl = sc.el; wantYaw = sc.yaw; this.spLook.set(sc.x, 0, sc.z); }
      this.spMix += ((sc ? 1 : 0) - this.spMix) * (1 - Math.exp(-4 * frameDt));
      const ease = 1 - Math.exp(-5 * frameDt);
      const c = this.camCur;
      c.dist += (wantDist - c.dist) * ease;
      c.el += (wantEl - c.el) * ease;
      let dy = wantYaw - c.yaw;
      dy = ((dy + 540) % 360) - 180; // (the short way round)
      c.yaw += dy * ease;
      // what it looks at: the play (the side-on cameras don't chase every sideways move; the
      // player camera sits on the man you control)
      let tx = this.camTarget.x * P.xFollow, tz = this.camTarget.z;
      if (this.camMode === 'player' && this.controlledModel) {
        const pp = this.controlledModel.root.position;
        tx = pp.x; tz = pp.z + (this.camFlip ? 6 : -6);
      }
      if (this.spMix > 0.001) { tx += (this.spLook.x - tx) * this.spMix; tz += (this.spLook.z - tz) * this.spMix; }
      const el = (c.el * Math.PI) / 180, yw = (c.yaw * Math.PI) / 180;
      // (the broadcast camera cuts to the set-piece camera and back, as the director would)
      if (this.camMode === 'broadcast' && !sc && this.spMix < 0.5) {
        // the broadcast camera: fixed on the gantry, high in the main stand on the halfway line, a
        // long lens turning and zooming with the play (about 44 m of pitch across the picture),
        // so the pitch is foreshortened and the players small, as on television
        const side = Math.sin(yw) >= 0 ? 1 : -1;
        const H = 21 * clampN(1 + this.camAdj.tilt / 40, 0.5, 2);
        this.camera.position.set(side * (HALF_W + 30), H, 0);
        const ease2 = 1 - Math.exp(-2.5 * frameDt);
        const want = new THREE.Vector3(this.camTarget.x * 0.7, 0, this.camTarget.z);
        if (!this.bcStarted) { this.bcLook.copy(want); this.bcStarted = true; } else this.bcLook.lerp(want, ease2);
        this.camera.lookAt(this.bcLook);
        const d = this.camera.position.distanceTo(this.bcLook);
        const span = 44 * this.camAdj.zoom * this.zoom * (portrait ? 0.75 : 1);
        const hfov = 2 * Math.atan(span / 2 / d);
        const vfov = (2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180) / Math.PI;
        this.bcFov = this.bcFov ? this.bcFov + (vfov - this.bcFov) * ease2 : vfov;
        if (Math.abs(this.camera.fov - this.bcFov) > 0.01) { this.camera.fov = this.bcFov; this.camera.updateProjectionMatrix(); }
      } else {
        this.bcStarted = false; this.bcFov = 0;
        if (this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
        this.camera.position.set(
          tx + Math.sin(yw) * Math.cos(el) * c.dist,
          Math.sin(el) * c.dist,
          tz + Math.cos(yw) * Math.cos(el) * c.dist,
        );
        this.camera.lookAt(tx, 0, tz);
      }
    }

    // keep the shadow camera centred on the action
    this.sun.position.copy(this.camTarget).add(this.sunOffset);
    this.sun.target.position.copy(this.camTarget);

    // the stadium: the crowd, the weather, the floodlit shadows
    const people: { x: number; y: number }[] = [];
    for (const pl of [...w.team, ...w.opp]) if (!w.sentOff.includes(pl)) people.push(pl);
    people.push(k);
    if (w.homeKeeper) people.push(w.homeKeeper);
    this.stadium.update(w, frameDt, this.clock, this.camTarget, people, this.renderer.getPixelRatio());
    this.stepEffects(w, frameDt, events);

    this.renderer.render(this.scene, this.camera);
  }
}

/**
 * The camera presets (1–6). dist: metres from the point it follows; el: degrees above the
 * horizontal; yaw: degrees round from behind your goal (90 = from the stand on the right);
 * xFollow: how much it follows the ball across the pitch.
 */
export type CamPreset = 'top' | 'tv' | 'broadcast' | 'end' | 'tactical' | 'player';
export const CAM_ORDER: CamPreset[] = ['top', 'tv', 'broadcast', 'end', 'tactical', 'player'];
export const CAM_PRESETS: Record<CamPreset, { name: string; icon: string; dist: number; el: number; yaw: number; xFollow: number }> = {
  top: { name: 'Top', icon: '⬆', dist: 31.6, el: 71.6, yaw: 0, xFollow: 1 },
  tv: { name: 'TV', icon: '📺', dist: 35, el: 39, yaw: 90, xFollow: 0.5 },
  // (the broadcast camera works differently: fixed on the gantry at halfway, see update)
  broadcast: { name: 'Broadcast', icon: '🎥', dist: 24, el: 20, yaw: 90, xFollow: 0.6 },
  end: { name: 'End-on', icon: '🥅', dist: 30, el: 28, yaw: 0, xFollow: 0.8 },
  tactical: { name: 'Tactical', icon: '🗺', dist: 72, el: 82, yaw: 0, xFollow: 0.4 },
  player: { name: 'Player', icon: '🏃', dist: 13, el: 22, yaw: 0, xFollow: 1 },
};

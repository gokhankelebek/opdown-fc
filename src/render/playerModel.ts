import * as THREE from 'three';

export interface Kit {
  shirt: number;
  shorts: number;
  socks: number;
  skin: number;
  hair: number;
  number?: number;
  numberColor?: string;
  /** collar, cuffs, crest and sock tops (defaults to the shorts colour, or white on dark shorts) */
  trim?: number;
  /** 0 short · 1 buzz · 2 curly · 3 quiff · 4 shaved */
  hairStyle?: number;
  boots?: number;
  /** keepers: glove colour (big hands) */
  gloves?: number;
  /** a thin dark outline so he stands out on the grass from above */
  outline?: boolean;
}

/**
 * A jointed footballer facing local +z, about 1.8 m tall.
 *   root ─ body (pelvis, ~0.92 m up)
 *            ├ hipL ─ thigh, kneeL ─ shin, boot
 *            ├ hipR ─ thigh, kneeR ─ shin, boot
 *            └ chest ─ torso, number, neck, head
 *                     ├ shL ─ upper arm, elL ─ forearm, hand
 *                     └ shR ─ upper arm, elR ─ forearm, hand
 * Rotation conventions: hip/shoulder rotation.x < 0 swings the limb forward;
 * knee rotation.x > 0 bends the shin back; elbow rotation.x < 0 bends the forearm forward.
 */
export interface PlayerModel {
  root: THREE.Group;
  body: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  hipL: THREE.Group; kneeL: THREE.Group;
  hipR: THREE.Group; kneeR: THREE.Group;
  shL: THREE.Group; elL: THREE.Group;
  shR: THREE.Group; elR: THREE.Group;
}

const PELVIS = 0.92;

// smooth-shaded: round shapes, not facets
const matCache = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: number, rough = 0.8) => {
  const k = `${color}:${rough}`;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }); matCache.set(k, m); }
  return m;
};

// the outline: the back faces of each part, pushed out a little along the normals, in dark ink
let outlineMat: THREE.MeshBasicMaterial | null = null;
function inkMaterial() {
  if (outlineMat) return outlineMat;
  outlineMat = new THREE.MeshBasicMaterial({ color: 0x14171c, side: THREE.BackSide });
  outlineMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.014;');
  };
  return outlineMat;
}

function numberTexture(n: number, color: string) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = 'bold 96px "Space Grotesk", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makePlayer(kit: Kit): PlayerModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = PELVIS;
  root.add(body);
  const outlined: THREE.Mesh[] = [];
  const details: THREE.Object3D[] = [];
  const detail = <T extends THREE.Object3D>(o: T) => { details.push(o); return o; };
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, ink = true) => {
    const mesh = new THREE.Mesh(geo, m);
    if (ink) outlined.push(mesh);
    return mesh;
  };

  const shortsLum = new THREE.Color(kit.shorts).getHSL({ h: 0, s: 0, l: 0 }).l;
  const trimCol = kit.trim ?? (shortsLum < 0.25 ? 0xf2f2f2 : kit.shorts);
  const shirt = mat(kit.shirt, 0.72), socks = mat(kit.socks), trim = mat(trimCol, 0.7);
  // cloth reads better smooth-shaded; double-sided so you never see inside a leg opening
  const shortsSoft = new THREE.MeshStandardMaterial({ color: kit.shorts, roughness: 0.85, side: THREE.DoubleSide });
  const shortsBand = mat(new THREE.Color(kit.shorts).multiplyScalar(0.8).getHex(), 0.85);
  const skin = mat(kit.skin, 0.65), hair = mat(kit.hair, 0.9), boot = mat(kit.boots ?? 0x14171c, 0.45);
  const dark = mat(0x1a1410, 0.5);

  // ---------- legs ----------
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(0.11 * side, -0.02, 0);
    const thigh = part(new THREE.CapsuleGeometry(0.075, 0.26, 3, 10), skin);
    thigh.position.y = -0.22;
    // short leg: a loose, slightly flared tube from the hip down to mid-thigh
    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.22, 14, 1, true), shortsSoft);
    shortLeg.position.set(0.012 * side, -0.1, 0);
    shortLeg.rotation.z = 0.06 * side;
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    const shin = part(new THREE.CapsuleGeometry(0.068, 0.3, 3, 10), socks);
    shin.position.y = -0.2;
    // the sock top, turned over in the trim colour
    const band = detail(new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.05, 14), trim));
    band.position.y = -0.04;
    // a rounded boot, not a brick
    const b = part(new THREE.CapsuleGeometry(0.058, 0.16, 3, 8), boot, false);
    b.rotation.x = Math.PI / 2;
    b.scale.set(1.05, 1, 0.78);
    b.position.set(0, -0.415, 0.05);
    knee.add(shin, band, b);
    hip.add(thigh, shortLeg, knee);
    return { hip, knee };
  };
  const L = makeLeg(-1), R = makeLeg(1);

  // waist of the shorts: rounded, a little wider at the bottom
  const pelvis = part(new THREE.CylinderGeometry(0.17, 0.205, 0.2, 18), shortsSoft);
  pelvis.scale.z = 0.72;
  pelvis.position.y = 0.02;
  const waistband = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.03, 18), shortsBand);
  waistband.scale.z = 0.72;
  waistband.position.y = 0.11;

  // ---------- upper body ----------
  const chest = new THREE.Group();
  chest.position.y = 0.1;
  const torso = part(new THREE.CapsuleGeometry(0.17, 0.26, 6, 16), shirt);
  torso.position.y = 0.22;
  torso.scale.set(1.25, 1, 0.8);
  chest.add(torso);
  // collar and a crest on the chest
  const collar = detail(new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.02, 8, 18), trim));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.455;
  const crest = detail(new THREE.Mesh(new THREE.CircleGeometry(0.028, 14), trim));
  crest.position.set(-0.075, 0.33, 0.137);
  chest.add(collar, crest);

  if (kit.number !== undefined) {
    const num = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.24),
      new THREE.MeshBasicMaterial({ map: numberTexture(kit.number, kit.numberColor ?? '#ffffff'), transparent: true }),
    );
    num.position.set(0, 0.25, -0.142);
    num.rotation.y = Math.PI;
    chest.add(num);
  }

  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(0.26 * side, 0.39, 0);
    const sleeve = part(new THREE.CapsuleGeometry(0.07, 0.12, 3, 10), shirt);
    sleeve.position.y = -0.08;
    const cuff = detail(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 14), trim));
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.185;
    const upper = part(new THREE.CapsuleGeometry(0.055, 0.14, 3, 8), skin, false);
    upper.position.y = -0.16;
    const el = new THREE.Group();
    el.position.y = -0.27;
    const fore = part(new THREE.CapsuleGeometry(0.05, 0.17, 3, 8), skin, false);
    fore.position.y = -0.12;
    // keepers wear big gloves
    const hand = part(new THREE.SphereGeometry(kit.gloves !== undefined ? 0.078 : 0.055, 10, 6), kit.gloves !== undefined ? mat(kit.gloves, 0.6) : skin, false);
    hand.position.y = -0.25;
    hand.scale.set(1, 1.15, 0.8);
    el.add(fore, hand);
    sh.add(sleeve, cuff, upper, el);
    return { sh, el };
  };
  const AL = makeArm(-1), AR = makeArm(1);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.1, 12), skin);
  neck.position.y = 0.5;
  const head = new THREE.Group();
  head.position.y = 0.63;
  const skull = part(new THREE.SphereGeometry(0.125, 16, 12), skin);
  skull.scale.set(0.95, 1.05, 1);
  // a face: eyes, brows and a nose (he faces +z)
  for (const sx of [-1, 1]) {
    const eye = detail(new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), dark));
    eye.position.set(0.043 * sx, 0.012, 0.112);
    const brow = detail(new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.011, 0.012), hair));
    brow.position.set(0.045 * sx, 0.042, 0.116);
    brow.rotation.z = -0.12 * sx;
    head.add(eye, brow);
  }
  const nose = detail(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), skin));
  nose.position.set(0, -0.012, 0.126);
  nose.scale.set(0.8, 1, 0.9);
  const ear = (sx: number) => { const e = detail(new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), skin)); e.position.set(0.118 * sx, 0, 0); e.scale.set(0.5, 1, 0.8); return e; };
  head.add(skull, nose, ear(-1), ear(1));
  // hair: five styles
  const style = kit.hairStyle ?? 0;
  if (style === 0 || style === 3) {
    const cap = part(new THREE.SphereGeometry(0.134, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    cap.position.y = 0.015; cap.rotation.x = -0.25;
    head.add(cap);
    if (style === 3) {
      // a quiff: swept up at the front
      const q = part(new THREE.SphereGeometry(0.075, 12, 8), hair);
      q.position.set(0, 0.11, 0.06); q.scale.set(1.3, 0.75, 1.1); q.rotation.x = -0.5;
      head.add(q);
    }
  } else if (style === 1) {
    // a buzz cut: tight to the head, the colour between hair and skin
    const buzz = mat(new THREE.Color(kit.hair).lerp(new THREE.Color(kit.skin), 0.35).getHex(), 0.95);
    const cap = part(new THREE.SphereGeometry(0.129, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), buzz);
    cap.position.y = 0.012; cap.rotation.x = -0.22;
    head.add(cap);
  } else if (style === 2) {
    // curly: a full, rounded top
    // (a fuller cap than the others, faceted so it reads as curls, clear of the face)
    const curlMat = new THREE.MeshStandardMaterial({ color: kit.hair, roughness: 1, flatShading: true });
    const curls = part(new THREE.SphereGeometry(0.158, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), curlMat);
    curls.position.set(0, 0.03, -0.012); curls.rotation.x = -0.3; curls.scale.set(1, 1.12, 1);
    head.add(curls);
  }

  chest.add(AL.sh, AR.sh, neck, head);
  body.add(L.hip, R.hip, pelvis, waistband, chest);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  const inks: THREE.Mesh[] = [];
  if (kit.outline !== false) {
    for (const m of outlined) {
      const ink = new THREE.Mesh(m.geometry, inkMaterial());
      ink.castShadow = false;
      m.add(ink);
      inks.push(ink);
    }
  }
  root.userData.inks = inks;

  root.userData.details = details;
  return {
    root, body, chest, head,
    hipL: L.hip, kneeL: L.knee, hipR: R.hip, kneeR: R.knee,
    shL: AL.sh, elL: AL.el, shR: AR.sh, elR: AR.el,
  };
}

/** the ink outline round a player (off on the low quality setting) */
export function showOutline(m: PlayerModel, on: boolean) {
  if (m.root.userData.inkOn === on) return;
  m.root.userData.inkOn = on;
  for (const o of (m.root.userData.inks as THREE.Object3D[] | undefined) ?? []) o.visible = on;
}

/** the small details (face, collar, cuffs, crest, sock tops) only show up close: from the match camera
 *  you can't see them, and drawing them costs frames */
export function showDetails(m: PlayerModel, on: boolean) {
  if (m.root.userData.detailsOn === on) return;
  m.root.userData.detailsOn = on;
  for (const o of (m.root.userData.details as THREE.Object3D[] | undefined) ?? []) o.visible = on;
}

// ---------------------------------------------------------------------------

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface AnimInput {
  dt: number;
  t: number;
  /** direction the player should face (radians, three.js yaw) */
  yaw: number;
  speed: number;
  /** stride phase from the simulation (advances with distance run) */
  phase: number;
  /** 1 at the start of a kick → 0 at the end */
  kick: number;
  /** winding up a kick: how long the button's been held (0..1) */
  windup?: number;
  /** defending close to the man on the ball: crouched, side-on, arms out (0..1) */
  guard?: number;
  /** standing in a free-kick wall */
  wall?: boolean;
  /** the ball's dead and he's waiting: 'hips' hands on hips, 'knees' bent over, hands on knees */
  rest?: 'hips' | 'knees' | null;
  /** 1 at the start of a dribble touch → 0 */
  touch: number;
  /** 1 at the start of a volley → 0 */
  volley?: number;
  /** 1 at the start of a header → 0 */
  header?: number;
  /** 1 at the start of a sliding tackle → 0 */
  slide?: number;
  /** stumbling: off balance after a missed tackle (0..1) */
  stumble?: number;
  keeper?: { dive: number; holding: boolean; shuffle: number; rushing?: boolean };
  /** throw-in: holding it over his head (0..1 = how far he's arched back to wind up a long one) */
  throwHold?: number | null;
  /** throw-in: 1 at release → 0 at the end of the follow-through */
  throwT?: number;
  /** fouled: 0..1 through the fall (go down, lie there, get up); undefined = not down */
  fallen?: number;
  /** after a goal: how this player reacts, and seconds since the goal */
  celebrate?: { kind: 'scorer' | 'mate' | 'dejected'; t: number } | null;
}

/**
 * Turns simulation state into a pose. Keeps a little state of its own so turns,
 * leans and transitions are smooth instead of snapping.
 */
export class PlayerAnimator {
  private yaw = 0;
  private bank = 0;
  private lean = 0;
  private amp = 0;
  private prevSpeed = 0;
  private started = false;

  constructor(private m: PlayerModel) {}

  update(a: AnimInput) {
    const m = this.m;
    const dt = Math.max(a.dt, 1e-4);
    if (!this.started) { this.yaw = a.yaw; this.started = true; }

    // ---- smooth turning, banking into the turn ----
    const diff = wrap(a.yaw - this.yaw);
    const turn = diff * (1 - Math.exp(-16 * dt));
    this.yaw += turn;
    m.root.rotation.y = this.yaw;
    const turnRate = turn / dt; // rad/s, + = turning to the player's left
    const runAmt = smooth(a.speed / 7.5);
    const bankTarget = clamp(-turnRate * 0.06 * runAmt, -0.4, 0.4);
    this.bank += (bankTarget - this.bank) * (1 - Math.exp(-10 * dt));

    // ---- lean: forward when running, extra when accelerating, back when braking ----
    const acc = (a.speed - this.prevSpeed) / dt;
    this.prevSpeed = a.speed;
    const leanTarget = 0.1 * runAmt + clamp(acc * 0.025, -0.18, 0.2);
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-8 * dt));

    // stride amplitude eases in and out so starting / stopping isn't a pop
    this.amp += (runAmt - this.amp) * (1 - Math.exp(-10 * dt));
    const A = this.amp;
    const ph = a.phase;
    const s = Math.sin(ph), c = Math.cos(ph);

    // ---- run cycle ----
    let hipL = -s * 0.85 * A;
    let hipR = s * 0.85 * A;
    let kneeL = A * (0.15 + 1.05 * Math.max(0, c));
    let kneeR = A * (0.15 + 1.05 * Math.max(0, -c));
    // arms swing from the shoulder opposite the legs: the forward arm bent to about a right angle,
    // hand at chest height; the back arm opening out, hand behind the hip (not both held out in front)
    let shL = s * 0.9 * A + 0.1 * A;
    let shR = -s * 0.9 * A + 0.1 * A;
    let elL = -(0.2 + A * (0.6 + 0.75 * Math.max(0, -s)));
    let elR = -(0.2 + A * (0.6 + 0.75 * Math.max(0, s)));
    let shLz = -0.08 - 0.05 * (1 - A);
    let shRz = 0.08 + 0.05 * (1 - A);
    let bodyY = PELVIS - 0.035 * A + 0.05 * A * Math.abs(c);
    let lean = this.lean;
    const twist = s * 0.2 * A;

    // idle: breathing and a slight sway
    const idle = 1 - A;
    const breathe = Math.sin(a.t * 2.2);
    bodyY += breathe * 0.006 * idle;
    m.chest.rotation.x = breathe * 0.02 * idle;

    // (a turn of the upper arm about its own length: only for hands on hips)
    let twL = 0, twR = 0;
    // ---- jockeying: knees bent, low, side-on to the man on the ball, arms a little out for balance ----
    let sideOn = 0;
    if (a.guard && a.guard > 0) {
      const g = a.guard * (1 - 0.6 * A); // (less of it at a sprint: he's running then, not jockeying)
      kneeL += 0.55 * g; kneeR += 0.55 * g; hipL -= 0.35 * g; hipR -= 0.35 * g;
      bodyY -= 0.12 * g;
      lean += 0.2 * g;
      shLz = lerp(shLz, -0.55, g); shRz = lerp(shRz, 0.55, g);
      elL = lerp(elL, -0.7, g); elR = lerp(elR, -0.7, g);
      sideOn = 0.45 * g;
    }
    // ---- waiting while the ball's dead: hands on hips, or bent over with hands on his knees ----
    if (a.rest && A < 0.25) {
      const r = 1 - A * 4;
      if (a.rest === 'hips') {
        // elbows out to the sides, the upper arm turned so the forearm comes back in to the hip
        shL = lerp(shL, 0.3, r); shR = lerp(shR, 0.3, r); shLz = lerp(shLz, -0.45, r); shRz = lerp(shRz, 0.45, r);
        elL = lerp(elL, -1.25, r); elR = lerp(elR, -1.25, r);
        twL = 1.5 * r; twR = -1.5 * r;
      } else {
        lean = lerp(lean, 0.55, r); bodyY -= 0.1 * r;
        // (the legs stay under him: the hips bend as far as the body leans, the knees a little)
        hipL = lerp(hipL, -0.75, r); hipR = lerp(hipR, -0.75, r); kneeL = lerp(kneeL, 0.5, r); kneeR = lerp(kneeR, 0.5, r);
        shL = lerp(shL, -0.75, r); shR = lerp(shR, -0.75, r); elL = lerp(elL, -0.15, r); elR = lerp(elR, -0.15, r);
        shLz = lerp(shLz, -0.15, r); shRz = lerp(shRz, 0.15, r);
      }
    }
    // ---- in the wall: tall, feet together, hands crossed low in front ----
    if (a.wall && A < 0.3) {
      hipL = -0.04; hipR = 0.04; kneeL = kneeR = 0.06;
      shL = shR = -0.35; elL = elR = -0.55; shLz = 0.45; shRz = -0.45;
      lean = 0.02; bodyY = PELVIS;
    }

    // ---- dribble touch: a quick flick of the leading foot ----
    if (a.touch > 0) {
      const k = Math.sin(Math.PI * (1 - a.touch));
      if (s >= 0) { hipL -= 0.45 * k; kneeL *= 1 - 0.6 * k; }
      else { hipR -= 0.45 * k; kneeR *= 1 - 0.6 * k; }
    }

    // ---- winding up: the kicking leg drawn back while the button is held (your man only) ----
    if (a.windup && a.windup > 0 && !(a.kick > 0)) {
      const w = smooth(Math.min(1, a.windup * 2.5));
      hipR = lerp(hipR, 0.55 + 0.25 * a.windup, w); kneeR = lerp(kneeR, 1.35 + 0.3 * a.windup, w);
      hipL = lerp(hipL, -0.12, w); kneeL = lerp(kneeL, 0.4, w);
      shLz = lerp(shLz, -0.75, w); shRz = lerp(shRz, 0.45, w);
      shL = lerp(shL, -0.35, w); shR = lerp(shR, 0.35, w);
      lean = lerp(lean, -0.1, w);
    }

    // ---- kick: the ball leaves as it starts, so the foot meets it at once: a fast strike from the
    //      drawn-back leg (or the wind-up if the button was held), then the follow-through ----
    if (a.kick > 0) {
      const t = 1 - a.kick;
      let h: number, kn: number;
      if (t < 0.14) { const u = smooth(t / 0.14); h = lerp(0.6, -0.95, u); kn = lerp(1.4, 0.1, u); }
      else if (t < 0.45) { const u = smooth((t - 0.14) / 0.31); h = lerp(-0.95, -1.25, u); kn = lerp(0.1, 0.05, u); }
      else { const u = smooth((t - 0.45) / 0.55); h = lerp(-1.25, -0.2, u); kn = lerp(0.05, 0.3, u); }
      // (in straight away: the strike can't wait for a blend)
      const w = Math.min(1, a.kick * 6);
      hipR = lerp(hipR, h, w); kneeR = lerp(kneeR, kn, w);
      hipL = lerp(hipL, -0.15, w); kneeL = lerp(kneeL, 0.45, w); // planted leg, bent
      shLz = lerp(shLz, -0.9, w); shRz = lerp(shRz, 0.5, w); // arms out for balance
      shL = lerp(shL, -0.3, w); shR = lerp(shR, 0.4, w);
      lean = lerp(lean, t < 0.45 ? -0.12 : 0.1, w);
      bodyY -= 0.05 * w;
    }

    // ---- volley: kicking leg swings up high, body leans back and to the side ----
    if (a.volley && a.volley > 0) {
      const t = 1 - a.volley;
      const w = Math.min(1, a.volley * 5, (1 - a.volley) * 8 + 0.4);
      const swing = t < 0.3 ? lerp(0.4, 0.6, t / 0.3) : lerp(0.6, -1.75, smooth((t - 0.3) / 0.35));
      hipR = lerp(hipR, swing, w); kneeR = lerp(kneeR, t < 0.3 ? 1.2 : 0.1, w);
      hipL = lerp(hipL, -0.1, w); kneeL = lerp(kneeL, 0.3, w);
      shLz = lerp(shLz, -1.2, w); shRz = lerp(shRz, 1.0, w);
      lean = lerp(lean, -0.35, w);
      this.bank = lerp(this.bank, 0.45, w * 0.5);
    }

    // ---- header: spring up, arch back, then snap the head and body forward ----
    let jump = 0;
    if (a.header && a.header > 0) {
      const t = 1 - a.header;
      const w = Math.min(1, a.header * 6, (1 - a.header) * 8 + 0.4);
      jump = Math.sin(Math.PI * clamp(t * 1.1, 0, 1)) * 0.38 * w;
      const nod = t < 0.35 ? lerp(0, -0.3, t / 0.35) : lerp(-0.3, 0.6, smooth((t - 0.35) / 0.3));
      lean = lerp(lean, nod, w);
      hipL = lerp(hipL, 0.25, w); hipR = lerp(hipR, 0.35, w);
      kneeL = lerp(kneeL, 0.9, w); kneeR = lerp(kneeR, 1.0, w);
      shL = lerp(shL, -0.3, w); shR = lerp(shR, -0.3, w);
      shLz = lerp(shLz, -1.1, w); shRz = lerp(shRz, 1.1, w);
      elL = lerp(elL, -0.9, w); elR = lerp(elR, -0.9, w);
    }

    // ---- sliding tackle: down on the hip, leading leg straight out at the ball ----
    if (a.slide && a.slide > 0) {
      const w = Math.min(1, a.slide * 4, (1 - a.slide) * 10 + 0.2);
      // the body leans well back, so the hips only need a little forward swing to put the leg flat
      hipR = lerp(hipR, -0.8, w); kneeR = lerp(kneeR, 0.05, w);
      hipL = lerp(hipL, -0.05, w); kneeL = lerp(kneeL, 1.55, w);
      shL = lerp(shL, 0.7, w); shR = lerp(shR, 0.2, w); shLz = lerp(shLz, -0.6, w); shRz = lerp(shRz, 0.5, w);
      lean = lerp(lean, -0.75, w);
      bodyY = lerp(bodyY, PELVIS * 0.3, w);
      this.bank = lerp(this.bank, -0.35, w);
    }
    // ---- off balance: arms flung out, leaning the wrong way ----
    if (a.stumble && a.stumble > 0) {
      const w = a.stumble;
      shLz = lerp(shLz, -1.1, w); shRz = lerp(shRz, 1.1, w);
      lean = lerp(lean, -0.25, w);
      this.bank = lerp(this.bank, Math.sin(a.t * 9) * 0.25, w * 0.4);
    }

    // ---- throw-in: both hands on the ball behind the head, then over the top and follow through ----
    const holding = a.throwHold !== undefined && a.throwHold !== null;
    if (holding || (a.throwT && a.throwT > 0)) {
      let sh = -2.85, el = -0.6, ln = 0.02;
      if (holding) {
        const wind = a.throwHold!;
        sh = -2.9 - 0.45 * wind; el = -0.6 - 0.9 * wind; ln = -0.28 * wind;
      } else {
        const t = 1 - a.throwT!;
        if (t < 0.25) { const u = smooth(t / 0.25); sh = lerp(-2.9, -3.35, u); el = lerp(-0.6, -1.5, u); ln = lerp(0, -0.25, u); }
        else if (t < 0.55) { const u = smooth((t - 0.25) / 0.3); sh = lerp(-3.35, -1.35, u); el = lerp(-1.5, -0.1, u); ln = lerp(-0.25, 0.28, u); }
        else { const u = smooth((t - 0.55) / 0.45); sh = lerp(-1.35, -0.6, u); el = lerp(-0.1, -0.35, u); ln = lerp(0.28, 0.12, u); }
      }
      shL = shR = sh; elL = elR = el;
      shLz = 0.3; shRz = -0.3; // hands come together on the ball
      // feet together on the line, one a little forward
      hipL = -0.12; hipR = 0.12; kneeL = 0.12; kneeR = 0.18;
      lean = ln; bodyY = PELVIS - 0.01;
    }

    // ---- after a goal: the scorer's aeroplane, team-mates' fist pumps, the other side's hands on heads ----
    if (a.celebrate) {
      const c = a.celebrate;
      const w = Math.min(1, c.t * 4, Math.max(0, (2.2 - c.t) * 3));
      if (c.kind === 'scorer') {
        // arms straight out like wings, swooping side to side
        const sw = Math.sin(c.t * 3.2);
        shL = lerp(shL, 0, w); shR = lerp(shR, 0, w);
        shLz = lerp(shLz, -1.5, w); shRz = lerp(shRz, 1.5, w);
        elL = lerp(elL, -0.05, w); elR = lerp(elR, -0.05, w);
        this.bank = lerp(this.bank, sw * 0.35, w * 0.6);
        lean = lerp(lean, 0.05, w);
      } else if (c.kind === 'mate') {
        // one arm punching the air, in time
        const pump = 0.5 + 0.5 * Math.sin(c.t * 9 + (a.t % 1) * 6);
        shR = lerp(shR, -2.4 - 0.5 * pump, w); elR = lerp(elR, -0.9 + 0.7 * pump, w); shRz = lerp(shRz, 0.15, w);
        shL = lerp(shL, -0.4, w); elL = lerp(elL, -1.6, w); // other fist clenched at the chest
      } else {
        // both hands on top of the head, head bowed a little
        shL = lerp(shL, -2.95, w); shR = lerp(shR, -2.95, w);
        elL = lerp(elL, -1.85, w); elR = lerp(elR, -1.85, w);
        shLz = lerp(shLz, 0.55, w); shRz = lerp(shRz, -0.55, w);
        lean = lerp(lean, 0.12, w);
      }
    }

    // ---- fouled: down on his back, a moment on the floor, back up ----
    if (a.fallen !== undefined && a.fallen < 1) {
      const f = a.fallen;
      const down = smooth(f / 0.18) * (1 - smooth((f - 0.7) / 0.3));
      hipL = lerp(hipL, 0.1, down); hipR = lerp(hipR, -0.35, down);
      kneeL = lerp(kneeL, 0.25, down); kneeR = lerp(kneeR, 1.1, down); // one knee up, as if holding it
      shL = lerp(shL, -0.6, down); shR = lerp(shR, 0.2, down);
      shLz = lerp(shLz, -1.0, down); shRz = lerp(shRz, 0.9, down);
      elL = lerp(elL, -0.3, down); elR = lerp(elR, -1.2, down);
      lean = lerp(lean, -1.45, down);
      // the pelvis drops as the body tips back, so the feet stay on the grass on the way down and up
      bodyY = Math.min(bodyY, Math.max(PELVIS * 0.2, PELVIS * Math.cos(lean) * 0.97));
      this.bank = lerp(this.bank, 0, down);
    }

    // ---- goalkeeper overrides ----
    if (a.keeper) {
      const kp = a.keeper;
      if (kp.dive !== 0) {
        // fully stretched, arms overhead
        hipL = 0.15; hipR = -0.25; kneeL = 0.3; kneeR = 0.1;
        shL = shR = -2.9; elL = elR = -0.1; shLz = -0.15; shRz = 0.15;
        lean = 0; bodyY = PELVIS;
      } else if (kp.holding) {
        // ball tucked into the chest, forearms wrapped underneath, standing tall
        shL = shR = -0.15; elL = elR = -1.42; shLz = 0.38; shRz = -0.38; // forearms level, under the ball
        hipL = hipR = 0; kneeL = kneeR = 0.08; lean = 0.04; bodyY = PELVIS;
      } else if (kp.rushing) {
        // coming off his line: an ordinary run, arms a little wider
        shLz -= 0.15; shRz += 0.15;
      } else {
        // ready stance: crouched, knees bent, hands out in front; little side-steps when shuffling
        const step = Math.sin(a.phase) * 0.25 * kp.shuffle;
        hipL = -0.5 + step; hipR = -0.5 - step; kneeL = kneeR = 0.95;
        shL = shR = -0.75; elL = elR = -0.55; shLz = -0.45; shRz = 0.45;
        lean = 0.35; bodyY = PELVIS - 0.16;
      }
    }

    m.hipL.rotation.x = hipL; m.kneeL.rotation.x = kneeL;
    m.hipR.rotation.x = hipR; m.kneeR.rotation.x = kneeR;
    m.shL.rotation.x = shL; m.shL.rotation.z = shLz; m.elL.rotation.x = elL; m.shL.rotation.y = twL;
    m.shR.rotation.x = shR; m.shR.rotation.z = shRz; m.elR.rotation.x = elR; m.shR.rotation.y = twR;
    m.body.position.y = bodyY + jump;
    m.body.rotation.x = lean;
    m.body.rotation.z = this.bank;
    m.root.rotation.y = this.yaw + sideOn;
    m.chest.rotation.y = twist;
    m.head.rotation.y = -twist * 0.8; // head stays steady while the shoulders swing
  }
}

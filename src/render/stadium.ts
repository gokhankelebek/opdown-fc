// The stadium around the pitch: four stands full of fans who react to the game, floodlights in the
// corners, a sky, and the weather (rain or snow falling). Three looks for the time of day (day,
// sunset, night under the floodlights) are set from the scene; see GameScene.setLook.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALF_L, HALF_W } from '../sim/constants';
import type { World } from '../sim/world';

export type TimeOfDay = 'day' | 'sunset' | 'night';
export type Weather = 'clear' | 'rain' | 'snow';

// stands: the front row starts this far behind the lines (the boards are at 4.5 m)
const FRONT = 8;
const ROWS = 16;
const ROW_D = 0.85; // each row's depth
const RISE = 0.42; // and how much higher than the one in front
const WALL = 1.3; // the front wall, so the first row looks over the boards
const SEAT = 0.6; // seat spacing
const DEPTH = ROWS * ROW_D;
/** where the four floodlight pylons stand (in the corners, between the stands) */
const PYLON = { x: HALF_W + FRONT + DEPTH * 0.5, y: HALF_L + FRONT + DEPTH * 0.5, h: 34 };
export const PYLONS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => ({ x: sx * PYLON.x, y: sy * PYLON.y }));

/** a tiny seeded random, so the crowd is the same every time */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * The fans, as a sheet of little pictures: front views and back views (for the stand behind the
 * near goal, which you see from behind), arms down and arms up, two variants each. The shirt is
 * drawn pure white: the shader dyes it each fan's colour.
 */
function fanAtlas() {
  const CW = 64, CH = 96;
  const c = document.createElement('canvas');
  c.width = CW * 8; c.height = CH;
  const g = c.getContext('2d')!;
  const skins = ['#d8a47c', '#8d5a3b'];
  const hairs = ['#2a1c12', '#c9a15a'];
  const draw = (col: number, back: boolean, up: boolean, v: number) => {
    const x0 = col * CW, cx = x0 + CW / 2;
    const skin = skins[v], hair = hairs[v];
    const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    // arms
    g.fillStyle = '#ffffff';
    if (up) {
      // both arms straight up in a V, fists at the top
      g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - 12, 42); g.lineTo(cx - 23, 10); g.moveTo(cx + 12, 42); g.lineTo(cx + 23, 10); g.stroke();
      g.fillStyle = skin;
      g.beginPath(); g.arc(cx - 24, 7, 5.5, 0, 7); g.fill();
      g.beginPath(); g.arc(cx + 24, 7, 5.5, 0, 7); g.fill();
    } else {
      g.fillStyle = '#ffffff'; rr(cx - 23, 40, 10, 34, 5); rr(cx + 13, 40, 10, 34, 5);
      g.fillStyle = skin;
      g.beginPath(); g.arc(cx - 18, 77, 5, 0, 7); g.fill();
      g.beginPath(); g.arc(cx + 18, 77, 5, 0, 7); g.fill();
    }
    // body: the shirt (a jacket over it for the second variant)
    g.fillStyle = '#ffffff'; rr(cx - 16, 36, 32, 60, 9);
    if (v === 1 && !back) { g.fillStyle = '#3b3f47'; rr(cx - 16, 36, 9, 60, 6); rr(cx + 7, 36, 9, 60, 6); }
    // head
    g.fillStyle = back ? hair : skin;
    g.beginPath(); g.arc(cx, 24, 12, 0, 7); g.fill();
    if (!back) {
      g.fillStyle = hair; g.beginPath(); g.arc(cx, 21, 12.5, Math.PI * 1.05, Math.PI * 1.95); g.fill();
      g.fillStyle = '#1b1b1f'; g.fillRect(cx - 5, 24, 3, 3); g.fillRect(cx + 2, 24, 3, 3);
      // the open mouth of someone shouting
      if (up) { g.fillStyle = '#5a1f1f'; g.beginPath(); g.ellipse(cx, 31, 3, 2.6, 0, 0, 7); g.fill(); }
    } else {
      g.fillStyle = skin; g.fillRect(cx - 4, 33, 8, 4); // the neck
    }
  };
  // columns: front down v0, front down v1, front up v0, front up v1, then the same from behind
  for (const back of [false, true]) for (const up of [false, true]) for (const v of [0, 1]) {
    draw((back ? 4 : 0) + (up ? 2 : 0) + v, back, up, v);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

const CROWD_VS = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float uTime, uHome, uAway, uWave, uWaveAng;
  attribute vec3 iPos;
  attribute vec3 iCol;
  attribute vec4 iRnd;   // phase, variant, away fan (0/1), where round the ground (0..1)
  attribute vec2 iDir;   // which way he faces (yaw) and how far his picture leans back (signed)
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float ex = mix(uHome, uAway, iRnd.z);
    // a Mexican wave: a band that travels round the ground
    float d = abs(fract(iRnd.w - uWaveAng + 0.5) - 0.5);
    float wave = uWave * smoothstep(0.04, 0.0, d);
    float e = clamp(max(ex, wave), 0.0, 1.0);
    float r = fract(iRnd.x * 17.13);
    // arms up: the more excited, the more of them (and everyone in the wave)
    float up = step(1.0 - e, r * 0.9 + 0.05) * step(0.12, e);
    float jump = e * max(0.0, sin(uTime * (7.0 + r * 4.0) + iRnd.x * 40.0)) * (0.18 + 0.25 * r) * step(0.3, e)
               + wave * 0.5 + 0.025 * sin(uTime * 1.3 + iRnd.x * 20.0);
    float back = step(iDir.y, 0.0);
    float col = floor(iRnd.y * 1.999) + up * 2.0 + back * 4.0;
    vUv = vec2((uv.x + col) / 8.0, uv.y);
    vCol = iCol;
    // the picture stands on its seat and leans (back, so you see its face from up high)
    float a = abs(iDir.y) * (back > 0.5 ? -1.0 : 1.0);
    vec3 p = vec3(position.x, position.y * cos(a), -position.y * sin(a));
    float cy = cos(iDir.x), sy = sin(iDir.x);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    p += iPos + vec3(0.0, jump, 0.0);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const CROWD_FS = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D map;
  uniform vec3 uLight;
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < 0.5) discard;
    // (the small mip levels blend the picture with the transparent black round it: undo that first)
    vec3 rgb = min(t.rgb / t.a, vec3(1.0));
    float white = smoothstep(0.78, 0.95, min(rgb.r, min(rgb.g, rgb.b)));
    vec3 c = mix(rgb, vCol * (0.75 + 0.25 * rgb.r), white) * uLight;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** falling rain (streaks) or snow (flakes), drawn round the camera by the GPU alone */
function precipitation(kind: 'rain' | 'snow') {
  const N = kind === 'rain' ? 2600 : 2000;
  const r = rng(kind === 'rain' ? 7 : 11);
  const seeds = new Float32Array(N * (kind === 'rain' ? 2 : 1) * 4);
  const ends = new Float32Array(N * (kind === 'rain' ? 2 : 1));
  for (let i = 0; i < N; i++) {
    const s = [r(), r(), r(), r()];
    if (kind === 'rain') {
      seeds.set(s, i * 8); seeds.set(s, i * 8 + 4);
      ends[i * 2] = 0; ends[i * 2 + 1] = 1;
    } else { seeds.set(s, i * 4); ends[i] = 0; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ends.length * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
  const uniforms = {
    uTime: { value: 0 }, uCentre: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(kind === 'rain' ? 0xcfdcff : 0xffffff) },
    uAlpha: { value: kind === 'rain' ? 0.38 : 0.75 }, uPx: { value: 1 },
  };
  const vs = /* glsl */ `
    uniform float uTime, uPx; uniform vec3 uCentre;
    attribute vec4 aSeed; attribute float aEnd;
    varying float vFade;
    void main() {
      ${kind === 'rain' ? `
        float H = 22.0;
        float y = H - mod(aSeed.z * H + uTime * (17.0 + aSeed.w * 6.0), H);
        vec3 p = vec3(uCentre.x + (aSeed.x - 0.5) * 64.0, y, uCentre.z + (aSeed.y - 0.5) * 64.0);
        p += aEnd * vec3(0.12, 0.75, 0.06);      // a streak, slanted a little by the wind
        p.x += (H - y) * 0.06;
      ` : `
        // (kept below 11 m: the camera is 30 m up, so no flake comes close enough to the lens to
        //  turn into a big white blob over the play)
        float H = 11.0;
        float y = H - mod(aSeed.z * H + uTime * (1.1 + aSeed.w * 0.7), H);
        vec3 p = vec3(uCentre.x + (aSeed.x - 0.5) * 64.0, y, uCentre.z + (aSeed.y - 0.5) * 64.0);
        p.x += sin(uTime * (0.6 + aSeed.w) + aSeed.x * 30.0) * 0.7;
        p.z += cos(uTime * (0.5 + aSeed.z) + aSeed.y * 30.0) * 0.5;
      `}
      vFade = smoothstep(0.0, 1.5, y);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      ${kind === 'snow' ? 'gl_PointSize = min(uPx * (1.6 + aSeed.w * 1.6) * 46.0 / -mv.z, 6.0 * uPx);' : ''}
    }`;
  const fs = /* glsl */ `
    uniform vec3 uColor; uniform float uAlpha; varying float vFade;
    void main() {
      ${kind === 'snow' ? 'vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.2, length(q));' : 'float a = 1.0;'}
      gl_FragColor = vec4(uColor, uAlpha * a * vFade);
      #include <colorspace_fragment>
    }`;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false });
  const obj = kind === 'rain' ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat);
  obj.frustumCulled = false;
  obj.renderOrder = 20;
  return { obj, uniforms };
}

export class Stadium {
  readonly group = new THREE.Group();
  private crowdUniforms: Record<string, THREE.IUniform>;
  private glows: THREE.Sprite[] = [];
  private lampMats: THREE.MeshStandardMaterial[] = [];
  private nightShadows: THREE.InstancedMesh;
  private sky: THREE.Mesh;
  private skyUniforms: Record<string, THREE.IUniform>;
  private rain = precipitation('rain');
  private snow = precipitation('snow');
  private standMat: THREE.MeshStandardMaterial;
  // how worked up each set of fans is
  private home = 0;
  private away = 0;
  private homeHold = 0;
  private awayHold = 0;
  private calm = 0;
  private waveT = -1;
  private seen = { goals: 0, against: 0, shots: 0, oppShots: 0 };
  night = false;
  private crowdN = 0;
  private crowdGeo!: THREE.InstancedBufferGeometry;

  /** quality: how much of the crowd is drawn, and how much rain or snow */
  setQuality(q: 'low' | 'medium' | 'high') {
    const f = { low: 0.3, medium: 0.65, high: 1 }[q];
    this.crowdGeo.instanceCount = Math.round(this.crowdN * f);
    for (const p of [this.rain, this.snow]) {
      const g = p.obj.geometry;
      const total = g.getAttribute('aEnd').count;
      const per = p.obj instanceof THREE.LineSegments ? 2 : 1;
      g.setDrawRange(0, Math.round((total / per) * (q === 'low' ? 0.4 : q === 'medium' ? 0.7 : 1)) * per);
    }
  }

  constructor(private dotTex: THREE.Texture) {
    this.standMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    this.buildStands();
    this.crowdUniforms = this.buildCrowd();
    this.buildPylons();

    // the sky: a big dome, darker overhead
    this.skyUniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(320, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top, horizon; varying float h; void main(){ gl_FragColor = vec4(mix(horizon, top, smoothstep(-0.05, 0.6, h)), 1.0);\n#include <colorspace_fragment>\n}',
      }),
    );
    this.sky.renderOrder = -10;
    this.group.add(this.sky);

    // under the floodlights everyone has four faint shadows, one from each corner
    const sh = new THREE.PlaneGeometry(1, 1);
    sh.rotateX(-Math.PI / 2);
    this.nightShadows = new THREE.InstancedMesh(sh, new THREE.MeshBasicMaterial({ map: dotTex, color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false }), 30 * 4);
    this.nightShadows.frustumCulled = false;
    this.nightShadows.count = 0;
    this.group.add(this.nightShadows, this.rain.obj, this.snow.obj);
  }

  // ---- building ----

  /** one stand along a side: rows of steps (seats in the club colours, empty ones show), a back wall */
  private buildStands() {
    const geos: THREE.BufferGeometry[] = [];
    const seatA = new THREE.Color(0x2a57a8), seatB = new THREE.Color(0x3b4250), concrete = new THREE.Color(0x6c727b), wall = new THREE.Color(0x1d2229);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: THREE.Color) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      g.translate(x, y, z);
      const n = g.getAttribute('position').count;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    };
    // built facing +z (towards the pitch), front edge at z=0, then turned into place
    const side = (len: number, rot: number, dist: number) => {
      const part: THREE.BufferGeometry[] = [];
      part.push(box(len, WALL, 0.3, 0, WALL / 2, -0.15, wall));
      for (let r = 0; r < ROWS; r++) {
        const top = WALL + (r + 1) * RISE;
        // each step is a block from the ground to its tread
        part.push(box(len, top, ROW_D, 0, top / 2, -(r + 0.5) * ROW_D, r % 2 ? seatB : r < 2 ? concrete : seatA));
      }
      // a high back wall with a coloured band, and the roof's edge
      const back = WALL + ROWS * RISE;
      part.push(box(len, back + 4, 0.6, 0, (back + 4) / 2, -DEPTH - 0.3, wall));
      part.push(box(len, 0.6, 0.62, 0, back + 2.5, -DEPTH - 0.3, seatA));
      const g = mergeGeometries(part)!;
      g.rotateY(rot);
      const v = new THREE.Vector3(0, 0, -dist).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      g.translate(v.x, 0, v.z);
      geos.push(g);
    };
    const endLen = 2 * (HALF_W + FRONT), sideLen = 2 * (HALF_L + FRONT);
    side(endLen, 0, HALF_L + FRONT); // the far end (three -z is up the pitch)
    side(endLen, Math.PI, HALF_L + FRONT); // behind your goal
    side(sideLen, -Math.PI / 2, HALF_W + FRONT); // right
    side(sideLen, Math.PI / 2, HALF_W + FRONT); // left
    // the corners: concrete blocks the pylons stand on
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const g = box(DEPTH, WALL + 2, DEPTH, sx * (HALF_W + FRONT + DEPTH / 2), (WALL + 2) / 2, sz * (HALF_L + FRONT + DEPTH / 2), concrete);
      geos.push(g);
    }
    const mesh = new THREE.Mesh(mergeGeometries(geos)!, this.standMat);
    mesh.castShadow = true; // (it throws its shadow on the pitch at sunset; it doesn't need to receive any)
    this.group.add(mesh);
  }

  /** about ten thousand fans: blue for us, an orange block of Rovers fans at the far end */
  private buildCrowd() {
    const r = rng(2026);
    const pos: number[] = [], col: number[] = [], rnd: number[] = [], dir: number[] = [];
    const home = new THREE.Color(0x2f6fd8), away = new THREE.Color(0xf08a24);
    const others = [0x1d2229, 0x3b4250, 0xe8e8e8, 0x8a2a2a, 0x26467a, 0x51606e, 0x6b4a2f].map((h) => new THREE.Color(h));
    const stand = (len: number, rot: number, dist: number, backView: boolean, awayFrom: number, awayTo: number) => {
      const lean = backView ? -0.55 : 0.6;
      const ax = new THREE.Vector3(0, 1, 0);
      for (let row = 0; row < ROWS; row++) {
        const z = -(row + 0.25) * ROW_D, y = WALL + (row + 1) * RISE;
        for (let s = -len / 2 + SEAT / 2; s < len / 2; s += SEAT) {
          if (r() < 0.12) continue; // an empty seat
          const p = new THREE.Vector3(s + (r() - 0.5) * 0.12, y, z).add(new THREE.Vector3(0, 0, -dist)).applyAxisAngle(ax, rot);
          pos.push(p.x, p.y, p.z);
          const isAway = s > awayFrom && s < awayTo;
          const c = r() < 0.68 ? (isAway ? away : home) : others[Math.floor(r() * others.length)];
          col.push(c.r, c.g, c.b);
          const ang = Math.atan2(p.z, p.x) / (Math.PI * 2) + 0.5;
          rnd.push(r(), r(), isAway ? 1 : 0, ang);
          dir.push(rot + (r() - 0.5) * 0.25, lean);
        }
      }
    };
    const endLen = 2 * (HALF_W + FRONT), sideLen = 2 * (HALF_L + FRONT);
    stand(endLen, 0, HALF_L + FRONT, false, -endLen / 2, -endLen / 2 + 26); // far end, the Rovers fans on the left
    stand(endLen, Math.PI, HALF_L + FRONT, true, 1e9, 1e9);
    stand(sideLen, -Math.PI / 2, HALF_W + FRONT, false, 1e9, 1e9);
    stand(sideLen, Math.PI / 2, HALF_W + FRONT, false, 1e9, 1e9);

    // shuffle the fans, so that drawing only the first part of the list thins the crowd evenly
    // everywhere (the low quality setting) instead of emptying whole stands
    const n = pos.length / 3;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const pick = (a: number[], k: number) => { const o: number[] = []; for (const i of order) for (let c = 0; c < k; c++) o.push(a[i * k + c]); return o; };
    pos.splice(0, pos.length, ...pick(pos, 3)); col.splice(0, col.length, ...pick(col, 3));
    rnd.splice(0, rnd.length, ...pick(rnd, 4)); dir.splice(0, dir.length, ...pick(dir, 2));
    this.crowdN = n;
    const quad = new THREE.PlaneGeometry(0.66, 1.05);
    quad.translate(0, 0.47, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(col), 3));
    geo.setAttribute('iRnd', new THREE.InstancedBufferAttribute(new Float32Array(rnd), 4));
    geo.setAttribute('iDir', new THREE.InstancedBufferAttribute(new Float32Array(dir), 2));
    geo.instanceCount = pos.length / 3;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null }, uTime: { value: 0 }, uHome: { value: 0 }, uAway: { value: 0 },
      uWave: { value: 0 }, uWaveAng: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) },
    }]);
    uniforms.map.value = fanAtlas();
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: CROWD_VS, fragmentShader: CROWD_FS, fog: true, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    this.crowdGeo = geo;
    this.group.add(mesh);
    return uniforms;
  }

  /** four pylons in the corners, each with a bank of lamps angled at the pitch */
  private buildPylons() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#20242b'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
      const x = 16 + i * 32, y = 16 + j * 32;
      const gr = g.createRadialGradient(x, y, 0, x, y, 13);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#fff4dc'); gr.addColorStop(1, '#8d8f94');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.5, metalness: 0.4 });
    for (const pp of PYLONS) {
      const grp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.7, PYLON.h, 10), steel);
      pole.position.y = PYLON.h / 2;
      pole.castShadow = true;
      grp.add(pole);
      const lampMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2, roughness: 0.4 });
      this.lampMats.push(lampMat);
      const head = new THREE.Mesh(new THREE.BoxGeometry(7, 3.5, 0.6), [steel, steel, steel, steel, lampMat, steel]);
      head.position.y = PYLON.h + 1;
      // turned to face the centre spot, tipped down at it
      head.lookAt(new THREE.Vector3(-pp.x, 0, pp.y));
      grp.add(head);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dotTex, color: 0xfff1d6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
      glow.scale.setScalar(22);
      glow.position.y = PYLON.h + 1;
      glow.renderOrder = 15;
      this.glows.push(glow);
      grp.add(glow);
      grp.position.set(pp.x, 0, -pp.y);
      this.group.add(grp);
    }
  }

  // ---- the look ----

  setLook(time: TimeOfDay, weather: Weather, sky: { top: number; horizon: number }, light: THREE.Color) {
    this.night = time === 'night';
    (this.skyUniforms.top.value as THREE.Color).setHex(sky.top);
    (this.skyUniforms.horizon.value as THREE.Color).setHex(sky.horizon);
    (this.crowdUniforms.uLight.value as THREE.Color).copy(light);
    for (const m of this.lampMats) m.emissiveIntensity = this.night ? 3 : time === 'sunset' ? 1 : 0.2;
    for (const gl of this.glows) gl.material.opacity = this.night ? 0.85 : time === 'sunset' ? 0.25 : 0;
    this.standMat.color.setScalar(this.night ? 0.32 : time === 'sunset' ? 0.85 : 1);
    if (weather === 'snow') this.standMat.color.multiplyScalar(1.1);
    this.rain.obj.visible = weather === 'rain';
    this.snow.obj.visible = weather === 'snow';
    this.rain.uniforms.uAlpha.value = this.night ? 0.3 : 0.34;
  }

  /** what a wet pitch reflects: the sky, and at night the four banks of floodlights */
  envScene(): THREE.Scene {
    const sc = new THREE.Scene();
    sc.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    if (this.night) for (const pp of PYLONS) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.96, 0.88).multiplyScalar(2) }));
      lamp.position.set(pp.x, PYLON.h, -pp.y);
      sc.add(lamp);
    }
    return sc;
  }

  // ---- every frame ----

  update(w: World, dt: number, t: number, centre: THREE.Vector3, people: { x: number; y: number }[], pxRatio: number) {
    this.sky.position.copy(centre);
    for (const p of [this.rain, this.snow]) { p.uniforms.uTime.value = t; p.uniforms.uCentre.value.copy(centre); }
    this.snow.uniforms.uPx.value = pxRatio * (innerHeight / 760);

    // the crowd: goals and chances (from the counts, so nothing is missed between frames)
    const s = this.seen;
    if (w.goals < s.goals || w.against < s.against) { s.goals = w.goals; s.against = w.against; s.shots = w.shots; s.oppShots = w.oppShots; }
    if (w.goals > s.goals) { this.homeHold = 6; this.away = 0; }
    if (w.against > s.against) { this.awayHold = 6; this.home = 0; }
    if (w.shots > s.shots) this.home = Math.max(this.home, 0.8);
    if (w.oppShots > s.oppShots) this.away = Math.max(this.away, 0.8);
    s.goals = w.goals; s.against = w.against; s.shots = w.shots; s.oppShots = w.oppShots;
    this.homeHold -= dt; this.awayHold -= dt;
    // the build-up: the ball in the last 25 m gets them on their feet
    const b = w.ball;
    const homeWant = this.homeHold > 0 ? 1 : b.y > HALF_L - 25 && w.lastTouch === 'us' ? 0.35 : 0.04;
    const awayWant = this.awayHold > 0 ? 1 : b.y < -HALF_L + 25 && w.lastTouch === 'them' ? 0.35 : 0.04;
    const ease = (v: number, want: number) => (want > v ? v + (want - v) * Math.min(1, dt * 3) : v + (want - v) * Math.min(1, dt * 0.7));
    this.home = ease(this.home, homeWant);
    this.away = ease(this.away, awayWant);
    // a long quiet spell: somebody starts a Mexican wave
    this.calm = this.home < 0.2 && this.away < 0.2 ? this.calm + dt : 0;
    if (this.waveT < 0 && this.calm > 30) this.waveT = 0;
    if (this.waveT >= 0) {
      this.waveT += dt;
      if (this.waveT > 16 || this.home > 0.3 || this.away > 0.3) { this.waveT = -1; this.calm = 0; }
    }
    const u = this.crowdUniforms;
    u.uTime.value = t; u.uHome.value = this.home; u.uAway.value = this.away;
    u.uWave.value = this.waveT >= 0 ? Math.min(1, this.waveT, (16 - this.waveT) * 0.5) : 0;
    u.uWaveAng.value = this.waveT >= 0 ? this.waveT / 9 : 0;

    // four shadows each under the floodlights
    const ns = this.nightShadows;
    if (this.night) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3();
      let i = 0;
      for (const p of people) for (const py of PYLONS) {
        if (i >= ns.instanceMatrix.count) break;
        const dx = p.x - py.x, dy = p.y - py.y, l = Math.hypot(dx, dy) || 1;
        const ang = Math.atan2(dx / l, -dy / l);
        q.setFromAxisAngle(v.set(0, 1, 0), ang);
        sc.set(0.55, 1, 2.6);
        m.compose(v.set(p.x + (dx / l) * 1.1, 0.012, -(p.y + (dy / l) * 1.1)), q, sc);
        ns.setMatrixAt(i++, m);
      }
      ns.count = i;
      ns.instanceMatrix.needsUpdate = true;
    } else ns.count = 0;
  }
}

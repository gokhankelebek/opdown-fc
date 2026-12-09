// A row of players in chosen poses, seen from the side: for checking the animation.
// ?set=run (run cycle at sprint speed) | kick (the kick timeline) | jog
import * as THREE from 'three';
import { makePlayer, PlayerAnimator, type AnimInput } from '../src/render/playerModel';

const set = new URLSearchParams(location.search).get('set') ?? 'run';
const W = 1600, H = 420;
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true });
r.setSize(W, H);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc7e8);
scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 8, 6); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.MeshLambertMaterial({ color: 0x4a9a3a })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
const N = 8;
const frames: Partial<AnimInput>[] = [];
for (let i = 0; i < N; i++) {
  if (set === 'run') frames.push({ speed: 7.5, phase: (i / N) * Math.PI * 2 });
  else if (set === 'jog') frames.push({ speed: 3.5, phase: (i / N) * Math.PI * 2 });
  else if (set === 'kick') frames.push({ speed: 2, phase: 0.3, kick: 1 - (i / (N - 1)) * 0.999 });
  else if (set === 'stances') frames.push([{ speed: 0, phase: 0 }, { speed: 1.5, phase: 0.5, guard: 0.5 }, { speed: 1, phase: 1, guard: 1 }, { speed: 3, phase: 2, guard: 1 }, { speed: 0, phase: 0, rest: 'hips' }, { speed: 0, phase: 0, rest: 'knees' }, { speed: 0, phase: 0, wall: true }, { speed: 0, phase: 0, wall: true }][i] as Partial<AnimInput>);
  else if (set === 'windup') frames.push({ speed: 2, phase: 0.3, windup: i / (N - 1) } as Partial<AnimInput>);
}
frames.forEach((f, i) => {
  const m = makePlayer({ shirt: 0x2f6fd8, shorts: 0xf4f4f4, socks: 0x2f6fd8, skin: 0xc98f62, hair: 0x2b1a10, number: i + 1, numberColor: '#fff' });
  m.root.position.set((i - (N - 1) / 2) * 1.55, 0, 0);
  scene.add(m.root);
  const a = new PlayerAnimator(m);
  // settle the smoothing (lean, stride amplitude) with many small steps
  for (let k = 0; k < 120; k++) a.update({ dt: 1 / 60, t: k / 60, yaw: new URLSearchParams(location.search).get('front') ? 0 : Math.PI / 2, speed: 0, phase: 0, kick: 0, touch: 0, ...f, ...(k < 119 ? { kick: 0 } : {}) } as AnimInput);
  a.update({ dt: 1 / 60, t: 2, yaw: new URLSearchParams(location.search).get('front') ? 0 : Math.PI / 2, touch: 0, kick: 0, ...f } as AnimInput);
});
const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
const front = new URLSearchParams(location.search).get('front');
if (front) { cam.position.set(0, 1.2, 10.5); cam.lookAt(0, 0.8, 0); } else { cam.position.set(0, 0.9, 10.5); cam.lookAt(0, 0.75, 0); }
r.render(scene, cam);
(window as unknown as { done: boolean }).done = true;

// Dev check: the player poses side by side (fouled, celebrations). Open /tools/poses.html under vite.
import * as THREE from 'three';
import { makePlayer, PlayerAnimator, type AnimInput } from '../src/render/playerModel';
import { KITS } from '../src/render/scene';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true });
r.setSize(1200, 500);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a6b35);
scene.add(new THREE.HemisphereLight(0xffffff, 0x335533, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 6, 5); scene.add(sun);
const cam = new THREE.PerspectiveCamera(30, 1200 / 500, 0.1, 100); cam.position.set(0, 2.6, 9.5); cam.lookAt(0, 0.7, 0);
const poses: Partial<AnimInput>[] = [
  {},
  { fallen: 0.1 }, { fallen: 0.45 }, { fallen: 0.85 },
  { celebrate: { kind: 'scorer', t: 0.8 } }, { celebrate: { kind: 'mate', t: 0.8 } }, { celebrate: { kind: 'dejected', t: 0.8 } },
];
poses.forEach((p, i) => {
  const m = makePlayer({ ...(i >= 6 ? KITS.away : KITS.home), number: 7 + i, hairStyle: i % 5 });
  m.root.position.x = (i - 3) * 1.45; m.root.rotation.y = 0.5;
  scene.add(m.root);
  const a = new PlayerAnimator(m);
  for (let k = 0; k < 40; k++) a.update({ dt: 1 / 60, t: k / 60, yaw: 0.35, speed: 0, phase: 0, kick: 0, touch: 0, ...p });
});
r.render(scene, cam);
(window as any).done = true;

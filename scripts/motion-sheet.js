// Page behind motion-sheet.cjs: plays a move in the test park with plain lighting and draws strips of it.
import * as THREE from 'three';
import { loadSkater } from '/src/art/skaterModel.ts';
import { extrude, Physics } from '/src/physics.ts';
import { park } from '/src/park.ts';
import { Rider } from '/src/rider.ts';
import { idleInput, Skater } from '/src/skater.ts';
import { ChaseCamera } from '/src/camera.ts';

const DT = 1 / 120;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
await loadSkater();
const physics = await Physics.create(park);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9d6e0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 2.2));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.top = sun.shadow.camera.right = 2.5; sun.shadow.camera.left = sun.shadow.camera.bottom = -2.5;
scene.add(sun, sun.target);
const tex = (() => { // metre grid, so that sliding feet show
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#a8a59d'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#7d7a72'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); g.lineWidth = 1; g.strokeRect(0, 0, 64, 64); g.strokeRect(64, 64, 64, 64);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
for (const s of park.solids) {
  const e = extrude(s), g = new THREE.BufferGeometry(), uv = [];
  g.setAttribute('position', new THREE.Float32BufferAttribute(e.positions, 3)); g.setIndex(e.indices);
  const f = g.toNonIndexed(); f.computeVertexNormals();
  const p = f.attributes.position, n = f.attributes.normal;
  for (let i = 0; i < p.count; i++) uv.push(Math.abs(n.getX(i)) > 0.7 ? p.getZ(i) : p.getX(i), Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i));
  f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(f, new THREE.MeshLambertMaterial({ map: tex })); m.receiveShadow = true; scene.add(m);
}
for (const r of park.rails) if (r.kind === 'rail') {
  const d = r.b.clone().sub(r.a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, d.length()).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3a3f45 }));
  m.position.copy(r.a).addScaledVector(d, 0.5).y -= 0.027; m.lookAt(r.b.clone().setY(r.b.y - 0.027)); scene.add(m);
}
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

const views = { side: [3.9, 0.95, 0], rear: [0.35, 1.05, 3.9], front: [2.0, 1.0, -3.3], heel: [-3.9, 0.95, 0] };
let sim = null;
function start(move) {
  const s = new Skater(physics), r = sim?.r ?? new Rider(physics);
  if (!sim) { scene.add(r.group); r.group.traverse((o) => { if (o.isMesh) { const f = (m) => new THREE.MeshLambertMaterial({ map: m.map, color: m.map ? 0xffffff : m.color }); o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); o.castShadow = true; } }); }
  if (r.motion) { r.motion.cut(); r.motion.goofy = !!move.goofy; }
  const [x, y, z, speed = 0, yaw = 0] = move.place;
  s.place(new THREE.Vector3(x, y, z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed);
  if (move.fakie) s.vel.negate();
  sim = { s, r, t: 0, move, chase: new ChaseCamera(physics), y };
  sim.chase.snap(s);
  for (let i = 0; i < 60; i++) { if (move.fakie) s.dir = -1; r.update(s, DT); }
}
function advance(to) {
  const { s, r, move } = sim;
  while (sim.t < to - 1e-6) {
    let i = {}, t = sim.t;
    for (const [d, inp, once] of move.steps) { if (t < d) { i = typeof inp === 'string' ? (inp === 'balance' ? { steer: Math.max(-1, Math.min(1, s.balance * 3)), grind: true } : { manual: true, lean: Math.max(-1, Math.min(1, -s.balance * 4)) }) : { ...inp }; if (once && t > DT * 0.9) i.flip = null; break; } t -= d; }
    s.step(DT, { ...idleInput(), ...i });
    s.events.length = 0;
    if (move.half && Math.round(sim.t / DT) % 2) { sim.t += DT; continue; }
    r.update(s, move.half ? 2 * DT : DT);
    sim.chase.update(s, r.focus(s), DT);
    sim.t += DT;
  }
}
function draw(view, w, h, move) {
  const { s, r } = sim;
  renderer.setSize(w, h, false);
  let c = cam;
  const at = r.focus(s).clone(), yaw = move.yaw ?? move.place[4] ?? 0;
  sun.position.copy(at).add(new THREE.Vector3(2.5, 5, 1.5)); sun.target.position.copy(at);
  if (view === 'chase') { c = sim.chase.camera; } else {
    if (move.level !== false) at.y = sim.y;
    const o = new THREE.Vector3(...views[view]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    c.position.copy(at).add(o); c.lookAt(at.x, at.y + (move.up ?? 0.88), at.z);
    c.fov = move.fov ?? 30;
  }
  c.aspect = w / h; c.updateProjectionMatrix();
  renderer.render(scene, c);
}
window.sheet = (move, w = 170, h = 230) => {
  const out = document.createElement('canvas'), g = out.getContext('2d'), rows = move.views ?? ['side', 'rear', 'front'];
  out.width = w * move.at.length; out.height = h * rows.length;
  start(move);
  move.at.forEach((t, k) => {
    advance(t);
    rows.forEach((v, j) => { draw(v, w, h, move); g.drawImage(renderer.domElement, k * w, j * h); });
    g.fillStyle = '#000'; g.font = '11px sans-serif'; g.fillText(`${t.toFixed(2)}s ${(sim.s.speed * 2.237).toFixed(0)}mph ${sim.s.mode}`, k * w + 4, 12);
  });
  return out.toDataURL('image/png');
};
/** Frames of a clip at 30 a second, one at a time. */
window.clip = { start, frame: (t, view, w, h) => { advance(t); draw(view, w, h, sim.move); return renderer.domElement.toDataURL('image/jpeg', 0.9); } };
window.sim = () => sim;
window.ready = true;

// Shows landmark models alone on their real ground, for checking against photographs. Driven by scripts/landmark.cjs.
import * as THREE from 'three';
import { addBuilding, BuildingMeshes } from '../../src/world/buildings';
import { browserReader, loadWorld } from '../../src/world/data';
import { CampusGround, groundMeshes } from '../../src/world/ground';
import { historic } from '../../src/world/landmarks/historic';
import { worldMaterial, type WorldKind } from '../../src/world/materials';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const world = await loadWorld(browserReader), ground = new CampusGround(world);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc1e6);
scene.add(new THREE.HemisphereLight(0xcfe0f5, 0x6d7355, 1.5));
const sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
let group = new THREE.Group();

/** Builds one landmark and the ground and buildings near it. */
function show(name: string, o: { far?: boolean; touch?: boolean; alone?: boolean } = {}) {
  scene.remove(group);
  group = new THREE.Group();
  const l = historic.find((q) => q.name.includes(name))!, data = world.campus.buildings.find((b) => b.id === l.osmId)!;
  const started = performance.now(), r = l.build({ data, ground, far: !!o.far }), ms = performance.now() - started;
  let tris = 0;
  const kinds: Record<string, number> = {};
  for (const [kind, b] of r.meshes) {
    const n = b.indices.length / 3;
    kinds[kind] = n;
    if (kind !== 'caster') tris += n;
    const m = new THREE.Mesh(b.build(), worldMaterial(o.far ? 'farBuilding' : kind));
    m.castShadow = kind === 'caster' || !!o.far;
    m.receiveShadow = kind !== 'caster';
    group.add(m);
  }
  if (o.touch) {
    for (const c of r.collision) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
      g.setIndex(new THREE.BufferAttribute(c.indices, 1));
      group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ wireframe: true, color: c.surface === 'stairs' ? 0xff3300 : 0x00aaff })));
    }
    for (const q of r.rails) group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([q.a, q.b]), new THREE.LineBasicMaterial({ color: 0xff00ff, depthTest: false })));
  }
  if (!o.alone) {
    const near = new BuildingMeshes();
    for (const b of world.campus.buildings) if (b !== data && Math.hypot(b.x - data.x, b.z - data.z) < 90) addBuilding(near, b, ground);
    for (const [kind, b] of near.parts) if (!b.empty) group.add(new THREE.Mesh(b.build(), worldMaterial(kind)));
  }
  world.tiles.forEach((t, i) => {
    if (Math.abs((t.tx + 0.5) * 256 - data.x) > 260 || Math.abs((t.tz + 0.5) * 256 - data.z) > 260) return;
    for (const [k, b] of groundMeshes(world, i, ground)) { const m = new THREE.Mesh(b.build(), worldMaterial(world.campus.kinds[k] as WorldKind)); m.receiveShadow = true; group.add(m); }
  });
  scene.add(group);
  return { tris, kinds, ms: Math.round(ms), rails: r.rails.length, collision: r.collision.reduce((s, c) => s + c.indices.length / 3, 0) };
}
/** Camera and target in world x, z and metres above the building's ground level; `sunAt` is compass bearing and height in degrees. */
function shot(w: number, h: number, name: string, cam: number[], look: number[], fov: number, sunAt = [200, 42]) {
  const data = world.campus.buildings.find((b) => b.id === historic.find((q) => q.name.includes(name))!.osmId)!;
  renderer.setSize(w, h);
  const c = new THREE.PerspectiveCamera(fov, w / h, 0.3, 1500);
  c.position.set(cam[0], data.ground + cam[1], cam[2]);
  c.lookAt(look[0], data.ground + look[1], look[2]);
  const [az, el] = sunAt.map((d) => (d * Math.PI) / 180), s = 55;
  sun.target.position.set(look[0], data.ground, look[2]);
  sun.position.copy(sun.target.position).add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(150));
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 320 });
  sun.shadow.camera.updateProjectionMatrix();
  renderer.render(scene, c);
}
Object.assign(window, { viewer: { show, shot } });

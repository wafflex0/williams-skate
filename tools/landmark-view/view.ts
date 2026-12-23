/** Shows one landmark on its real ground with its neighbours. Driven by shot.cjs. */
import * as THREE from 'three';
import { buildScene } from '../../src/scene';
import type { Level } from '../../src/level';
import { addBuilding, BuildingMeshes } from '../../src/world/buildings';
import { browserReader, loadWorld } from '../../src/world/data';
import { MeshBuilder } from '../../src/world/geometry';
import { CampusGround, groundMeshes } from '../../src/world/ground';
import { modern } from '../../src/world/landmarks/modern';
import type { LandmarkResult } from '../../src/world/landmarks/types';
import { worldMaterial, type WorldKind } from '../../src/world/materials';

const world = await loadWorld(browserReader), ground = new CampusGround(world), { campus } = world;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.4;
const mesh = (b: MeshBuilder, kind: WorldKind, cast = false) => {
  const m = new THREE.Mesh(b.build(), worldMaterial(kind));
  m.receiveShadow = !cast; m.castShadow = cast;
  return m;
};
let parts: Record<string, THREE.Group> = {}, scene: THREE.Scene, sun: THREE.DirectionalLight;
function load(name: string) {
  const l = modern.find((q) => q.name === name)!;
  const data = campus.buildings.find((b) => b.id === l.osmId)!;
  const near = new THREE.Group(), far = new THREE.Group(), hit = new THREE.Group(), around = new THREE.Group(), generic = new THREE.Group();
  const t0 = performance.now(), r = l.build({ data, ground, far: false }), ms = performance.now() - t0;
  for (const [k, b] of r.meshes) near.add(mesh(b, k, k === 'caster'));
  const simple = l.build({ data, ground, far: true });
  for (const [k, b] of simple.meshes) far.add(mesh(b, k));
  const colors: Record<string, number> = { concrete: 0x66cc88, stairs: 0xff8844, brick: 0xaa66ff, asphalt: 0x4488ff };
  for (const s of r.collision) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.positions, 3)); g.setIndex(new THREE.BufferAttribute(s.indices, 1));
    const flat = g.toNonIndexed(); flat.computeVertexNormals();
    hit.add(new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ color: colors[s.surface] ?? 0xffffff })));
  }
  for (const q of r.rails) hit.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(q.a, q.b), 1, 0.05, 6), new THREE.MeshBasicMaterial({ color: q.kind === 'rail' ? 0xff00ff : 0xffee00 })));
  world.tiles.forEach((t, i) => {
    if (Math.abs((t.tx + 0.5) * campus.tile - data.x) > 260 || Math.abs((t.tz + 0.5) * campus.tile - data.z) > 260) return;
    for (const [k, b] of groundMeshes(world, i, ground)) around.add(mesh(b, campus.kinds[k] as WorldKind));
  });
  const mine = new Set(modern.map((m) => m.osmId)), full = new BuildingMeshes(), old = new BuildingMeshes();
  for (const b of campus.buildings) if (b.id !== data.id && Math.hypot(b.x - data.x, b.z - data.z) < 170) {
    const m = mine.has(b.id) ? modern.find((q) => q.osmId === b.id)!.build({ data: b, ground, far: false }) : null;
    if (m) for (const [k, q] of m.meshes) around.add(mesh(q, k, k === 'caster')); else addBuilding(full, b, ground);
  }
  for (const [k, b] of full.parts) if (!b.empty) around.add(mesh(b, k));
  addBuilding(old, data, ground);
  for (const [k, b] of old.parts) if (!b.empty) generic.add(mesh(b, k));
  parts = { near, far, hit, around, generic };
  const scenery = new THREE.Group();
  scenery.add(near, far, hit, around, generic);
  const level = { id: 'view', title: '', hint: '', spawn: { pos: new THREE.Vector3(), yaw: 0 }, solids: [], rails: [], gaps: [], scenery, fog: [250, 3200] } as Level;
  scene = buildScene(renderer, level).scene;
  sun = scene.children.find((o) => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 260 });
  sun.shadow.camera.updateProjectionMatrix();
  const dir = sun.position.clone().sub(sun.target.position).normalize();
  sun.target.position.set(data.x, data.ground, data.z);
  sun.position.copy(sun.target.position).addScaledVector(dir, 130);
  const tris = (b: MeshBuilder) => b.indices.length / 3;
  const count = (q: LandmarkResult) => [...q.meshes].reduce((s, [k, b]) => s + (k === 'caster' ? 0 : tris(b)), 0);
  return { ms: Math.round(ms), near: count(r), far: count(simple), kinds: Object.fromEntries([...r.meshes].map(([k, b]) => [k, tris(b)])), hit: r.collision.reduce((s, q) => s + q.indices.length / 3, 0), rails: r.rails.length };
}
/** eye x, z, height above ground; target x, z, height above the building's ground level */
function shot(name: string, mode: string, n: number[], fov = 50) {
  const data = campus.buildings.find((b) => b.id === modern.find((q) => q.name === name)!.osmId)!;
  for (const k in parts) parts[k].visible = k === 'around' || k === mode || (mode === 'over' && (k === 'near' || k === 'hit'));
  const c = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.2, 4000);
  c.position.set(n[0], ground.heightAt(n[0], n[1]) + n[2], n[1]);
  c.lookAt(n[3], data.ground + n[5], n[4]);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.render(scene, c);
}
Object.assign(window, { viewer: { load, shot } });

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { Level } from './level';
import { extrude } from './physics';
import type { Surface } from './tuning';

/** Tileable surface textures drawn in code, so stage 1 needs no downloads. */
function texture(kind: Surface): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  let seed = kind.length * 7919;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const speckle = (n: number, dark: number, light: number, size: number) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${dark * rnd()})` : `rgba(255,255,255,${light * rnd()})`;
      const r = size * (0.4 + rnd());
      g.fillRect(rnd() * S, rnd() * S, r, r);
    }
  };
  const base: Record<Surface, string> = { asphalt: '#6d6e70', concrete: '#bdb8ad', brick: '#8f8578', wood: '#a9835a', grass: '#4f6b34', stairs: '#b0aaa0' };
  g.fillStyle = base[kind];
  g.fillRect(0, 0, S, S);
  if (kind === 'asphalt') speckle(26000, 0.35, 0.22, 2.2);
  else if (kind === 'concrete' || kind === 'stairs') {
    speckle(9000, 0.12, 0.12, 2.5);
    if (kind === 'concrete') { g.strokeStyle = '#0003'; g.lineWidth = 3; g.strokeRect(0, 0, S, S); }
  } else if (kind === 'brick') {
    const w = S / 8, h = S / 16;
    for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
      const l = 30 + rnd() * 12;
      g.fillStyle = `hsl(${9 + rnd() * 8} ${32 + rnd() * 10}% ${l}%)`;
      g.fillRect(x * w + (y % 2 ? w / 2 : 0) + 2, y * h + 2, w - 4, h - 4);
    }
    speckle(9000, 0.18, 0.1, 2);
  } else if (kind === 'wood') {
    for (let y = 0; y < S; y += 4) { g.fillStyle = `rgba(60,30,5,${rnd() * 0.16})`; g.fillRect(0, y, S, 4); }
    g.fillStyle = '#0005'; g.fillRect(0, 0, S, 3); g.fillRect(0, 0, 3, S);
  } else {
    for (let i = 0; i < 26000; i++) {
      g.strokeStyle = `hsl(${78 + rnd() * 26} ${30 + rnd() * 20}% ${18 + rnd() * 22}%)`;
      const x = rnd() * S, y = rnd() * S;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 4 - 2, y - 3 - rnd() * 6); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const tileSize: Record<Surface, number> = { asphalt: 4, concrete: 2.5, brick: 1.7, wood: 2.4, grass: 4, stairs: 2 };

export function buildScene(renderer: THREE.WebGLRenderer, level: Level) {
  const scene = new THREE.Scene();
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(50));

  const sky = new Sky();
  sky.scale.setScalar(2000);
  const u = sky.material.uniforms;
  u.turbidity.value = 3;
  u.rayleigh.value = 1.2;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.8;
  u.sunPosition.value.copy(sunDir);
  // Light the scene from the same sky you see.
  const envScene = new THREE.Scene();
  envScene.add(sky);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0, 1, 5000).texture;
  scene.environmentIntensity = 0.35;
  scene.add(sky);
  scene.fog = new THREE.Fog(0xb9cbd8, ...(level.fog ?? [60, 420]));

  const sun = new THREE.DirectionalLight(0xffe8c8, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const material = (s: Surface, tint = 0xffffff) => {
    const key = s + tint;
    if (!mats.has(key)) {
      const map = texture(s);
      mats.set(key, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, color: tint, roughness: s === 'wood' ? 0.7 : 0.93 }));
    }
    return mats.get(key)!;
  };
  for (const s of level.solids) {
    const { positions, indices } = extrude(s);
    let geo: THREE.BufferGeometry = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
    const uv: number[] = [];
    const k = 1 / tileSize[s.surface];
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getX(i)) > 0.7) uv.push(p.getZ(i) * k, p.getY(i) * k);
      else if (Math.abs(n.getZ(i)) > 0.8) uv.push(p.getX(i) * k, p.getY(i) * k);
      else uv.push(p.getX(i) * k, p.getZ(i) * k);
    }
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(geo, material(s.surface, s.tint));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }

  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.35 });
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12), steel);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true;
    scene.add(m);
  };
  const down = new THREE.Raycaster();
  const blocks = scene.children.filter((o) => o instanceof THREE.Mesh && o !== (sky as unknown));
  scene.updateMatrixWorld(true);
  for (const r of level.rails) {
    if (r.unseen) continue;
    if (r.kind === 'ledge') {
      const inset = new THREE.Vector3(0, -0.02, 0);
      bar(r.a.clone().add(inset), r.b.clone().add(inset), 0.022); // steel edge
      continue;
    }
    const drop = new THREE.Vector3(0, -0.03, 0);
    bar(r.a.clone().add(drop), r.b.clone().add(drop), 0.03);
    for (const t of [0.06, 0.5, 0.94]) {
      const top = r.a.clone().lerp(r.b, t).add(drop);
      down.set(top, new THREE.Vector3(0, -1, 0));
      const hit = down.intersectObjects(blocks, false)[0];
      if (hit) bar(top, hit.point, 0.025);
    }
  }
  if (level.scenery) scene.add(level.scenery);
  else trees(scene);

  const follow = (p: THREE.Vector3) => {
    // Snap to whole metres so shadow edges do not shimmer.
    sun.target.position.set(Math.round(p.x), Math.round(p.y), Math.round(p.z));
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 60);
  };
  return { scene, follow };
}

/** Simple surroundings so the park does not float in a void. */
function trees(scene: THREE.Scene) {
  const field = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5b7340, roughness: 1 }));
  field.position.y = -0.15;
  scene.add(field);
  const COUNT = 150;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 3.4, 7).translate(0, 1.7, 0), new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 1 }), COUNT);
  const crownGeo = new THREE.IcosahedronGeometry(1, 3);
  const p = crownGeo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const bump = 1 + 0.13 * Math.sin(v.x * 7 + v.y * 5) * Math.cos(v.z * 8 + v.y * 3) + 0.06 * Math.sin(v.x * 19 + v.z * 17);
    p.setXYZ(i, v.x * bump, v.y * bump, v.z * bump);
  }
  crownGeo.computeVertexNormals();
  const crown = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), COUNT * 3);
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const fall = [0xb8502a, 0xc97a2b, 0xd19a35, 0x7f8a3a, 0x9c3f27, 0x5f7a38];
  for (let i = 0; i < COUNT; i++) {
    const a = rnd() * Math.PI * 2, d = 56 + rnd() * 90;
    const x = 2 + Math.cos(a) * d, z = Math.sin(a) * d, s = 1 + rnd() * 0.8;
    trunk.setMatrixAt(i, m.compose(new THREE.Vector3(x, -0.15, z), q.identity(), new THREE.Vector3(s, s, s)));
    const color = new THREE.Color(fall[Math.floor(rnd() * fall.length)]);
    for (let j = 0; j < 3; j++) {
      const r = (1.6 + rnd() * 0.9) * s;
      m.compose(new THREE.Vector3(x + (rnd() - 0.5) * 2.2 * s, (4.2 + j * 1.1) * s, z + (rnd() - 0.5) * 2.2 * s), q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0)), new THREE.Vector3(r, r * 0.9, r));
      crown.setMatrixAt(i * 3 + j, m);
      crown.setColorAt(i * 3 + j, color.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.07));
    }
  }
  scene.add(trunk, crown);
}

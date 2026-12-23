import * as THREE from 'three';
import { loadTexture } from './assets';
import { quality } from './quality';

/**
 * Small things on the ground near the camera: grass tufts and fallen leaves.
 * A fixed pool of instances wraps round with the camera, so any size of world costs the same.
 *
 *   await loadScatter();
 *   const s = new Scatter((x, z) => ({ y: 0, grass: 1, leaves: 0.2 }) or null for nothing);
 *   scene.add(s.group);  s.update(camera);   // every frame
 *
 * grass and leaves are densities 0..1. The callback runs only for cells that come into range.
 */
export interface Ground { y: number; grass: number; leaves: number }
export type GroundAt = (x: number, z: number) => Ground | null;

let tuftMap: THREE.Texture, leafMap: THREE.Texture;
export async function loadScatter() {
  [tuftMap, leafMap] = await Promise.all([loadTexture('grasstuft.webp', true, false), loadTexture('fallen.webp', true, false)]);
}
const time = { value: 0 }, timeWas = { value: 0 };
const hash = (x: number, z: number, k: number) => {
  const h = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

class Pool {
  mesh!: THREE.Mesh;
  private a!: THREE.InstancedBufferAttribute;
  private b!: THREE.InstancedBufferAttribute;
  private cells!: Int32Array;
  private n = 0;
  private lastX = 1e9;
  private lastZ = 1e9;

  constructor(private kind: 'grass' | 'leaves', private at: GroundAt, private mat: THREE.Material, base: THREE.BufferGeometry, readonly radius: number, private spacing: number) {
    this.n = Math.ceil((radius * 2) / spacing);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(base.index);
    for (const [k, v] of Object.entries(base.attributes)) g.setAttribute(k, v);
    const N = this.n * this.n;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.a);
    g.setAttribute('aB', this.b);
    g.instanceCount = N;
    this.cells = new Int32Array(N * 2).fill(0x7fffffff);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }
  dispose() { this.mesh.geometry.dispose(); }

  update(cx: number, cz: number) {
    const s = this.spacing, n = this.n;
    const i0 = Math.floor(cx / s) - (n >> 1), j0 = Math.floor(cz / s) - (n >> 1);
    if (i0 === this.lastX && j0 === this.lastZ) return;
    this.lastX = i0; this.lastZ = j0;
    const mod = (v: number) => ((v % n) + n) % n;
    let changed = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const wi = i0 + mod(i - i0), wj = j0 + mod(j - j0), k = j * n + i;
      if (this.cells[k * 2] === wi && this.cells[k * 2 + 1] === wj) continue;
      this.cells[k * 2] = wi; this.cells[k * 2 + 1] = wj;
      changed = true;
      const x = (wi + hash(wi, wj, 1)) * s, z = (wj + hash(wi, wj, 2)) * s;
      const g = this.at(x, z);
      const density = g ? (this.kind === 'grass' ? g.grass : g.leaves) : 0;
      const live = hash(wi, wj, 3) < density;
      this.a.setXYZW(k, x, g ? g.y : 0, z, live ? 0.7 + hash(wi, wj, 4) * 0.6 : 0);
      this.b.setXYZW(k, hash(wi, wj, 5), hash(wi, wj, 6), hash(wi, wj, 7), hash(wi, wj, 8));
    }
    if (changed) this.a.needsUpdate = this.b.needsUpdate = true;
  }
}

const HEAD = 'attribute vec4 aA, aB; varying vec2 vSuv; varying vec3 vTint; uniform float uTime, uTimeWas, uRadius; uniform vec2 uEye;';

function material(kind: 'grass' | 'leaves', radius: { value: number }, eye: { value: THREE.Vector2 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: kind === 'grass' ? 0.9 : 0.75, side: THREE.DoubleSide });
  m.defines = { ...m.defines, MATTE: '' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tMap: { value: kind === 'grass' ? tuftMap : leafMap }, uTime: time, uTimeWas: timeWas, uRadius: radius, uEye: eye });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <beginnormal_vertex>', kind === 'grass' ? 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', kind === 'grass' ? /* glsl */`
        float a = aB.x * 6.2831853, c = cos(a), s = sin(a);
        float fade = aA.w * smoothstep(uRadius, uRadius * 0.7, distance(aA.xz, uEye));
        vec3 transformed = vec3(c * position.x + s * position.z, position.y * (0.65 + 0.7 * aB.z), c * position.z - s * position.x) * fade;
        transformed.xz += (aB.zw - 0.5) * 0.05 * uv.y * fade;
        transformed += aA.xyz;
        #define BREEZE(t) vec3(vec2(sin(t * 1.9 + aA.x * 0.7 + aA.z * 0.4), cos(t * 1.6 + aA.z * 0.8)) * 0.018 * uv.y * fade, 0.0).xzy
        vec3 still = transformed;
        transformed += BREEZE(uTime);
        #define MOTION_POS still + BREEZE(uTimeWas)
        vSuv = vec2((uv.x + floor(aB.y * 4.0)) * 0.25, uv.y);
        vTint = mix(vec3(1.05, 1.0, 0.8), vec3(1.75, 1.3, 0.85), aB.w * aB.w) * (0.55 + 0.55 * uv.y);` : /* glsl */`
        float a = aB.x * 6.2831853, c = cos(a), s = sin(a);
        float fade = aA.w * smoothstep(uRadius, uRadius * 0.75, distance(aA.xz, uEye));
        vec3 q = position; q.y += (abs(q.x) * (0.25 + aB.z * 0.5) + q.z * (aB.w - 0.5) * 0.5) + 0.004;
        vec3 transformed = vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x) * fade + aA.xyz;
        vSuv = (uv + vec2(floor(fract(aB.y * 4.0) * 2.0), floor(aB.y * 1.999))) * 0.5;
        vec3 fall = mix(vec3(0.62, 0.18, 0.06), vec3(0.72, 0.42, 0.10), aB.z);
        vTint = mix(fall, vec3(0.36, 0.22, 0.12), step(0.55, aB.w)) * 1.5;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSuv; varying vec3 vTint; uniform sampler2D tMap;')
      .replace('#include <map_fragment>', /* glsl */`
        vec4 tx = texture2D(tMap, vSuv);
        vec2 fw = fwidth(vSuv) * ${kind === 'grass' ? '1024.0' : '512.0'};
        if (tx.a * (1.0 + 0.3 * clamp(log2(max(fw.x, fw.y)), 0.0, 4.0)) < 0.42) discard;
        diffuseColor.rgb = tx.rgb * vTint;`)
      .replace('#include <normal_fragment_begin>', kind === 'grass' ? 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;' : '#include <normal_fragment_begin>');
  };
  m.customProgramCacheKey = () => `scatter:${kind}`;
  return m;
}

export class Scatter {
  readonly group = new THREE.Group();
  private pools: Pool[] = [];
  private eye = { value: new THREE.Vector2() };

  constructor(private at: GroundAt) {
    this.build();
    quality.onChange(() => this.build());
  }
  private build() {
    for (const p of this.pools) { this.group.remove(p.mesh); p.dispose(); }
    const q = quality.now;
    // Two crossed cards per tuft
    const tuft = new THREE.BufferGeometry();
    const w = 0.17, h = 0.13;
    tuft.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w, h, 0, -w, h, 0, 0, 0, -w, 0, 0, w, 0, h, w, 0, h, -w], 3));
    tuft.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    tuft.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    tuft.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    // A leaf folded along its midrib
    const leaf = new THREE.PlaneGeometry(0.115, 0.115, 2, 1).rotateX(-Math.PI / 2);
    const gr = { value: q.grassRadius }, lr = { value: q.grassRadius * 1.15 };
    this.pools = [
      new Pool('grass', this.at, material('grass', gr, this.eye), tuft, q.grassRadius, q.grassSpacing),
      new Pool('leaves', this.at, material('leaves', lr, this.eye), leaf, q.grassRadius * 1.15, q.grassSpacing * 1.5),
    ];
    for (const p of this.pools) this.group.add(p.mesh);
  }
  update(camera: THREE.Camera, now = performance.now() / 1000) {
    const t = now % 1000;
    timeWas.value = Math.abs(t - time.value) < 0.2 ? time.value : t;
    time.value = t;
    // Centre the pool a little ahead of the camera: nothing behind it is seen.
    const f = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const R = this.pools[0].radius * 0.7;
    const x = camera.position.x + f.x * R, z = camera.position.z + f.z * R;
    this.eye.value.set(x, z);
    for (const p of this.pools) p.update(x, z);
  }
}

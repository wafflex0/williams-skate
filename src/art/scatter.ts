/**
 * Thick grass, wildflowers and fallen leaves around the camera.
 *
 * The blade fans, the straight-blade hand-over with distance and the light through the
 * tips follow ideas and some code from Fuji Drift (src/blades.ts, src/grass.ts),
 * (c) 2026 Diffusion Studio Inc., MIT License. See THIRD_PARTY_NOTICES.md.
 */
import * as THREE from 'three';
import { loadTexture } from './assets';
import { LAWN_GLSL, noiseTexture } from './materials';
import { quality } from './quality';
import { sunDirection } from './sky';

/**
 *   await loadScatter();
 *   const s = new Scatter((x, z) => ({ y: 0, grass: 1, leaves: 0.05 }) or null for bare ground);
 *   scene.add(s.group);
 *   s.update(camera, time, skaterPosition);   // every frame
 *
 * The callback describes the ground at a point:
 *   y       ground height
 *   grass   0..1 how much grows. Lawns 1. It is planted in dense real blades near the camera,
 *           simpler ones farther out, then surface('grass'), which shares the same colours.
 *   verge   0..1 how tall and wild: 0 mown lawn (about 9 cm), 1 long grass with wildflowers.
 *           Keep it 0 next to rails, ledges and curbs that must stay visible.
 *   flowers 0..1 wildflowers among it (default: some where verge is above 0.25)
 *   leaves  0..1 how many fallen leaves lie loose
 *   sx, sz  slope of the ground, dy/dx and dy/dz (optional, default level)
 * It is called once for each planting cell that comes into range (up to a few hundred a
 * frame while moving), so keep it quick. Any size of world costs the same.
 */
export interface Ground { y: number; grass: number; leaves: number; verge?: number; flowers?: number; sx?: number; sz?: number }
export type GroundAt = (x: number, z: number) => Ground | null;

let leafMap: THREE.Texture, flowerMap: THREE.Texture;
export async function loadScatter() {
  [leafMap, flowerMap] = await Promise.all([loadTexture('fallen.webp', true, false), loadTexture('flowers.webp', true, false)]);
}
const time = { value: 0 }, timeWas = { value: 0 }, body = { value: new THREE.Vector3(0, -99, 0) };
const hash = (x: number, z: number, k: number) => {
  const h = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

type Kind = 'grass' | 'leaves' | 'flowers';
interface Ring { kind: Kind; inner: number; outer: number; spacing: number }

/** A square of planting cells that wraps round with the camera; only live cells in view are drawn. */
class Field {
  readonly mesh: THREE.Mesh;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private cells: Int32Array;
  private live: Float32Array; // x, y, z, size, seed, wildness, slope x, slope z
  private n: number;
  private last = new THREE.Vector3(1e9, 0, 0);
  private heading = 1e9;
  /** Cells still to be planted after a jump. */
  private pending = false;

  constructor(private ring: Ring, private at: GroundAt, private mat: THREE.Material, base: THREE.BufferGeometry) {
    this.n = Math.ceil((ring.outer * 2) / ring.spacing) + 2;
    const N = this.n * this.n, g = new THREE.InstancedBufferGeometry();
    g.setIndex(base.index);
    for (const [k, v] of Object.entries(base.attributes)) g.setAttribute(k, v);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.a);
    g.setAttribute('aB', this.b);
    this.cells = new Int32Array(N * 2).fill(0x7fffffff);
    this.live = new Float32Array(N * 8);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = ring.kind;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }

  private plant(wi: number, wj: number, o: number) {
    const { kind, spacing: s } = this.ring, L = this.live;
    const x = (wi + hash(wi, wj, 1)) * s, z = (wj + hash(wi, wj, 2)) * s;
    const g = this.at(x, z);
    L[o + 3] = 0;
    if (!g) return;
    const wild = g.verge ?? 0;
    const density = kind === 'grass' ? g.grass : kind === 'leaves' ? g.leaves * (1 - 0.75 * wild) : (g.flowers ?? g.grass * Math.max(0, wild - 0.25) * 0.9) * 0.55;
    if (hash(wi, wj, 3) >= density) return;
    L[o] = x; L[o + 1] = g.y; L[o + 2] = z; L[o + 3] = 0.75 + hash(wi, wj, 4) * 0.5;
    L[o + 4] = hash(wi, wj, 5); L[o + 5] = kind === 'leaves' ? hash(wi, wj, 6) : wild; L[o + 6] = g.sx ?? 0; L[o + 7] = g.sz ?? 0;
  }

  /** Shorten or restore the ring; costs nothing. */
  reach(share: number) {
    const v = (this.mat.userData.ring as THREE.Vector2), want = Math.max(this.ring.inner + 0.1, this.ring.outer * share);
    if (v.y !== want) { v.y = want; this.heading = 1e9; }
  }
  /** Returns how many cells were planted, or -1 if there was nothing to do. */
  update(eye: THREE.Vector3, yaw: number, halfView: number, budget: number): number {
    const { spacing: s, inner } = this.ring, n = this.n, outer = (this.mat.userData.ring as THREE.Vector2).y, given = budget;
    const turned = Math.abs(Math.atan2(Math.sin(yaw - this.heading), Math.cos(yaw - this.heading)));
    if (!this.pending && this.last.distanceToSquared(eye) < Math.max(s, outer * 0.02) ** 2 && turned < 0.06) return -1;
    this.pending = false;
    this.last.copy(eye);
    this.heading = yaw;
    const i0 = Math.floor(eye.x / s) - (n >> 1), j0 = Math.floor(eye.z / s) - (n >> 1);
    const mod = (v: number) => ((v % n) + n) % n;
    const L = this.live, A = this.a.array as Float32Array, B = this.b.array as Float32Array;
    // a wedge a little wider than the view, starting behind the camera
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), wide = Math.cos(Math.min(Math.PI, halfView + 0.24)), back = 0.6;
    let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = j * n + i, wi = i0 + mod(i - i0), wj = j0 + mod(j - j0), o = c * 8;
      const cx = (wi + 0.5) * s - eye.x, cz = (wj + 0.5) * s - eye.z;
      if (cx * cx + cz * cz > (outer + s) * (outer + s)) continue;
      if (this.cells[c * 2] !== wi || this.cells[c * 2 + 1] !== wj) {
        if (budget-- <= 0) { this.pending = true; continue; }
        this.cells[c * 2] = wi; this.cells[c * 2 + 1] = wj;
        this.plant(wi, wj, o);
      }
      if (!L[o + 3]) continue;
      const dx = L[o] - eye.x, dz = L[o + 2] - eye.z, d2 = dx * dx + dz * dz;
      if (d2 > outer * outer || d2 < inner * inner * 0.6) continue;
      const wx = dx + fx * back, wz = dz + fz * back;
      if (wx * fx + wz * fz < wide * Math.hypot(wx, wz)) continue;
      for (let q = 0; q < 4; q++) { A[k * 4 + q] = L[o + q]; B[k * 4 + q] = L[o + 4 + q]; }
      k++;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = k;
    this.mesh.visible = k > 0;
    this.a.clearUpdateRanges(); this.a.addUpdateRange(0, k * 4); this.a.needsUpdate = true;
    this.b.clearUpdateRanges(); this.b.addUpdateRange(0, k * 4); this.b.needsUpdate = true;
    return given - Math.max(0, budget);
  }
}

/** Independent ribbons on a sunflower spiral: x edge, y height 0..1, z length; blade = direction, radius, roll. */
function fan(count: number, curved: boolean) {
  const pos: number[] = [], traits: number[] = [], up: number[] = [], index: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = pos.length / 3, a = i * 2.39996, radius = Math.sqrt((i + 0.5) / count);
    const length = 1.05 - 0.25 * radius + 0.23 * Math.sin(i * 7.79), roll = 0.93 * Math.cos(i * 5.29);
    const add = (t: number, edge: number) => { pos.push(edge, t, length); traits.push(Math.cos(a), Math.sin(a), radius, roll); up.push(0, 1, 0); };
    add(0, -1); add(0, 1);
    if (curved) { add(0.55, -0.72); add(0.55, 0.72); index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3); }
    const tip = pos.length / 3;
    add(1, 0);
    index.push(tip - 2, tip - 1, tip);
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  g.setAttribute('blade', new THREE.Float32BufferAttribute(traits, 4));
  return g;
}

const HEAD = /* glsl */`
attribute vec4 aA, aB; uniform float uTime, uTimeWas; uniform vec3 uBody, uSunDir; uniform vec2 uRing; uniform sampler2D tNoise;
varying vec3 vTint; varying float vThrough;
vec2 wind(vec2 p, float t) {
  float gust = sin(dot(p, vec2(0.34, 0.22)) - 1.85 * t) * 0.6 + 0.4 * sin(dot(p, vec2(0.11, -0.17)) - 0.9 * t);
  return vec2(0.86, 0.5) * (0.16 + 0.24 * gust) + vec2(0.3, -0.5) * 0.10 * sin(dot(p, vec2(2.4, -1.7)) - 3.4 * t);
}
// long and short stems lean away from the skater and lie flat under the board
vec3 part(vec3 p, float h) {
  vec2 d = p.xz - uBody.xz; float l = length(d);
  float k = (1.0 - smoothstep(0.30, 0.85, l)) * smoothstep(0.35, 0.12, abs(p.y - uBody.y));
  return vec3(d / max(l, 0.05) * k * 0.7 * h, -k * 0.85 * h).xzy;
}
`;
const BLADES = /* glsl */`
  float dist = distance(cameraPosition.xz, aA.xz);
  float wild = aB.y, spacing = uRing.x;
  float a0 = aB.x * 6.2831853;
  mat2 rot = mat2(cos(a0), sin(a0), -sin(a0), cos(a0));
  vec2 direction = rot * blade.xy, foot = direction * blade.z * spacing * 0.80;
  vec2 q = aA.xz + foot;
  vec4 patchy = textureLod(tNoise, q / 2.3, 2.0);
  float t = position.y;
  float h = mix(0.092, 0.42, wild) * aA.w * position.z * (0.72 + 0.56 * patchy.r);
  // hand over to the next ring blade by blade, by width, with roots and tips fixed
  float own = fract(blade.w * 7.3 + aB.x), edge = uRing.y;
  float fade = 1.0 - smoothstep(edge * (0.72 + 0.2 * own), edge * (0.80 + 0.2 * own), dist);
  #ifdef INNER
    fade *= smoothstep(INNER * (0.74 + 0.16 * own), INNER * (0.84 + 0.16 * own), dist);
  #endif
  float breadth = mix(0.0052, 0.0062, wild) * (BROAD + 0.0) * (0.86 + 0.25 * blade.w) * fade;
  vec2 lean = direction * (0.10 + 0.55 * blade.z * blade.z) * mix(0.9, 0.75, wild);
  vec2 tangent = normalize(vec2(-direction.y, direction.x) + direction * (blade.w + 0.5 * t));
  // from the side a blade shows its edge: turn far ones to the camera so the lawn stays closed
  vec2 toCam = normalize(cameraPosition.xz - aA.xz);
  tangent = normalize(mix(tangent, vec2(-toCam.y, toCam.x) * sign(dot(tangent, vec2(-toCam.y, toCam.x)) + 1e-4), smoothstep(2.0, 14.0, dist) * 0.8));
  vec3 root = vec3(q.x, aA.y + dot(foot, aB.zw) - 0.006, q.y);
  vec3 still = root + vec3(tangent * position.x * breadth, 0.0).xzy;
  float bendy = h * t * (0.24 + 0.76 * t);
  vec3 pushed = part(root, h * t);
  #define BLOW(T) vec3((lean + wind(q, T) * mix(0.55, 1.0, wild)) * bendy, h * t).xzy
  vec3 transformed = still + BLOW(uTime) + pushed;
  #define MOTION_POS still + BLOW(uTimeWas) + pushed
  vec3 leaf = normalize(vec3(-tangent.y, 0.54 + t * length(lean), tangent.x));
  vec3 look = normalize(cameraPosition - root);
  float against = max(0.0, dot(-look, uSunDir));
  vThrough = t * (0.30 + against * against * (0.7 + 0.9 * abs(dot(leaf, uSunDir))));
  vec3 objN = normalize(vec3(-aB.z, 1.0, -aB.w) + leaf * 0.40);
  vNormal = normalMatrix * objN;
  vec3 green = lawnColour(q);
  green = mix(green, green * vec3(1.25, 1.05, 0.9), wild * 0.6);
  vec3 tip = mix(green * 1.35, vec3(0.42, 0.34, 0.085), smoothstep(0.72, 1.0, own) * mix(0.10, 0.45, wild));
  float close = 1.0 - smoothstep(10.0, 45.0, dist);
  vTint = mix(green * mix(0.92, 0.44, close), tip, t * (1.46 - 0.46 * t)) * (0.90 + 0.20 * blade.w) * (0.86 + 0.28 * patchy.g);`;
const LEAVES = /* glsl */`
  float a0 = aB.x * 6.2831853, c0 = cos(a0), s0 = sin(a0), r1 = fract(aB.x * 57.31), r2 = fract(aB.x * 91.7);
  float fade = aA.w * (0.65 + 0.6 * r2) * smoothstep(uRing.y, uRing.y * 0.75, distance(cameraPosition.xz, aA.xz));
  vec3 q = position; q.y += (abs(q.x) * (0.25 + r1 * 0.6) + q.z * (r2 - 0.5) * 0.6) + 0.004;
  vec3 transformed = vec3(c0 * q.x + s0 * q.z, q.y, c0 * q.z - s0 * q.x) * fade + aA.xyz;
  vSuv = (uv + vec2(floor(aB.y * 2.0), floor(fract(aB.y * 2.0) * 2.0))) * 0.5;
  vec3 fall = mix(vec3(0.62, 0.15, 0.05), vec3(0.80, 0.42, 0.10), r1);
  vTint = mix(fall, vec3(0.45, 0.24, 0.10), step(0.72, r2)) * 1.6; vThrough = 0.35;`;
const FLOWERS = /* glsl */`
  // three stems to a plant, each with its own head size
  float sprig = floor(position.z * 0.5), kind01 = position.z - sprig * 2.0, own = fract(aB.x * 13.7 + sprig * 0.377);
  vec2 apart = sprig < 0.5 ? vec2(0.0) : vec2(cos(own * 6.283), sin(own * 6.283)) * (0.05 + 0.07 * own);
  float dist = distance(cameraPosition.xz, aA.xz), r1 = fract(aB.x * 57.31), r2 = fract(aB.x * 91.7);
  float tall = step(0.70, r1), size = (tall > 0.5 ? 0.13 : 0.050) * aA.w * (0.62 + 0.75 * own) * (1.0 + 0.5 * smoothstep(4.0, 16.0, dist));
  float h = mix(0.09, 0.44, aB.y) * (0.62 + 0.3 * r2 + 0.36 * own) * aA.w * smoothstep(uRing.y, uRing.y * 0.75, dist);
  vec3 root = vec3(aA.x + apart.x, aA.y, aA.z + apart.y);
  vec2 toCam = normalize(cameraPosition.xz - aA.xz); vec3 side = vec3(toCam.y, 0.0, -toCam.x);
  vec3 up = tall > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(-toCam.x * 0.75, 0.66, -toCam.y * 0.75));
  float head = kind01, lift = head > 0.5 ? h : h * position.y;
  vec3 local = head > 0.5 ? side * position.x * size + up * (position.y - (tall > 0.5 ? 0.35 : 0.5)) * size : side * position.x * (0.0038 + 0.0010 * dist) * (1.0 - 0.4 * position.y);
  vec3 pushed = part(root, lift);
  #define BLOW(T) vec3(wind(aA.xz, T) * lift * 0.8, lift).xzy
  vec3 transformed = root + local + BLOW(uTime) + pushed;
  #define MOTION_POS root + local + BLOW(uTimeWas) + pushed
  vSuv = head > 0.5 ? vec2((uv.x + floor(tall > 0.5 ? 4.0 + r2 * 2.2 : r2 * 3.4)) / 8.0, uv.y) : vec2(-1.0);
  vNormal = normalMatrix * normalize(vec3(toCam.x, 1.2, toCam.y));
  vTint = vec3(1.0); vThrough = 0.4;`;

function material(r: Ring, broad: number) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), ring = new THREE.Vector2(r.spacing, r.outer);
  m.userData.ring = ring;
  m.defines = { FOLIAGE: '', BROAD: broad.toFixed(3), ...(r.inner ? { INNER: r.inner.toFixed(2) } : {}) };
  const body_ = r.kind === 'grass' ? BLADES : r.kind === 'leaves' ? LEAVES : FLOWERS, sprite = r.kind !== 'grass';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uTime: time, uTimeWas: timeWas, uBody: body, uSunDir: { value: sunDirection }, uRing: { value: ring },
      tNoise: { value: noiseTexture() }, tMap: { value: r.kind === 'leaves' ? leafMap : flowerMap },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${r.kind === 'grass' ? `attribute vec4 blade;\n${LAWN_GLSL}` : 'varying vec2 vSuv;'}`)
      .replace('#include <begin_vertex>', body_);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTint; varying float vThrough; ${sprite ? 'varying vec2 vSuv; uniform sampler2D tMap;' : ''}`)
      .replace('#include <map_fragment>', sprite ? /* glsl */`
        vec4 tx = vSuv.x < 0.0 ? vec4(0.10, 0.21, 0.04, 1.0) : texture2D(tMap, vSuv);
        vec2 fw = fwidth(vSuv) * vec2(${r.kind === 'leaves' ? '512.0, 512.0' : '1024.0, 128.0'});
        if (tx.a * (1.0 + ${r.kind === 'leaves' ? '0.35' : '(vSuv.x > 0.5 ? 0.12 : 0.35)'} * clamp(log2(max(fw.x, fw.y)), 0.0, 4.0)) < 0.42) discard;
        diffuseColor.rgb = tx.rgb * vTint;` : 'diffuseColor.rgb = vTint;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 1.0 + vec3(1.30, 1.15, 0.50) * vThrough;');
  };
  m.customProgramCacheKey = () => `scatter:${r.kind}`;
  return m;
}

export class Scatter {
  readonly group = new THREE.Group();
  private fields: Field[] = [];

  constructor(private at: GroundAt) {
    this.build();
    let was = quality.name;
    quality.onChange(() => { if (quality.name !== was) { was = quality.name; this.build(); } });
  }
  private build() {
    for (const f of this.fields) { this.group.remove(f.mesh); f.dispose(); }
    const q = quality.now, [r0, r1, r2] = q.grassReach, [s0, s1, s2] = q.grassSpacing;
    // A leaf folded along its midrib; a stem and a head
    const leaf = new THREE.PlaneGeometry(0.09, 0.09, 2, 1).rotateX(-Math.PI / 2);
    const flower = new THREE.BufferGeometry();
    const fp: number[] = [], fu: number[] = [], fi: number[] = [];
    for (let k = 0; k < 3; k++) { // z = 2 * sprig, + 1 on the head
      const o = k * 8, s = k * 2, h = s + 1;
      fp.push(-1, 0, s, 1, 0, s, 1, 1, s, -1, 1, s, -0.5, 0, h, 0.5, 0, h, 0.5, 1, h, -0.5, 1, h);
      fu.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1);
      fi.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 4, o + 5, o + 6, o + 4, o + 6, o + 7);
    }
    flower.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    flower.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: fp.length }, (_, i) => +(i % 3 === 1)), 3));
    flower.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
    flower.setIndex(fi);
    const list: [Ring, number, THREE.BufferGeometry][] = [
      [{ kind: 'grass', inner: 0, outer: r0, spacing: s0 }, 1, fan(q.grassBlades, true)],
      [{ kind: 'grass', inner: r0, outer: r1, spacing: s1 }, (s1 / s0) * 0.95, fan(q.grassBlades, false)],
      [{ kind: 'grass', inner: r1, outer: r2, spacing: s2 }, (s2 / s0) * 1.0, fan(Math.round(q.grassBlades * 0.55), false)],
      [{ kind: 'leaves', inner: 0, outer: r1, spacing: s1 }, 1, leaf],
      [{ kind: 'flowers', inner: 0, outer: r1, spacing: s1 }, 1, flower],
    ];
    this.fields = list.filter(([r]) => r.outer > r.inner).map(([r, broad, geo]) => new Field(r, this.at, material(r, broad), geo));
    for (const f of this.fields) this.group.add(f.mesh);
  }
  /** Cells planted by the last update, for the hitch log. */
  planted = 0;
  private turn = 0;
  private lastEye = new THREE.Vector3(1e9, 0, 0);
  private look = new THREE.Vector3();

  update(camera: THREE.PerspectiveCamera, now = performance.now() / 1000, skater?: THREE.Vector3) {
    const t = now % 1000;
    timeWas.value = Math.abs(t - time.value) < 0.2 ? time.value : t;
    time.value = t;
    if (skater) body.value.copy(skater);
    const f = camera.getWorldDirection(this.look);
    const half = f.y < -0.75 ? Math.PI : Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect / Math.max(0.3, Math.sqrt(1 - f.y * f.y)));
    const yaw = Math.atan2(-f.x, -f.z);
    const eye = camera.position, jumped = this.lastEye.distanceToSquared(eye) > 36;
    this.lastEye.copy(eye);
    this.planted = 0;
    this.fields[2]?.reach(quality.now.grassFar);
    const run = (i: number) => { const k = this.fields[i].update(eye, yaw, half, jumped ? 1e9 : 2500); this.planted += Math.max(0, k); return k >= 0; };
    // After a jump everything at once. Otherwise the nearest ring every frame and one of the others, by turns.
    if (jumped) for (let i = 0; i < this.fields.length; i++) run(i);
    else {
      run(0);
      for (let k = 1; k < this.fields.length; k++) { this.turn = (this.turn % (this.fields.length - 1)) + 1; if (run(this.turn)) break; }
    }
  }
}

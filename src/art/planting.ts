import * as THREE from 'three';
import { loadTexture } from './assets';
import type { Ground, GroundAt } from './scatter';
import { quality } from './quality';
import { sunDirection } from './sun';
import type { TreeSpec } from './trees';

/**
 * PLANTED ZONES
 * =============
 * Fills outlines on the map with dense New England planting.
 *
 *   await loadPlanting();                                          // once
 *   const planting = new Planting(zones, (x, z) => groundHeight);
 *   const forest = new Forest(renderer, [...trees, ...planting.shrubs]);   // shrubs and hedges
 *   const scatter = new Scatter(planting.over(groundAt));           // tall grass and flowers
 *   scene.add(forest.group, scatter.group, planting.group);
 *   planting.update(camera, time);                                 // every frame
 *
 * Zone { kind, outline: [x, z][], shade?: 0..1, density? }, metres, any simple polygon:
 *   verge       long grass with asters, goldenrod, black-eyed Susans and daisies, a few low shrubs
 *   foundation  mixed shrubs (burning bush, viburnum, evergreens), hydrangeas and ferns, 0.6 to 1.8 m
 *   bed         hydrangeas, flowering cushions, ferns and low colour, 0.4 to 1 m
 *   hedge       clipped hedge along the longest side of the outline; its height is `height` (default 1.1)
 *   grove       fern and leaf litter floor under trees
 * Plants stand in clumps, lean and vary, move in the wind, let the sun through and fade out with
 * distance. Keep outlines about 0.6 m clear of rails, ledges and riding lines: nothing is planted
 * outside an outline, but leaves reach a little over the edge.
 */
export type ZoneKind = 'verge' | 'foundation' | 'bed' | 'hedge' | 'grove';
export interface Zone { kind: ZoneKind; outline: [number, number][]; shade?: number; density?: number; height?: number }
type Placed = Zone & { box: [number, number, number, number] };

let sheet: THREE.Texture;
export async function loadPlanting() { sheet = await loadTexture('understory.webp', true, false); }

const FERN = 0, HYDRANGEA = 1, CUSHION = 2;
interface Plant { x: number; y: number; z: number; size: number; cell: number; yaw: number; tint: number; lean: number }
const clock = { value: 0 }, clockWas = { value: 0 };

/** Three leaning crossed cards and a low skirt, so a plant has body from every side and from above. */
function tuft() {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  const card = (yaw: number, tilt: number, w: number, h: number, out: number) => {
    const k = p.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [u, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const x = (u - 0.5) * w, y = t * h * Math.cos(tilt), d = out + t * h * Math.sin(tilt);
      p.push(x * c + d * s, y, -x * s + d * c); uv.push(u, t);
      const m = new THREE.Vector3((u - 0.5) * 0.9 * c + s * 0.5, 0.8, -(u - 0.5) * 0.9 * s + c * 0.5).normalize();
      n.push(m.x, m.y, m.z);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (let i = 0; i < 3; i++) card(i * 2.094, 0.20, 1.0, 1.0, -0.05);
  for (let i = 0; i < 3; i++) card(i * 2.094 + 1.05, 0.75, 0.8, 0.75, 0.05);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */`
  float yaw = aQ.y * 6.2831853, cy = cos(yaw), sy = sin(yaw);
  vec3 own = vec3(cy * position.x + sy * position.z, position.y, cy * position.z - sy * position.x) * aP.w;
  own.xz += own.y * aQ.w * vec2(cy, sy) * 0.25;
  vec3 still = aP.xyz + own;
  float ph = dot(aP.xz, vec2(0.34, 0.22));
  #define SWAY(T) vec3(vec2(0.86, 0.5) * (sin(T * 1.85 - ph) * 0.5 + 0.3 * sin(T * 3.3 + ph * 7.0 + position.x * 3.0)) * 0.05 * own.y * position.y, 0.0).xzy
  vec3 transformed = still + SWAY(uTime);
  #define MOTION_POS still + SWAY(uTimeWas)
  vCut = vec3((uv.x + aQ.x) / 3.0, uv.y, position.y);
  vTone = mix(vec3(0.82, 0.95, 0.80), vec3(1.14, 1.06, 0.86), aQ.z);`;
const HEAD = 'attribute vec4 aP, aQ; uniform float uTime, uTimeWas; varying vec3 vCut, vTone;';
const CUT = /* glsl */`
  vec4 tx = texture2D(tSheet, vCut.xy);
  vec2 fw = fwidth(vCut.xy) * vec2(1536.0, 512.0);
  if (tx.a * (1.0 + 0.2 * clamp(log2(max(fw.x, fw.y)), 0.0, 4.0)) < 0.45) discard;`;

export class Planting {
  readonly group = new THREE.Group();
  /** Bushes and hedges, to be added to the Forest list. */
  readonly shrubs: TreeSpec[] = [];
  private plants: Plant[] = [];
  private zones: Placed[];
  private mesh: THREE.Mesh;
  private p: THREE.InstancedBufferAttribute;
  private q: THREE.InstancedBufferAttribute;
  private last = new THREE.Vector3(1e9, 0, 0);
  private look = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private seed = 97;
  private rnd = () => ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647);

  constructor(zones: Zone[], private height: (x: number, z: number) => number, private room: (x: number, z: number, r: number) => boolean = () => true) {
    this.zones = zones.map((z) => {
      const xs = z.outline.map((p) => p[0]), zs = z.outline.map((p) => p[1]);
      return { ...z, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
    });
    for (const z of this.zones) this.fill(z);
    const n = Math.max(1, this.plants.length), g = tuft();
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.q = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.p); g.setAttribute('aQ', this.q);
    const uniforms = { tSheet: { value: sheet }, uTime: clock, uTimeWas: clockWas, uSunDir: { value: sunDirection } };
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.defines = { FOLIAGE: '' };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal; { float a = aQ.y * 6.2831853; objectNormal = vec3(cos(a) * normal.x + sin(a) * normal.z, normal.y, cos(a) * normal.z - sin(a) * normal.x); }')
        .replace('#include <begin_vertex>', VERT);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tSheet; uniform vec3 uSunDir; varying vec3 vCut, vTone;')
        .replace('#include <map_fragment>', `${CUT}\ndiffuseColor.rgb = tx.rgb * 1.12 * vTone * mix(0.42, 1.0, smoothstep(0.0, 0.75, vCut.z));`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float against = max(0.0, dot(-geometryViewDir, normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)));
          reflectedLight.directDiffuse *= 1.0 + vec3(1.3, 1.15, 0.6) * vCut.z * (0.16 + against * against);`);
    };
    mat.customProgramCacheKey = () => 'planting';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.receiveShadow = true; // their own soft shade is painted at the roots; bushes and hedges cast real shadows
    this.mesh.frustumCulled = false;
    this.mesh.name = 'planting';
    this.group.add(this.mesh);
    quality.onChange(() => this.last.setX(1e9));
  }

  private inside(z: Zone, x: number, y: number) {
    let hit = false;
    const o = z.outline;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++)
      if (o[i][1] > y !== o[j][1] > y && x < ((o[j][0] - o[i][0]) * (y - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) hit = !hit;
    return hit;
  }
  private clump(x: number, z: number, k: number) { return 0.5 + 0.5 * Math.sin(x * 0.9 + k * 2.1 + Math.sin(z * 0.7 + k)) * Math.cos(z * 0.8 - k * 1.3 + Math.sin(x * 0.5)); }

  private fill(zone: Placed) {
    const r = this.rnd, [x0, x1, z0, z1] = zone.box, dense = zone.density ?? 1;
    if (zone.kind === 'hedge') {
      // along the longest edge, centred between the two long sides
      let best = 0, a = zone.outline[0], b = a;
      zone.outline.forEach((p, i) => { const q = zone.outline[(i + 1) % zone.outline.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; a = p; b = q; } });
      const cx = zone.outline.reduce((s, p) => s + p[0], 0) / zone.outline.length, cz = zone.outline.reduce((s, p) => s + p[1], 0) / zone.outline.length;
      const dx = (b[0] - a[0]) / best, dz = (b[1] - a[1]) / best, off = (cx - a[0]) * -dz + (cz - a[1]) * dx, h = zone.height ?? 1.1;
      for (let s = h * 0.45; s < best - h * 0.3; s += h * 0.86) {
        const x = a[0] + dx * s - dz * off, z = a[1] + dz * s + dx * off;
        this.shrubs.push({ x, y: this.height(x, z) - 0.03, z, kind: 'hedge', height: h * (0.97 + r() * 0.06), yaw: Math.atan2(dx, dz) + (r() > 0.5 ? Math.PI : 0) });
      }
      return;
    }
    const step = { verge: 1.5, foundation: 0.72, bed: 0.55, grove: 1.0 }[zone.kind] / Math.sqrt(dense);
    for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) {
      const px = x + r() * step, pz = z + r() * step;
      if (!this.inside(zone, px, pz)) continue;
      const y = this.height(px, pz), c = this.clump(px, pz, 1), d = this.clump(px, pz, 5), shade = zone.shade ?? 0.3;
      const put = (cell: number, size: number) => {
        const plant = { x: px, y: y - 0.04, z: pz, size: size * (0.75 + r() * 0.5), cell, yaw: r(), tint: r(), lean: r() - 0.5 };
        if (this.room(px, pz, plant.size * 0.55)) this.plants.push(plant);
      };
      const bush = (h: number) => this.shrubs.push({ x: px, y: y - 0.05, z: pz, kind: 'shrub', height: h * (0.8 + r() * 0.45) });
      if (zone.kind === 'verge') {
        if (r() < 0.10) bush(0.8); else if (r() < 0.25) put(c > 0.6 && r() < 0.6 ? CUSHION : FERN, 0.4 + r() * 0.25);
      } else if (zone.kind === 'foundation') {
        if (r() < 0.34) bush(c > 0.55 ? 1.25 : 0.95);
        else if (d > 0.62) put(HYDRANGEA, 0.95); else if (r() < shade + 0.25) put(FERN, 0.75); else if (r() < 0.45) put(CUSHION, 0.35 + r() * 0.3); else if (r() < 0.5) put(HYDRANGEA, 0.6);
      } else if (zone.kind === 'bed') {
        if (r() < 0.07) bush(0.7); else put(c > 0.62 ? HYDRANGEA : r() < 0.3 + shade * 0.5 ? FERN : d > 0.55 || r() < 0.4 ? CUSHION : HYDRANGEA, (c > 0.62 ? 0.8 : 0.42) * (0.7 + r() * 0.6));
      } else if (r() < 0.35 + 0.5 * c) put(FERN, 0.6);
    }
  }

  /** Wraps a ground callback so zones get their long grass, flowers and litter. */
  over(at: GroundAt): GroundAt {
    const S = 16, grid = new Map<string, Placed[]>(); // coarse grid, so the callback stays quick on a whole campus
    for (const z of this.zones) for (let i = Math.floor(z.box[0] / S); i <= Math.floor(z.box[1] / S); i++) for (let j = Math.floor(z.box[2] / S); j <= Math.floor(z.box[3] / S); j++) {
      const k = `${i},${j}`;
      grid.set(k, [...(grid.get(k) ?? []), z]);
    }
    return (x, z) => {
      const g = at(x, z), near = grid.get(`${Math.floor(x / S)},${Math.floor(z / S)}`);
      if (!near) return g;
      for (const q of near) if (x >= q.box[0] && x <= q.box[1] && z >= q.box[2] && z <= q.box[3] && this.inside(q, x, z)) {
        const base: Ground = g ?? { y: this.height(x, z), grass: 1, leaves: 0.1 }, c = this.clump(x, z, 3);
        if (q.kind === 'verge') return { ...base, grass: 1, verge: 0.45 + 0.5 * c, flowers: 0.25 + 0.6 * this.clump(x, z, 9), leaves: Math.max(base.leaves, 0.1) };
        if (q.kind === 'grove') return { ...base, grass: 0.5, verge: 0.2, leaves: 0.7 };
        if (q.kind === 'hedge') return { ...base, grass: 1, verge: 0.12, leaves: 0.25 };
        return { ...base, grass: 0.8, verge: 0.28, flowers: 0.35 * c, leaves: 0.35 };
      }
      return g;
    };
  }

  update(camera: THREE.PerspectiveCamera, now = performance.now() / 1000) {
    const t = now % 1000;
    clockWas.value = Math.abs(t - clock.value) < 0.2 ? clock.value : t;
    clock.value = t;
    const f = camera.getWorldDirection(this.dir);
    if (camera.position.distanceToSquared(this.last) < 0.25 && f.dot(this.look) > 0.998) return;
    this.last.copy(camera.position);
    this.look.copy(f);
    const reach = quality.now.treeMid * 1.1, P = this.p.array as Float32Array, Q = this.q.array as Float32Array;
    const wide = Math.cos(Math.min(1.5, Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) + 0.2)), l = Math.hypot(f.x, f.z) || 1;
    let k = 0;
    for (const s of this.plants) {
      const dx = s.x - camera.position.x, dz = s.z - camera.position.z, d2 = dx * dx + dz * dz;
      if (d2 > reach * reach) continue;
      const d = Math.sqrt(d2);
      if (d > 4 && (dx * f.x + dz * f.z) / l < wide * d) continue;
      const o = k++ * 4;
      P[o] = s.x; P[o + 1] = s.y; P[o + 2] = s.z; P[o + 3] = s.size * Math.min(1, (reach - d) / (reach * 0.25)); // shrinks away at the limit, never pops
      Q[o] = s.cell; Q[o + 1] = s.yaw; Q[o + 2] = s.tint; Q[o + 3] = s.lean;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = k;
    this.mesh.visible = k > 0;
    for (const a of [this.p, this.q]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * 4); a.needsUpdate = true; }
  }
}

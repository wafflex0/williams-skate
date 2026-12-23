import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshDepthMaterial, MeshStandardMaterial, Vector3,
} from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR_DRAWN, SHAPES, type Car } from './traffic';
import type { View } from './view';

/** What each triangle is made of; the shader looks up colour and shine. */
enum Part { paint, glass, black, tyre, rim, lamp, tail, plate, chrome }

interface Body {
  /** Heights of hood, belt line, roof and boot lid. */
  hood: number; belt: number; roof: number; deck: number;
  /** Where things are along the car, from its middle, front positive. */
  cowl: number; roofFront: number; roofBack: number; backGlass: number;
  clearance: number; wheel: number;
  /** How much the sides lean in above the belt line. */
  lean: number;
  bed?: boolean;
}
const bodies: Body[] = [
  { hood: 0.93, belt: 0.95, roof: 1.45, deck: 1.05, cowl: 0.98, roofFront: 0.2, roofBack: -0.95, backGlass: -1.72, clearance: 0.2, wheel: 0.33, lean: 0.2 },
  { hood: 1.06, belt: 1.08, roof: 1.67, deck: 1.1, cowl: 1.05, roofFront: 0.35, roofBack: -1.75, backGlass: -2.18, clearance: 0.26, wheel: 0.36, lean: 0.17 },
  { hood: 0.96, belt: 0.98, roof: 1.49, deck: 1.02, cowl: 1.02, roofFront: 0.25, roofBack: -1.4, backGlass: -1.98, clearance: 0.2, wheel: 0.32, lean: 0.18 },
  { hood: 1.18, belt: 1.2, roof: 1.85, deck: 1.24, cowl: 1.25, roofFront: 0.6, roofBack: -0.55, backGlass: -0.78, clearance: 0.32, wheel: 0.4, lean: 0.17, bed: true },
];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

class Builder {
  p: number[] = [];
  part: number[] = [];
  wheel: number[] = [];
  spin: [number, number, number] = [0, 0, 0];
  tri(a: Vector3, b: Vector3, c: Vector3, part: Part) {
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.part.push(part); this.wheel.push(...this.spin); }
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, part: Part) {
    if (a.distanceToSquared(b) > 1e-8 && b.distanceToSquared(c) > 1e-8) this.tri(a, b, c, part);
    if (a.distanceToSquared(d) > 1e-8 && d.distanceToSquared(c) > 1e-8) this.tri(a, c, d, part);
  }
  box(cx: number, cy: number, cz: number, w: number, h: number, l: number, part: Part) {
    const c = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(cx + (x * w) / 2, cy + (y * h) / 2, cz + (z * l) / 2))));
    for (const [a, b, d, e] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) this.quad(c[a], c[b], c[d], c[e], part);
  }
  build(): BufferGeometry {
    let g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g = toCreasedNormals(g, 0.6);
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 1));
    g.setAttribute('aWheel', new BufferAttribute(new Float32Array(this.wheel), 3));
    return mergeVertices(g, 1e-4);
  }
}

/** A car body as a loft: cross-sections from tail to nose, with wheel arches cut into the lower edge. */
function carBody(shape: number, detail: 0 | 1 | 2): BufferGeometry {
  const S = SHAPES[shape], B = bodies[shape], b = new Builder(), L = S.length / 2, W = S.width / 2, axle = S.axle / 2, arch = B.wheel + 0.065;
  const stations = new Set<number>([-L, L, B.cowl, B.roofFront, B.roofBack, B.backGlass]);
  const add = (...z: number[]) => z.forEach((v) => { if (v > -L && v < L && ![...stations].some((q) => Math.abs(q - v) < 0.025)) stations.add(v); });
  add(L - 0.05, L - 0.16, L - 0.36, -L + 0.05, -L + 0.16, -L + 0.34);
  if (detail < 2) {
    add(B.cowl - 0.1, (B.cowl + B.roofFront) / 2, B.roofFront - 0.09, (B.roofFront + B.roofBack) / 2 + 0.04, (B.roofFront + B.roofBack) / 2 - 0.05, B.roofBack + 0.08, B.roofBack - 0.12);
    if (B.bed) add(B.backGlass - 0.04);
    const n = detail ? 3 : 7;
    for (const z of [axle, -axle]) for (let i = 0; i <= n; i++) add(z - Math.cos((i / n) * Math.PI) * arch);
    if (!detail) add(B.cowl + 0.35, B.cowl + 0.75);
  }
  const zs = [...stations].sort((a, c) => a - c);
  const top = (z: number) => {
    const nose = B.hood - 0.13 * smooth(B.cowl, L, z) ** 1.5 - 0.1 * smooth(L - 0.3, L, z);
    const tail = B.deck - 0.05 * smooth(B.backGlass, -L, z) - 0.05 * smooth(-L + 0.18, -L, z);
    if (z >= B.cowl) return nose;
    if (z >= B.roofFront) return mix(B.roof - 0.03, B.hood, smoothish((z - B.roofFront) / (B.cowl - B.roofFront)));
    if (z >= B.roofBack) return B.roof - 0.03 * Math.abs((z - (B.roofFront + B.roofBack) / 2) / ((B.roofFront - B.roofBack) / 2)) ** 2;
    if (z >= B.backGlass) return mix(B.deck, B.roof - 0.03, smoothish((z - B.backGlass) / (B.roofBack - B.backGlass)));
    return tail;
  };
  const row = detail < 2 ? 8 : 5;
  const ring = (z: number): Vector3[] => {
    const end = Math.max(smooth(L - 0.42, L, z), smooth(-L + 0.36, -L, z));
    const w = W * (1 - 0.2 * end ** 1.8), t = top(z), belt = Math.min(B.belt - 0.03 * smooth(B.cowl, L, z), t - 0.02);
    let low = B.clearance + 0.08 * end;
    for (const a of [axle, -axle]) { const d = Math.abs(z - a); if (d < arch && detail < 2) low = Math.max(low, B.wheel + Math.sqrt(arch * arch - d * d)); }
    const cabin = Math.min(1, Math.max(0, (t - belt - 0.05) / (B.roof - B.belt - 0.05)));
    const crease = Math.max(low + 0.02, 0.62 * B.belt), waist = Math.max(crease + 0.02, belt - 0.07);
    const upper = mix(w - 0.1, W - B.lean, cabin);
    const r = [
      new Vector3(w - 0.03, low, z), new Vector3(w, crease, z), new Vector3(w + 0.004, Math.max(crease + 0.01, mix(crease, waist, 0.3)), z), new Vector3(w - 0.012, waist, z), new Vector3(w - 0.045, belt, z),
      new Vector3(upper, Math.max(belt + 0.004, t - 0.055 * cabin - 0.012), z), new Vector3(upper - 0.16, t + 0.01 * cabin, z), new Vector3(0, t + 0.035, z),
    ];
    return row === 8 ? r : [r[0], r[2], r[4], r[5], r[7]];
  };
  const rings = zs.map(ring), mid = (B.roofFront + B.roofBack) / 2;
  const partOf = (z0: number, z1: number, k: number): Part => {
    const z = (z0 + z1) / 2, fine = row === 8, side = k === (fine ? 4 : 2), over = k > (fine ? 4 : 2), middle = k === row - 2, lights = k === (fine ? 2 : 1);
    if (B.bed && over && z < B.backGlass - 0.02) return Part.black;
    if (side && z < B.cowl - 0.12 && z > B.backGlass + 0.05) {
      if (z > B.roofFront - 0.1 && z > B.cowl - 0.2) return Part.paint;
      if (fine && Math.abs(z - mid) < 0.06) return Part.black;
      if (fine && z < B.roofBack - 0.05) return Part.paint;
      return Part.glass;
    }
    const front = z < B.cowl - 0.02 && z > B.roofFront, back = z < B.roofBack && z > B.backGlass;
    if (over && (front || back)) return middle || (fine && k === 6) ? Part.glass : Part.paint;
    if (lights && z > L - 0.36) return Part.lamp;
    if (lights && z < -L + 0.3) return Part.tail;
    return Part.paint;
  };
  const flip = (v: Vector3) => new Vector3(-v.x, v.y, v.z);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < row - 1; k++) {
    const [a, c, d, e] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], part = partOf(zs[i], zs[i + 1], k);
    b.quad(a, c, d, e, part);
    b.quad(flip(a), flip(e), flip(d), flip(c), part);
  }
  // ---- nose and tail panels
  for (const front of [true, false]) {
    const r = rings[front ? rings.length - 1 : 0], cols = [-1, -0.62, 0.62, 1];
    for (let k = 0; k < row - 1; k++) for (let c = 0; c < 3; c++) {
      const at = (q: Vector3, u: number) => new Vector3(q.x * u, q.y, q.z);
      const lampRow = k === (row === 8 ? 2 : 1);
      const part = lampRow ? (c === 1 ? (front ? Part.black : Part.paint) : front ? Part.lamp : Part.tail) : k === 0 && c === 1 ? Part.black : Part.paint;
      const q = [at(r[k], cols[c]), at(r[k], cols[c + 1]), at(r[k + 1], cols[c + 1]), at(r[k + 1], cols[c])];
      if (front) b.quad(q[0], q[1], q[2], q[3], part); else b.quad(q[0], q[3], q[2], q[1], part);
    }
    if (detail < 2) b.box(0, front ? 0.45 : B.belt * 0.7, front ? L + 0.012 : -L - 0.012, 0.31, 0.15, 0.02, Part.plate);
  }
  // ---- floor and wheel wells: dark, so nothing shows through
  if (detail < 2) {
    b.box(0, B.clearance + 0.14, 0, S.width - 0.42, 0.24, S.length - 0.5, Part.black);
    for (const z of [axle, -axle]) b.box(0, B.wheel + 0.2, z, S.width - 0.12, 0.42, arch * 1.72, Part.black);
    for (const s of [-1, 1]) b.box(s * (W + 0.07), B.belt + 0.07, B.cowl - 0.42, 0.16, 0.13, 0.1, detail ? Part.black : Part.paint);
  } else b.box(0, B.clearance + 0.1, 0, S.width - 0.3, 0.2, S.length - 0.4, Part.black);
  if (!detail) for (const s of [-1, 1]) for (const z of [mid + 0.28, mid - 0.62]) b.box(s * (W - 0.008), B.belt - 0.13, z, 0.03, 0.025, 0.15, Part.chrome);
  if (B.bed && detail < 2) for (const s of [-1, 1]) b.box(s * (W - 0.09), B.deck + 0.03, (B.backGlass - L) / 2, 0.1, 0.06, L + B.backGlass - 0.1, Part.paint);
  // ---- wheels
  const n = [18, 10, 6][detail];
  for (const z of [axle, -axle]) for (const s of [-1, 1]) {
    const R = B.wheel, x1 = s * (W - 0.02), x0 = s * (W - 0.24), hub = new Vector3(s * (W - 0.05), R, z);
    b.spin = [R, z, z > 0 ? 1 : 2];
    const at = (x: number, r: number, i: number) => new Vector3(x, R + Math.sin((i / n) * Math.PI * 2) * r, z + Math.cos((i / n) * Math.PI * 2) * r);
    const face = (a: Vector3, c: Vector3, d: Vector3, e: Vector3, part: Part) => (s < 0 ? b.quad(a, c, d, e, part) : b.quad(a, e, d, c, part));
    for (let i = 0; i < n; i++) {
      face(at(x0, R, i), at(x0, R, i + 1), at(x1 - s * 0.03, R, i + 1), at(x1 - s * 0.03, R, i), Part.tyre);
      if (detail < 2) face(at(x1 - s * 0.03, R, i), at(x1 - s * 0.03, R, i + 1), at(x1, R * 0.9, i + 1), at(x1, R * 0.9, i), Part.tyre);
      face(at(detail < 2 ? x1 : x1 - s * 0.03, detail < 2 ? R * 0.9 : R, i), at(detail < 2 ? x1 : x1 - s * 0.03, detail < 2 ? R * 0.9 : R, i + 1), at(x1 - s * 0.015, R * 0.68, i + 1), at(x1 - s * 0.015, R * 0.68, i), Part.tyre);
      // spokes: every other pair of slices is open, and dark
      const spoke = detail === 0 ? i % 3 !== 1 : true;
      const c = [at(x1 - s * 0.02, R * 0.68, i), at(x1 - s * 0.02, R * 0.68, i + 1)];
      if (s < 0) b.tri(c[0], c[1], hub, spoke ? Part.rim : Part.black); else b.tri(c[1], c[0], hub, spoke ? Part.rim : Part.black);
    }
    b.spin = [0, 0, 0];
  }
  return b.build();
}
const smoothish = (t: number) => mix(t, t * t * (3 - 2 * t), 0.35);

const ROOM = [9, 36, 90], FAR = [38, 125, CAR_DRAWN], FLOATS = 16;
const PARS = /* glsl */`
attribute float aPart;
attribute vec3 aWheel;
attribute vec4 iPlace, iBefore, iPose, iLook;
varying float vPart;
varying vec3 vPaint;
varying vec2 vState;
mat3 turn(float yaw) { float s = sin(yaw), c = cos(yaw); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 nose(float a) { float s = sin(a), c = cos(a); return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c); }
mat3 bank(float a) { float s = sin(a), c = cos(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
`;
const SETUP = /* glsl */`
mat3 rest = nose(iPose.x) * bank(iPose.y), facing = turn(iPlace.w) * rest, own = mat3(1.0);
if (aWheel.z > 0.5) { own = nose(-iPose.z); if (aWheel.z < 1.5) own = turn(iPose.w) * own; }
`;
const PLACE = /* glsl */`
vec3 local = position;
if (aWheel.z > 0.5) { vec3 hub = vec3(sign(position.x) * ${'0.8'}, aWheel.x, aWheel.y); local = hub + own * (position - hub); }
vec3 transformed = iPlace.xyz + facing * local;
#define MOTION_POS (iBefore.xyz + turn(iBefore.w) * (rest * local))
`;

/** Draws all cars, driving and parked: one call per shape and level of detail. */
export class CarView {
  readonly group = new Group();
  private readonly sets: { geometry: InstancedBufferGeometry; data: Float32Array; buffer: InstancedInterleavedBuffer }[][];
  private readonly owned: { dispose(): void }[] = [];
  /** Triangles in each shape and level, for the budget. */
  readonly triangles: number[][] = [];
  drawn = 0;

  constructor() {
    this.group.name = 'cars';
    const material = new MeshStandardMaterial({ roughness: 0.4, metalness: 0 });
    material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <beginnormal_vertex>', `${SETUP}\nvec3 objectNormal = facing * own * normal;`)
        .replace('#include <begin_vertex>', `${PLACE}\nvPart = aPart; vec3 paint = floor(mod(vec3(iLook.x / 65536.0, iLook.x / 256.0, iLook.x), 256.0)) / 255.0; vPaint = pow(paint, vec3(2.2)); vState = iLook.yz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying vec3 vPaint;\nvarying vec2 vState;')
        .replace('#include <map_fragment>', /* glsl */`
          if (vState.y < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vState.y) discard;
          int part = int(vPart + 0.5);
          float shine = 0.32, metal = 0.0;
          diffuseColor.rgb = vPaint;
          if (part == 1) { diffuseColor.rgb = vec3(0.012, 0.016, 0.018); shine = 0.06; }
          else if (part == 2) { diffuseColor.rgb = vec3(0.012); shine = 0.7; }
          else if (part == 3) { diffuseColor.rgb = vec3(0.016); shine = 0.92; }
          else if (part == 4) { diffuseColor.rgb = vec3(0.42, 0.43, 0.45); shine = 0.38; metal = 0.75; }
          else if (part == 5) { diffuseColor.rgb = vec3(0.75, 0.78, 0.8); shine = 0.12; }
          else if (part == 6) { diffuseColor.rgb = vec3(0.32, 0.008, 0.008); shine = 0.15; }
          else if (part == 7) { diffuseColor.rgb = vec3(0.6, 0.62, 0.6); shine = 0.5; }
          else if (part == 8) { diffuseColor.rgb = vec3(0.3); shine = 0.3; metal = 0.6; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = shine;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
        // a sun baked into the sky reflection can be brighter than the texture can hold
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined(USE_ENVMAP) && defined(STANDARD)\nradiance = mix(min(radiance, vec3(6.0)), vec3(1.0), vec3(notEqual(radiance, radiance)));\n#endif')
        .replace('#include <emissivemap_fragment>', 'if (part == 6) totalEmissiveRadiance = vec3(1.6, 0.03, 0.02) * vState.x; if (part == 5) totalEmissiveRadiance = vec3(0.12);');
    };
    material.customProgramCacheKey = () => 'car';
    const depth = new MeshDepthMaterial();
    depth.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', `${SETUP}\n${PLACE}`); };
    depth.customProgramCacheKey = () => 'car-shadow';
    this.owned.push(material, depth);
    this.sets = SHAPES.map((_, i) => ([0, 1, 2] as const).map((k) => {
      const base = carBody(i, k), geometry = new InstancedBufferGeometry();
      (this.triangles[i] ??= [])[k] = base.index!.count / 3;
      for (const n of ['position', 'normal', 'aPart', 'aWheel']) geometry.setAttribute(n, base.getAttribute(n));
      geometry.setIndex(base.index);
      const data = new Float32Array(ROOM[k] * FLOATS), buffer = new InstancedInterleavedBuffer(data, FLOATS, 1);
      buffer.setUsage(DynamicDrawUsage);
      ['iPlace', 'iBefore', 'iPose', 'iLook'].forEach((n, j) => geometry.setAttribute(n, new InterleavedBufferAttribute(buffer, 4, j * 4)));
      geometry.instanceCount = 0;
      const mesh = new Mesh(geometry, material);
      mesh.name = `car ${i} ${k}`;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      if (!k) { mesh.castShadow = true; mesh.customDepthMaterial = depth; }
      this.group.add(mesh);
      this.owned.push(geometry);
      return { geometry, data, buffer };
    }));
  }

  private put(c: Car, view: View) {
    const d = view.distance(c.x, c.z);
    if (d > CAR_DRAWN || !view.framed(c.x, c.y + 0.8, c.z, d < 40 ? 9 : 3)) return;
    const set = this.sets[c.shape];
    let k = d < FAR[0] ? 0 : d < FAR[1] ? 1 : 2;
    while (k < 2 && set[k].geometry.instanceCount >= ROOM[k]) k++;
    const l = set[k];
    if (l.geometry.instanceCount >= ROOM[k]) return;
    const a = l.data;
    let i = l.geometry.instanceCount++ * FLOATS;
    a[i++] = c.x; a[i++] = c.y; a[i++] = c.z; a[i++] = c.yaw;
    a[i++] = c.px; a[i++] = c.py; a[i++] = c.pz; a[i++] = c.pyaw;
    a[i++] = c.pitch; a[i++] = c.roll; a[i++] = c.wheel % (Math.PI * 2); a[i++] = c.steer;
    a[i++] = c.paint; a[i++] = c.brake; a[i++] = d > CAR_DRAWN - 40 ? (CAR_DRAWN - d) / 40 : 1; a[i] = 0;
    this.drawn++;
  }
  update(cars: readonly Car[], parked: readonly Car[], view: View) {
    for (const set of this.sets) for (const l of set) l.geometry.instanceCount = 0;
    this.drawn = 0;
    for (const c of cars) if (c.alive) this.put(c, view);
    for (const c of parked) this.put(c, view);
    for (const set of this.sets) for (const l of set) if (l.geometry.instanceCount) l.buffer.needsUpdate = true;
  }
  dispose() { for (const o of this.owned) o.dispose(); this.group.removeFromParent(); }
}

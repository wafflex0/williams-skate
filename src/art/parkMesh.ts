import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DECK, rails, solids, type Solid } from '../park';
import { noiseTexture, surface } from './materials';

/**
 * Dresses the park's plain solids: bevelled concrete, steel edging, coping,
 * plywood sheets with frames behind, pipe rails with bases, brick with stone caps.
 * Everything skateable stays within 5 mm of the collision shape in park.ts.
 */
type V3 = [number, number, number];
const key = (m: THREE.Material) => m.uuid;

/** Collects geometry by material so the whole park is a couple of dozen draw calls. */
class Pile {
  private parts = new Map<string, { m: THREE.Material; g: THREE.BufferGeometry[] }>();
  add(g: THREE.BufferGeometry, m: THREE.Material) {
    if (!this.parts.has(key(m))) this.parts.set(key(m), { m, g: [] });
    const flat = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(k)) flat.deleteAttribute(k);
    this.parts.get(key(m))!.g.push(flat);
  }
  build(cast = true): THREE.Mesh[] {
    return [...this.parts.values()].map(({ m, g }) => {
      const mesh = new THREE.Mesh(mergeGeometries(g), m);
      mesh.castShadow = cast; mesh.receiveShadow = true;
      return mesh;
    });
  }
}

class Faces {
  p: number[] = []; n: number[] = []; uv: number[] = [];
  /** Flat polygon, corners counter-clockwise from outside. */
  poly(...c: V3[]) {
    const [a, b, d] = [c[0], c[1], c[2]].map((q) => new THREE.Vector3(...q));
    const n = b.clone().sub(a).cross(d.sub(a)).normalize();
    for (let i = 1; i < c.length - 1; i++) for (const q of [c[0], c[i], c[i + 1]]) { this.p.push(...q); this.n.push(n.x, n.y, n.z); this.uv.push(Math.abs(n.x) > 0.7 ? q[2] : q[0], Math.abs(n.y) > 0.7 ? -q[2] : q[1]); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** Box whose top and upright edges are cut back by b. Which = keep only some faces. */
export function bevelBox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b: number, which: 'all' | 'top' | 'sides' = 'all') {
  const f = new Faces(), top = which !== 'sides', sides = which !== 'top';
  const t = y1 - b;
  if (top) {
    f.poly([x0 + b, y1, z1 - b], [x1 - b, y1, z1 - b], [x1 - b, y1, z0 + b], [x0 + b, y1, z0 + b]);
    if (b) {
      f.poly([x0 + b, t, z1], [x1 - b, t, z1], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]);
      f.poly([x1 - b, t, z0], [x0 + b, t, z0], [x0 + b, y1, z0 + b], [x1 - b, y1, z0 + b]);
      f.poly([x1, t, z1 - b], [x1, t, z0 + b], [x1 - b, y1, z0 + b], [x1 - b, y1, z1 - b]);
      f.poly([x0, t, z0 + b], [x0, t, z1 - b], [x0 + b, y1, z1 - b], [x0 + b, y1, z0 + b]);
      f.poly([x1 - b, t, z1], [x1, t, z1 - b], [x1 - b, y1, z1 - b]);
      f.poly([x1, t, z0 + b], [x1 - b, t, z0], [x1 - b, y1, z0 + b]);
      f.poly([x0 + b, t, z0], [x0, t, z0 + b], [x0 + b, y1, z0 + b]);
      f.poly([x0, t, z1 - b], [x0 + b, t, z1], [x0 + b, y1, z1 - b]);
    }
  }
  if (sides) {
    f.poly([x0 + b, y0, z1], [x1 - b, y0, z1], [x1 - b, t, z1], [x0 + b, t, z1]);
    f.poly([x1 - b, y0, z0], [x0 + b, y0, z0], [x0 + b, t, z0], [x1 - b, t, z0]);
    f.poly([x1, y0, z1 - b], [x1, y0, z0 + b], [x1, t, z0 + b], [x1, t, z1 - b]);
    f.poly([x0, y0, z0 + b], [x0, y0, z1 - b], [x0, t, z1 - b], [x0, t, z0 + b]);
    if (b) {
      f.poly([x1 - b, y0, z1], [x1, y0, z1 - b], [x1, t, z1 - b], [x1 - b, t, z1]);
      f.poly([x1, y0, z0 + b], [x1 - b, y0, z0], [x1 - b, t, z0], [x1, t, z0 + b]);
      f.poly([x0 + b, y0, z0], [x0, y0, z0 + b], [x0, t, z0 + b], [x0 + b, t, z0]);
      f.poly([x0, y0, z1 - b], [x0 + b, y0, z1], [x0 + b, t, z1], [x0, t, z1 - b]);
    }
  }
  return f.geometry();
}

/** The rideable top of a profile, smooth over curves, with (x, distance along) in metres as UVs. */
function skin(s: Solid, from: number, to: number, flip: boolean) {
  const pts = s.profile.slice(from, to + 1);
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  pts.forEach(([z, y], i) => {
    if (i) run += Math.hypot(z - pts[i - 1][0], y - pts[i - 1][1]);
    const [za, ya] = pts[Math.max(0, i - 1)], [zb, yb] = pts[Math.min(pts.length - 1, i + 1)];
    let nz = -(yb - ya), ny = zb - za;
    const l = Math.hypot(nz, ny) * (ny < 0 ? -1 : 1);
    nz /= l; ny /= l;
    for (const x of [s.x0, s.x1]) { p.push(x, y, z); n.push(0, ny, nz); uv.push(x, run); }
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
function cap(s: Solid, x: number, outward: 1 | -1) {
  const shape = new THREE.Shape(s.profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ShapeGeometry(shape); // z -> x, y -> y, facing +z
  const p = g.getAttribute('position');
  const out = new THREE.BufferGeometry();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (let i = 0; i < p.count; i++) { pos.push(x, p.getY(i), p.getX(i)); nor.push(outward, 0, 0); uv.push(p.getX(i), p.getY(i)); }
  const idx = [...g.index!.array];
  // (z, y) plane seen from +x runs right to left, so ShapeGeometry's winding already faces -x
  if (outward === 1) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

export function pipe(points: THREE.Vector3[], r: number, sides = 14) {
  if (points.length === 2) {
    const [a, b] = points;
    const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const m = a.clone().lerp(b, 0.5);
    return g.translate(m.x, m.y, m.z);
  }
  // rounded elbows
  const path = new THREE.CurvePath<THREE.Vector3>();
  let from = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const c = points[i], R = Math.min(0.09, c.distanceTo(points[i - 1]) * 0.45, c.distanceTo(points[i + 1]) * 0.45);
    const a = c.clone().add(points[i - 1].clone().sub(c).setLength(R)), b = c.clone().add(points[i + 1].clone().sub(c).setLength(R));
    path.add(new THREE.LineCurve3(from, a));
    path.add(new THREE.QuadraticBezierCurve3(a, c, b));
    from = b;
  }
  path.add(new THREE.LineCurve3(from, points[points.length - 1]));
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 60, r, sides);
}

/** Thin worn layer on top of a surface: paint, wax, tar. UVs are in metres. */
export function decal(color: THREE.ColorRepresentation, cover: number, roughness = 0.8, soft = 0.06) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tNoise: { value: noiseTexture() }, uCover: { value: cover }, uSoft: { value: soft } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM; varying vec3 vW; attribute vec2 edge; varying vec2 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = uv; vE = edge; vW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vM; varying vec3 vW; varying vec2 vE; uniform sampler2D tNoise; uniform float uCover, uSoft;')
      .replace('#include <map_fragment>', /* glsl */`
        vec2 q = vec2(vW.x + vW.y, vW.z);
        float w = texture2D(tNoise, q / 1.7).r * 0.45 + texture2D(tNoise, q / 0.31).g * 0.35 + texture2D(tNoise, q / 5.3).b * 0.35;
        vec2 e = smoothstep(vec2(0.0), vec2(uSoft), min(vE, 1.0 - vE));
        diffuseColor.a = smoothstep(1.0 - uCover, 1.12 - uCover + 0.12, w) * e.x * e.y;`);
  };
  m.customProgramCacheKey = () => 'decal';
  return m;
}
/** Flat strip between two points on the ground or a slope; `up` is the surface normal. */
function strip(a: THREE.Vector3, b: THREE.Vector3, width: number, up = new THREE.Vector3(0, 1, 0), raise = 0.0015) {
  const d = b.clone().sub(a), side = up.clone().cross(d).setLength(width / 2), o = up.clone().multiplyScalar(raise);
  const c = [a.clone().add(side), a.clone().sub(side), b.clone().sub(side), b.clone().add(side)].map((v) => v.add(o));
  const g = new THREE.BufferGeometry();
  const L = d.length();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => c[i].toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3, 4, 5].flatMap(() => up.toArray()), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, width, 0, width, L, 0, 0, width, L, 0, L], 2));
  g.setAttribute('edge', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
}

export function buildPark(): THREE.Group {
  const group = new THREE.Group();
  const pile = new Pile(), flat = new Pile();
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const asphalt = surface('asphalt', { litter: 0.08, damp: 0.27 });
  const lawn = surface('grass', { litter: 0.12 });
  const slab = surface('concrete', { joints: [1.5, 1.5] });
  const cast = surface('concrete', { tint: 0xf2eee4 });
  const paving = surface('paving', { litter: 0.08 });
  const brick = surface('brick');
  const stone = surface('concrete', { tint: 0xffffff, joints: [1.2, 9] });
  const ply = surface('wood', { uv: 'mesh', joints: [2.44, 1.22], screws: true, tint: 0xe6dccb });
  const plySide = surface('wood', { uv: 'mesh', tint: 0xb9a78e });
  const steel = surface('metal', { tint: 0xc9c9c6 });
  const galv = surface('metal', { tint: 0xa9adb0 });
  const tar = surface('asphalt', { tint: 0x7d7d80 });

  for (const s of solids) {
    const zs = s.profile.map((q) => q[0]), ys = s.profile.map((q) => q[1]);
    const z0 = Math.min(...zs), z1 = Math.max(...zs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const isBox = s.profile.length === 4 && new Set(zs).size === 2 && new Set(ys).size === 2;
    if (isBox) {
      if (s.surface === 'asphalt') flat.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0, 'top'), asphalt);
      else if (s.surface === 'grass') flat.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0, 'top'), lawn);
      else if (s.surface === 'stairs') pile.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0.012), cast);
      else if (s.surface === 'brick' && y1 === DECK) {
        pile.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0, 'top'), paving);
        pile.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0, 'sides'), brick);
      } else if (s.surface === 'brick') {
        pile.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0, 'sides'), brick);
        const o = 0.035;
        pile.add(bevelBox(s.x0 - o, s.x1 + o, y1, y1 + 0.075, z0 - o, z1 + o, 0.012), stone);
      } else pile.add(bevelBox(s.x0, s.x1, y0, y1, z0, z1, 0.008), s.surface === 'concrete' ? slab : cast);
      continue;
    }
  }

  // ---- shaped pieces, profile by profile
  for (const s of solids.filter((q) => q.surface === 'concrete' && q.profile.length === 3)) {
    const foot = s.profile[0], lip = s.profile[2];
    const ramp: Solid = { ...s, profile: [foot, lip] };
    pile.add(skin(ramp, 0, 1, true), slab);
    pile.add(cap(s, s.x0, -1), cast); pile.add(cap(s, s.x1, 1), cast);
  }
  for (const s of solids.filter((q) => q.surface === 'wood')) {
    if (s.profile.length === 3) {
      // kicker: [foot, back foot, lip] in either order
      const lip = s.profile.reduce((a, b) => (b[1] > a[1] ? b : a));
      const foot = s.profile.find((q) => q[1] === 0 && q[0] !== lip[0])!;
      const ramp: Solid = { ...s, profile: [foot, lip] };
      const up = lip[0] > foot[0];
      pile.add(skin(ramp, 0, 1, up), ply);
      pile.add(cap(s, s.x0, -1), plySide); pile.add(cap(s, s.x1, 1), plySide);
      const back = new Faces(), z = lip[0];
      if (up) back.poly([s.x0, 0, z], [s.x1, 0, z], [s.x1, lip[1], z], [s.x0, lip[1], z]); else back.poly([s.x1, 0, z], [s.x0, 0, z], [s.x0, lip[1], z], [s.x1, lip[1], z]);
      pile.add(back.geometry(), plySide);
      const slope = Math.hypot(lip[0] - foot[0], lip[1]), n = v(0, Math.abs(lip[0] - foot[0]) / slope, (up ? -1 : 1) * lip[1] / slope);
      const along = v(0, lip[1], lip[0] - foot[0]).normalize();
      // steel kick plate at the foot, steel angle on the lip
      const f = v((s.x0 + s.x1) / 2, 0, foot[0]);
      const plate = (at: THREE.Vector3, len: number) => {
        const g = new THREE.BoxGeometry(s.x1 - s.x0, 0.004, len);
        g.applyMatrix4(new THREE.Matrix4().makeBasis(v(1, 0, 0), n, v(1, 0, 0).cross(n)));
        return g.translate(at.x, at.y, at.z);
      };
      pile.add(plate(f.clone().addScaledVector(along, 0.13).addScaledVector(n, 0.001), 0.26), steel);
      pile.add(plate(v(f.x, lip[1], lip[0]).addScaledVector(along, -0.035).addScaledVector(n, 0.001), 0.07), steel);
      for (const x of [s.x0 - 0.0, s.x1 + 0.0]) for (const t of [0.36, 0.68]) { // studs showing on the cheeks
        const z = foot[0] + (lip[0] - foot[0]) * t, h = lip[1] * t - 0.02;
        pile.add(new THREE.BoxGeometry(0.018, h, 0.038).translate(x, h / 2, z), plySide);
      }
      continue;
    }
    // quarter pipe: 17 curve points, then deck back, bottom back, bottom front
    const lip = s.profile[16], foot = s.profile[0], dir = Math.sign(lip[0] - foot[0]);
    pile.add(skin(s, 0, 16, dir > 0), ply);
    const back = s.profile[17][0], y = lip[1];
    pile.add(bevelBox(s.x0, s.x1, y - 0.02, y, Math.min(lip[0], back), Math.max(lip[0], back), 0, 'top'), surface('wood', { joints: [2.44, 1.22], screws: true, tint: 0xd6cab6 }));
    pile.add(cap(s, s.x0, -1), plySide); pile.add(cap(s, s.x1, 1), plySide);
    const wall = new Faces();
    if (dir < 0) wall.poly([s.x1, foot[1] - 0.2, back], [s.x0, foot[1] - 0.2, back], [s.x0, y, back], [s.x1, y, back]);
    else wall.poly([s.x0, foot[1] - 0.2, back], [s.x1, foot[1] - 0.2, back], [s.x1, y, back], [s.x0, y, back]);
    pile.add(wall.geometry(), plySide);
    // coping: 60 mm pipe set so it stands 8 mm proud, and a steel approach plate
    pile.add(pipe([v(s.x0, y - 0.022, lip[0] + dir * 0.012), v(s.x1, y - 0.022, lip[0] + dir * 0.012)], 0.03, 16), steel);
    pile.add(new THREE.BoxGeometry(s.x1 - s.x0, 0.004, 0.42).translate((s.x0 + s.x1) / 2, foot[1] + 0.003, foot[0] + dir * 0.06), steel);
    // safety rail along the back of the deck
    const ry = [0.5, 0.95];
    for (const h of ry) pile.add(pipe([v(s.x0 + 0.05, y + h, back - dir * 0.06), v(s.x1 - 0.05, y + h, back - dir * 0.06)], 0.021, 10), galv);
    for (let x = s.x0 + 0.05; x <= s.x1; x += (s.x1 - s.x0 - 0.1) / 8) pile.add(pipe([v(x, y, back - dir * 0.06), v(x, y + 0.95, back - dir * 0.06)], 0.021, 10), galv);
  }

  // ---- steel on the ledges, pipe rails
  const down = new THREE.Raycaster();
  const early = pile.build();
  early.forEach((m) => group.add(m));
  flat.build(false).forEach((m) => group.add(m));
  group.updateMatrixWorld(true);
  const iron = new Pile();
  const wax = decal(0x2b2723, 0.72, 0.35, 0.3), waxG: THREE.BufferGeometry[] = [];
  for (const r of rails) {
    if (r.kind === 'ledge') {
      const mid = solids.find((s) => s.surface === 'concrete' && s.x0 <= r.a.x && s.x1 >= r.a.x && s.profile.some((q) => q[0] === r.a.z))!;
      const out = r.a.x === mid.x0 ? -1 : 1; // which side the edge faces
      const L = r.a.distanceTo(r.b), z = (r.a.z + r.b.z) / 2, y = r.a.y;
      iron.add(new THREE.BoxGeometry(0.05, 0.005, L - 0.016).translate(r.a.x - out * 0.0235, y + 0.0005, z), steel);
      iron.add(new THREE.BoxGeometry(0.005, 0.05, L - 0.016).translate(r.a.x + out * 0.0005, y - 0.0235, z), steel);
      waxG.push(strip(v(r.a.x - out * 0.10, y, r.a.z), v(r.b.x - out * 0.10, y, r.b.z), 0.20, v(0, 1, 0), 0.0035));
      waxG.push(strip(v(r.a.x, y - 0.12, r.a.z), v(r.b.x, y - 0.12, r.b.z), 0.16, v(out, 0, 0), 0.002));
      continue;
    }
    const R = 0.03, drop = v(0, -R, 0);
    const a = r.a.clone().add(drop), b = r.b.clone().add(drop), d = b.clone().sub(a).normalize();
    const floor = (p: THREE.Vector3) => { down.set(p.clone().add(v(0, -0.05, 0)), v(0, -1, 0)); return down.intersectObjects(early.concat(group.children as THREE.Mesh[]), false)[0]?.point ?? v(p.x, 0, p.z); };
    // One bent tube: foot, rail, foot. Bends sit outside the grindable span.
    const a1 = a.clone().addScaledVector(d, -0.07), b1 = b.clone().addScaledVector(d, 0.07);
    const fa = floor(a1), fb = floor(b1);
    iron.add(pipe([fa, a1, b1, fb], R, 16), steel);
    const feet = [fa, fb];
    const span = a.distanceTo(b), mids = Math.max(1, Math.round(span / 2.6) - 1);
    for (let i = 1; i <= mids; i++) {
      const top = a.clone().lerp(b, i / (mids + 1)), f = floor(top);
      iron.add(pipe([f, top], 0.024, 12), steel);
      iron.add(new THREE.TorusGeometry(0.026, 0.006, 6, 14).rotateX(Math.PI / 2).translate(top.x, top.y - R - 0.001, top.z), galv); // weld
      feet.push(f);
    }
    for (const f of feet) {
      iron.add(bevelBox(f.x - 0.075, f.x + 0.075, f.y, f.y + 0.009, f.z - 0.075, f.z + 0.075, 0.002), galv);
      iron.add(new THREE.TorusGeometry(0.031, 0.007, 6, 16).rotateX(Math.PI / 2).translate(f.x, f.y + 0.010, f.z), galv);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) iron.add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.010, 6).translate(f.x + x * 0.055, f.y + 0.014, f.z + z * 0.055), steel);
    }
    waxG.push(strip(a.clone().add(v(0, R, 0)), b.clone().add(v(0, R, 0)), 0.03, v(0, 1, 0).addScaledVector(d, -d.y).normalize(), 0.001));
  }

  // ---- finishing: plaza border, stair nosings, curb by the lawn
  const border = surface('concrete', { joints: [1.2, 0.9], tint: 0xf4f0e6, offset: -1 });
  const y = DECK + 0.002;
  for (const [x0, x1, z0, z1] of [[-14, 14, 10, 10.35], [-14, -13.65, 10.35, 28.2], [13.65, 14, 10.35, 28.2]]) iron.add(bevelBox(x0, x1, y - 0.001, y, z0, z1, 0, 'top'), border);
  for (let i = 0; i < 5; i++) {
    const z = 10 - i * 0.36;
    iron.add(new THREE.BoxGeometry(7.94, 0.003, 0.045).translate(0, DECK - i * 0.18 + 0.0015, z + 0.045), tar);
  }
  iron.add(bevelBox(21.85, 22.15, -0.05, 0.012, -40, 40, 0.006), surface('concrete', { joints: [9, 2.4], tint: 0xf4f0e6 }));
  // drain and manhole
  iron.add(new THREE.CylinderGeometry(0.34, 0.34, 0.006, 40).translate(-14, 0.002, -4), galv);
  iron.build().forEach((m) => group.add(m));

  // ---- the lot's past life: worn parking lines, patched trenches, crack sealer
  const add = (g: THREE.BufferGeometry[], m: THREE.Material) => { const o = new THREE.Mesh(mergeGeometries(g), m); o.receiveShadow = true; o.renderOrder = 1; group.add(o); };
  add(waxG, wax);
  const lines: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= 12; i++) lines.push(strip(v(-29.4, 0, -36 + i * 2.7), v(-24.2, 0, -36 + i * 2.7), 0.10));
  for (let i = 0; i <= 9; i++) lines.push(strip(v(14.5, 0, -34 + i * 2.7), v(19.5, 0, -34 + i * 2.7), 0.10));
  lines.push(strip(v(14.5, 0, -34), v(14.5, 0, -9.7), 0.10));
  add(lines, decal(0xd9d6cc, 0.62, 0.85, 0.03));
  const patches = [strip(v(-21, 0, 38), v(-19, 0, 20), 0.8), strip(v(-24, 0, -12), v(-15, 0, -13), 2.2), strip(v(9.5, 0, -11), v(21.5, 0, -15.5), 1.6), strip(v(-4, 0, -21), v(-4, 0, -24.5), 1.6)];
  add(patches, surface('asphalt', { tint: 0xb4b4b6, offset: -2 }));
  const seal: THREE.BufferGeometry[] = [];
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 13; k++) {
    let p = v(-28 + rnd() * 48, 0, -38 + rnd() * 44), a = rnd() * 6.28;
    for (let i = 0; i < 9; i++) { const q = p.clone().add(v(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.5 + rnd() * 0.8)); seal.push(strip(p, q, 0.05 + rnd() * 0.03, undefined, 0.002)); p = q; a += (rnd() - 0.5) * 1.1; }
  }
  add(seal, decal(0x1c1c1e, 0.95, 0.6, 0.01));
  return group;
}

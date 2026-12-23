import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from './materials';
import { bevelBox, pipe } from './parkMesh';

/**
 * CAMPUS FURNITURE
 * ================
 *
 *   const props = new Props();
 *   props.place('lamp', { x: 4, y: 0, z: -10 });
 *   props.place('bench', { x: 6, y: 0, z: -9, yaw: Math.PI / 2 });
 *   props.wall([{ x: 0, y: 0, z: 0 }, { x: 12, y: 0.4, z: 3 }], 0.7);   // dry fieldstone, any path
 *   scene.add(props.build());                                          // once, after placing
 *
 * Each kind is instanced: one draw call per material however many are placed. They have no
 * collision; `footprint` gives [half width, half depth, height] in metres for that.
 * yaw 0 faces +z. Kinds: lamp, bench, bikeRack, bin, bollard, planter.
 */
export type PropKind = 'lamp' | 'bench' | 'bikeRack' | 'bin' | 'bollard' | 'planter';
export interface PropAt { x: number; y: number; z: number; yaw?: number; scale?: number }
export const footprint: Record<PropKind, [number, number, number]> = {
  lamp: [0.18, 0.18, 4.1], bench: [0.9, 0.32, 0.86], bikeRack: [1.25, 0.05, 0.82], bin: [0.3, 0.3, 1.0], bollard: [0.1, 0.1, 0.95], planter: [0.55, 0.55, 0.6],
};
type Part = [THREE.BufferGeometry, THREE.Material];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const turned = (pts: [number, number][], n = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
const box = (x: number, y: number, z: number, w: number, h: number, d: number, b = 0.004) => bevelBox(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, b);

function model(kind: PropKind): Part[] {
  const iron = surface('metal', { uv: 'mesh', tint: 0x23262a }), steel = surface('metal', { uv: 'mesh', tint: 0x8d9296 });
  const timber = surface('wood', { tint: 0xb98f62, scale: 0.8 }), cast = surface('concrete', { tint: 0xe9e4d8 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.25, emissive: 0xffd9a0, emissiveIntensity: 0.35 });
  switch (kind) {
    case 'lamp': return [
      [turned([[0.17, 0], [0.17, 0.10], [0.13, 0.14], [0.115, 0.52], [0.075, 0.62], [0.058, 0.75], [0.045, 3.2], [0.06, 3.24], [0.06, 3.29], [0.04, 3.33], [0.10, 3.42], [0.12, 3.46], [0.0, 3.46]]), iron],
      [turned([[0.105, 3.46], [0.145, 3.62], [0.165, 3.80], [0.15, 3.86], [0, 3.86]]), lamp],
      [turned([[0.20, 3.84], [0.20, 3.87], [0.13, 3.97], [0.05, 4.02], [0.02, 4.12], [0, 4.13]]), iron],
      ...[0, 1, 2, 3].map((i): Part => { const a = i * Math.PI / 2 + 0.78; return [pipe([v(Math.cos(a) * 0.115, 3.45, Math.sin(a) * 0.115), v(Math.cos(a) * 0.178, 3.85, Math.sin(a) * 0.178)], 0.008, 6), iron]; }),
    ];
    case 'bench': return [
      ...[0, 1, 2, 3, 4].map((i): Part => [box(0, 0.445, -0.20 + i * 0.095, 1.8, 0.034, 0.08, 0.008), timber]),
      ...[0, 1, 2].map((i): Part => [box(0, 0.58 + i * 0.105, -0.262 - i * 0.022, 1.8, 0.08, 0.032, 0.008), timber]),
      ...[-0.72, 0.72].flatMap((x): Part[] => [
        [pipe([v(x, 0.0, 0.22), v(x, 0.42, 0.20), v(x, 0.42, -0.23), v(x, 0.84, -0.33)], 0.02, 8), iron],
        [pipe([v(x, 0.0, -0.30), v(x, 0.42, -0.22)], 0.02, 8), iron],
        [pipe([v(x, 0.42, 0.21), v(x, 0.64, 0.23), v(x, 0.64, -0.27)], 0.016, 8), iron],
      ]),
    ];
    case 'bikeRack': return [-0.9, -0.3, 0.3, 0.9].flatMap((x): Part[] => [
      [pipe([v(x - 0.2, 0, 0), v(x - 0.2, 0.8, 0), v(x + 0.2, 0.8, 0), v(x + 0.2, 0, 0)], 0.024, 10), steel],
      ...[-0.2, 0.2].map((o): Part => [box(x + o, 0.006, 0, 0.12, 0.012, 0.12, 0.002), steel]),
    ]);
    case 'bin': return [
      [turned([[0.24, 0.04], [0.28, 0.05], [0.28, 0.82], [0.30, 0.84], [0.30, 0.88], [0.27, 0.89], [0.20, 1.0], [0.0, 1.01]], 24), iron],
      ...Array.from({ length: 18 }, (_, i): Part => { const a = (i / 18) * Math.PI * 2; return [box(0, 0.44, 0.292, 0.05, 0.74, 0.018, 0.004).rotateY(a), timber]; }),
    ];
    case 'bollard': return [[turned([[0.085, 0], [0.085, 0.04], [0.06, 0.07], [0.06, 0.82], [0.075, 0.84], [0.075, 0.88], [0.05, 0.94], [0, 0.95]], 16), iron]];
    case 'planter': return [
      [turned([[0.36, 0], [0.40, 0.02], [0.52, 0.52], [0.56, 0.53], [0.56, 0.60], [0.48, 0.60], [0.47, 0.52], [0, 0.52]], 28), cast],
    ];
  }
}

export class Props {
  private spots = new Map<PropKind, THREE.Matrix4[]>();
  private stones: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  private seed = 311;
  private rnd = () => ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647);

  place(kind: PropKind, p: PropAt) {
    const m = new THREE.Matrix4().compose(v(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), p.yaw ?? 0), v(1, 1, 1).multiplyScalar(p.scale ?? 1));
    this.spots.set(kind, [...(this.spots.get(kind) ?? []), m]);
  }

  /** Low New England field wall: fitted stones in rough courses, larger at the bottom, flat caps on top. */
  wall(path: PropAt[], height = 0.7, thickness = 0.5) {
    const r = this.rnd;
    for (let k = 0; k + 1 < path.length; k++) {
      const a = v(path[k].x, path[k].y, path[k].z), b = v(path[k + 1].x, path[k + 1].y, path[k + 1].z);
      const L = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let y = 0; y < height - 0.04;) {
        const cap = y > height - 0.24, h = cap ? 0.11 : 0.15 + r() * 0.05 + (y < 0.1 ? 0.06 : 0);
        for (let s = -r() * 0.2; s < L;) {
          const w = cap ? 0.4 + r() * 0.4 : 0.2 + r() * 0.34, mid = a.clone().lerp(b, THREE.MathUtils.clamp((s + w / 2) / L, 0, 1));
          for (const side of cap ? [0] : [-1, 1]) {
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.14, yaw + (r() - 0.5) * 0.16, (r() - 0.5) * 0.14, 'YXZ'));
            const at = mid.clone().add(v(side * thickness * 0.24 + (r() - 0.5) * 0.04, y + h / 2, 0).applyAxisAngle(v(0, 1, 0), yaw));
            const g = 0.75 + r() * 0.5, warm = r() * 0.10;
            this.stones.push({ m: new THREE.Matrix4().compose(at, q, v(cap ? thickness * 1.12 : thickness * (0.52 + r() * 0.12), h * (1.10 + r() * 0.16), w * 1.10)), c: new THREE.Color(g * (0.80 + warm), g * 0.79, g * (0.79 - warm)) });
          }
          s += w;
        }
        y += h * 0.96;
      }
    }
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'props';
    const add = (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[], colors?: THREE.Color[]) => {
      const mesh = new THREE.InstancedMesh(g, m, at.length);
      at.forEach((x, i) => { mesh.setMatrixAt(i, x); if (colors) mesh.setColorAt(i, colors[i]); });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    };
    for (const [kind, at] of this.spots) {
      const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
      for (const [g, m] of model(kind)) {
        const flat = g.index ? g.toNonIndexed() : g;
        for (const n of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(n)) flat.deleteAttribute(n);
        by.set(m, [...(by.get(m) ?? []), flat]);
      }
      for (const [m, g] of by) add(mergeGeometries(g), m, at);
    }
    // three stone shapes: rounded, slightly dented blocks
    for (let k = 0; k < 3; k++) {
      const mine = this.stones.filter((_, i) => i % 3 === k);
      if (!mine.length) continue;
      const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position as THREE.BufferAttribute, q = v(0, 0, 0);
      for (let i = 0; i < p.count; i++) {
        q.fromBufferAttribute(p, i);
        q.lerp(q.clone().normalize().multiplyScalar(0.66), 0.42);
        q.multiplyScalar(1 + Math.sin(q.x * 9 + k * 2) * Math.sin(q.y * 8 + k) * Math.sin(q.z * 9 + k * 5) * 0.10);
        p.setXYZ(i, q.x, q.y, q.z);
      }
      g.computeVertexNormals();
      add(g, surface('concrete', { scale: 0.45, tint: 0xb7b4ab }), mine.map((s) => s.m), mine.map((s) => s.c));
    }
    return group;
  }
}

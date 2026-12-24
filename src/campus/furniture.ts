import * as THREE from 'three';
import { Props, type PropKind } from '../art/props';
import type { CampusLevel } from '../world/campus';
import { LAMPS } from '../world/objects';
import { fromMiddle } from '../world/street';
import type { Cover } from './cover';

const REACH = 150; // metres; a lamp post is a few pixels tall beyond this

/**
 * Lamp posts, benches, bins and bike racks beside the main paths. The lamp posts listed in world/objects stand where
 * they really do; the rest are typical of the campus and their places are ours. They stand on grass, never on paving, and lamps, bins and racks
 * become posts one can run into.
 */
export class Furniture {
  readonly group: THREE.Group;
  /** Where the benches stand, for the students to sit on. */
  readonly benches: { x: number; y: number; z: number; yaw: number }[] = [];
  private readonly sets: { mesh: THREE.InstancedMesh; all: Float32Array }[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  constructor(level: CampusLevel, cover: Cover) {
    const { campus, ground } = level, props = new Props(), taken: [number, number][] = [];
    const free = (x: number, z: number, r: number) => {
      for (let a = 0; a < 8; a++) if (!cover.grows(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false;
      return level.trees.every((t) => Math.hypot(t.x - x, t.z - z) > 1.6) && taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > 9);
    };
    const put = (kind: PropKind, x: number, z: number, yaw: number, radius: number, height: number, scale = 1) => {
      const y = ground.heightAt(x, z);
      if (kind === 'bench') this.benches.push({ x, y, z, yaw });
      props.place(kind, { x, y: y - 0.02, z, yaw, scale });
      if (radius) level.posts!.push({ x, y: y - 0.3, z, radius, height: height + 0.3 });
    };
    for (const [x, z, h] of LAMPS) if (ground.has(x, z) && ground.surfaceAt(x, z) !== 'asphalt') { put('lamp', x, z, 0, 0.09, h, h / 4.13); taken.push([x, z]); }
    const near = campus.buildings.filter((b) => b.campus && b.area > 200);
    let n = 0;
    for (const w of campus.ways) {
      if (!/^(footway|path|cycleway)$/.test(w.c) || w.w < 1.9 || w.k > 3) continue;
      let left = 9;
      for (let i = 1; i < w.p.length; i++) {
        const a = w.p[i - 1], b = w.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        for (; left < len; left += 22) {
          const px = a[0] + d[0] * left, pz = a[1] + d[1] * left;
          if (fromMiddle(px, pz) < 13) continue; // Spring Street has its own
          if (!near.some((q) => Math.hypot(q.x - px, q.z - pz) < 45 + Math.sqrt(q.area) * 0.6)) continue;
          const side = n % 2 ? 1 : -1, at = (out: number, on: number): [number, number] => [px - d[1] * side * out + d[0] * on, pz + d[0] * side * out + d[1] * on];
          const lamp = at(w.w / 2 + 0.75, 0);
          if (!free(...lamp, 0.4)) continue;
          put('lamp', ...lamp, 0, 0.09, 4);
          n++;
          const seat = at(w.w / 2 + 0.95, 3.2), facing = Math.atan2(d[1] * side, -d[0] * side);
          if (n % 3 === 0 && free(...seat, 0.9)) {
            put('bench', ...seat, facing, 0, 0);
            const bin = at(w.w / 2 + 0.85, 5);
            if (n % 2 === 0 && cover.grows(...bin)) put('bin', ...bin, 0, 0.3, 1);
          } else if (n % 7 === 1) {
            const rack = at(w.w / 2 + 1.0, 5.5);
            if (free(...rack, 1.2)) { put('bikeRack', ...rack, facing, 0.2, 0.8); taken.push(rack); }
          }
          taken.push(lamp);
        }
        left -= len;
      }
    }
    this.benches.push(...level.benches);
    this.group = props.build();
    for (const o of this.group.children) {
      const mesh = o as THREE.InstancedMesh;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.sets.push({ mesh, all: new Float32Array(mesh.instanceMatrix.array) });
    }
  }

  /** Keeps only what stands near and not behind the camera. */
  update(camera: THREE.PerspectiveCamera) {
    const p = camera.position;
    if (p.distanceToSquared(this.last) < 25) return;
    this.last.copy(p);
    for (const { mesh, all } of this.sets) {
      const m = mesh.instanceMatrix.array as Float32Array;
      let n = 0;
      for (let i = 0; i < all.length; i += 16) {
        if ((all[i + 12] - p.x) ** 2 + (all[i + 14] - p.z) ** 2 > REACH * REACH) continue;
        for (let k = 0; k < 16; k++) m[n * 16 + k] = all[i + k];
        n++;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

import type { Rail } from '../../park';
import type { TriMesh } from '../../level';
import type { BuildingMeshes } from '../buildings';
import type { BuildingData } from '../data';
import type { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import { historic } from './historic';
import type { Landmark, LandmarkResult } from './types';

const byId = new Map<string, Landmark>([...historic].map((l) => [l.osmId, l]));
/** Models built ahead of their tile. */
const ready = new Map<string, LandmarkResult>();

function append(to: MeshBuilder, from: MeshBuilder) {
  const first = to.positions.length / 3;
  for (const k of ['positions', 'normals', 'uvs', 'colors'] as const) { const a = from[k], b = to[k]; for (let i = 0; i < a.length; i++) b.push(a[i]); }
  for (const i of from.indices) to.indices.push(first + i);
}

/** Adds the detailed model of a building to its tile, if there is one. False means: use the generic building. */
export function addLandmark(data: BuildingData, ground: CampusGround, near: BuildingMeshes, far: BuildingMeshes, touch: { shade: MeshBuilder; meshes: TriMesh[]; rails: Rail[] }): boolean {
  const l = byId.get(data.id);
  if (!l) return false;
  const full = ready.get(data.id) ?? l.build({ data, ground, far: false });
  ready.delete(data.id);
  for (const [kind, b] of full.meshes) append(kind === 'caster' ? touch.shade : near.get(kind), b);
  touch.meshes.push(...full.collision);
  touch.rails.push(...full.rails);
  for (const b of l.build({ data, ground, far: true }).meshes.values()) append(far.one, b);
  return true;
}

/**
 * Tells whether a point is inside a landmark or within a metre of its walls. The tree list was made with rougher
 * outlines, so it took a few towers and roof edges for trees; use this to leave those out.
 */
export function landmarkCover(buildings: BuildingData[], ground: CampusGround): (x: number, z: number) => boolean {
  const cells = new Set<number>(), CELL = 0.5, REACH = 1, key = (i: number, j: number) => i * 65536 + j;
  for (const data of buildings) {
    const l = byId.get(data.id);
    if (!l) continue;
    const r = l.build({ data, ground, far: false });
    ready.set(data.id, r);
    for (const m of r.collision) for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const j = m.indices[i + k] * 3; return [m.positions[j], m.positions[j + 1], m.positions[j + 2]]; });
      if (Math.min(a[1], b[1], c[1]) < data.ground + 3 || Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) > 0.01) continue;
      // Level tops of the solid masses, grown by `REACH`.
      const edge = (p: number[], q: number[], x: number, z: number) => ((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1);
      const turn = Math.sign(edge(a, b, c[0], c[2])) || 1, xs = [a[0], b[0], c[0]], zs = [a[2], b[2], c[2]];
      for (let u = Math.floor((Math.min(...xs) - REACH) / CELL); u <= (Math.max(...xs) + REACH) / CELL; u++) for (let v = Math.floor((Math.min(...zs) - REACH) / CELL); v <= (Math.max(...zs) + REACH) / CELL; v++) {
        const x = (u + 0.5) * CELL, z = (v + 0.5) * CELL;
        if (Math.min(edge(a, b, x, z) * turn, edge(b, c, x, z) * turn, edge(c, a, x, z) * turn) > -REACH) cells.add(key(u, v));
      }
    }
  }
  return (x, z) => cells.has(key(Math.floor(x / CELL), Math.floor(z / CELL)));
}

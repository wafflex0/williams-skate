import type { Rail } from '../../park';
import type { TriMesh } from '../../level';
import type { BuildingMeshes } from '../buildings';
import type { Breaks, BuildingData } from '../data';
import type { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import { historic } from './historic';
import { modern } from './modern';
import { spring } from './spring';
import type { Landmark, LandmarkResult } from './types';

const byId = new Map<string, Landmark>([...historic, ...modern, ...spring].map((l) => [l.osmId, l]));
/** Models built ahead of their tile. */
const ready = new Map<string, LandmarkResult>();

/** Mapped flights that a model already has: Chapin's front steps. */
export const builtSteps: ReadonlySet<string> = new Set(['s29']);

export function append(to: MeshBuilder, from: MeshBuilder) {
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

/**
 * The one-metre ground grid cannot follow the steps of the models, so in places it stood a little above the lower
 * treads. Where a grid point and everything within a metre of it lies under steps or a terrace, the ground is pushed
 * down below them. Nothing that can be seen moves. Call after landmarkCover and before the ground is drawn.
 * Returns a test for points on such steps and terraces.
 */
export function sinkGround(ground: CampusGround, breaks: Breaks): (x: number, z: number) => boolean {
  const CELL = 0.5, key = (i: number, j: number) => i * 65536 + j, tops = new Map<number, number>();
  for (const r of ready.values()) for (const m of r.collision) for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const j = m.indices[i + k] * 3; return [m.positions[j], m.positions[j + 1], m.positions[j + 2]]; });
    const y = Math.min(a[1], b[1], c[1]);
    if (Math.max(a[1], b[1], c[1]) - y > 0.02) continue;
    const turn = Math.sign((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]));
    if (!turn) continue;
    const inside = (p: number[], q: number[], x: number, z: number) => ((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) * turn >= -1e-6;
    // Treads are narrower than a cell, so look at nine points of each.
    const S = CELL / 3, xs = [a[0], b[0], c[0]], zs = [a[2], b[2], c[2]];
    for (let u = Math.floor(Math.min(...xs) / S); u * S <= Math.max(...xs); u++) for (let v = Math.floor(Math.min(...zs) / S); v * S <= Math.max(...zs); v++) {
      const x = (u + 0.5) * S, z = (v + 0.5) * S;
      if (!inside(a, b, x, z) || !inside(b, c, x, z) || !inside(c, a, x, z)) continue;
      const h = ground.heightAt(x, z);
      if (y > h + 2.2 || y < h - 0.6) continue; // roofs, and the undersides of buried walls
      const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
      tops.set(k, Math.min(tops.get(k) ?? Infinity, y));
    }
  }
  const at = (x: number, z: number) => tops.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  const sink: [number, number, number][] = [];
  for (const k of tops.keys()) {
    const j = ((k % 65536) + 65536) % 65536, i = (k - j) / 65536, jj = j > 32768 ? j - 65536 : j, ii = j > 32768 ? i + 1 : i;
    if (ii % 2 || jj % 2) continue; // grid points lie on whole metres
    let low = Infinity;
    for (let dx = -1; dx <= 1 && low > -Infinity; dx += 0.5) for (let dz = -1; dz <= 1; dz += 0.5) low = Math.min(low, at(ii * CELL + dx + 0.01, jj * CELL + dz + 0.01) ?? -Infinity);
    if (low > -Infinity) sink.push([ii * CELL, jj * CELL, low - 0.12]);
  }
  for (const [x, z, y] of sink) ground.lower(x, z, y);
  // The same for the map's own pieces of high ground beside steps and walls
  for (const c of Object.values(breaks.cover)) c.faces = c.faces.filter((f) => at((f[0] + f[3]) / 2, (f[2] + f[5]) / 2) === undefined);
  for (const c of Object.values(breaks.cover)) for (const part of Object.values(c.kinds)) {
    const { v, i } = part, keep: number[] = [];
    for (let k = 0; k < i.length; k += 3) {
      const mid = [0, 1, 2].map((q) => (v[i[k] * 3 + q] + v[i[k + 1] * 3 + q] + v[i[k + 2] * 3 + q]) / 3), y = at(mid[0], mid[2]);
      if (y === undefined || mid[1] < y - 0.02) keep.push(i[k], i[k + 1], i[k + 2]);
    }
    part.i = keep;
  }
  ground.cutCover((x, y, z) => { const top = at(x, z); return top !== undefined && y >= top - 0.02; });
  return (x, z) => at(x, z) !== undefined;
}

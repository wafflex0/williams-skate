import type { Rail } from '../../park';
import type { TriMesh } from '../../level';
import type { BuildingMeshes } from '../buildings';
import type { BuildingData } from '../data';
import type { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import { historic } from './historic';
import { modern } from './modern';
import type { Landmark } from './types';

const byId = new Map<string, Landmark>([...historic, ...modern].map((l) => [l.osmId, l]));

function append(to: MeshBuilder, from: MeshBuilder) {
  const first = to.positions.length / 3;
  for (const k of ['positions', 'normals', 'uvs', 'colors'] as const) { const a = from[k], b = to[k]; for (let i = 0; i < a.length; i++) b.push(a[i]); }
  for (const i of from.indices) to.indices.push(first + i);
}

/** Adds the detailed model of a building to its tile, if there is one. False means: use the generic building. */
export function addLandmark(data: BuildingData, ground: CampusGround, near: BuildingMeshes, far: BuildingMeshes, touch: { shade: MeshBuilder; meshes: TriMesh[]; rails: Rail[] }): boolean {
  const l = byId.get(data.id);
  if (!l) return false;
  const full = l.build({ data, ground, far: false });
  for (const [kind, b] of full.meshes) append(kind === 'caster' ? touch.shade : near.get(kind), b);
  touch.meshes.push(...full.collision);
  touch.rails.push(...full.rails);
  for (const b of l.build({ data, ground, far: true }).meshes.values()) append(far.one, b);
  return true;
}

import type { TriMesh } from '../../level';
import type { Rail } from '../../park';
import type { BuildingData } from '../data';
import type { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import type { WorldKind } from '../materials';

export interface LandmarkContext { data: BuildingData; ground: CampusGround }
export interface LandmarkResult {
  /** Full detail, by material. */
  meshes: Map<WorldKind, MeshBuilder>;
  /** Simple version for distant tiles, painted. */
  far: MeshBuilder;
  /** Closed volumes that throw the shadows. */
  caster: MeshBuilder;
  /** What the skater hits. */
  solids: TriMesh[];
  /** Handrails and grindable edges. */
  rails: Rail[];
}
/** A hand-made model that stands in for the generic building with the same id. */
export interface Landmark { osmId: string; name: string; build(ctx: LandmarkContext): LandmarkResult }

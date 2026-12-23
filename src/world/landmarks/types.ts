import type { TriMesh } from '../../level';
import type { Rail } from '../../park';
import type { BuildingData } from '../data';
import type { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import type { WorldKind } from '../materials';

export interface LandmarkContext {
  data: BuildingData;
  ground: CampusGround;
  /** True for the simple version shown from a distance (under 1,500 triangles). */
  far: boolean;
}
export interface LandmarkResult {
  /** Geometry in world metres, by material. The `caster` kind only throws shadows. */
  meshes: Map<WorldKind, MeshBuilder>;
  /** What the skater touches. Empty in the distant version. */
  collision: TriMesh[];
  /** Handrails and ledges to grind. */
  rails: Rail[];
}
/** A hand-made model that replaces the generic building with this OSM id. */
export interface Landmark { osmId: string; name: string; build(ctx: LandmarkContext): LandmarkResult }

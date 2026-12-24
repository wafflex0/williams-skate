import type { Object3D, Vector3 } from 'three';
import type { Gap, Rail, Solid } from './park';
import type { Surface } from './tuning';

/** Ground as a height grid: rows run along +z, columns along +x. */
export interface Ground {
  x0: number;
  z0: number;
  cell: number;
  /** Vertices per side. */
  cols: number;
  rows: number;
  heights: Float32Array;
  surfaceAt(x: number, z: number): Surface;
  /** On the sidewalk side of an upright kerb, close to it? */
  behindKerb?(x: number, z: number): boolean;
}
export interface TriMesh {
  positions: Float32Array;
  indices: Uint32Array;
  surface: Surface;
  /** An upright kerb: low enough to hop onto, and what it carries rolls like the ground there. */
  kerb?: boolean;
}
/** Upright cylinder, for tree trunks. */
export interface Post { x: number; y: number; z: number; radius: number; height: number }

/** Somewhere to restart from. */
export interface Spot { name: string; pos: Vector3; yaw: number }

/** Everything the physics, the skater and the scene need to know about a place. */
export interface Level {
  id: string;
  title: string;
  hint: string;
  spawn: { pos: Vector3; yaw: number };
  /** Quick restart places, on keys 1, 2, 3 and so on. */
  spots?: Spot[];
  solids: Solid[];
  rails: Rail[];
  gaps: Gap[];
  ground?: Ground;
  meshes?: TriMesh[];
  posts?: Post[];
  /** False once the skater has left the map; they are put back where they last stood. */
  contains?(p: Vector3): boolean;
  /** Extra scenery. The scene draws `solids` and `rails` itself. */
  scenery?: Object3D;
  /** Haze start and end, metres. */
  fog?: [number, number];
  /** What to call the place at a position, for the on-screen label. */
  placeAt?(x: number, z: number): string;
  credit?: string;
  /** Uploads everything to the graphics card before play, a slice at a time. `draw` renders the scene once. */
  warm?(draw: () => void, onProgress?: (done: number) => void): Promise<void>;
}

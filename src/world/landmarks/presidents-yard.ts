import type { Tree } from '../trees';

/**
 * Trees around the President's House that the 2025 aerial photo does not show, so that its front can be seen.
 * In the front yard the lidar search split each of three trees in two; the photo has one trunk in each place.
 */
const NOT_THERE: [number, number, string][] = [
  [-154.2, -10.2, 'second half of the tree west of the front path'],
  [-143.2, -11.2, 'second half of the tree east of the front path'],
  [-127.8, -5.8, 'second half of the big tree by the side path'],
  [-153.8, 10.3, 'invented, south side of Main Street'],
  [-112.5, 7.0, 'invented, at the curb'],
];
/** From where the lidar search put it to where the photo shows the trunk. */
const MOVED: [number, number, number, number][] = [
  [-145.8, -8.8, -145.3, -9.6],
  [-128.2, -9.8, -128.5, -7.9],
  [-156.2, -19.8, -157.2, -20.6],
];
/** Dark all year round in the photo: the two big shrubs at the front corners. */
const EVERGREEN: [number, number][] = [[-156.2, -19.8], [-138.8, -15.8]];
const NEAR = 1.2;

/** Corrects one tree near the President's House: null means it is not there. */
export function presidentsYard<T extends { x: number; y: number; z: number; kind: Tree['kind'] }>(t: T, height: (x: number, z: number) => number): T | null {
  const at = (x: number, z: number) => Math.hypot(t.x - x, t.z - z) < NEAR;
  if (NOT_THERE.some(([x, z]) => at(x, z))) return null;
  const m = MOVED.find(([x, z]) => at(x, z));
  const kind = EVERGREEN.some(([x, z]) => at(x, z)) ? 'conifer' : t.kind;
  return m ? { ...t, kind, x: m[2], z: m[3], y: height(m[2], m[3]) } : { ...t, kind };
}

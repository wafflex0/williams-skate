import falseTrees from './falseTrees.json';
import type { World } from './data';

/** A real tree from the lidar. `kind` is a guess from how much light passed through the crown. */
export interface Tree { x: number; y: number; z: number; height: number; crown: number; kind: 'broadleaf' | 'conifer' }

export function treesOf(world: World, tile: number): Tree[] {
  const t = world.tiles[tile], size = world.campus.tile, out: Tree[] = [];
  for (let i = 0; i < t.trees.length; i += 6) {
    const a = t.trees;
    out.push({ x: t.tx * size + a[i] / 100, z: t.tz * size + a[i + 1] / 100, y: a[i + 2] / 100, height: a[i + 3] / 100, crown: a[i + 4] / 100, kind: a[i + 5] ? 'conifer' : 'broadleaf' });
  }
  return out;
}

export const trunkRadius = (t: Tree) => Math.min(0.45, 0.07 + t.height * 0.014);

const wrong = new Map<string, number[][]>();
for (const q of [falseTrees.roof, falseTrees.mast, falseTrees.water].flat()) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
  const k = `${Math.floor(q[0] / 4) + i},${Math.floor(q[1] / 4) + j}`;
  wrong.set(k, [...(wrong.get(k) ?? []), q]);
}
/** False for the roof edges, light masts and the flagpole that the search took for trees. */
export const isTree = (t: { x: number; z: number }) => !wrong.get(`${Math.floor(t.x / 4)},${Math.floor(t.z / 4)}`)?.some(([x, z]) => Math.hypot(t.x - x, t.z - z) < 0.7);

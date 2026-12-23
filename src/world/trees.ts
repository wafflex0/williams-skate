import { ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import type { World } from './data';
import { worldMaterial } from './materials';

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

/** Placeholder trees: one trunk and one crown each, drawn with two or three calls per tile. */
export function treeMeshes(trees: Tree[]): Group {
  const group = new Group();
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  const add = (list: Tree[], geo: BufferGeometry, mat: Material, y: (t: Tree) => number, s: (t: Tree) => [number, number]) => {
    if (!list.length) return;
    const mesh = new InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => {
      const [w, h] = s(t);
      mesh.setMatrixAt(i, m.compose(new Vector3(t.x, t.y + y(t), t.z), q.setFromAxisAngle(up, (t.x * 7.3 + t.z * 3.1) % 6.28), new Vector3(w, h, w)));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const leafy = trees.filter((t) => t.kind === 'broadleaf'), firs = trees.filter((t) => t.kind === 'conifer');
  add(trees, trunk, worldMaterial('bark'), () => -0.3, (t) => [trunkRadius(t), t.height * 0.5]);
  add(leafy, crown, worldMaterial('leaf'), (t) => t.height * 0.62, (t) => [t.crown, t.height * 0.38]);
  add(firs, cone, worldMaterial('needle'), (t) => t.height * 0.12, (t) => [t.crown * 0.8, t.height * 0.88]);
  return group;
}
export const trunkRadius = (t: Tree) => Math.min(0.45, 0.07 + t.height * 0.014);
const trunk = new CylinderGeometry(0.7, 1, 1, 5, 1, true).translate(0, 0.5, 0);
const crown = new IcosahedronGeometry(1, 1);
const cone = new ConeGeometry(1, 1, 9, 1).translate(0, 0.5, 0);

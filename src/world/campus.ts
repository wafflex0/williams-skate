import { Group, Mesh, Vector3 } from 'three';
import type { Level, Post, TriMesh } from '../level';
import { addBuilding, BuildingMeshes, inside } from './buildings';
import { loadWorld, type CampusData, type Reader, type World } from './data';
import { MeshBuilder } from './geometry';
import { CampusGround, groundMeshes } from './ground';
import { worldMaterial, type WorldKind } from './materials';
import { treeMeshes, treesOf, trunkRadius, type Tree } from './trees';

export interface CampusLevel extends Level {
  campus: CampusData;
  ground: CampusGround;
  /** Every tree, for whoever draws better ones. */
  trees: Tree[];
}

const mesh = (b: MeshBuilder, kind: WorldKind, cast: boolean) => {
  const m = new Mesh(b.build(), worldMaterial(kind));
  m.name = kind;
  m.castShadow = cast;
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  return m;
};
const tri = (b: MeshBuilder, surface: TriMesh['surface']): TriMesh => ({ positions: new Float32Array(b.positions), indices: new Uint32Array(b.indices), surface });

/** Coarse hills around the tiles, joined to their edge. */
function hills(world: World, ground: CampusGround): MeshBuilder {
  const { far, tile } = world.campus;
  const b = new MeshBuilder();
  const x = (c: number) => far.x + c * far.cell, z = (r: number) => far.z + r * far.cell;
  const have = new Set(world.campus.tiles.map((t) => t.join()));
  const mapped = (c: number, r: number) => have.has(`${Math.floor((x(c) + 1) / tile)},${Math.floor((z(r) + 1) / tile)}`);
  const h = world.far.slice();
  for (let r = 1; r < far.rows - 1; r++) for (let c = 1; c < far.cols - 1; c++) {
    if (mapped(c, r) || mapped(c - 1, r) || mapped(c, r - 1) || mapped(c - 1, r - 1)) h[r * far.cols + c] = ground.heightAt(x(c), z(r));
  }
  const y = (c: number, r: number) => h[Math.max(0, Math.min(far.rows - 1, r)) * far.cols + Math.max(0, Math.min(far.cols - 1, c))];
  for (let r = 0; r < far.rows; r++) for (let c = 0; c < far.cols; c++) {
    const nx = y(c - 1, r) - y(c + 1, r), nz = y(c, r - 1) - y(c, r + 1), l = Math.hypot(nx, 2 * far.cell, nz);
    b.vertex(x(c), y(c, r), z(r), nx / l, (2 * far.cell) / l, nz / l, x(c), z(r));
  }
  const skirt = (c0: number, r0: number, c1: number, r1: number) => {
    // Closes the thin gap between coarse and fine edges.
    const i = b.vertex(x(c0), y(c0, r0), z(r0), 0, 1, 0, 0, 0);
    b.vertex(x(c1), y(c1, r1), z(r1), 0, 1, 0, 0, 0);
    b.vertex(x(c1), y(c1, r1) - 6, z(r1), 0, 1, 0, 0, 0);
    b.vertex(x(c0), y(c0, r0) - 6, z(r0), 0, 1, 0, 0, 0);
    b.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (let r = 0; r < far.rows - 1; r++) for (let c = 0; c < far.cols - 1; c++) {
    if (mapped(c, r)) continue;
    const i = r * far.cols + c;
    b.indices.push(i, i + far.cols, i + 1, i + 1, i + far.cols, i + far.cols + 1);
    if (mapped(c + 1, r)) skirt(c + 1, r, c + 1, r + 1);
    if (mapped(c - 1, r)) skirt(c, r, c, r + 1);
    if (mapped(c, r + 1)) skirt(c, r + 1, c + 1, r + 1);
    if (mapped(c, r - 1)) skirt(c, r, c + 1, r);
  }
  return b;
}

/** Steps along a mapped flight. The rise comes from the terrain; the tread count is worked out from it. */
function flight(s: CampusData['steps'][number], ground: CampusGround): MeshBuilder {
  const b = new MeshBuilder();
  let [a, c] = [s.p[0], s.p[s.p.length - 1]];
  if (ground.heightAt(...a) > ground.heightAt(...c)) [a, c] = [c, a];
  const lo = ground.heightAt(...a), rise = ground.heightAt(...c) - lo;
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const n = Math.max(1, Math.round(rise / 0.16));
  const d = [(c[0] - a[0]) / len, (c[1] - a[1]) / len], w = s.w / 2;
  const p = (t: number, side: number): [number, number] => [a[0] + d[0] * t - d[1] * side * w, a[1] + d[1] * t + d[0] * side * w];
  const quad = (q: [number, number, number][], nor: [number, number, number], uv: [number, number][]) => {
    const i = b.vertex(...q[0], ...nor, ...uv[0]);
    for (let k = 1; k < 4; k++) b.vertex(...q[k], ...nor, ...uv[k]);
    b.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * len, t1 = ((i + 1) / n) * len, y0 = lo + (i / n) * rise, y1 = lo + ((i + 1) / n) * rise;
    const L0 = p(t0, -1), R0 = p(t0, 1), L1 = p(t1, -1), R1 = p(t1, 1);
    quad([[R0[0], y0 - 0.3, R0[1]], [L0[0], y0 - 0.3, L0[1]], [L0[0], y1, L0[1]], [R0[0], y1, R0[1]]].reverse() as [number, number, number][], [-d[0], 0, -d[1]], [[0, y1], [s.w, y1], [s.w, y0], [0, y0]]);
    quad([[L0[0], y1, L0[1]], [R0[0], y1, R0[1]], [R1[0], y1, R1[1]], [L1[0], y1, L1[1]]].reverse() as [number, number, number][], [0, 1, 0], [[0, t0], [s.w, t0], [s.w, t1], [0, t1]]);
    for (const [q0, q1, side] of [[L0, L1, -1], [R1, R0, 1]] as const)
      quad([[q0[0], y0 - 0.6, q0[1]], [q1[0], y0 - 0.6, q1[1]], [q1[0], y1, q1[1]], [q0[0], y1, q0[1]]], [-d[1] * side, 0, d[0] * side], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  return b;
}

/** "Hopkins Hall" beside a building, "Spring Street" on a street, otherwise the college. */
function namer(campus: CampusData) {
  const named = campus.buildings.filter((b) => b.name || b.address);
  const streets = campus.ways.filter((w) => w.n);
  const toSegment = (x: number, z: number, a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
  };
  return (x: number, z: number): string => {
    let best = '', near = 18;
    for (const w of streets) if (near > w.w / 2 - 1) for (let i = 1; i < w.p.length; i++) {
      const d = toSegment(x, z, w.p[i - 1], w.p[i]);
      if (d < w.w / 2 + 0.5) { best = w.n!; near = 6; }
    }
    for (const b of named) {
      if (Math.hypot(b.x - x, b.z - z) > 40 + Math.sqrt(b.area) * 1.5) continue;
      for (const part of b.parts) part.p.forEach((a, i) => {
        const d = inside(part.p, x, z) ? 0 : toSegment(x, z, a, part.p[(i + 1) % part.p.length]);
        // A street name wins over a plain address, a named building wins over both when close.
        if (d < (b.name ? near : near * 0.5)) { near = d; best = b.name ?? b.address!; }
      });
    }
    return best || 'Williams College';
  };
}

export async function loadCampus(read: Reader): Promise<CampusLevel> {
  const world = await loadWorld(read);
  const { campus } = world;
  const ground = new CampusGround(world);
  const scenery = new Group();
  scenery.name = 'campus';
  const meshes: TriMesh[] = [], posts: Post[] = [], trees: Tree[] = [];

  world.tiles.forEach((t, i) => {
    const group = new Group();
    group.name = `tile ${t.tx},${t.tz}`;
    for (const [k, b] of groundMeshes(world, i, ground)) group.add(mesh(b, campus.kinds[k] as WorldKind, false));
    const built = new BuildingMeshes();
    for (const b of campus.buildings) if (b.tile[0] === t.tx && b.tile[1] === t.tz) addBuilding(built, b, ground);
    for (const [kind, b] of built.parts) if (!b.empty) group.add(mesh(b, kind, kind !== 'glass'));
    if (!built.shell.empty) meshes.push(tri(built.shell, 'concrete'));
    const here = treesOf(world, i);
    trees.push(...here);
    group.add(treeMeshes(here));
    for (const q of here) posts.push({ x: q.x, y: q.y - 0.5, z: q.z, radius: trunkRadius(q), height: Math.min(4, q.height * 0.5) + 0.5 });
    scenery.add(group);
  });
  for (const s of campus.steps) {
    const b = flight(s, ground);
    scenery.add(mesh(b, 'concrete', true));
    meshes.push(tri(b, 'stairs'));
  }
  const back = mesh(hills(world, ground), 'hills', false);
  back.receiveShadow = false;
  scenery.add(back);

  const [x, z, yaw] = SPAWN;
  return {
    id: 'campus', title: 'Williams College', hint: 'Real streets, paths and hills. Every building stands where it does in Williamstown.',
    spawn: { pos: new Vector3(x, ground.heightAt(x, z), z), yaw },
    solids: [], rails: [], gaps: [], ground, meshes, posts, scenery, campus, trees,
    contains: (p) => [-3, 3].every((d) => ground.has(p.x + d, p.z) && ground.has(p.x, p.z + d)) && p.y > ground.heightAt(p.x, p.z) - 3,
    fog: [250, 3200],
    placeAt: namer(campus),
    credit: 'Map data © OpenStreetMap contributors',
  };
}

/** x, z, yaw. */
const SPAWN: [number, number, number] = [0, 0, 0];

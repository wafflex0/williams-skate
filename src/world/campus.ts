import { DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, LOD, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Level, Post, TriMesh } from '../level';
import type { Rail } from '../park';
import { addBuilding, BuildingMeshes, inside } from './buildings';
import { loadWorld, type CampusData, type Reader, type World } from './data';
import { islands, markings } from './details';
import { MeshBuilder } from './geometry';
import { CampusGround, groundMeshes } from './ground';
import { modern } from './landmarks/modern';
import { farColor, worldMaterial, type WorldKind } from './materials';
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

/** Hand-made models that stand in for the generic building with the same id. */
const landmarks = new Map([...modern].map((l) => [l.osmId, l]));

/** Tiles whose centre is farther than this show their simple version. A tile's corner is 181 m from its centre. */
const NEAR = 310;

/** A tile's ground from afar: a coarse sheet with the streets and paths painted on. */
function farGround(world: World, index: number, ground: CampusGround): Mesh {
  const { tile, kinds } = world.campus, t = world.tiles[index], n = 32, step = tile / n;
  const X = t.tx * tile, Z = t.tz * tile, b = new MeshBuilder();
  const put = (x: number, z: number, drop: number) => b.vertex(x, ground.heightAt(x, z) - drop, z, ...ground.normalAt(x, z), (x - X) / tile, (z - Z) / tile);
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) put(X + c * step, Z + r * step, 0);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * (n + 1) + c;
    b.indices.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2);
  }
  // A short skirt hides the crack beside a detailed neighbour.
  for (let k = 0; k < n; k++) for (const [r0, c0, r1, c1] of [[0, k + 1, 0, k], [n, k, n, k + 1], [k, 0, k + 1, 0], [k + 1, n, k, n]]) {
    const i = put(X + c0 * step, Z + r0 * step, 2), j = put(X + c1 * step, Z + r1 * step, 2);
    b.indices.push(r0 * (n + 1) + c0, i, r1 * (n + 1) + c1, r1 * (n + 1) + c1, i, j);
  }
  const colors = kinds.map((k) => farColor(k as WorldKind)), S = tile, px = new Uint8Array(S * S * 4).fill(255);
  for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) for (let q = 0; q < 3; q++) {
    let v = 0;
    for (const [dr, dc] of [[0, 0], [0, 1], [1, 0], [1, 1]]) v += colors[t.fine[(r * 2 + dr) * S * 2 + c * 2 + dc]][q];
    px[(r * S + c) * 4 + q] = v / 4;
  }
  const map = new DataTexture(px, S, S);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const m = new Mesh(b.build(), new MeshStandardMaterial({ map, roughness: 0.95 }));
  m.name = 'farGround';
  m.matrixAutoUpdate = false;
  return m;
}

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

const pause = () => new Promise((r) => setTimeout(r));

/** Tells anyone listening on `window` for `tile` what was loaded and how long it took. Nothing loads during play. */
function tileEvent(what: 'build' | 'upload', tile: string, started: number) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('tile', { detail: { what, tile, ms: performance.now() - started } }));
}

/** Sends both versions of every tile to the graphics card, and compiles every shader, before play starts. */
async function warmTiles(lods: LOD[], draw: () => void) {
  for (const l of lods) l.visible = false;
  for (const l of lods) {
    const started = performance.now(), culled: Mesh[] = [];
    l.visible = true;
    l.autoUpdate = false;
    l.traverse((o) => { o.visible = true; if (o instanceof Mesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    draw();
    for (const o of culled) o.frustumCulled = true;
    l.autoUpdate = true;
    l.visible = false;
    tileEvent('upload', l.name, started);
    await pause();
  }
  for (const l of lods) l.visible = true;
}

export async function loadCampus(read: Reader, onProgress?: (done: number) => void): Promise<CampusLevel> {
  const world = await loadWorld(read);
  const { campus } = world;
  const ground = new CampusGround(world);
  const scenery = new Group();
  scenery.name = 'campus';
  const meshes: TriMesh[] = [], posts: Post[] = [], trees: Tree[] = [], rails: Rail[] = [];

  const paint = markings(campus, ground);
  const lods: LOD[] = [];
  let rest = performance.now();
  for (let i = 0; i < world.tiles.length; i++) {
    const t = world.tiles[i], started = performance.now();
    const mine = campus.buildings.filter((b) => b.tile[0] === t.tx && b.tile[1] === t.tz);
    const near = new Group(), far = new Group();
    for (const [k, b] of groundMeshes(world, i, ground)) near.add(mesh(b, campus.kinds[k] as WorldKind, false));
    const full = new BuildingMeshes(), plain = new BuildingMeshes(true);
    const casters = new MeshBuilder();
    for (const b of mine) {
      const model = landmarks.get(b.id)?.build({ data: b, ground });
      if (!model) { addBuilding(full, b, ground); addBuilding(plain, b, ground); continue; }
      for (const [kind, m] of model.meshes) full.get(kind).append(m);
      plain.one.append(model.far);
      casters.append(model.caster);
      meshes.push(...model.solids);
      rails.push(...model.rails);
    }
    for (const [kind, b] of full.parts) if (!b.empty) near.add(mesh(b, kind, false));
    const lines = paint.get(`${t.tx},${t.tz}`);
    if (lines) near.add(mesh(lines, 'paint', false));
    if (!full.shell.empty) meshes.push(tri(full.shell, 'concrete'));
    full.shell.append(casters);
    if (!full.shell.empty) {
      // One bare shell throws the shadows, so shadow passes skip windows, trim and materials.
      const caster = mesh(full.shell, 'caster', true);
      caster.receiveShadow = false;
      near.add(caster);
    }
    far.add(farGround(world, i, ground));
    if (!plain.one.empty) far.add(mesh(plain.one, 'farBuilding', false));

    const lod = new LOD();
    lod.name = `tile ${t.tx},${t.tz}`;
    lod.position.set((t.tx + 0.5) * campus.tile, ground.heightAt((t.tx + 0.5) * campus.tile, (t.tz + 0.5) * campus.tile), (t.tz + 0.5) * campus.tile);
    for (const g of [near, far]) g.position.copy(lod.position).negate(); // meshes are already in world metres
    lod.addLevel(near, 0);
    lod.addLevel(far, NEAR, 0.04);
    lods.push(lod);
    scenery.add(lod);

    const here = treesOf(world, i);
    trees.push(...here);
    scenery.add(treeMeshes(here));
    for (const q of here) posts.push({ x: q.x, y: q.y - 0.5, z: q.z, radius: trunkRadius(q), height: Math.min(4, q.height * 0.5) + 0.5 });
    tileEvent('build', lod.name, started);
    if (performance.now() - rest > 30) {
      onProgress?.((i + 1) / world.tiles.length);
      await pause(); // let the page draw
      rest = performance.now();
    }
  }
  for (const s of campus.steps) {
    const b = flight(s, ground);
    scenery.add(mesh(b, 'concrete', true));
    meshes.push(tri(b, 'stairs'));
  }
  const raised = islands(campus, ground);
  scenery.add(mesh(raised.stone, 'curb', true), mesh(raised.turf, 'grass', false));
  meshes.push(tri(raised.shell, 'concrete'));
  const back = mesh(hills(world, ground), 'hills', false);
  back.receiveShadow = false;
  scenery.add(back);

  const [x, z, yaw] = SPAWN;
  return {
    id: 'campus', title: 'Williams College', hint: 'Real streets, paths and hills. Every building stands where it does in Williamstown.',
    spawn: { pos: new Vector3(x, ground.heightAt(x, z), z), yaw },
    solids: [], rails: [...raised.rails, ...rails], gaps: [], ground, meshes, posts, scenery, campus, trees,
    contains: (p) => [-3, 3].every((d) => ground.has(p.x + d, p.z) && ground.has(p.x, p.z + d)) && p.y > ground.heightAt(p.x, p.z) - 3,
    fog: [250, 3200],
    placeAt: namer(campus),
    warm: (draw) => warmTiles(lods, draw),
    credit: 'Map data © OpenStreetMap contributors',
  };
}

/** x, z, yaw. */
const SPAWN: [number, number, number] = [0, 0, 0];

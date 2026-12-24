import { DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, LOD, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { Level, Post, TriMesh } from '../level';
import type { Rail } from '../park';
import { addBuilding, BuildingMeshes, inside } from './buildings';
import { loadWorld, type CampusData, type Reader, type TileData, type World } from './data';
import { islands, marbleBlocks, markings } from './details';
import { features } from './features';
import { extraTrees, hedges, type ExtraTree, type PlantingData } from './planting';
import { objects } from './objects';
import { spots } from './spots';
import { furnish, kerbLines, leafBed, openPlaces, ownSurface, straightenWalks } from './street';
import { MeshBuilder } from './geometry';
import { CampusGround, groundMeshes } from './ground';
import { addLandmark, append, builtSteps, landmarkCover, sinkGround } from './landmarks';
import { presidentsYard } from './landmarks/presidents-yard';
import { levelChapinDrive, tidyGround } from './tidy';
import { farColor, worldMaterial, type WorldKind } from './materials';
import { isTree, treesOf, trunkRadius, type Tree } from './trees';
import { clearWays, hardGround, type Cleared, type Hard } from '../campus/clearance';
import { campusTrees } from '../campus/trees';
import type { TreeSpec } from '../art/trees';

export interface CampusLevel extends Level {
  campus: CampusData;
  ground: CampusGround;
  /** Every tree. The scene draws them; here they are only posts to run into. */
  trees: Tree[];
  /** Invented extras: more trees, and areas for grass, flowers, shrubs and hedges. Null when switched off. */
  planting: PlantingData | null;
  extraTrees: ExtraTree[];
  /** The models of all of them, trimmed or moved so that nothing hangs into the way. */
  treeModels: TreeSpec[];
  cleared: Cleared;
  /** Everything one skates on. */
  hard: Hard;
  /** Benches and cafe chairs that stand on the map already. */
  benches: { x: number; y: number; z: number; yaw: number }[];
  /** Outline of a bed that is all fallen leaves. */
  leafBed: [number, number][];
  /** Exact outlines of paths, streets, lawns and water, for drawing the map. */
  surfaces: Pick<TileData, 'tx' | 'tz' | 'codes' | 'cuts'>[];
  /** True on the steps, porches and terraces of the landmark models, which stand on open ground. */
  underSteps(x: number, z: number): boolean;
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

/** Tiles whose centre is farther than this show their simple version. A tile's corner is 181 m from its centre. */
const NEAR = 270;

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
  m.receiveShadow = true;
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
async function warmTiles(lods: LOD[], draw: () => void, onProgress?: (done: number) => void) {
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
    onProgress?.((lods.indexOf(l) + 1) / lods.length);
    await pause();
  }
  for (const l of lods) l.visible = true;
}

export async function loadCampus(read: Reader, onProgress?: (done: number) => void, plants = true): Promise<CampusLevel> {
  const world = await loadWorld(read, plants);
  const { campus } = world;
  tidyGround(world);
  straightenWalks(campus.ways);
  levelChapinDrive(world);
  const ground = new CampusGround(world);
  const scenery = new Group();
  scenery.name = 'campus';
  const meshes: TriMesh[] = [], rails: Rail[] = [], posts: Post[] = [], trees: Tree[] = [];

  campus.steps = campus.steps.filter((s) => !builtSteps.has(s.id));
  const underRoof = landmarkCover(campus.buildings, ground), underSteps = sinkGround(ground, world.breaks);
  ground.setKerbs(kerbLines);
  const kerbs = ground.kerbs!.build();
  const paint = markings(campus, ground);
  const lods: LOD[] = [];
  let rest = performance.now();
  for (let i = 0; i < world.tiles.length; i++) {
    const t = world.tiles[i], started = performance.now();
    const mine = campus.buildings.filter((b) => b.tile[0] === t.tx && b.tile[1] === t.tz);
    const near = new Group(), far = new Group();
    for (const [k, b] of groundMeshes(world, i, ground)) {
      const own = ownSurface(campus.kinds[k], b);
      if (own) near.add(mesh(own[1], own[0], false));
      near.add(mesh(b, campus.kinds[k] as WorldKind, false));
    }
    const full = new BuildingMeshes(), plain = new BuildingMeshes(true);
    const shade = new MeshBuilder();
    for (const b of mine) if (!addLandmark(b, ground, full, plain, { shade, meshes, rails })) { addBuilding(full, b, ground); addBuilding(plain, b, ground); }
    for (const [kind, b] of full.parts) if (!b.empty) near.add(mesh(b, kind, false));
    const lines = paint.get(`${t.tx},${t.tz}`);
    if (lines) near.add(mesh(lines, 'paint', false));
    if (!full.shell.empty) meshes.push(tri(full.shell, 'concrete'));
    append(full.shell, shade);
    append(full.shell, full.shade);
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

    const here = treesOf(world, i).filter((t) => !underRoof(t.x, t.z)).flatMap((t) => presidentsYard(t, (x, z) => ground.heightAt(x, z)) ?? []);
    trees.push(...here);
    tileEvent('build', lod.name, started);
    if (performance.now() - rest > 30) {
      onProgress?.((i + 1) / world.tiles.length);
      await pause(); // let the page draw
      rest = performance.now();
    }
  }
  const built = features(campus, world.breaks, ground);
  scenery.add(...built.meshes);
  meshes.push(tri(built.steps, 'stairs'), tri(built.shell, 'concrete'), ...[...built.cover].map(([s, b]) => tri(b, s)));
  const extra = world.planting ? extraTrees(world.planting).flatMap((t) => presidentsYard(t, (x, z) => ground.heightAt(x, z)) ?? []) : [];
  if (world.planting) {
    const h = hedges(world, ground);
    if (h) meshes.push(h); // the scene draws the leaves
  }
  // Trees make way for paths and streets, before anything else learns where they stand.
  const street = furnish(ground), open = (t: { x: number; z: number }) => openPlaces.some(([x, z]) => Math.hypot(t.x - x, t.z - z) < 1);
  const hard = hardGround(campus, world.tiles, ground, underSteps), wild = [...trees.filter(isTree), ...extra.filter((t) => !open(t)), ...(world.planting ? street.trees : [])];
  const shaped = campusTrees(ground, wild), { trees: models, count: cleared } = clearWays(shaped, hard, campus);
  // Street trees stand in pits hardly wider than their trunks; their crowns begin above head height as they are.
  wild.forEach((t, i) => { if ('look' in t && t.look === 'young' && t.height > 9.5 && !models[i]) { models[i] = shaped[i]; cleared.removed--; } });
  const kept = wild.flatMap((t, i) => { const m = models[i]; return m ? [{ ...t, x: m.x, y: m.y, z: m.z, height: Math.max(t.height, m.height) }] : []; });
  for (const q of kept) posts.push({ x: q.x, y: q.y - 0.5, z: q.z, radius: trunkRadius(q), height: Math.min(4, q.height * 0.5) + 0.5 });
  const raised = islands(campus, ground);
  scenery.add(mesh(raised.stone, 'curb', true), mesh(raised.turf, 'grass', false));
  meshes.push(tri(raised.shell, 'concrete'));
  scenery.add(mesh(kerbs.stone, 'trim', true));
  meshes.push({ ...tri(kerbs.shell, 'concrete'), kerb: true });
  const marble = marbleBlocks(campus, ground);
  if (!marble.stone.empty) {
    scenery.add(mesh(marble.stone, 'cutStone', true));
    meshes.push(tri(marble.shell, 'concrete'));
  }
  const things = objects(ground);
  scenery.add(mesh(things.stone, 'trim', true));
  posts.push(...things.posts, ...street.posts);
  scenery.add(street.group);
  meshes.push(...street.meshes);
  const back = mesh(hills(world, ground), 'hills', false);
  back.receiveShadow = false;
  scenery.add(back);

  const starts = spots(campus, ground, posts);
  return {
    id: 'campus', title: 'Williams College', hint: 'Skate the real campus: its hills, paths, stairs and walls, where they are in Williamstown.',
    spawn: starts[0], spots: starts,
    solids: [], rails: [...rails, ...built.rails, ...raised.rails, ...marble.rails, ...kerbs.rails, ...street.rails], gaps: built.gaps, ground, meshes, posts, scenery, campus, planting: world.planting, underSteps, hard, cleared,
    trees: kept.filter((t) => !('artistic' in t)), extraTrees: kept.filter((t) => 'artistic' in t) as ExtraTree[], treeModels: models.filter((m) => m !== null),
    surfaces: world.tiles.map(({ tx, tz, codes, cuts }) => ({ tx, tz, codes, cuts })),
    contains: (p) => [-3, 3].every((d) => ground.has(p.x + d, p.z) && ground.has(p.x, p.z + d)) && p.y > ground.heightAt(p.x, p.z) - 3,
    fog: [250, 3200],
    placeAt: namer(campus),
    benches: street.benches, leafBed,
    warm: (draw, onProgress) => warmTiles(lods, draw, onProgress),
    credit: 'Map data © OpenStreetMap contributors',
  };
}

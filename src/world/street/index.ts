import { Group, LOD, Mesh, Vector3 } from 'three';
import type { Post, TriMesh } from '../../level';
import type { Rail } from '../../park';
import { MeshBuilder } from '../geometry';
import type { CampusGround } from '../ground';
import { worldMaterial, type WorldKind } from '../materials';
import type { ExtraTree } from '../planting';
import type { KerbLine } from './kerbs';
import data from './spring.json';
import { Shaper, type RGB } from './shaper';

/**
 * SPRING STREET, as a list of things (spring.json) and the few models it needs.
 * Everything that stands on it is merged into a handful of meshes, switched off as a whole from afar.
 */
type P = [number, number];
type Place = [x: number, z: number, turn: number];

export const kerbLines = data.kerbs as unknown as KerbLine[];
/** Trees that were invented for the game where the photo shows an open place. */
export const openPlaces = data.gone as P[];
/** The bed of the honey locusts, deep in fallen leaves. */
export const leafBed = data.leaves as P[];
/** What a tree is meant to look like, for those we know. */
export type Look = 'locust' | 'young' | 'yew';
export type StreetTree = ExtraTree & { look: Look };

/** Moves the mapped walks onto the sidewalks as they are: one ran through a shop. */
export function straightenWalks(ways: { id: string; p: P[] }[]) {
  for (const w of ways) {
    const mine = (data.walks as unknown as Record<string, P[]>)[w.id];
    if (!mine) continue;
    const from = mine[0][1], to = mine[mine.length - 1][1], first = w.p.findIndex((q) => q[1] > from), last = w.p.length - 1 - [...w.p].reverse().findIndex((q) => q[1] < to);
    if (first > 0) w.p = [...w.p.slice(0, first), ...mine, ...w.p.slice(last + 1)];
  }
}

const axis = data.axis as P[];
/** Metres from the middle of the street, or 99 beyond its ends. */
export function fromMiddle(x: number, z: number): number {
  let best = 99;
  for (let i = 1; i < axis.length; i++) {
    const [ax, az] = axis[i - 1], dx = axis[i][0] - ax, dz = axis[i][1] - az, t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    if ((t < 0 && i === 1) || (t > 1 && i === axis.length - 1)) continue;
    const u = Math.min(1, Math.max(0, t));
    best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return best;
}
const BOX = axis.reduce((b, [x, z]) => [Math.min(b[0], x - 16), Math.min(b[1], z - 2), Math.max(b[2], x + 16), Math.max(b[3], z + 2)], [1e9, 1e9, -1e9, -1e9]);

/** The street with its alleys, side streets and lots, as a tilted rectangle: metres inside its edge, negative outside. */
const [TOP, WAY] = [[-22.5, 77.1], [-0.262, 0.965]];
const within = (x: number, z: number, wide: number) => { const s = (x - TOP[0]) * WAY[0] + (z - TOP[1]) * WAY[1], u = Math.abs((x - TOP[0]) * WAY[1] - (z - TOP[1]) * WAY[0]); return Math.min(s + 12.5, 345 - s, wide - u); };

/** Takes the asphalt and the concrete of the street out of a tile's ground, for surfaces of their own. Triangles on the edge are cut in two. */
export function ownSurface(kind: string, b: MeshBuilder): [WorldKind, MeshBuilder] | null {
  const own: WorldKind | null = kind === 'asphalt' ? 'street' : kind === 'concrete' ? 'sidewalk' : null, wide = own === 'street' ? 62 : 24;
  if (!own) return null;
  const { positions: p, normals: q, uvs } = b, f = (v: number) => within(p[v * 3], p[v * 3 + 2], wide), mine: number[] = [], rest: number[] = [], cuts = new Map<string, number>();
  const cut = (i: number, j: number, fi: number, fj: number) => {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    let v = cuts.get(key);
    if (v === undefined) {
      const t = fi / (fi - fj), m = (a: number[], n: number, e: number) => a[i * n + e] + (a[j * n + e] - a[i * n + e]) * t;
      cuts.set(key, (v = b.vertex(m(p, 3, 0), m(p, 3, 1), m(p, 3, 2), m(q, 3, 0), m(q, 3, 1), m(q, 3, 2), m(uvs, 2, 0), m(uvs, 2, 1))));
    }
    return v;
  };
  for (let i = 0; i < b.indices.length; i += 3) {
    const v = [b.indices[i], b.indices[i + 1], b.indices[i + 2]], h = v.map(f), on = h.filter((e) => e > 0).length;
    if (on === 0 || on === 3) { (on ? mine : rest).push(...v); continue; }
    // the corner that is alone on its side comes first
    const k = h.findIndex((e) => e > 0 === (on === 1)), [a, c, e] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]], [x, y] = [cut(a, c, h[k], h[(k + 1) % 3]), cut(a, e, h[k], h[(k + 2) % 3])];
    (on === 1 ? mine : rest).push(a, x, y);
    (on === 1 ? rest : mine).push(x, c, e, x, e, y);
  }
  if (!mine.length) return null;
  const out = new MeshBuilder(), ids = new Map<number, number>();
  for (const v of mine) {
    let k = ids.get(v);
    if (k === undefined) ids.set(v, (k = out.vertex(p[v * 3], p[v * 3 + 1], p[v * 3 + 2], q[v * 3], q[v * 3 + 1], q[v * 3 + 2], uvs[v * 2], uvs[v * 2 + 1])));
    out.indices.push(k);
  }
  b.indices.splice(0);
  for (const v of rest) b.indices.push(v);
  return [own, out];
}

const IRON: RGB = [0.022, 0.024, 0.026], STEEL: RGB = [0.3, 0.31, 0.32], BLUE: RGB = [0.02, 0.1, 0.36], BLACK: RGB = [0.018, 0.018, 0.02], RED: RGB = [0.42, 0.035, 0.025], YELLOW: RGB = [0.62, 0.36, 0.03],
  WHITE: RGB = [0.7, 0.7, 0.68], GREEN: RGB = [0.03, 0.16, 0.08], WOOD: RGB = [0.42, 0.28, 0.17], GREY: RGB = [0.33, 0.27, 0.21], POT: RGB = [0.3, 0.12, 0.075], BOX_GREEN: RGB = [0.05, 0.11, 0.07], LAMPGLASS: RGB = [0.9, 0.86, 0.74];

export interface Street { group: Group; posts: Post[]; meshes: TriMesh[]; rails: Rail[]; benches: { x: number; y: number; z: number; yaw: number }[]; trees: StreetTree[] }

export function furnish(g: CampusGround): Street {
  const metal = new MeshBuilder(), wood = new MeshBuilder(), flat = new MeshBuilder(), stone = new MeshBuilder(), leaf = new MeshBuilder(), solid = new MeshBuilder(), m = new Shaper(metal), w = new Shaper(wood), st = new Shaper(stone), so = new Shaper(solid);
  const posts: Post[] = [], rails: Rail[] = [], benches: Street['benches'] = [];
  const each = (list: unknown, put: (x: number, y: number, z: number, yaw: number, i: number) => void) => (list as Place[]).forEach(([x, z, turn], i) => { if (g.has(x, z)) put(x, g.heightAt(x, z), z, (turn * Math.PI) / 180, i); });
  const post = (x: number, y: number, z: number, radius: number, height: number) => posts.push({ x, y: y - 0.3, z, radius, height: height + 0.3 });

  // Tall dark pole, a short arm towards the road, a bell-shaped hood hanging from it.
  each(data.lamps, (x, y, z, yaw) => {
    m.at(x, y - 0.03, z, yaw);
    m.lathe(IRON, [[0.15, 0], [0.15, 0.09], [0.1, 0.16], [0.085, 0.9], [0.062, 0.98], [0.045, 4.95], [0.06, 4.97], [0.06, 5.05], [0.02, 5.16], [0, 5.24]], 8);
    m.tube(IRON, [[0, 4.5, 0], [0, 4.86, 0.16], [0, 5.02, 0.42], [0, 4.98, 0.66], [0, 4.86, 0.74]], 0.022, 6);
    m.lathe(IRON, [[0, 4.62], [0.12, 4.6], [0.27, 4.44], [0.3, 4.44], [0.27, 4.5], [0.15, 4.62], [0.085, 4.72], [0.06, 4.84], [0.03, 4.9]], 12, 0, 0.74);
    m.lathe(LAMPGLASS, [[0, 4.34], [0.1, 4.37], [0.15, 4.46], [0.12, 4.56]], 8, 0, 0.74);
    post(x, y, z, 0.1, 5);
  });
  each(data.benches, (x, y, z, yaw, i) => {
    const long = i > 4 ? 2.2 : 1.8, c = i > 4 ? GREY : WOOD;
    w.at(x, y, z, yaw); m.at(x, y, z, yaw); so.at(x, y, z, yaw);
    for (let k = 0; k < 4; k++) w.box(c, 0, 0.44, -0.17 + k * 0.115, long, 0.035, 0.095);
    for (let k = 0; k < 3; k++) w.box(c, 0, 0.57 + k * 0.12, -0.25 - k * 0.025, long, 0.09, 0.032);
    for (const s of [-1, 1]) { const e = s * (long / 2 - 0.12); for (const [a, b, d] of [[0.2, 0.42, 0.2], [-0.24, 0.84, -0.3]]) m.tube(IRON, [[e, 0, a], [e, b, d]], 0.022, 5); m.tube(IRON, [[e, 0.42, 0.22], [e, 0.42, -0.24]], 0.02, 5); m.tube(IRON, [[e, 0.4, 0.22], [e, 0.64, 0.22], [e, 0.64, -0.27]], 0.018, 5); }
    so.box(IRON, 0, 0.23, 0, long, 0.46, 0.5);
    benches.push({ x, y, z, yaw });
    const cx = Math.cos(yaw), cz = -Math.sin(yaw), fx = Math.sin(yaw) * 0.24, fz = Math.cos(yaw) * 0.24, e = long / 2;
    rails.push({ name: 'Bench', kind: 'ledge', unseen: true, a: new Vector3(x - cx * e + fx, y + 0.46, z - cz * e + fz), b: new Vector3(x + cx * e + fx, y + 0.46, z + cz * e + fz) });
  });
  // A blue one for bottles beside a black one for litter.
  each(data.bins, (x, y, z, yaw) => {
    for (const [side, paint] of [[-0.36, BLUE], [0.36, BLACK]] as const) {
      const bx = x + Math.cos(yaw) * side, bz = z - Math.sin(yaw) * side, by = g.heightAt(bx, bz);
      m.at(bx, by, bz, yaw);
      m.lathe(paint, [[0.23, 0.03], [0.27, 0.07], [0.27, 0.8], [0.3, 0.83], [0.3, 0.87], [0.26, 0.9], [0.16, 1.0], [0.15, 0.96], [0, 0.9]], 12);
      for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.2832; m.box(paint, Math.sin(a) * 0.285, 0.44, Math.cos(a) * 0.285, 0.045, 0.72, 0.012, a); }
      post(bx, by, bz, 0.29, 0.9);
    }
  });
  each(data.signs, (x, y, z, yaw, i) => {
    m.at(x, y, z, yaw + Math.sin(i * 7) * 0.05);
    m.box(STEEL, 0, 1.2, 0, 0.05, 2.5, 0.03);
    m.box(WHITE, 0, 2.2, 0.022, 0.3, 0.45, 0.006); m.box(i % 3 ? GREEN : RED, 0, 2.34, 0.027, 0.26, 0.1, 0.004); m.box(i % 3 ? GREEN : RED, 0, 2.05, 0.027, 0.22, 0.03, 0.004);
    post(x, y, z, 0.04, 2.4);
  });
  each(data.hydrants, (x, y, z, yaw, i) => {
    m.at(x, y, z, yaw);
    const c = i === 1 ? YELLOW : RED;
    m.lathe(c, [[0.16, 0], [0.16, 0.05], [0.11, 0.07], [0.105, 0.5], [0.14, 0.52], [0.14, 0.56], [0.12, 0.66], [0.06, 0.73], [0.03, 0.74], [0.03, 0.79], [0, 0.79]], 10);
    m.tube(c, [[-0.19, 0.42, 0], [0.19, 0.42, 0]], 0.055, 8); m.tube(c, [[0, 0.36, 0], [0, 0.36, 0.2]], 0.075, 8);
    post(x, y, z, 0.16, 0.75);
  });
  each(data.racks, (x, y, z, yaw) => {
    m.at(x, y, z, yaw);
    for (const k of [-1.2, -0.4, 0.4, 1.2]) { m.tube(STEEL, [[-0.25, 0, k], [-0.25, 0.68, k], [-0.17, 0.8, k], [0.17, 0.8, k], [0.25, 0.68, k], [0.25, 0, k]], 0.024, 6); post(x + Math.sin(yaw) * k, y, z + Math.cos(yaw) * k, 0.2, 0.8); }
  });
  // A small round table with two chairs side by side behind it, looking at the street.
  each(data.tables, (x, y, z, yaw) => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    m.at(x + s * 0.25, y, z + c * 0.25, yaw);
    m.lathe(STEEL, [[0.2, 0], [0.2, 0.02], [0.03, 0.05], [0.03, 0.7], [0.36, 0.71], [0.36, 0.74], [0, 0.74]], 14);
    post(x + s * 0.25, y, z + c * 0.25, 0.34, 0.74);
    for (const e of [-0.42, 0.42]) {
      m.at(x - s * 0.36 + c * e, y, z - c * 0.36 - s * e, yaw);
      m.box(IRON, 0, 0.44, 0, 0.42, 0.03, 0.42); m.box(IRON, 0, 0.7, -0.22, 0.4, 0.26, 0.02);
      for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) m.tube(IRON, [[a, b < 0 ? 0.84 : 0.44, b < 0 ? -0.22 : b], [a * 1.1, 0, b * 1.15]], 0.011, 4);
      post(x - s * 0.36 + c * e, y, z - c * 0.36 - s * e, 0.2, 0.8);
    }
    benches.push({ x: x - s * 0.36, y, z: z - c * 0.36, yaw });
  });
  each(data.planters, (x, y, z, yaw) => {
    st.at(x, y, z, yaw); so.at(x, y, z, yaw);
    const L = 2.2, W = 0.75, H = 0.45, T = 0.07;
    for (const s of [-1, 1]) { st.box(POT, 0, H / 2 - 0.05, s * (L - T) / 2, W, H + 0.1, T); st.box(POT, s * (W - T) / 2, H / 2 - 0.05, 0, T, H + 0.1, L - 2 * T); }
    st.box([0.05, 0.035, 0.025], 0, H - 0.09, 0, W - 2 * T, 0.03, L - 2 * T);
    so.box(POT, 0, H / 2 - 0.1, 0, W, H + 0.2, L);
    const l = new Shaper(leaf);
    l.at(x, y, z, yaw);
    // low mounds of asters and sedum
    for (let k = 0; k < 9; k++) { const c: RGB = [[0.05, 0.1, 0.02], [0.2, 0.04, 0.12], [0.3, 0.13, 0.02], [0.07, 0.13, 0.03]][k % 4] as RGB; l.dome(c, Math.sin(k * 5.1) * 0.16, H - 0.1, -0.88 + k * 0.22, 0.15 + 0.04 * Math.sin(k * 3), 0.2 + 0.05 * Math.sin(k * 7)); }
    const cx = Math.cos(yaw), cz = -Math.sin(yaw), dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (const s of [-1, 1]) rails.push({ name: 'Planter', kind: 'ledge', unseen: true, a: new Vector3(x + cx * s * 0.33 - dx * L / 2, y + H, z + cz * s * 0.33 - dz * L / 2), b: new Vector3(x + cx * s * 0.33 + dx * L / 2, y + H, z + cz * s * 0.33 + dz * L / 2) });
  });
  each(data.boxes, (x, y, z, yaw) => {
    m.at(x, y, z, yaw); so.at(x, y, z, yaw);
    m.box(BOX_GREEN, 0, 0.58, 0, 1.1, 1.24, 0.55); m.box(BOX_GREEN, 0, 1.21, 0, 1.16, 0.04, 0.61); m.box(BLACK, 0, 0.6, 0.278, 0.012, 1.0, 0.004);
    so.box(BOX_GREEN, 0, 0.6, 0, 1.1, 1.24, 0.55);
  });
  // ---- flat in the road: manhole covers, and gratings by the kerb
  const f = new Shaper(flat);
  (data.covers as P[]).forEach(([x, z], i) => { f.at(x, 0, z, i); f.disc([0.055, 0.052, 0.05], 0.36, (a, b) => g.gridAt(a, b) + 0.012); f.disc([0.025, 0.025, 0.026], 0.3, (a, b) => g.gridAt(a, b) + 0.014); });
  each(data.drains, (x, _y, z, yaw) => {
    const on = (a: number, b: number) => g.gridAt(a, b) + 0.012;
    f.at(x, 0, z, yaw);
    f.patch([0.06, 0.058, 0.055], 0, 0, 0.5, 0.72, on);
    for (let k = -3; k <= 3; k++) f.patch([0.006, 0.006, 0.006], 0, k * 0.088, 0.4, 0.045, (a, b) => on(a, b) + 0.002);
  });
  cheeks(g, st, solid, rails);

  // ---- one group near, nothing far
  const near = new Group(), group = new Group(), lod = new LOD(), mid = axis[Math.floor(axis.length / 2)], [cx, cz] = [(BOX[0] + BOX[2]) / 2, (BOX[1] + BOX[3]) / 2];
  for (const [kind, b, cast] of [['metalPanel', metal, true], ['timber', wood, true], ['trim', stone, true], ['paint', flat, false], ['trim', leaf, false]] as const) {
    if (b.empty) continue;
    const q = new Mesh(b.build(), worldMaterial(kind));
    q.name = 'street things'; q.castShadow = cast; q.receiveShadow = true; q.matrixAutoUpdate = false;
    near.add(q);
  }
  lod.position.set(cx, g.heightAt(mid[0], mid[1]), cz);
  near.position.copy(lod.position).negate();
  lod.addLevel(near, 0);
  lod.addLevel(new Group(), 300, 0.04);
  group.name = 'Spring Street';
  group.add(lod);

  const trees = (data.trees as unknown as [number, number, number, Look][]).filter(([x, z]) => g.has(x, z)).map(([x, z, height, look]): StreetTree => ({ x, z, y: g.heightAt(x, z), height, crown: look === 'locust' ? height * 0.42 : height * 0.3, kind: look === 'yew' ? 'conifer' : 'broadleaf', rank: 1, artistic: true, look }));
  return { group, posts, rails, benches, trees, meshes: [{ positions: new Float32Array(solid.positions), indices: new Uint32Array(solid.indices), surface: 'concrete' }] };
}

/** The stair up to Morgan Hall runs between two broad stone cheeks that slope with it: ledges for a brave start. */
function cheeks(g: CampusGround, st: Shaper, solid: MeshBuilder, rails: Rail[]) {
  const foot: P = [-36.84, 102.14], top: P = [-40.06, 101.1], half = 1.7, wide = 0.55, lo = -7.26, hi = -5.33, run = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
  if (!g.has(...foot)) return;
  const dx = (top[0] - foot[0]) / run, dz = (top[1] - foot[1]) / run, up = 0.42, slope = (hi - lo) / run;
  for (const side of [-1, 1]) {
    // along the run: a short level nose, the slope, a level end
    const line: [number, number][] = [[-0.55, lo + up], [-0.1, lo + up], [run + 0.15, lo + up + slope * (run + 0.25)], [run + 0.75, lo + up + slope * (run + 0.25)]];
    const at = (t: number, o: number): P => [foot[0] + dx * t - dz * side * (half + o), foot[1] + dz * t + dx * side * (half + o)];
    for (const b of [new Shaper(solid), st]) for (let i = 0; i < 3; i++) {
      const [t0, y0] = line[i], [t1, y1] = line[i + 1], c: RGB = [0.56, 0.54, 0.49];
      b.prism(c, [at(t0, 0), at(t1, 0), at(t1, wide), at(t0, wide)], [y0, y1, y1, y0], [y0 - 1.1, y1 - 1.4, y1 - 1.4, y0 - 1.1]);
    }
    for (const o of [0.04, wide - 0.04]) for (let i = 1; i < 2; i++) { const [a, b] = [at(line[i][0], o), at(line[i + 1][0], o)]; rails.push({ name: 'Morgan ledge', kind: 'ledge', unseen: true, a: new Vector3(b[0], line[i + 1][1], b[1]), b: new Vector3(a[0], line[i][1], a[1]) }); }
  }
}

import type { Ground } from '../level';
import type { Surface } from '../tuning';
import type { Green, World } from './data';
import { MeshBuilder } from './geometry';

const CUT = 255;
/** How each ground kind rolls. Water and loose ground are slow like grass. */
const rolls: Record<string, Surface> = { grass: 'grass', asphalt: 'asphalt', concrete: 'concrete', brickPaving: 'brick', gravel: 'brick', water: 'grass', curb: 'concrete' };

/** All tiles joined into one grid. Missing tiles lie far below; `has` says where the map is. */
export class CampusGround implements Ground {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  private readonly tile: number;
  /** The same half-metre kinds as `fine`, by tile number, for lookups that must not make strings. */
  private readonly kindsOf: (Uint8Array | undefined)[];
  private readonly across: number;
  /** For each 2 m cell with a surface edge: 256 bits, one per 1/8 m, set where it is green. */
  private readonly edges: { at: Int32Array; bits: Uint8Array }[] = [];
  private readonly fine = new Map<string, Uint8Array>();
  private readonly green = new Map<string, Uint8Array>();
  private readonly greens: Green[];
  private readonly surfaces: Surface[];

  constructor(world: World) {
    const { tile, cell, kinds, tiles } = world.campus;
    const xs = tiles.map((t) => t[0]), zs = tiles.map((t) => t[1]);
    const n = tile / cell;
    this.tile = tile;
    this.cell = cell;
    this.surfaces = kinds.map((k) => rolls[k]);
    this.greens = world.campus.greens;
    this.x0 = Math.min(...xs) * tile;
    this.z0 = Math.min(...zs) * tile;
    this.cols = (Math.max(...xs) - Math.min(...xs) + 1) * n + 1;
    this.rows = (Math.max(...zs) - Math.min(...zs) + 1) * n + 1;
    this.heights = new Float32Array(this.cols * this.rows).fill(-150);
    this.across = Math.max(...xs) - Math.min(...xs) + 1;
    this.kindsOf = [];
    for (const t of world.tiles) {
      const id = (t.tz - Math.min(...zs)) * this.across + t.tx - Math.min(...xs);
      this.kindsOf[id] = t.fine;
      this.edges[id] = edgeBits(t, n);
      const c0 = (t.tx * tile - this.x0) / cell, r0 = (t.tz * tile - this.z0) / cell;
      for (let r = 0; r <= n; r++) this.heights.set(t.heights.subarray(r * (n + 1), (r + 1) * (n + 1)), (r0 + r) * this.cols + c0);
      this.fine.set(`${t.tx},${t.tz}`, t.fine);
      this.green.set(`${t.tx},${t.tz}`, t.green);
    }
  }

  has(x: number, z: number): boolean {
    return this.fine.has(`${Math.floor(x / this.tile)},${Math.floor(z / this.tile)}`);
  }

  /** Quick test for grass and other green ground, true only on the map. */
  isGreen(x: number, z: number): boolean {
    const u = (x - this.x0) / this.tile, v = (z - this.z0) / this.tile, c = Math.floor(u), r = Math.floor(v);
    if (c < 0 || r < 0 || c >= this.across) return false;
    const f = this.kindsOf[r * this.across + c], n = this.tile * 2;
    return !!f && f[Math.floor((v - r) * n) * n + Math.floor((u - c) * n)] === 0;
  }

  /** Like isGreen, but exact to an eighth of a metre: true to the drawn edges of paths and streets. */
  isGreenExact(x: number, z: number): boolean {
    const u = (x - this.x0) / this.tile, v = (z - this.z0) / this.tile, c = Math.floor(u), r = Math.floor(v);
    if (c < 0 || r < 0 || c >= this.across) return false;
    const id = r * this.across + c, e = this.edges[id];
    if (!e) return false;
    const n = this.tile / this.cell, px = (u - c) * n, pz = (v - r) * n, cx = Math.floor(px), cz = Math.floor(pz), at = e.at[cz * n + cx];
    if (at < 0) { const m = this.tile * 2; return this.kindsOf[id]![Math.floor((v - r) * m) * m + Math.floor((u - c) * m)] === 0; }
    const bit = Math.floor((pz - cz) * 16) * 16 + Math.floor((px - cx) * 16);
    return (e.bits[at * 32 + (bit >> 3)] & (1 << (bit & 7))) !== 0;
  }

  /** Hands over each tile's half-metre surface kinds and one-metre green classes. */
  eachTile(f: (tx: number, tz: number, fine: Uint8Array, green: Uint8Array) => void) {
    for (const [k, fine] of this.fine) { const [tx, tz] = k.split(',').map(Number); f(tx, tz, fine, this.green.get(k)!); }
  }

  kindAt(x: number, z: number): number {
    const tx = Math.floor(x / this.tile), tz = Math.floor(z / this.tile);
    const f = this.fine.get(`${tx},${tz}`);
    if (!f) return 0;
    const n = this.tile * 2;
    return f[Math.min(n - 1, Math.floor((z - tz * this.tile) * 2)) * n + Math.min(n - 1, Math.floor((x - tx * this.tile) * 2))];
  }

  /** The kind of green at a point, or null on pavement, gravel, water and off the map. */
  greenAt(x: number, z: number): Green | null {
    if (this.kindAt(x, z) !== 0) return null;
    const tx = Math.floor(x / this.tile), tz = Math.floor(z / this.tile);
    const g = this.green.get(`${tx},${tz}`);
    return g ? this.greens[g[Math.floor(z - tz * this.tile) * this.tile + Math.floor(x - tx * this.tile)]] : null;
  }

  surfaceAt(x: number, z: number): Surface { return this.surfaces[this.kindAt(x, z)]; }

  /** Height of the rolled surface: the same two triangles per cell that Rapier uses. */
  heightAt(x: number, z: number): number {
    const u = Math.min(this.cols - 1.0001, Math.max(0, (x - this.x0) / this.cell));
    const v = Math.min(this.rows - 1.0001, Math.max(0, (z - this.z0) / this.cell));
    const c = Math.floor(u), r = Math.floor(v), fx = u - c, fz = v - r;
    const i = r * this.cols + c, h = this.heights;
    const ne = h[i + 1], sw = h[i + this.cols];
    return fx + fz <= 1
      ? h[i] + (ne - h[i]) * fx + (sw - h[i]) * fz
      : h[i + this.cols + 1] + (sw - h[i + this.cols + 1]) * (1 - fx) + (ne - h[i + this.cols + 1]) * (1 - fz);
  }

  /** Smooth upward normal, for shading. */
  normalAt(x: number, z: number): [number, number, number] {
    const d = this.cell;
    const inside = (a: number, b: number) => (this.has(a, b) ? this.heightAt(a, b) : this.heightAt(x, z));
    const nx = inside(x - d, z) - inside(x + d, z), nz = inside(x, z - d) - inside(x, z + d);
    const l = Math.hypot(nx, 2 * d, nz);
    return [nx / l, (2 * d) / l, nz / l];
  }
}

/** Reads the green triangles of a tile's edge cells into bits. Vertices are in 1/128 m, so a sample is 16 units. */
function edgeBits(t: World['tiles'][number], n: number) {
  const at = new Int32Array(n * n).fill(-1);
  let count = 0;
  for (let i = 0; i < at.length; i++) if (t.codes[i] === CUT) at[i] = count++;
  const bits = new Uint8Array(count * 32), m = t.cuts.get(0), U = 16, side = n * 16;
  if (m) for (let k = 0; k < m.i.length; k += 3) {
    const [ax, az, bx, bz, cx, cz] = [m.i[k], m.i[k + 1], m.i[k + 2]].flatMap((v) => [m.v[v * 2] / U, m.v[v * 2 + 1] / U]);
    const turn = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (!turn) continue;
    const s = Math.sign(turn);
    for (let z = Math.max(0, Math.floor(Math.min(az, bz, cz))); z < Math.min(side, Math.max(az, bz, cz)); z++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x < Math.min(side, Math.max(ax, bx, cx)); x++) {
        const px = x + 0.5, pz = z + 0.5;
        if (((bx - ax) * (pz - az) - (bz - az) * (px - ax)) * s < 0 || ((cx - bx) * (pz - bz) - (cz - bz) * (px - bx)) * s < 0 || ((ax - cx) * (pz - cz) - (az - cz) * (px - cx)) * s < 0) continue;
        const cell = at[(z >> 4) * n + (x >> 4)], bit = (z & 15) * 16 + (x & 15);
        if (cell >= 0) bits[cell * 32 + (bit >> 3)] |= 1 << (bit & 7);
      }
  }
  return { at, bits };
}

/** The visible ground of one tile, one mesh per surface kind, sharing exact heights with the collision grid. */
export function groundMeshes(world: World, index: number, ground: CampusGround): Map<number, MeshBuilder> {
  const { tile, cell } = world.campus;
  const t = world.tiles[index];
  const n = tile / cell;
  const X = t.tx * tile, Z = t.tz * tile;
  const out = new Map<number, MeshBuilder>();
  const get = (k: number) => { let b = out.get(k); if (!b) out.set(k, (b = new MeshBuilder())); return b; };
  const put = (b: MeshBuilder, x: number, z: number, y: number) => {
    const [nx, ny, nz] = ground.normalAt(x, z);
    return b.vertex(x, y, z, nx, ny, nz, x, z);
  };
  const seen = new Map<number, Int32Array>();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = t.codes[r * n + c];
    if (k === CUT) {
      // Surface edges meet at hairline joints. A lining just below stops daylight showing through them.
      const under = get(ground.kindAt(X + (c + 0.5) * cell, Z + (r + 0.5) * cell));
      const v = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].map(([rr, cc]) => put(under, X + cc * cell, Z + rr * cell, t.heights[rr * (n + 1) + cc] - 0.12));
      under.indices.push(v[0], v[2], v[1], v[1], v[2], v[3]);
      continue;
    }
    const b = get(k);
    let ids = seen.get(k);
    if (!ids) seen.set(k, (ids = new Int32Array((n + 1) * (n + 1)).fill(-1)));
    const at = (rr: number, cc: number) => {
      const i = rr * (n + 1) + cc;
      if (ids[i] < 0) ids[i] = put(b, X + cc * cell, Z + rr * cell, t.heights[i]);
      return ids[i];
    };
    const nw = at(r, c), ne = at(r, c + 1), sw = at(r + 1, c), se = at(r + 1, c + 1);
    b.indices.push(nw, sw, ne, ne, sw, se);
  }
  for (const [k, m] of t.cuts) {
    const b = get(k);
    const first = b.positions.length / 3;
    for (let i = 0; i < m.v.length; i += 2) {
      const x = X + m.v[i] / 128, z = Z + m.v[i + 1] / 128;
      put(b, x, z, ground.heightAt(x, z));
    }
    for (const i of m.i) b.indices.push(first + i);
  }
  return out;
}

import type { Ground } from '../level';
import type { Surface } from '../tuning';
import type { Green, World } from './data';
import { MeshBuilder } from './geometry';

const CUT = 254, FINE = 128;
const isFine = (code: number) => code >= FINE && code !== 255;
/** How each ground kind rolls. Water and loose ground are slow like grass. */
export const rolls: Record<string, Surface> = { grass: 'grass', asphalt: 'asphalt', concrete: 'concrete', brickPaving: 'brick', gravel: 'brick', water: 'grass', curb: 'concrete' };

/** All tiles joined into one grid. Missing tiles lie far below; `has` says where the map is. */
export class CampusGround implements Ground {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  private readonly tile: number;
  private readonly fine = new Map<string, Uint8Array>();
  private readonly green = new Map<string, Uint8Array>();
  private readonly cover = new Map<number, number[][]>();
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
    for (const t of world.tiles) {
      const c0 = (t.tx * tile - this.x0) / cell, r0 = (t.tz * tile - this.z0) / cell;
      for (let r = 0; r <= n; r++) this.heights.set(t.heights.subarray(r * (n + 1), (r + 1) * (n + 1)), (r0 + r) * this.cols + c0);
      this.fine.set(`${t.tx},${t.tz}`, t.fine);
      this.green.set(`${t.tx},${t.tz}`, t.green);
    }
    // Squares drawn as two triangles must also be rolled on as two triangles: put their inner corners on them.
    const h = this.heights, w = this.cols, m = tile / world.campus.square;
    if (world.campus.square === 2 * cell) for (const t of world.tiles) {
      const c0 = (t.tx * tile - this.x0) / cell, r0 = (t.tz * tile - this.z0) / cell;
      for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) if (!isFine(t.codes[r * m + c])) {
        const i = (r0 + 2 * r) * w + c0 + 2 * c, nw = h[i], ne = h[i + 2], sw = h[i + 2 * w], se = h[i + 2 * w + 2];
        h[i + 1] = (nw + ne) / 2; h[i + w] = (nw + sw) / 2; h[i + w + 1] = (ne + sw) / 2; h[i + 2 * w + 1] = (sw + se) / 2; h[i + w + 2] = (ne + se) / 2;
      }
    }
    // High ground beside walls and steps, filed by metre cell.
    for (const c of Object.values(world.breaks.cover)) for (const { v, i } of Object.values(c.kinds)) for (let k = 0; k < i.length; k += 3) {
      const t = [i[k], i[k + 1], i[k + 2]].flatMap((q) => [v[q * 3], v[q * 3 + 1], v[q * 3 + 2]]);
      const key = this.key((t[0] + t[3] + t[6]) / 3, (t[2] + t[5] + t[8]) / 3);
      const list = this.cover.get(key);
      if (list) list.push(t); else this.cover.set(key, [t]);
    }
  }

  has(x: number, z: number): boolean {
    return this.fine.has(`${Math.floor(x / this.tile)},${Math.floor(z / this.tile)}`);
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

  private key(x: number, z: number) { return Math.floor(z - this.z0) * this.cols + Math.floor(x - this.x0); }

  /** Height of the ground you stand on. */
  heightAt(x: number, z: number): number {
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of this.cover.get(this.key(x, z)) ?? []) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) return u * ay + v * by + (1 - u - v) * cy;
    }
    return this.gridAt(x, z);
  }

  /** Height of the grid itself, which dips under the high side of walls and steps: the same two triangles per cell that Rapier uses. */
  gridAt(x: number, z: number): number {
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
    const here = this.heightAt(x, z);
    // A wall beside this point is not a slope of the ground.
    const inside = (a: number, b: number) => { const h = this.has(a, b) ? this.heightAt(a, b) : here; return Math.abs(h - here) > d ? here : h; };
    const nx = inside(x - d, z) - inside(x + d, z), nz = inside(x, z - d) - inside(x, z + d);
    const l = Math.hypot(nx, 2 * d, nz);
    return [nx / l, (2 * d) / l, nz / l];
  }
}

/** The visible ground of one tile, one mesh per surface kind, sharing exact heights with the collision grid. */
export function groundMeshes(world: World, index: number, ground: CampusGround): Map<number, MeshBuilder> {
  const { tile, square } = world.campus;
  const t = world.tiles[index];
  const n = tile / square, half = square / 2;
  const X = t.tx * tile, Z = t.tz * tile;
  const out = new Map<number, MeshBuilder>();
  const get = (k: number) => { let b = out.get(k); if (!b) out.set(k, (b = new MeshBuilder())); return b; };
  const put = (b: MeshBuilder, x: number, z: number, y: number) => {
    const [nx, ny, nz] = ground.normalAt(x, z);
    return b.vertex(x, y, z, nx, ny, nz, x, z);
  };
  const w = 2 * n + 1, seen = new Map<number, Int32Array>();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const code = t.codes[r * n + c];
    if (code >= CUT) {
      // Surface edges meet at hairline joints. A lining just below stops daylight showing through them.
      const under = get(ground.kindAt(X + (c + 0.5) * square, Z + (r + 0.5) * square));
      const v = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].map(([rr, cc]) => put(under, X + cc * square, Z + rr * square, ground.gridAt(X + cc * square, Z + rr * square) - 0.12));
      under.indices.push(v[0], v[2], v[1], v[1], v[2], v[3]);
      continue;
    }
    const k = code & 127, b = get(k);
    let ids = seen.get(k);
    if (!ids) seen.set(k, (ids = new Int32Array(w * w).fill(-1)));
    const at = (rr: number, cc: number) => {
      const i = rr * w + cc;
      if (ids[i] < 0) ids[i] = put(b, X + cc * half, Z + rr * half, ground.gridAt(X + cc * half, Z + rr * half));
      return ids[i];
    };
    const s = code & FINE ? 1 : 2;
    for (let i = 2 * r; i < 2 * r + 2; i += s) for (let j = 2 * c; j < 2 * c + 2; j += s) {
      const ne = at(i, j + s), sw = at(i + s, j);
      b.indices.push(at(i, j), sw, ne, ne, sw, at(i + s, j + s));
    }
  }
  for (const [k, m] of t.cuts) {
    const b = get(k);
    const first = b.positions.length / 3;
    for (let i = 0; i < m.v.length; i += 2) {
      const x = X + m.v[i] / 128, z = Z + m.v[i + 1] / 128;
      put(b, x, z, ground.gridAt(x, z));
    }
    for (const i of m.i) b.indices.push(first + i);
  }
  for (const [k, { v, i }] of Object.entries(world.breaks.cover[`${t.tx},${t.tz}`]?.kinds ?? {})) {
    const b = get(+k), first = b.positions.length / 3;
    for (let q = 0; q < v.length; q += 3) put(b, v[q], v[q + 2], v[q + 1]);
    for (const q of i) b.indices.push(first + q);
  }
  return out;
}

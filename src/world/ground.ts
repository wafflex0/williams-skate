import type { Ground } from '../level';
import type { Surface } from '../tuning';
import type { Green, World } from './data';
import { MeshBuilder } from './geometry';
import { Kerbs, type KerbLine } from './street/kerbs';

const CUT = 254, FINE = 128;
const isFine = (code: number) => code >= FINE && code !== 255;
/** How each ground kind rolls. Water and loose ground are slow like grass. */
export const rolls: Record<string, Surface> = { grass: 'grass', asphalt: 'asphalt', concrete: 'concrete', brickPaving: 'brick', gravel: 'brick', water: 'grass', curb: 'concrete', track: 'concrete', court: 'concrete', courtInner: 'concrete', mulch: 'grass' };

/** All tiles joined into one grid. Missing tiles lie far below; `has` says where the map is. */
export class CampusGround implements Ground {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  private readonly tile: number;
  /** Half-metre surface kinds and one-metre green classes, by tile number. */
  private readonly kindsOf: (Uint8Array | undefined)[];
  private readonly greensOf: (Uint8Array | undefined)[] = [];
  private readonly across: number;
  /** For each 2 m square with a surface edge: 256 bits, one per 1/8 m, set where it is green. */
  private readonly edges: { at: Int32Array; bits: Uint8Array; across: number }[] = [];
  private readonly cover = new Map<number, number[][]>();
  private readonly greens: Green[];
  private readonly surfaces: Surface[];
  /** Upright kerbs, once a street has them. */
  kerbs: Kerbs | null = null;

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
      this.greensOf[id] = t.green;
      this.edges[id] = edgeBits(t, tile / world.campus.square);
      const c0 = (t.tx * tile - this.x0) / cell, r0 = (t.tz * tile - this.z0) / cell;
      for (let r = 0; r <= n; r++) this.heights.set(t.heights.subarray(r * (n + 1), (r + 1) * (n + 1)), (r0 + r) * this.cols + c0);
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

  /** Which tile a point is on: a place in the tile lists, or -1 off the map. Makes no strings, as it is called millions of times. */
  private tileAt(x: number, z: number): number {
    const c = Math.floor((x - this.x0) / this.tile), r = Math.floor((z - this.z0) / this.tile);
    return c < 0 || r < 0 || c >= this.across ? -1 : r * this.across + c;
  }

  has(x: number, z: number): boolean { return this.kindsOf[this.tileAt(x, z)] !== undefined; }

  /** Quick test for grass and other green ground, true only on the map. */
  isGreen(x: number, z: number): boolean { return this.has(x, z) && this.kindAt(x, z) === 0; }

  /** Like isGreen, but exact to an eighth of a metre: true to the drawn edges of paths and streets. */
  isGreenExact(x: number, z: number): boolean {
    const u = (x - this.x0) / this.tile, v = (z - this.z0) / this.tile, c = Math.floor(u), r = Math.floor(v);
    if (c < 0 || r < 0 || c >= this.across) return false;
    const id = r * this.across + c, e = this.edges[id];
    if (!e) return false;
    const n = e.across, px = (u - c) * n, pz = (v - r) * n, cx = Math.floor(px), cz = Math.floor(pz), at = e.at[cz * n + cx];
    if (at < 0) { const m = this.tile * 2; return this.kindsOf[id]![Math.floor((v - r) * m) * m + Math.floor((u - c) * m)] === 0; }
    const bit = Math.floor((pz - cz) * 16) * 16 + Math.floor((px - cx) * 16);
    return (e.bits[at * 32 + (bit >> 3)] & (1 << (bit & 7))) !== 0;
  }

  /** Hands over each tile's half-metre surface kinds and one-metre green classes. */
  eachTile(f: (tx: number, tz: number, fine: Uint8Array, green: Uint8Array) => void) {
    const c0 = Math.round(this.x0 / this.tile), r0 = Math.round(this.z0 / this.tile);
    this.kindsOf.forEach((fine, i) => { if (fine) f(c0 + (i % this.across), r0 + Math.floor(i / this.across), fine, this.greensOf[i]!); });
  }

  kindAt(x: number, z: number): number {
    const f = this.kindsOf[this.tileAt(x, z)];
    if (!f) return 0;
    const n = this.tile * 2, u = (x - this.x0) / this.tile, v = (z - this.z0) / this.tile;
    return f[Math.min(n - 1, Math.floor((v - Math.floor(v)) * n)) * n + Math.min(n - 1, Math.floor((u - Math.floor(u)) * n))];
  }

  /** The kind of green at a point, or null on pavement, gravel, water and off the map. */
  greenAt(x: number, z: number): Green | null {
    if (this.kindAt(x, z) !== 0) return null;
    const g = this.greensOf[this.tileAt(x, z)];
    if (!g) return null;
    const n = this.tile, u = (x - this.x0) / n, v = (z - this.z0) / n;
    return this.greens[g[Math.floor((v - Math.floor(v)) * n) * n + Math.floor((u - Math.floor(u)) * n)]];
  }

  surfaceAt(x: number, z: number): Surface { return this.surfaces[this.kindAt(x, z)]; }

  private key(x: number, z: number) { return Math.floor(z - this.z0) * this.cols + Math.floor(x - this.x0); }

  /** Gives streets an upright kerb with the sidewalk level behind it. Call before anything is built on the ground. */
  setKerbs(lines: KerbLine[]) { this.kerbs = new Kerbs(lines, this, (x, z) => this.coverAt(x, z)); }

  /** Height of the ground you stand on. */
  heightAt(x: number, z: number): number { return this.kerbs?.deck(x, z) ?? this.coverAt(x, z) ?? this.gridAt(x, z); }

  behindKerb(x: number, z: number): boolean { return (this.kerbs?.near(x, z)?.d ?? -1) > 0; }

  /** Height to draw a kind of ground at: along a kerb the road stays below, everything else lies on top. */
  drawnAt(x: number, z: number, road: boolean): number {
    const q = this.kerbs?.near(x, z);
    const y = q && (road ? q.d > 0.2 : q.d > -0.2) ? this.kerbs!.deck(x, z, true) : null;
    return y === null ? this.gridAt(x, z) : this.coverAt(x, z) === null ? y : y - 0.02; // steps bring their own ground
  }

  private coverAt(x: number, z: number): number | null {
    const list = this.cover.get(this.key(x, z));
    if (list) for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of list) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) return u * ay + v * by + (1 - u - v) * cy;
    }
    return null;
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

  /** Pushes the nearest grid point down to `y` if it stands higher. */
  lower(x: number, z: number, y: number) {
    const i = Math.round((z - this.z0) / this.cell) * this.cols + Math.round((x - this.x0) / this.cell);
    if (this.heights[i] > y) this.heights[i] = y;
  }

  /** Forgets pieces of high ground whose middle passes the test. */
  cutCover(gone: (x: number, y: number, z: number) => boolean) {
    for (const [k, list] of this.cover) this.cover.set(k, list.filter((t) => !gone((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3)));
  }

  private beside(x: number, z: number, side: number): [number, number, number] {
    const d = this.cell, here = this.heightAt(x, z), h = (a: number, b: number) => { const q = this.kerbs!.near(a, b)?.d ?? side; return q > 0 === side > 0 ? this.heightAt(a, b) : here; };
    const nx = h(x - d, z) - h(x + d, z), nz = h(x, z - d) - h(x, z + d), l = Math.hypot(nx, 2 * d, nz);
    return [nx / l, (2 * d) / l, nz / l];
  }

  /** Smooth upward normal, for shading. */
  normalAt(x: number, z: number): [number, number, number] {
    const d = this.cell;
    const here = this.heightAt(x, z), side = this.kerbs?.near(x, z)?.d ?? 0;
    // Across a kerb the ground is taken as level: its step is no slope.
    if (side && Math.abs(side) < d + 0.1) return this.beside(x, z, side);
    // A wall beside this point is not a slope of the ground.
    const inside = (a: number, b: number) => { const h = this.has(a, b) ? this.heightAt(a, b) : here; return Math.abs(h - here) > d ? here : h; };
    const nx = inside(x - d, z) - inside(x + d, z), nz = inside(x, z - d) - inside(x, z + d);
    const l = Math.hypot(nx, 2 * d, nz);
    return [nx / l, (2 * d) / l, nz / l];
  }
}

/** Reads the green triangles of a tile's edge cells into bits. Vertices are in 1/128 m, so a sample is 16 units. */
function edgeBits(t: World['tiles'][number], n: number) {
  const at = new Int32Array(n * n).fill(-1);
  let count = 0;
  for (let i = 0; i < at.length; i++) if (t.codes[i] >= CUT) at[i] = count++;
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
  return { at, bits, across: n };
}

/** The visible ground of one tile, one mesh per surface kind, sharing exact heights with the collision grid. */
export function groundMeshes(world: World, index: number, ground: CampusGround): Map<number, MeshBuilder> {
  const { tile, square } = world.campus;
  const t = world.tiles[index];
  const n = tile / square, half = square / 2;
  const X = t.tx * tile, Z = t.tz * tile;
  const out = new Map<number, MeshBuilder>();
  const get = (k: number) => { let b = out.get(k); if (!b) out.set(k, (b = new MeshBuilder())); return b; };
  const road = world.campus.kinds.indexOf('asphalt'), kerbs = ground.kerbs;
  const put = (b: MeshBuilder, x: number, z: number, y: number) => {
    const [nx, ny, nz] = ground.normalAt(x, z);
    return b.vertex(x, y, z, nx, ny, nz, x, z);
  };
  const beside = new Map(world.tiles.filter((q) => Math.abs(q.tx - t.tx) + Math.abs(q.tz - t.tz) <= 1).map((q) => [(q.tz - t.tz) * 3 + q.tx - t.tx, q.codes]));
  const codeAt = (r: number, c: number) => {
    const dr = r < 0 ? -1 : r >= n ? 1 : 0, dc = c < 0 ? -1 : c >= n ? 1 : 0;
    return beside.get(dr * 3 + dc)?.[(r - dr * n) * n + c - dc * n] ?? 0;
  };
  const linings = new Map<number, number[]>();
  const w = 2 * n + 1, seen = new Map<number, Int32Array>();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const code = t.codes[r * n + c];
    if (code >= CUT) {
      // Surface edges meet at hairline joints. A lining just below stops daylight showing through them.
      const kind = ground.kindAt(X + (c + 0.5) * square, Z + (r + 0.5) * square), under = get(kind), lining = linings.get(kind) ?? [];
      linings.set(kind, lining);
      // It sticks out a little on every side, close below, so that not even a flat line of sight slips between them.
      const parts = code === CUT ? 2 : 1, O = 0.4, first = under.positions.length / 3;
      for (let i = 0; i <= parts; i++) for (let j = 0; j <= parts; j++) {
        const x = X + (c + j / parts) * square + (j === 0 ? -O : j === parts ? O : 0), z = Z + (r + i / parts) * square + (i === 0 ? -O : i === parts ? O : 0);
        put(under, x, z, ground.gridAt(x, z) - 0.05);
      }
      for (let i = 0; i < parts; i++) for (let j = 0; j < parts; j++) {
        const q = first + i * (parts + 1) + j, d = q + parts + 1;
        lining.push(q, d, q + 1, q + 1, d, d + 1);
      }
      continue;
    }
    const k = code & 127, b = get(k);
    let ids = seen.get(k);
    if (!ids) seen.set(k, (ids = new Int32Array(w * w).fill(-1)));
    const at = (rr: number, cc: number) => {
      const i = rr * w + cc;
      if (ids[i] < 0) ids[i] = put(b, X + cc * half, Z + rr * half, ground.drawnAt(X + cc * half, Z + rr * half, k === road));
      return ids[i];
    };
    if (!(code & FINE)) {
      // Two triangles, split where a finer neighbour has a point half way along the edge, or a crack would show.
      const i = 2 * r, j = 2 * c, nw = at(i, j), ne = at(i, j + 2), sw = at(i + 2, j), se = at(i + 2, j + 2);
      const fine = (dr: number, dc: number) => codeAt(r + dr, c + dc) >= FINE;
      const N = fine(-1, 0) ? at(i, j + 1) : -1, W = fine(0, -1) ? at(i + 1, j) : -1, S = fine(1, 0) ? at(i + 2, j + 1) : -1, E = fine(0, 1) ? at(i + 1, j + 2) : -1;
      if (N < 0 && W < 0) b.indices.push(nw, sw, ne);
      else if (N < 0) b.indices.push(nw, W, ne, W, sw, ne);
      else if (W < 0) b.indices.push(nw, sw, N, N, sw, ne);
      else b.indices.push(nw, W, N, W, sw, N, N, sw, ne);
      if (S < 0 && E < 0) b.indices.push(ne, sw, se);
      else if (E < 0) b.indices.push(ne, sw, S, ne, S, se);
      else if (S < 0) b.indices.push(ne, sw, E, E, sw, se);
      else b.indices.push(ne, sw, S, ne, S, E, E, S, se);
      continue;
    }
    const s = 1;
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
      put(b, x, z, ground.drawnAt(x, z, k === road));
    }
    for (const i of m.i) b.indices.push(first + i);
  }
  for (const [k, { v, i }] of Object.entries(world.breaks.cover[`${t.tx},${t.tz}`]?.kinds ?? {})) {
    const b = get(+k), first = b.positions.length / 3;
    for (let q = 0; q < v.length; q += 3) put(b, v[q], v[q + 2], v[q + 1]);
    for (const q of i) b.indices.push(first + q);
  }
  if (kerbs) for (const [k, b] of out) refine(b, kerbs, (x, z) => put(b, x, z, ground.drawnAt(x, z, k === road)));
  for (const [k, l] of linings) { const b = get(k); for (const v of l) b.indices.push(v); }
  return out;
}

/** Cuts long triangles beside a kerb into small ones, edge by edge so that neighbours still meet, to follow the deck behind it. */
function refine(b: MeshBuilder, kerbs: Kerbs, put: (x: number, z: number) => number) {
  const p = b.positions, middles = new Map<number, number>(), N = 4194304;
  const split = (i: number, j: number): number => {
    const key = Math.min(i, j) * N + Math.max(i, j), had = middles.get(key);
    if (had !== undefined) return had;
    const x = (p[i * 3] + p[j * 3]) / 2, z = (p[i * 3 + 2] + p[j * 3 + 2]) / 2;
    const v = Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 2] - p[j * 3 + 2]) > 0.75 && kerbs.near(x, z) ? put(x, z) : -1;
    middles.set(key, v);
    return v;
  };
  const todo = b.indices.splice(0), done = b.indices;
  while (todo.length) {
    const c = todo.pop()!, q = todo.pop()!, a = todo.pop()!;
    // most of the map lies nowhere near one
    if (!kerbs.near(p[a * 3], p[a * 3 + 2]) && !kerbs.near(p[q * 3], p[q * 3 + 2]) && !kerbs.near(p[c * 3], p[c * 3 + 2])) { done.push(a, q, c); continue; }
    const s = [split(a, q), split(q, c), split(c, a)], n = s.filter((v) => v >= 0).length;
    if (!n) { done.push(a, q, c); continue; }
    if (n === 3) { todo.push(a, s[0], s[2], s[0], q, s[1], s[2], s[1], c, s[0], s[1], s[2]); continue; }
    // turn it so that the first edge is split, and with two of them the second one too
    let t = [a, q, c], m = s;
    while (m[0] < 0 || (n === 2 && m[1] < 0)) { t = [t[1], t[2], t[0]]; m = [m[1], m[2], m[0]]; }
    if (n === 1) todo.push(t[0], m[0], t[2], m[0], t[1], t[2]);
    else todo.push(m[0], t[1], m[1], t[0], m[0], m[1], t[0], m[1], t[2]);
  }
}

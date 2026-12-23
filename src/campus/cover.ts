import type { Ground as Cell } from '../art/scatter';
import type { CampusLevel } from '../world/campus';
import type { BuildingData } from '../world/data';

const RES = 0.5; // metres per cell
type P = [number, number];

/** Slow variation, 0..1, the same at every visit. */
export const patch = (x: number, z: number, size: number, k = 0) =>
  0.5 + 0.5 * Math.sin((x / size) * 6.28 + k * 2.1 + 1.7 * Math.sin((z / size) * 4.1 + k)) * Math.cos((z / size) * 5.7 - k * 1.3 + 1.4 * Math.sin((x / size) * 3.3));

/** Calls `put` for every cell whose centre is inside the outline, or within `grow` metres of it along the rows. */
function fill(p: P[], grow: number, put: (x: number, z: number) => void) {
  if (grow) for (const [x, z] of p) for (const dx of [-grow, 0, grow]) for (const dz of [-grow, 0, grow]) put(x + dx, z + dz);
  const zs = p.map((q) => q[1]), z1 = Math.max(...zs) + grow;
  for (let z = (Math.floor((Math.min(...zs) - grow) / RES) + 0.5) * RES; z < z1; z += RES) for (const dz of grow ? [-grow, 0, grow] : [0]) {
    const hits: number[] = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      if (a[1] > z + dz !== b[1] > z + dz) hits.push(a[0] + ((b[0] - a[0]) * (z + dz - a[1])) / (b[1] - a[1]));
    });
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2)
      for (let x = (Math.ceil((hits[i] - grow) / RES - 0.5) + 0.5) * RES; x <= hits[i + 1] + grow; x += RES) put(x, z);
  }
}

/**
 * What grows and lies where, worked out once for the whole campus on a half-metre grid, so that
 * the grass and leaf planter only has to look things up.
 * One byte per cell: low half 0 = nothing grows, 1 = mown lawn, up to 15 = tallest; high half = fallen leaves.
 */
export class Cover {
  private readonly cells: Uint8Array;
  private readonly w: number;
  private readonly h: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly out: Cell = { y: 0, grass: 0, leaves: 0, verge: 0, flowers: 0, sx: 0, sz: 0 };

  constructor(private readonly level: CampusLevel) {
    const { ground, campus, trees } = level;
    this.x0 = ground.x0; this.z0 = ground.z0;
    const w = this.w = ((ground.cols - 1) * ground.cell) / RES, h = this.h = ((ground.rows - 1) * ground.cell) / RES;
    const cells = this.cells = new Uint8Array(w * h);
    const heights = campus.greens.map((g) => ({ lawn: 1, sportsField: 1, gardenBed: 4, rough: 7, woodland: 5 })[g]);
    ground.eachTile((tx, tz, fine, green) => {
      const n = campus.tile / RES, c0 = (tx * campus.tile - this.x0) / RES, r0 = (tz * campus.tile - this.z0) / RES;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
        if (fine[r * n + c] === 0 || ground.isGreenExact((c0 + c + 0.25) * RES + this.x0, (r0 + r + 0.25) * RES + this.z0) || ground.isGreenExact((c0 + c + 0.75) * RES + this.x0, (r0 + r + 0.75) * RES + this.z0)
          || ground.isGreenExact((c0 + c + 0.75) * RES + this.x0, (r0 + r + 0.25) * RES + this.z0) || ground.isGreenExact((c0 + c + 0.25) * RES + this.x0, (r0 + r + 0.75) * RES + this.z0)) cells[(r0 + r) * w + c0 + c] = heights[green[(r >> 1) * campus.tile + (c >> 1)]];
    });
    this.verges();
    const bare = (x: number, z: number) => { const i = this.index(x, z); if (i >= 0) cells[i] = 0; };
    for (const b of campus.buildings) for (const q of b.parts) fill(q.p, 0.3, bare);
    for (const o of campus.islands) fill(o, 0.2, bare);
    // Leaves lie under the crowns, thickest by the trunk and downwind to the north-east.
    for (const t of trees) {
      const R = Math.max(1.5, t.crown) * 1.7, cx = t.x + R * 0.15, cz = t.z - R * 0.15, top = t.kind === 'conifer' ? 3 : 11;
      for (let z = cz - R; z < cz + R; z += RES) for (let x = cx - R; x < cx + R; x += RES) {
        const i = this.index(x, z), k = 1 - Math.hypot(x - cx, z - cz) / R;
        if (i < 0 || k <= 0) continue;
        const v = Math.min(15, Math.round(top * Math.min(1, k * 1.5)));
        if (v > cells[i] >> 4) cells[i] = (cells[i] & 15) | (v << 4);
      }
    }
  }

  private index(x: number, z: number) {
    const c = Math.floor((x - this.x0) / RES), r = Math.floor((z - this.z0) / RES);
    return c < 0 || r < 0 || c >= this.w || r >= this.h ? -1 : r * this.w + c;
  }

  /**
   * Long grass and flowers along the edges of paths and streets, about a metre deep, in stretches with mown gaps.
   * An artistic addition: the real verges are mown. Corners stay open so that crossings can be seen.
   */
  private verges() {
    const { cells, w, h } = this, { campus } = this.level, reach = 5; // cells
    const open = new Uint8Array(cells.length);
    const seen = new Map<string, P>(), corners: P[] = [];
    for (const way of campus.ways) for (const p of way.p) { const k = `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`; if (seen.has(k)) corners.push(p); else seen.set(k, p); }
    for (const way of campus.ways) corners.push(way.p[0], way.p[way.p.length - 1]);
    for (const m of campus.marks) if (m.kind === 'crossing') corners.push(m.line[0], m.line[m.line.length - 1]);
    for (const s of campus.steps) corners.push(...s.p);
    for (const [x, z] of corners) for (let dz = -5; dz <= 5; dz += RES) for (let dx = -5; dx <= 5; dx += RES)
      if (dx * dx + dz * dz < 25) { const i = this.index(x + dx, z + dz); if (i >= 0) open[i] = 1; }
    // distance in cells to the nearest hard ground, up to `reach`, by two sweeps
    const far = new Uint8Array(cells.length).fill(99);
    for (let i = 0; i < cells.length; i++) if (!cells[i]) far[i] = 0;
    for (let r = 1; r < h - 1; r++) for (let c = 1, i = r * w + 1; c < w - 1; c++, i++) if (far[i]) far[i] = Math.min(far[i], far[i - 1] + 1, far[i - w] + 1);
    for (let r = h - 2; r > 0; r--) for (let c = w - 2, i = r * w + w - 2; c > 0; c--, i--) if (far[i]) far[i] = Math.min(far[i], far[i + 1] + 1, far[i + w] + 1);
    for (let r = 1; r < h - 1; r++) for (let c = 1, i = r * w + 1; c < w - 1; c++, i++) {
      const d = far[i];
      if (cells[i] !== 1 || !d || d > reach || open[i]) continue;
      const x = this.x0 + c * RES, z = this.z0 + r * RES, deep = 2 + 3 * patch(x, z, 23, 2);
      if (patch(x, z, 90, 5) < 0.36 || d > deep) continue;
      cells[i] = Math.round(3 + 9 * patch(x, z, 9, 1) * Math.min(1, (deep - d + 1.2) / 2));
    }
  }

  /** Tall-grass level 0..15, 0 where nothing grows. */
  grows(x: number, z: number) { const i = this.index(x, z); return i < 0 ? 0 : this.cells[i] & 15; }

  /** Share of the ground hidden by fallen leaves, 0..1, for the lawn's own picture. */
  leavesAt(x: number, z: number) { const i = this.index(x, z); return i < 0 ? 0 : ((this.cells[i] >> 4) / 15) * 0.55; }

  /** For Scatter. The result object is reused by the next call. */
  readonly at = (x: number, z: number): Cell | null => {
    const i = this.index(x, z);
    if (i < 0) return null;
    const v = this.cells[i], g = this.level.ground, o = this.out;
    let wild = v & 15;
    // The grid only says how tall; the drawn edge says where.
    if (wild && !(g.isGreenExact(x - 0.05, z - 0.05) && g.isGreenExact(x + 0.05, z + 0.05))) wild = 0;
    o.y = g.heightAt(x, z);
    o.sx = (g.heightAt(x + 0.5, z) - g.heightAt(x - 0.5, z));
    o.sz = (g.heightAt(x, z + 0.5) - g.heightAt(x, z - 0.5));
    o.grass = wild ? 1 : 0;
    o.verge = wild > 1 ? wild / 15 : 0;
    o.flowers = wild > 2 ? 0.65 * patch(x, z, 14, 7) * Math.min(1, wild / 6) : 0;
    const under = (v >> 4) / 15;
    o.leaves = wild ? 0.02 + under * 0.35 : 0.006 + under * 0.12;
    return o;
  };
}

/** Straight stretches of a building's outer walls, turned so that `out` points away from it. */
export function walls(b: BuildingData): { a: P; b: P; out: P; len: number }[] {
  return b.parts.flatMap((q) => {
    const turn = Math.sign(q.p.reduce((s, a, i) => { const c = q.p[(i + 1) % q.p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0));
    return q.p.map((a, i) => {
      const c = q.p[(i + 1) % q.p.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return { a, b: c, len, out: [(turn * (c[1] - a[1])) / len, (-turn * (c[0] - a[0])) / len] as P };
    });
  });
}

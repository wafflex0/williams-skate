import type { Ground as Cell } from '../art/scatter';
import type { CampusLevel } from '../world/campus';
import { inside } from '../world/buildings';
import { blockCorners } from '../world/details';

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
    this.plant();
    const bare = (x: number, z: number) => { const i = this.index(x, z); if (i >= 0) cells[i] = 0; };
    for (const b of campus.buildings) for (const q of b.parts) fill(q.p, 0.3, bare);
    for (const o of campus.islands) fill(o, 0.2, bare);
    for (const b of campus.blocks ?? []) fill(blockCorners(b), 0.2, bare);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (cells[r * w + c] && level.underSteps(this.x0 + (c + 0.5) * RES, this.z0 + (r + 0.5) * RES)) cells[r * w + c] = 0;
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
    this.bury(level.leafBed);
  }

  /** A bed that is nothing but fallen leaves. */
  private bury(p: P[]) { fill(p, 0, (x, z) => { const i = this.index(x, z); if (i >= 0 && this.cells[i]) this.cells[i] = 0xf1; }); this.buried = p; }
  private buried: P[] = [];

  private index(x: number, z: number) {
    const c = Math.floor((x - this.x0) / RES), r = Math.floor((z - this.z0) / RES);
    return c < 0 || r < 0 || c >= this.w || r >= this.h ? -1 : r * this.w + c;
  }

  /** Long grass and flowers in the planted areas, which are an artistic addition: the real verges are mown. */
  private plant() {
    const level = { verge: (x: number, z: number) => Math.round(5 + 8 * patch(x, z, 9, 1)), foundation: () => 4, bed: () => 4, hedge: () => 2 };
    for (const t of Object.values(this.level.planting?.tiles ?? {})) for (const a of t.areas) fill(a.p, 0, (x, z) => {
      const i = this.index(x, z);
      if (i >= 0 && this.cells[i]) this.cells[i] = level[a.class](x, z);
    });
  }

  /** Tall-grass level 0..15, 0 where nothing grows. */
  grows(x: number, z: number) { const i = this.index(x, z); return i < 0 ? 0 : this.cells[i] & 15; }

  /** Share of the ground hidden by fallen leaves, 0..1, for the lawn's own picture. */
  leavesAt(x: number, z: number) { const i = this.index(x, z); return i < 0 ? 0 : ((this.cells[i] >> 4) / 15) * (this.cells[i] === 0xf1 && inside(this.buried, x, z) ? 0.95 : 0.55); }

  /** For Scatter. The result object is reused by the next call. */
  readonly at = (x: number, z: number): Cell | null => {
    const i = this.index(x, z);
    if (i < 0) return null;
    const v = this.cells[i], g = this.level.ground, o = this.out;
    let wild = v & 15;
    // The grid only says how tall; the drawn edge says where.
    if (wild && !(g.isGreenExact(x - 0.05, z - 0.05) && g.isGreenExact(x + 0.05, z + 0.05))) wild = 0;
    o.y = g.heightAt(x, z);
    // A wall or step beside this point is not a slope
    const sx = g.heightAt(x + 0.5, z) - g.heightAt(x - 0.5, z), sz = g.heightAt(x, z + 0.5) - g.heightAt(x, z - 0.5);
    o.sx = Math.abs(sx) < 1 ? sx : 0;
    o.sz = Math.abs(sz) < 1 ? sz : 0;
    o.grass = wild ? 1 : 0;
    o.verge = wild > 1 ? wild / 15 : 0;
    o.flowers = wild > 2 ? 0.65 * patch(x, z, 14, 7) * Math.min(1, wild / 6) : 0;
    const under = (v >> 4) / 15;
    o.leaves = wild ? 0.02 + under * 0.35 : 0.006 + under * 0.12;
    return o;
  };
}

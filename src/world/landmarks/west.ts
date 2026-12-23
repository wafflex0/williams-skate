import { arched, Elevation, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#9c5445'), CHIMNEY = mat('brickWall', '#8f4a3c'), WHITE = mat('trim', '#efece4'), SLATE = mat('slateRoof', '#666f73'), LEAD = mat('trim', '#8e9699');
const GREEN = mat('trim', '#24594a'), STONE = mat('trim', '#c9c3b6'), DARK = mat('trim', '#25282b'), GOLD = mat('trim', '#c99b3a'), IRON = mat('trim', '#1d1f20');

const W = 0, E = 12.8, N = -24.85, S = 0.15, FOOT = -0.9, EAVE = 12.45;
/** Window sills of the four storeys. */
const ROWS = [1.3, 4.5, 7.35, 10.2];

/** West College, 1790: the first college building, a plain brick block with a small open belfry. */
export const west: Landmark = {
  osmId: '214111042', name: 'West College',
  build(ctx) {
    const k = new Kit(ctx, -161.8, 48.2, 15.1);
    walls(k);
    roof(k);
    belfry(k, 6.45, -12.45);
    entrance(k);
    return k.finish();
  },
};

const twelve: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.1, panes: [3, 4], casing: { mat: WHITE, wide: 0.09 }, sill: WHITE };
function pane(f: Elevation, c: number, row: number) {
  f.sash(c, ROWS[row], 1.0, 1.75, twelve);
  if (row < 3) f.bar(STONE, c - 0.72, c + 0.72, ROWS[row] + 1.84, ROWS[row] + 2.04, 0, 0.03);
}

function walls(k: Kit) {
  const ends = [k.wall([W, S], [E, S]), k.wall([E, N], [W, N])], long = [k.wall([E, S], [E, N]), k.wall([W, N], [W, S])];
  ends.forEach((f, south) => { for (let r = 0; r < 4; r++) for (const s of [2.9, 6.4, 9.9]) if (r || s !== 6.4 || south) pane(f, s, r); });
  // The college map drawing shows four even rows along both sides; the number of bays is a likely one.
  for (const f of long) for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) pane(f, 1.75 + i * ((f.length - 3.5) / 8), r);
  if (!k.far) {
    const f = ends[0], c = 6.4, y = 0.86, hole = quad(c - 0.55, y, c + 0.55, y + 2.35);
    f.holes.push(hole);
    f.band(WHITE, hole, 0, -0.18);
    f.sheet(GREEN, hole, -0.18, []);
    for (const [a, b] of [[0.2, 0.95], [1.1, 2.15]]) for (const s of [-0.25, 0.25]) f.relief(GREEN, quad(c + s - 0.19, y + a, c + s + 0.19, y + b), -0.18, -0.15);
    // White frame: flat pilasters, frieze and a small cornice.
    for (const s of [-1, 1]) f.bar(WHITE, c + s * 0.78 - 0.2, c + s * 0.78 + 0.2, y, y + 2.35, 0, 0.1);
    f.bar(WHITE, c - 0.98, c + 0.98, y + 2.35, y + 2.78, 0, 0.08);
    f.mould(WHITE, c - 1.0, c + 1.0, [[0.08, y + 2.74], [0.2, y + 2.8], [0.26, y + 2.92], [0, y + 3.0]]);
  } else ends[0].sheet(GREEN, quad(5.8, 0.8, 7, 3.2), 0.04, []);
  for (const f of [...ends, ...long]) f.sheet(BRICK, quad(0, FOOT, f.length, EAVE + 0.1));
  const ring: P[] = [[W, S], [E, S], [E, N], [W, N]];
  k.sweep(STONE, ring, true, [[0.05, FOOT], [0.05, 0.55], [0, 0.6]]);
  k.sweep(WHITE, ring, true, [[0, 11.96], [0.05, 11.98], [0.05, 12.15], [0.14, 12.22], [0.5, 12.25], [0.56, 12.38], [0.62, 12.42], [0.62, 12.5], [0.4, 12.52]]);
  k.block(ring, FOOT, EAVE);
}

function roof(k: Kit) {
  const o = 0.62, x0 = W - o, x1 = E + o, z0 = N - o, z1 = S + o, p = 0.59, r = (x1 - x0) / 2, m = (x0 + x1) / 2, y = 12.48, top = y + r * p;
  const a: V = [m, top, z0 + r], b: V = [m, top, z1 - r];
  k.poly(SLATE, [[x0, y, z0], [x0, y, z1], b, a], [-1, 1, 0]);
  k.poly(SLATE, [[x1, y, z0], [x1, y, z1], b, a], [1, 1, 0]);
  k.poly(SLATE, [[x0, y, z1], [x1, y, z1], b], [0, 1, 1]);
  k.poly(SLATE, [[x0, y, z0], [x1, y, z0], a], [0, 1, -1]);
  for (const c of [2.95, 10.05]) for (const z of [-5.95, -18.8]) {
    k.box(CHIMNEY, c - 0.72, c + 0.72, z - 0.5, z + 0.5, 13.5, 17.1, { top: false });
    k.box(CHIMNEY, c - 0.79, c + 0.79, z - 0.57, z + 0.57, 17.1, 17.4, { top: DARK, bottom: true });
  }
}

/** White square belfry with an arch on each side, a swept roof and a slender spire. */
function belfry(k: Kit, a: number, b: number) {
  const q = Math.PI / 4, R = Math.SQRT2, h = 1.12;
  k.lathe(WHITE, a, b, [[1.5 * R, 15.4], [1.5 * R, 17.05], [1.66 * R, 17.15], [1.66 * R, 17.28], [1.3 * R, 17.36], [1.3 * R, 17.6], [h * R, 17.65]], 4, false, q);
  for (let i = 0; i < 4; i++) {
    const f = k.side(a, b, h, h, i), c = h;
    if (k.far) f.sheet(DARK, quad(c - 0.4, 17.9, c + 0.4, 19.9), 0.03, []);
    else {
      const loop = arched(c, 0.95, 17.75, 19.45, 0.47, 'round', 6);
      f.holes.push(loop);
      f.band(WHITE, loop, 0, -0.22);
      f.strip(WHITE, [[c + 0.6, 17.75], [c + 0.6, 19.45], ...Array.from({ length: 9 }, (_, j): P => [c + 0.6 * Math.cos((j * Math.PI) / 8), 19.47 + 0.6 * Math.sin((j * Math.PI) / 8)]), [c - 0.6, 19.43], [c - 0.6, 17.75]], 0.12, 0, 0.05);
      // Corner pilasters.
      for (const s of [0.13, 2 * h - 0.13]) f.bar(WHITE, s - 0.13, s + 0.13, 17.65, 20.35, 0, 0.06);
    }
    f.sheet(WHITE, quad(0, 17.6, 2 * h, 20.4));
  }
  k.lathe(WHITE, a, b, [[(h + 0.02) * R, 20.3], [(h + 0.1) * R, 20.42], [(h + 0.14) * R, 20.6], [(h + 0.4) * R, 20.75], [(h + 0.42) * R, 20.92], [(h + 0.36) * R, 21.0]], 4, false, q);
  k.lathe(LEAD, a, b, k.far ? [[1.5 * R, 20.98], [0.35 * R, 22.0], [0, 26.8]] : [[1.5 * R, 20.98], [1.05 * R, 21.2], [0.66 * R, 21.55], [0.36 * R, 22.05], [0.2 * R, 22.7], [0.11 * R, 23.7]], 4, false, q);
  if (k.far) return;
  // Floor and bell inside the open arches.
  k.box(LEAD, a - h, a + h, b - h, b + h, 17.6, 17.7, { bottom: false });
  k.poly(WHITE, [[a - h, 20.3, b - h], [a + h, 20.3, b - h], [a + h, 20.3, b + h], [a - h, 20.3, b + h]], [0, -1, 0]);
  k.lathe(DARK, a, b, [[0.36, 18.5], [0.3, 18.62], [0.24, 18.95], [0.2, 19.15], [0.08, 19.25], [0.03, 19.3], [0.03, 20.3]], 12);
  k.lathe(IRON, a, b, [[0.1, 23.6], [0.035, 24.4], [0.025, 27.4], [0, 27.5]], 6);
  for (const y of [23.75, 25.2]) k.lathe(GOLD, a, b, [[0, y - 0.13], [0.14, y], [0, y + 0.13]], 8);
  for (const z of [-1, 1]) k.poly(GOLD, [[a - 0.6, 26.05, b], [a + 0.2, 25.98, b], [a + 0.75, 26.0, b], [a + 0.62, 26.35, b], [a + 0.1, 26.2, b], [a - 0.6, 26.15, b]], [0, 0, z]);
}

/** South door steps. The landing height and reach are measured. */
function entrance(k: Kit) {
  const c = 6.4, top = 0.86;
  k.box(STONE, c - 1.35, c + 1.35, S, S + 0.75, FOOT, top, { solid: 'concrete' });
  const run = k.steps(STONE, [c, S + 0.75], [0, 1], 2.7, top, 6, 0.165, 0.33);
  if (k.far) return;
  for (const s of [-1, 1]) {
    k.handrail(IRON, [[c + s * 1.2, top + 0.92, S + 0.1], [c + s * 1.2, top + 0.92, S + 0.75], [c + s * 1.2, 0.85, S + 0.75 + run + 0.2]], (p) => (p[2] < S + 0.8 ? top : -0.1));
    k.ledge('West College step', [c + s * 1.35, top, S + 0.05], [c + s * 1.35, top, S + 0.75]);
  }
}

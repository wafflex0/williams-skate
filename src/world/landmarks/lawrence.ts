import { arched, between, Elevation, GLASS, join, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#855046'), NEW = mat('brickWall', '#a05540'), WHITE = mat('trim', '#eceae4'), STONE = mat('trim', '#cfcac0'), METAL = mat('slateRoof', '#9aa0a2'), SLATE = mat('slateRoof', '#6a5d56');
const LEAD = mat('flatRoof', '#a09e98'), TAN = mat('trim', '#b7935a'), DOOR = mat('trim', '#6d7f92'), DARK = mat('trim', '#262a2d'), GLAZE = mat('trim', '#c9cfd0');

const FOOT = -9.4, BELT = 4.5;

/** Lawrence Hall: the brick octagon of 1846 with its later wings, and the art museum added behind. */
export const lawrence: Landmark = {
  osmId: '214110675', name: 'Lawrence Hall',
  build(ctx) {
    const old = new Kit(ctx, 56.4, 181.6, 15.4), late = new Kit(ctx, 56.4, 181.6, -36.4);
    octagon(old);
    flanks(old);
    rotunda(old);
    addition(late);
    return join(old.finish(), late.finish());
  },
};

const twelve: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.16, panes: [3, 4], casing: { mat: WHITE, wide: 0.08 } };
/** Plain window with a stone block above and a projecting sill, as on the old wings. */
function low(f: Elevation, c: number, y: number, w = 1.05, h = 2.0) {
  f.sash(c, y, w, h, twelve);
  f.bar(STONE, c - w / 2 - 0.28, c + w / 2 + 0.28, y + h + 0.08, y + h + 0.42, 0, 0.04);
  f.bar(STONE, c - w / 2 - 0.28, c + w / 2 + 0.28, y - 0.3, y, 0, 0.09);
}
/** Joints of the lower storey, cut deep into the brick. */
function joints(f: Elevation, y0: number, y1: number, holes: [number, number, number, number][] = []) {
  if (f.kit.far) return;
  f.kit.casts = false;
  for (let y = y0; y < y1; y += 0.42) {
    let s = 0;
    for (const [a, b, lo, hi] of [...holes, [f.length, f.length, -99, 99] as const]) { if (y < lo || y > hi) continue; if (a - s > 0.05) f.sheet(mat('brickWall', '#5b332c'), quad(s, y, a, y + 0.045), 0.012, []); s = b; }
  }
  f.kit.casts = true;
}
const ring8 = (a: number, b: number, apothem: number): P[] => { const r = apothem / Math.cos(Math.PI / 8); return Array.from({ length: 8 }, (_, i): P => { const t = Math.PI / 8 + Math.PI / 2 - (i * Math.PI) / 4; return [a + Math.cos(t) * r, b + Math.sin(t) * r]; }); };
const entablature = (y: number): P[] => [[0, y - 1.5], [0.1, y - 1.48], [0.1, y - 1.02], [0.17, y - 0.98], [0.17, y - 0.42], [0.3, y - 0.36], [0.36, y - 0.2], [0.62, y - 0.17], [0.68, y - 0.02], [0.5, y + 0.02]];

function octagon(k: Kit) {
  const a = 1.5, b = -22.5, ap = 7.42, eave = 11.75, ring = ring8(a, b, ap);
  // Faces 3, 4 and 5 look north; 4 holds the door. The others stand inside the building.
  for (let i = 2; i < 7; i++) {
    const f = k.wall(ring[i], ring[(i + 1) % 8]), c = f.length / 2, front = i === 4, seen = i > 2 && i < 6;
    if (seen) {
      f.sash(c, 5.45, 1.35, 2.95, { ...twelve, panes: [3, 6], head: 'round', rise: 0.67, meet: false });
      f.bar(STONE, c - 1.0, c + 1.0, 5.15, 5.45, 0, 0.1);
      if (!k.far) f.relief(BRICK, between(arched(c, 1.95, 8.3, 8.4, 0.97, 'round', 7), arched(c, 1.51, 8.3, 8.4, 0.75, 'round', 7)), 0, 0.035);
      if (!front) low(f, c, 1.55);
      else if (k.far) f.sheet(DOOR, quad(c - 0.8, 0.7, c + 0.8, 3.3), 0.03, []);
      else {
        const hole = quad(c - 0.85, 0.72, c + 0.85, 3.35);
        f.holes.push(hole);
        f.band(WHITE, hole, 0, -0.3);
        f.sheet(DOOR, hole, -0.3, []);
        for (const s of [-0.42, 0.42]) for (const [y0, y1] of [[0.95, 1.7], [1.85, 3.1]]) f.relief(DOOR, quad(c + s - 0.3, y0, c + s + 0.3, y1), -0.3, -0.26);
        for (const s of [-1, 1]) f.bar(WHITE, c + s * 1.1 - 0.22, c + s * 1.1 + 0.22, 0.5, 3.45, 0, 0.14);
        f.bar(WHITE, c - 1.4, c + 1.4, 3.45, 3.95, 0, 0.12);
        f.mould(WHITE, c - 1.4, c + 1.4, [[0.12, 3.9], [0.28, 3.98], [0.32, 4.12], [0, 4.2]]);
      }
      joints(f, 1.0, BELT - 0.4, front ? [[c - 1.4, c + 1.4, 0, 4.2]] : [[c - 0.85, c + 0.85, 1.2, 4.1]]);
      // Flat brick piers folded round the corners of the upper storey.
      for (const s of [0.36, f.length - 0.36]) f.bar(BRICK, s - 0.36, s + 0.36, BELT + 0.2, 10.3, 0, 0.12);
    }
    f.sheet(BRICK, quad(0, FOOT, f.length, eave - 0.05));
  }
  const path = ring.slice(2).concat(ring.slice(0, 1));
  k.sweep(STONE, path, false, [[0, BELT - 0.22], [0.12, BELT - 0.18], [0.14, BELT + 0.1], [0, BELT + 0.2]]);
  k.sweep(STONE, path, false, [[0.1, FOOT], [0.1, 0.85], [0, 0.95]]);
  k.sweep(WHITE, ring, true, entablature(eave));
  dentils(k, ring, eave);
  // Shallow metal roof with standing seams, and the drum with its white balustrade.
  const o = Math.PI / 8, R = 8.12 / Math.cos(o), r = 2.35 / Math.cos(o);
  k.lathe(METAL, a, b, [[R, eave + 0.02], [r, 14.05]], 8, false, o);
  if (!k.far) { k.casts = false; for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) { const t0 = o + (i * Math.PI) / 4, u = (j + 0.5) / 7, at = (q: number, e: number): V => { const A = [Math.cos(t0) * q, Math.sin(t0) * q], B = [Math.cos(t0 + Math.PI / 4) * q, Math.sin(t0 + Math.PI / 4) * q], w = u + e / q; return [a + A[0] + (B[0] - A[0]) * w, eave + 0.05 + ((R - q) / (R - r)) * 2.3, b + A[1] + (B[1] - A[1]) * w]; }; k.poly(GLAZE, [at(R, -0.05), at(R, 0.05), at(r, 0.05), at(r, -0.05)], [0, 1, 0]); } k.casts = true; }
  k.lathe(METAL, a, b, [[2.3, 13.9], [2.3, 14.75], [2.55, 14.85], [2.55, 15.0], [0, 15.05]], 16);
  if (k.far) k.lathe(WHITE, a, b, [[2.35, 15], [2.35, 15.9]], 8);
  else {
    k.lathe(WHITE, a, b, [[2.3, 15.02], [2.42, 15.02], [2.42, 15.14], [2.3, 15.14]], 24);
    k.lathe(WHITE, a, b, [[2.24, 15.78], [2.46, 15.78], [2.48, 15.9], [2.22, 15.92], [2.24, 15.78]], 24);
    for (let i = 0; i < 36; i++) { const t = (i * Math.PI) / 18; k.lathe(WHITE, a + Math.cos(t) * 2.35, b + Math.sin(t) * 2.35, [[0.05, 15.14], [0.085, 15.3], [0.04, 15.52], [0.06, 15.78]], 5); }
  }
  k.block(ring, FOOT, eave);
  // Doorstep.
  const f = k.wall(ring[4], ring[5]), p = f.plan(f.length / 2, 0);
  k.box(STONE, p[0] - 1.5, p[0] + 1.5, p[1] - 0.9, p[1], -0.2, 0.72, { solid: 'concrete' });
  k.ledge('Lawrence step', [p[0] - 1.5, 0.72, p[1] - 0.9], [p[0] + 1.5, 0.72, p[1] - 0.9]);
}
function dentils(k: Kit, ring: P[], y: number) {
  if (k.far) return;
  k.casts = false;
  ring.forEach((p, i) => { const f = k.wall(p, ring[(i + 1) % ring.length]); for (let s = 0.1; s < f.length; s += 0.3) f.sheet(WHITE, quad(s, y - 0.36, s + 0.16, y - 0.2), 0.42, []); });
  k.casts = true;
}

/** Wings either side of the octagon and the flat-roofed middle behind it. */
function flanks(k: Kit) {
  const n = -25.85, w = -13.85, e = 16.7, top = 10.0;
  const front: [Elevation, number[]][] = [[k.wall([-4.6, n], [w, n]), [3.0, 6.8]], [k.wall([e, n], [7.6, n]), [2.6, 6.4]]];
  for (const [f, at] of front) {
    for (const c of at) { low(f, c, 1.55); low(f, c, 5.45, 1.15, 2.5); }
    joints(f, 1.0, BELT - 0.4, at.map((c) => [c - 0.85, c + 0.85, 1.2, 4.1]));
  }
  // The long west side and the east side are not in any photograph; the windows continue the front's rhythm.
  const west = k.wall([w, n], [w, -8.6]), west2 = k.wall([-12.9, -8.6], [-12.9, 6.5]), east = k.wall([e, -19.6], [e, n]), east2 = k.wall([15.9, 2.6], [15.9, -8.6]);
  for (const c of [2.4, 6.4, 10.4, 14.4]) { low(west, c, 1.55); low(west, c, 5.45, 1.15, 2.5); }
  for (const c of [2.6, 6.3, 10]) { low(west2, c, 5.45, 1.15, 2.5); if (c < 10) low(east2, c, 5.45, 1.15, 2.5); }
  low(east, 3.6, 1.55); low(east, 3.6, 5.45, 1.15, 2.5);
  const all = [...front.map((q) => q[0]), west, west2, east, east2, k.wall([w, -8.6], [-12.9, -8.6])];
  for (const f of all) {
    f.sheet(BRICK, quad(0, FOOT, f.length, top));
    f.mould(STONE, 0, f.length, [[0, BELT - 0.22], [0.12, BELT - 0.18], [0.14, BELT + 0.1], [0, BELT + 0.2]]);
  }
  const cap: P[] = [[0, top - 1.1], [0.08, top - 1.08], [0.08, top - 0.45], [0.2, top - 0.38], [0.5, top - 0.3], [0.56, top - 0.08], [0.3, top], [-0.3, top]];
  k.sweep(WHITE, [[-4.6, n], [w, n], [w, -8.6], [-12.9, -8.6], [-12.9, 6]], false, cap);
  k.sweep(WHITE, [[15.9, 2.6], [15.9, -8.6]], false, cap);
  k.sweep(WHITE, [[e, -19.6], [e, n], [7.6, n]], false, cap);
  k.poly(LEAD, [[w, 9.95, n], [w, 9.8, -8.6], [-12.9, 9.75, -8.6], [-12.9, 9.7, 6], [0, 9.65, 13], [9, 9.7, 8], [15.9, 9.75, 2.6], [15.9, 9.85, -8.6], [e, 10.05, -14], [e, 10.05, n]], [0, 1, 0]);
  for (const [a0, a1, b0, b1, y] of [[1, 2.9, -5.2, -1.4, 11.65], [4.9, 6.7, -6.6, -1.2, 11.5], [9.4, 12.4, -5.2, -1.4, 11.7], [10.4, 12.4, -3.6, -1.6, 12.4], [-5.9, -3.2, -14, -11.4, 11.65], [-9.4, -6, 3, 5.2, 11.1], [-13.5, -12.6, -22.6, -21.6, 12], [15.8, 16.6, -22.7, -21.8, 12]]) k.box(y === 12 ? BRICK : LEAD, a0, a1, b0, b1, 9.5, y);
  k.block([[w, n], [w, -8.6], [e, -8.6], [e, n]], FOOT, top);
  k.block([[-12.9, -8.6], [-12.9, 6], [0, 13], [9, 8], [15.9, 2.6], [15.9, -8.6]], FOOT, 9.8);
}

/** Second, later octagon on the east side, lit by a glazed roof. */
function rotunda(k: Kit) {
  const a = 13.3, b = -14.3, ap = 7.35, eave = 10.8, ring = ring8(a, b, ap), o = Math.PI / 8;
  for (const i of [0, 1, 2, 3]) {
    const f = k.wall(ring[i], ring[(i + 1) % 8]), c = f.length / 2;
    if (i === 1 || i === 2) low(f, c, 1.55);
    f.sheet(BRICK, quad(0, FOOT, f.length, eave - 0.05));
    joints(f, 1.0, BELT - 0.4, i === 1 || i === 2 ? [[c - 0.85, c + 0.85, 1.2, 4.1]] : []);
    for (const s of [0.36, f.length - 0.36]) f.bar(BRICK, s - 0.36, s + 0.36, BELT + 0.2, 9.4, 0, 0.12);
  }
  k.sweep(STONE, ring.slice(0, 5), false, [[0, BELT - 0.22], [0.12, BELT - 0.18], [0.14, BELT + 0.1], [0, BELT + 0.2]]);
  k.sweep(WHITE, ring, true, entablature(eave));
  dentils(k, ring, eave);
  const c = Math.cos(o), R = 8.0 / c, r = 5 / c;
  k.lathe(METAL, a, b, [[R, eave + 0.02], [r, 12.4]], 8, false, o);
  k.lathe(k.far ? DARK : GLASS, a, b, [[r, 12.42], [2.2 / c, 13.6], [0, 14.1]], 8, false, o);
  if (!k.far) for (let i = 0; i < 24; i++) { const t = o + (i * Math.PI) / 12, d: P = [Math.cos(t), Math.sin(t)], q = i % 3 ? 5.05 : r, s: P = [-d[1] * 0.04, d[0] * 0.04], at = (m: number, y: number, e: number): V => [a + d[0] * m + s[0] * e, y, b + d[1] * m + s[1] * e]; k.poly(GLAZE, [at(q, 12.48, -1), at(q, 12.48, 1), at(0.15, 14.16, 1), at(0.15, 14.16, -1)], [0, 1, 0]); }
  k.block(ring, FOOT, eave);
}

/** Museum wing of the 1980s, turned to follow the slope: tall brick over a tan storey that overhangs on columns. */
function addition(k: Kit) {
  const out: P[] = [[-22.2, -6.1], [-22.2, 18.8], [-20.2, 21.2], [-10, 21.2], [-10, 23.45], [2.25, 23.45], [2.25, 9.6], [-11, 9.6], [-11, -6.1]], top = 13.05;
  const walls = out.map((p, i) => k.wall(p, out[(i + 1) % out.length]));
  const tall = (f: Elevation, c: number, y: number, w: number, h: number, blind = false) => {
    if (blind) { if (!k.far) { f.relief(TAN, quad(c - w / 2, y, c + w / 2, y + h), 0, 0.03); } } else f.sash(c, y, w, h, { frame: WHITE, reveal: NEW, deep: 0.2, panes: [2, 4] });
    f.bar(WHITE, c - w / 2 - 0.35, c + w / 2 + 0.35, y + h, y + h + 0.45, 0, 0.1);
    f.bar(WHITE, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.18, y, 0, 0.08);
  };
  // South-west front: one real window and a row of blind panels above the tan storey.
  tall(walls[0], 22.4, 6.6, 1.5, 3.7);
  for (const c of [18.2, 14, 9.8, 5.6, 1.9]) tall(walls[0], c, 6.6, 1.1, 3.6, true);
  if (!k.far) { walls[2].sheet(DARK, quad(5.6, 9.2, 8, 10.9), 0.02, []); walls[2].sheet(DARK, quad(6.6, 5.2, 7.3, 5.9), 0.02, []); }
  tall(walls[4], 4.6, 2.2, 1.4, 2.7);
  walls.forEach((f) => f.sheet(NEW, quad(0, FOOT, f.length, top)));
  k.sweep(WHITE, out, true, [[0, top - 1.15], [0.1, top - 1.12], [0.1, top - 0.62], [0.3, top - 0.5], [0.36, top - 0.2], [0.75, top - 0.12], [0.8, top + 0.05], [0, top + 0.08]]);
  k.poly(LEAD, out.map((p): V => [p[0], top + 0.05, p[1]]), [0, 1, 0]);
  // Long roof light and plant.
  k.poly(k.far ? DARK : GLASS, [[-18.4, 13.2, -2.6], [-18.4, 13.2, 16.6], [-17, 14.7, 16.6], [-17, 14.7, -2.6]], [-1, 1, 0]);
  k.poly(k.far ? DARK : GLASS, [[-15.6, 13.2, -2.6], [-15.6, 13.2, 16.6], [-17, 14.7, 16.6], [-17, 14.7, -2.6]], [1, 1, 0]);
  for (const [b, d] of [[-2.6, -1], [16.6, 1]]) k.poly(LEAD, [[-18.4, 13, b], [-15.6, 13, b], [-17, 14.7, b]], [0, 0, d]);
  k.box(LEAD, -10.1, -8.2, 14.6, 17.8, 13, 15);

  // Tan storey wrapped round two sides, with its sloping roof.
  const a0 = -25.45, bottom = -4.6, lip = 1.75, wrap: P[] = [[a0, -2.1], [a0, 19.6], [-22.2, 23.2], [-10, 23.2]], floor = -8.9;
  const tan = [k.wall(wrap[0], wrap[1]), k.wall(wrap[1], wrap[2]), k.wall(wrap[2], wrap[3])], side = k.wall([-22.2, -2.1], [a0, -2.1]);
  const pane = (f: Elevation, c: number, y: number, w: number, h: number, n = 1) => f.sash(c, y, w * n, h, { frame: WHITE, reveal: TAN, deep: 0.14, panes: [n, 2] });
  for (const c of [2, 5, 8.2, 11.4, 14.6, 17]) pane(tan[0], c, -2.4, 0.95, 1.9, c === 8.2 ? 2 : 1);
  pane(tan[0], 20, -2.4, 0.95, 1.9);
  pane(tan[1], 1.5, -2.4, 1.0, 1.9, 2); pane(tan[1], 3.9, -2.4, 0.95, 1.9);
  for (const [c, n] of [[2.4, 1], [5.4, 2], [8.6, 1], [10.4, 1]]) pane(tan[2], c, -2.4, 0.95, 1.9, n);
  for (const c of [3.2, 6.4, 9.6]) pane(tan[2], c, 0.75, 0.9, 0.9);
  tan[0].sheet(TAN, quad(0, bottom, tan[0].length, lip));
  tan[1].sheet(TAN, [[0, bottom], [tan[1].length, bottom], [tan[1].length, 3.7], [0, lip]]);
  tan[2].sheet(TAN, quad(0, bottom, tan[2].length, 3.75));
  side.sheet(TAN, [[0, bottom], [3.25, bottom], [3.25, lip], [0, 4.75]]);
  const roof: V[][] = [[[a0 - 0.25, lip - 0.05, -2.3], [a0 - 0.25, lip - 0.05, 19.6], [-22.2, 4.8, 18.8], [-22.2, 4.8, -2.3]], [[a0 - 0.25, lip - 0.05, 19.6], [-22.3, 3.75, 23.4], [-20.2, 5.3, 21.2], [-22.2, 4.8, 18.8]], [[-22.3, 3.75, 23.4], [-10, 3.75, 23.4], [-10, 5.3, 21.2], [-20.2, 5.3, 21.2]]];
  for (const r of roof) k.poly(SLATE, r, [0, 1, 0]);
  if (!k.far) { tan[0].bar(WHITE, 0, tan[0].length, lip - 0.15, lip, 0, 0.12); tan[2].bar(WHITE, 0, tan[2].length, 3.65, 3.8, 0, 0.12); }
  k.poly(TAN, [[a0, bottom, -2.1], [a0, bottom, 19.6], [-22.2, bottom, 23.2], [-10, bottom, 23.2], [-10, bottom, 21], [-22, bottom, 21], [-22, bottom, -2.1]], [0, -1, 0]);
  // Brick storey below, set back, with tall windows.
  const under = k.wall([-23, -6.1], [-23, 20.2]), end = k.wall([-23, 20.2], [-10, 21.6]);
  for (const c of [8, 11.4, 14.8, 18.2, 21.6]) under.sash(c, floor + 1.1, 1.3, 2.9, { frame: WHITE, reveal: NEW, deep: 0.2, panes: [2, 4], sill: WHITE });
  end.sash(3, floor + 1.1, 1.5, 2.9, { frame: WHITE, reveal: NEW, deep: 0.2, panes: [2, 4], sill: WHITE });
  for (const f of [under, end]) f.sheet(NEW, quad(0, FOOT, f.length, bottom));
  for (const b of [-1.2, 1.9, 5.0]) column(k, a0 + 0.55, b, floor, bottom);
  k.block([[-23, -6.1], [-23, 20.2], [-10, 21.6], [2.25, 23.45], [2.25, 9.6], [-11, 9.6], [-11, -6.1]], FOOT, 13);
  k.block(out.slice(4, 8), FOOT, 13);
}

/** Playful column: a pair of tapering square shafts under a capital made of plain blocks and three drums. */
function column(k: Kit, a: number, b: number, y0: number, y1: number) {
  const q = Math.PI / 4, neck = y1 - 1.35;
  for (const s of [-0.42, 0.42]) {
    k.lathe(WHITE, a, b + s, [[0.5, y0 - 0.4], [0.36, neck - 0.12]], 4, false, q);
    k.box(WHITE, a - 0.32, a + 0.32, b + s - 0.32, b + s + 0.32, neck - 0.12, neck + 0.05, { bottom: true });
  }
  k.block([[a - 0.36, b - 0.8], [a - 0.36, b + 0.8], [a + 0.36, b + 0.8], [a + 0.36, b - 0.8]], y0, y1);
  if (k.far) return;
  k.box(WHITE, a - 0.34, a + 0.34, b - 0.62, b + 0.62, neck + 0.05, y1 - 0.25, { bottom: true });
  k.box(WHITE, a - 0.3, a + 0.3, b - 0.9, b + 0.9, y1 - 0.4, y1);
  const n = 12, r = 0.27, y = y1 - 0.62;
  for (const s of [-0.78, 0, 0.78]) {
    const at = (x: number, i: number): V => [a + x, y + r * Math.sin((i * 2 * Math.PI) / n), b + s + r * Math.cos((i * 2 * Math.PI) / n)];
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) * 2 * Math.PI) / n; k.poly(WHITE, [at(-0.55, i), at(0.55, i), at(0.55, i + 1), at(-0.55, i + 1)], [0, Math.sin(t), Math.cos(t)]); }
    for (const x of [-0.55, 0.55]) k.poly(WHITE, Array.from({ length: n }, (_, i) => at(x, i)), [x, 0, 0]);
  }
}

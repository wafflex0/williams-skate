import { GLASS, Kit, mat, quad, type Elevation, type P } from './masonry';
import { awning, board, BRONZE, brackets, chimney, corners, cornice, DARK, downpipe, face, flat, gable, glazed, ground, group, lamp, leaf, MEMBRANE, plate, shopfront, slab, small, SOFFIT, solar, solid, spread, STEEL, STONE, TAR, teeth, unit, vent, WHITE, win, type WindowLook } from './shops';
import type { Landmark } from './types';

const CLAP = mat('clapboard', '#efeee9'), GREYCLAP = mat('clapboard', '#d9dcd9'), SHINGLE = mat('slateRoof', '#69726f'), PALE = mat('slateRoof', '#b9b7b2'), OLD = mat('slateRoof', '#7d827e');
const wood: WindowLook = { frame: WHITE, casing: WHITE, panes: 1 };

/** 15 to 19: two storeys of dark brick, violet awnings, a taller part at the back. */
export const spring15: Landmark = {
  osmId: '214110912', name: '15 to 19 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -45.16, 130.64, 15.1), BRICK = mat('brickWall', '#84402f'), VIOLET = mat('trim', '#5a3a92'), N = -0.6, S = 14.75, M = -16.4, W = -25.6, FOOT = -3, TOP = 7.8, FLOOR = -0.82;
    const look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 };
    const f = face(k, 'east', 0, N, S), at = (b: number) => S - b;
    for (const [b, n] of [[3.2, 3], [7.4, 2], [11.5, 3]]) group(f, at(b), 3.55, n === 3 ? 2.75 : 1.8, 2, n, { ...look, post: 0.2 });
    const bays = [...shopfront(f, 0.6, 6.4, FLOOR, 2.35, { frame: DARK, base: DARK, reveal: BRICK, shop: 1, doors: [[4.9, 1.7]], transom: 2.3 }), ...shopfront(f, 8.6, 14.7, FLOOR, 2.35, { frame: DARK, base: DARK, reveal: BRICK, shop: 2, doors: [[10.2, 1.7]], transom: 2.3 })];
    solid(f, 7.5, 1.05, FLOOR, 2.2, { paint: DARK, casing: WHITE, light: true });
    f.sheet(BRICK, quad(0, FOOT, f.length, TOP));
    for (const [a, b] of [[0.9, 3.5], [3.5, 6.1], [8.7, 11.7], [11.7, 14.7]]) awning(f, a + 0.04, b - 0.04, 2.6, 1.0, 1.25, VIOLET, { round: true, valance: 0.2 });
    if (!k.far) f.bar(STONE, 6.6, 8.4, 6.42, 6.85, 0, 0.04);
    // The shop turns the corner; its window and awning look up the hill.
    const n = face(k, 'north', N, W, 0), side = (a: number) => -a;
    shopfront(n, side(-1.0), side(-7.6), FLOOR + 0.15, 2.35, { frame: DARK, base: DARK, reveal: BRICK, shop: 2 });
    group(n, side(-3.0), 3.55, 2.75, 2, 3, { ...look, post: 0.2 });
    for (const a of [-8.6, -13.2]) win(n, side(a), 3.75, 1.0, 1.75, look);
    for (const a of [-19, -22.6]) win(n, side(a), 7.0, 1.0, 1.6, look);
    n.sheet(BRICK, [[0, FOOT], [n.length, FOOT], [n.length, 10.35], [side(M), 10.35], [side(M), TOP], [0, TOP]]);
    awning(n, side(-0.8), side(-7.8), 2.62, 0.75, 0.75, VIOLET, { valance: 0.35 });
    const s = face(k, 'south', S, W, 0);
    for (const a of [-4.5, -9, -13]) win(s, a - W, 3.75, 1.0, 1.75, look);
    s.sheet(BRICK, [[0, FOOT], [s.length, FOOT], [s.length, TOP], [M - W, TOP], [M - W, 10.35], [0, 10.35]]);
    const w = face(k, 'west', W, N, S);
    for (const b of spread(0.6, 14.5, 4)) { win(w, b - N, 3.9, 1.0, 1.5, look); win(w, b - N, 7.2, 1.0, 1.5, look); }
    solid(w, 9.5, 1, 2.45, 2.1, { paint: mat('trim', '#5b6266'), casing: DARK });
    w.sheet(BRICK, quad(0, FOOT, w.length, 10.35));
    const e = face(k, 'east', M, N, S);
    for (const b of spread(0.8, 14.2, 3)) group(e, S - b, 8.25, 1.7, 1.15, 2, { frame: WHITE, panes: 0 });
    e.sheet(mat('metalPanel', '#cfcfca'), quad(0, 7.3, e.length, 10.35));
    for (const [g, y] of [[f, TOP], [n, TOP], [s, TOP]] as [Elevation, number][]) {
      const [p, q] = g === f ? [0, g.length] : g === n ? [0, side(M)] : [M - W, g.length];
      if (k.far) continue;
      for (const [v, d, h] of [[y - 1.35, 0.06, 0.12], [y - 0.75, 0.05, 0.1], [y - 0.3, 0.12, 0.18]]) g.bar(BRICK, p, q, v, v + h, 0, d);
      teeth(g, p, q, y - 0.46, BRICK);
    }
    flat(k, TAR, BRICK, STONE, [[M, N], [M, S], [0, S], [0, N]], 7.45, 0.36, [0]);
    flat(k, mat('flatRoof', '#404b4d'), BRICK, MEMBRANE, [[W, N], [W, S], [M, S], [M, N]], (p) => 9.88 - (p[0] - M) * 0.02, 0.4);
    chimney(k, BRICK, STONE, -9.6, 14.2, 1.3, 0.9, 7.3, 9.0);
    vent(k, -7.6, 7.2, 7.45); vent(k, -4.4, 4.2, 7.45, 0.4);
    ground(k, f, bays, [[0, N], [W, N], [W, S]], FOOT, 3);
    k.block([[M, N], [M, S], [0, S], [0, N]], 2.35, TOP); k.block([[W, N], [W, S], [M, S], [M, N]], FOOT, 10.3);
    return k.finish();
  },
};

/** 25 to 37: a brick block with a white top storey, then two white clapboard fronts with gables behind. */
export const spring25: Landmark = {
  osmId: '214110844', name: '25 to 37 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -49.88, 146.52, 15.4);
    brickBlock(k); whiteFront(k); gableHouse(k);
    return k.finish();
  },
};
function brickBlock(k: Kit) {
  const BRICK = mat('brickWall', '#8b4a36'), RED = mat('trim', '#b8322a'), BLUE = mat('trim', '#7f9cbd'), ROOF = mat('flatRoof', '#3d474a'), N = -1.05, S = 23.4, W = -24, A = -2.15, FOOT = -3.5, LOW = 6.65, TOP = 9.65, FLOOR = -0.88;
  const look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 };
  const f = face(k, 'east', 0, N, S), at = (b: number) => S - b;
  for (const b of spread(N + 0.5, S - 0.4, 6)) group(f, at(b), 3.2, 2.55, 1.85, 3, { ...look, post: 0.18 });
  const front = { frame: WHITE, base: BRICK, reveal: STONE, transom: 2.25 };
  const bays = [
    ...shopfront(f, at(9.0), at(-0.6), FLOOR, 2.25, { ...front, shop: 3, doors: [[at(4.3), 1.9]] }),
    ...shopfront(f, at(15.6), at(9.6), FLOOR - 0.05, 2.25, { ...front, frame: DARK, base: DARK, shop: 4, doors: [[at(10.9), 1.7]] }),
    ...shopfront(f, at(23.0), at(17.4), FLOOR - 0.1, 2.25, { ...front, frame: BRONZE, base: BRONZE, shop: 5, doors: [[at(18.8), 1.7]] }),
  ];
  solid(f, at(16.5), 1.0, FLOOR - 0.1, 2.15, { paint: WHITE, casing: WHITE, light: true });
  f.sheet(BRICK, quad(0, FOOT, f.length, LOW));
  if (!k.far) f.bar(WHITE, 0, f.length, 2.3, 2.72, 0, 0.12);
  cornice(k, WHITE, [f.plan(0, 0), f.plan(f.length, 0)], false, 5.72, 1.2, 0.55);
  brackets(f, 0.1, f.length - 0.1, 5.75, 0.42, 0.34, 0.9, WHITE);
  awning(f, at(9.1), at(0.1), 2.35, 1.15, 1.05, RED);
  awning(f, at(15.7), at(9.5), 2.35, 1.15, 1.05, BLUE); awning(f, at(23.1), at(17.3), 2.35, 1.15, 1.05, BLUE);
  // White storey above, set back behind the cornice.
  const up = face(k, 'east', A, -0.35, 22.95);
  for (const [b, w, n] of [[3.4, 3.9, 4], [11.2, 3.9, 4], [19, 3.0, 3]]) group(up, 22.95 - b, 7.45, w, 1.3, n, { frame: WHITE, casing: WHITE, panes: 0 });
  up.sheet(CLAP, quad(0, LOW, up.length, TOP)); corners(up, LOW, TOP - 0.3, WHITE);
  if (!k.far) up.bar(WHITE, 0, up.length, TOP - 0.34, TOP + 0.02, 0, 0.16);
  const attic: P[] = [[W, -0.35], [W, 22.95], [-16, 22.95], [-16, 21], [-9.6, 21], [-9.6, 22.95], [A, 22.95], [A, -0.35], [-6, -0.35], [-6, 1.15], [-13, 1.15], [-13, -0.35]];
  attic.forEach((p, i) => { const q = attic[(i + 1) % attic.length]; if (i !== 6) k.wall(p, q).sheet(Math.abs(p[0] - W) + Math.abs(q[0] - W) < 0.1 ? BRICK : CLAP, quad(0, i ? LOW - 0.4 : FOOT, Math.hypot(q[0] - p[0], q[1] - p[1]), TOP)); });
  flat(k, ROOF, ROOF, STEEL, attic, 9.32, 0.33);
  // Lower roofs round it.
  k.poly(ROOF, [[W, LOW, N], [0, LOW, N], [0, LOW, S], [W, LOW, S]], [0, 1, 0]);
  const n = face(k, 'north', N, W, 0);
  for (const a of [-5, -11, -17]) win(n, -a, 3.6, 0.95, 1.6, look);
  n.sheet(BRICK, quad(0, FOOT, n.length, LOW));
  const w = face(k, 'west', W, -0.35, 22.95);
  for (const b of spread(1, 22, 6)) { win(w, b, 4.1, 1, 1.5, { ...look, frame: WHITE }); win(w, b, 7.2, 1, 1.4, look); }
  if (!k.far) small(k, () => w.holes.splice(0).forEach((h) => { const [p, , q] = h; w.sheet(GLASS, quad(p[0], p[1], q[0], q[1]), 0.02, []); }));
  for (const [a, b, y] of [[-20.5, 4.2, 1.2], [-15.6, 4.5, 1.4], [-19, 10.8, 1.3], [-15.8, 10.3, 1.5], [-17.6, 16.9, 0.9], [-21.6, 20.4, 1.3], [-17.8, 20.4, 1.4]]) unit(k, a, b, 1.9, 1.1, 9.32, y);
  for (const [a, b] of [[-9, 6.2], [-9.4, 4], [-14, 12], [-6, 14.6], [-12.6, 18.6]]) vent(k, a, b, 9.32);
  ground(k, f, bays, [[0, N], [W, N], [W, S]], FOOT, 3);
  k.block([[W, N], [W, S], [0, S], [0, N]], 2.25, LOW); k.block([[W, -0.35], [W, 22.95], [A, 22.95], [A, -0.35]], FOOT, TOP);
}
function whiteFront(k: Kit) {
  const N = 23.4, S = 36.65, W = -16.9, FOOT = -3, TOP = 8.05, FLOOR = -1.12, NAVY = mat('trim', '#31404c');
  const f = face(k, 'east', 0, N, S), at = (b: number) => S - b;
  for (const b of spread(N + 0.6, S - 0.6, 7)) win(f, at(b), 3.5, 0.95, 1.75, { ...wood, panes: 0 });
  const front = { frame: WHITE, base: WHITE, reveal: WHITE, transom: 2.35 };
  const bays = [...shopfront(f, at(29.3), at(23.9), FLOOR, 2.1, { ...front, shop: 6, doors: [[at(26.6), 1.9]] }), ...shopfront(f, at(36.2), at(30.7), FLOOR - 0.03, 2.1, { ...front, frame: NAVY, base: NAVY, shop: 7, doors: [[at(33.4), 1.9]] })];
  solid(f, at(30), 0.95, FLOOR, 2.1, { paint: NAVY, casing: WHITE, light: true });
  f.sheet(CLAP, quad(0, FOOT, f.length, TOP)); corners(f, 2.6, 7.2, WHITE, 0.2);
  board(f, at(29.3), at(23.9), 2.2, 2.65, NAVY, WHITE); board(f, at(36.2), at(30.7), 2.2, 2.65, NAVY, WHITE);
  if (!k.far) f.mould(WHITE, 0, f.length, [[0, 2.7], [0.2, 2.78], [0.22, 2.92], [0, 2.98]]);
  cornice(k, WHITE, [f.plan(0, 0), f.plan(f.length, 0)], false, 7.05, 1.0, 0.5);
  brackets(f, 0.15, f.length - 0.15, 7.05, 0.38, 0.3, 1.1, WHITE);
  for (const s of [3.2, 10]) lamp(f, s, 3.1);
  k.poly(WHITE, [[0, TOP, N], [0, TOP, S], [-0.35, TOP, S], [-0.35, TOP, N]], [0, 1, 0]);
  k.poly(WHITE, [[-0.35, TOP, N], [-0.35, TOP, S], [-0.35, 6.5, S], [-0.35, 6.5, N]], [-1, 0, 0]);
  gable(k, PALE, WHITE, 'a', W - 0.2, -0.3, 27.35, 8.6, [3.35, 6.85], [3.4, 6.95]);
  const lean = (a: number) => 7.72 + a * 0.087;
  slab(k, MEMBRANE, WHITE, [[W - 0.2, lean(W - 0.2), 30.2], [-0.3, lean(-0.3), 30.2], [-0.3, lean(-0.3), S], [W - 0.2, lean(W - 0.2), S]]);
  const w = face(k, 'west', W, N, S);
  for (const b of [3, 8.5, 11.5]) win(w, b, 3.7, 0.95, 1.6, wood);
  w.sheet(CLAP, [[0, FOOT], [w.length, FOOT], [w.length, 6.2], [7, 6.2], [3.95, 8.45], [0.6, 6.7], [0, 6.7]]);
  k.wall([W, S], [0, S]).sheet(CLAP, [[0, 2.5], [-W, 2.5], [-W, 7.6], [0, 6.2]]);
  k.poly(CLAP, [[W, lean(W), 30.2], [0, 7.7, 30.2], [0, 6.9, 30.2], [W, 6.2, 30.2]], [0, 0, -1]);
  vent(k, -15.7, 34.4, 6.3); vent(k, -2.4, 34.4, 7.5); vent(k, -13.2, 24.9, 7.3, 1.1, 0.14);
  ground(k, f, bays, [[0, N], [W, N], [W, S]], FOOT, 3);
  k.block([[W, N], [W, S], [0, S], [0, N]], 2.1, 7.4);
}
function gableHouse(k: Kit) {
  const N = 36.65, S = 46.65, FOOT = -3.5, FLOOR = -1.18, FRONT = -1.9, M = -13.3, L = -17, R = -25.6, TRIM = WHITE;
  // Closed porch over an open one, with posts along the pavement.
  const f = face(k, 'east', 0, N, S);
  for (const s of spread(0.35, f.length - 0.35, 8)) win(f, s, 3.0, 0.82, 1.65, { ...wood, panes: 0 });
  f.sheet(CLAP, quad(0, 1.95, f.length, 5.4)); corners(f, 1.95, 5.2, TRIM);
  if (!k.far) { f.bar(TRIM, 0, f.length, 1.75, 2.2, 0, 0.08); f.bar(TRIM, 0, f.length, 5.0, 5.3, 0, 0.12); }
  slab(k, SHINGLE, TRIM, [[0.35, 5.35, N - 0.05], [0.35, 5.35, S + 0.2], [FRONT, 6.15, S + 0.2], [FRONT, 6.15, N - 0.05]]);
  k.poly(SOFFIT, [[0, 1.78, N], [0, 1.78, S], [FRONT, 1.78, S], [FRONT, 1.78, N]], [0, -1, 0]);
  k.box(STONE, FRONT, 0.05, N, S, FOOT, FLOOR, { solid: 'concrete' });
  for (const b of spread(N - 0.8, S + 0.8, 5)) { const c = Math.max(N + 0.12, Math.min(S - 0.12, b)); k.box(TRIM, -0.24, 0, c - 0.12, c + 0.12, FLOOR, 1.8, { top: false, solid: 'concrete' }); if (!k.far) small(k, () => { k.box(TRIM, -0.3, 0.06, c - 0.18, c + 0.18, FLOOR, FLOOR + 0.22); k.box(TRIM, -0.3, 0.06, c - 0.18, c + 0.18, 1.5, 1.76, { bottom: true }); }); }
  const back = face(k, 'east', FRONT, N, S), look = { frame: BRONZE, base: CLAP, shop: 8, transom: 2.2 };
  if (k.far) plate(back, 0.3, back.length - 0.3, FLOOR + 0.4, 1.5, 0.04, FLOOR, 8);
  else {
    glazed(back, 0.3, 4.1, FLOOR, 1.5, 0.02, look); glazed(back, 5.9, 9.7, FLOOR, 1.5, 0.02, look); leaf(back, 5, 1.05, FLOOR, 2.2, 0.03, BRONZE, 8);
    for (const s of [4.2, 5.62]) back.bar(TRIM, s, s + 0.18, FLOOR, 1.75, 0, 0.1);
  }
  // Tall gable above the porch.
  const ridge = 40.75, top = 10.8;
  for (const s of [S - 42.2, S - 39.4]) win(back, s, 7.1, 0.9, 1.6, { ...wood, panes: 0 });
  back.sheet(CLAP, [[0, FLOOR], [back.length, FLOOR], [back.length, 8.55], [S - ridge, top - 0.12], [1.55, 8.35], [1.55, 6.2], [0, 5.6]]);
  corners(back, 6, 8.2, TRIM);
  gable(k, SHINGLE, TRIM, 'a', M, FRONT + 0.35, ridge, top, [4.35, 8.42], [4.45, 8.3]);
  slab(k, SHINGLE, TRIM, [[M, 6.75, 45.05], [FRONT, 6.75, 45.05], [FRONT, 5.45, S + 0.2], [M, 5.45, S + 0.2]]);
  gable(k, SHINGLE, TRIM, 'a', L, M + 0.1, ridge, 8.98, [4.2, 6.85], [5.9, 5.65]);
  gable(k, SHINGLE, TRIM, 'a', R, L + 0.1, 43.4, 6.72, [1.9, 5.72], [3.35, 4.85]);
  const s = face(k, 'south', S, R, 0);
  for (const a of [-3.4, -6.6, -10, -15]) { win(s, a - R, 0.4, 0.95, 1.6, wood); win(s, a - R, 3.2, 0.95, 1.55, wood); }
  for (const a of [-19.5, -23]) win(s, a - R, 2.6, 0.95, 1.3, wood);
  solid(s, -12.6 - R, 1, -0.95, 2.15, { paint: BRONZE, casing: TRIM, light: true });
  s.sheet(CLAP, [[0, FOOT], [s.length + FRONT, FOOT], [s.length + FRONT, FLOOR], [s.length, FLOOR], [s.length, FLOOR + 0.01], [s.length + FRONT, FLOOR + 0.02], [s.length + FRONT, 1.78], [s.length, 1.78], [s.length, 5.35], [M - R, 5.4], [L - R, 5.4], [L - R, 4.8], [0, 4.8]]);
  if (!k.far) for (const [y, a0, a1] of [[5.3, L, 0]]) s.bar(TRIM, a0 - R, a1 - R, y - 0.25, y, 0, 0.1);
  k.wall([M, S], [FRONT, S]).sheet(CLAP, quad(0, 5.3, FRONT - M, 5.5));
  k.wall([M, 45.05], [FRONT, 45.05]).sheet(CLAP, quad(0, 6.6, FRONT - M, 8.4));
  const n = face(k, 'north', N, L, 0);
  n.sheet(CLAP, [[1.9, 5], [-M, 5], [-L, 5], [-L, 6.8], [-M, 6.8], [-M, 8.4], [1.9, 8.4]]);
  k.wall([0, N], [FRONT, N]).sheet(CLAP, quad(0, 5, -FRONT, 6));
  const m = face(k, 'west', M, N, S), l = face(k, 'west', L, N, S);
  m.sheet(CLAP, [[0, 6.5], [m.length, 5.5], [8.4, 8.3], [ridge - N, top - 0.12], [0, 8.4]]);
  l.sheet(CLAP, [[0, 2.6], [l.length, 2.6], [l.length, 5.4], [ridge - N, 8.86], [0, 6.8]]);
  // Kitchens and stores at the back.
  const r = face(k, 'west', R, 41.5, S);
  r.sheet(CLAP, [[0, 5], [r.length, 4.8], [1.9, 6.6], [0, 5.65]]);
  const yard: P[] = [[-29.2, 36.3], [-29.2, S], [R, S], [R, 41.5], [-20, 41.5], [-20, 36.3]];
  yard.forEach((p, i) => { const q = yard[(i + 1) % yard.length], g = k.wall(p, q); if (i === 0) { for (const b of [2.5, 6]) win(g, b, 3.1, 1.2, 1, { frame: WHITE, reveal: WHITE, panes: 3 }); solid(g, 8.6, 1, 1.4, 2.1, { paint: DARK, casing: WHITE }); } g.sheet(GREYCLAP, quad(0, FOOT, g.length, 5.45)); });
  k.poly(MEMBRANE, yard.map((p) => [p[0], 5.38, p[1]]), [0, 1, 0]);
  k.box(GREYCLAP, -20, L, 36.9, 41.5, FOOT, 2.95, { top: TAR });
  unit(k, -27.2, 38.6, 1.6, 1.2, 5.38, 1.0); vent(k, -23, 38.4, 5.38);
  k.block([[L, N], [L, S], [FRONT, S], [FRONT, N]], FOOT, 5.5); k.block([[M, N], [M, 45.05], [FRONT, 45.05], [FRONT, N]], 5, 9.5); k.block([[FRONT, N], [FRONT, S], [0, S], [0, N]], 1.8, 5.4); k.block([[-29.2, 36.4], [-29.2, S], [L, S], [L, 36.4]], FOOT, 5.38);
}

/** The three-storey block at Bank Street, with its stair towers and the glazed restaurant row along the side. */
export const spring45: Landmark = {
  osmId: '214110961', name: 'Bank Street block',
  build(ctx) {
    const k = new Kit(ctx, -75.45, 240.75, 16.15), BRICK = mat('brickWall', '#a85f43'), GREEN = mat('trim', '#3f8a52'), BLACK = mat('trim', '#33383c'), FOOT = -4, look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 }, round = { ...look, arch: 0.32, head: BRICK };
    // North part: shops, then two rows of windows, the middle ones arched on top.
    const N = -0.5, C = 17.4, W = -19.9, TOP = 11.55, f = face(k, 'east', 0.15, N, C), at = (b: number) => C - b;
    const bays = [...shopfront(f, at(16.8), at(12.7), -0.75, 2.9, { frame: BLACK, base: BLACK, reveal: STONE, shop: 11, doors: [[at(13.7), 1.7]], transom: 2.7 }), ...shopfront(f, at(12.1), at(6.0), -0.55, 2.9, { frame: DARK, base: BRICK, reveal: STONE, shop: 12, doors: [[at(9), 1.9]], transom: 2.7 }), ...shopfront(f, at(4.4), at(0.3), -0.35, 2.9, { frame: BRONZE, base: BRONZE, reveal: STONE, shop: 13, transom: 2.7 })];
    solid(f, at(5.2), 1.05, -0.42, 2.3, { paint: DARK, casing: STONE, light: true });
    for (const b of [1.5, 4.1, 13.0, 15.6]) for (const y of [4.45, 7.75]) win(f, at(b), y, 1.1, 1.95, look);
    for (const b of [6.7, 8.55, 10.4]) { win(f, at(b), 4.45, 1.1, 1.95, look); win(f, at(b), 7.75, 1.1, 1.75, round); }
    f.sheet(BRICK, quad(0, FOOT, f.length, TOP));
    if (!k.far) { f.bar(STONE, 0, f.length, 3.0, 3.5, 0, 0.08); for (const y of [4.1, 7.35]) f.bar(BRICK, 0, f.length, y - 0.02, y + 0.14, 0, 0.05); teeth(f, 0, f.length, 10.35, BRICK); for (const s of [0, f.length - 0.7, at(5.4) - 0.25, at(11.7) - 0.25]) f.bar(BRICK, s, s + (s === 0 || s > 16 ? 0.7 : 0.5), 3.5, 10.6, 0, 0.09); }
    const crown = (from: number, to: number, a: number, y: number) => { cornice(k, STONE, [[a, to], [a, from]], false, y, 0.75, 0.55); brackets(face(k, 'east', a, from, to), 0.1, to - from - 0.1, y - 0.12, 0.5, 0.38, 1.05, STONE); };
    crown(N, C, 0.15, 10.75);
    awning(f, at(12.3), at(5.9), 3.0, 1.1, 0.95, GREEN);
    board(f, at(16.8), at(12.7), 3.02, 3.45, BLACK, STONE); board(f, at(4.4), at(0.3), 3.02, 3.45, BRONZE, STONE);
    const n = face(k, 'north', N, W, 0.15);
    for (const a of [-3, -7.5, -12, -16.5]) for (const y of [4.45, 7.75]) win(n, 0.15 - a, y, 1.05, 1.85, look);
    for (const a of [-3, -7.5]) win(n, 0.15 - a, 0.9, 1.3, 1.7, look);
    solid(n, 13.5, 1.05, 0.2, 2.15, { paint: DARK, casing: STONE });
    n.sheet(BRICK, quad(0, FOOT, n.length, TOP)); teeth(n, 0, n.length, 10.9, BRICK); downpipe(n, 9.8, 0.2, 10.8);
    const w = face(k, 'west', W, N, C);
    for (const b of spread(1, 16.5, 5)) for (const y of [4.6, 7.8]) win(w, b - N, y, 1, 1.6, look);
    w.sheet(BRICK, quad(0, FOOT, w.length, TOP));
    flat(k, MEMBRANE, BRICK, STONE, [[W, N], [W, C], [0.15, C], [0.15, N]], (p) => 10.8 + (p[0] - W) * 0.0275, 0.25, [1]);
    k.box(BRICK, -25.6, W, 11, 16.6, FOOT, 3.1, { top: MEMBRANE }); k.box(BRICK, -23.8, W, 1.8, 11, FOOT, 3.35, { top: MEMBRANE });
    unit(k, -22.2, 4.4, 1.6, 1.4, 3.35, 0.9); unit(k, -22, 7.8, 1.4, 1.4, 3.35, 0.9);
    for (const [a, b, h] of [[-12, 3, 1.5], [-9.6, 4.6, 1], [-7, 7, 0.9], [-11, 10.6, 1], [-14.4, 12.4, 1], [-8.6, 13.6, 1], [-10, 16, 0.9]]) unit(k, a, b, 1.6, 1.2, 11.05, h);
    for (const a of [-17.4, -5.4]) for (const b of [4, 9.6, 15.2]) k.box(SOFFIT, a - 0.6, a + 0.6, b - 0.6, b + 0.6, 10.8, 11.35, { top: GLASS });

    // South part: lower, four windows on each floor, behind a dark glazed shopfront that runs round the corner.
    const S = 26.45, M = -15.7, TOP2 = 10.35, g = face(k, 'east', 0, C, S), to = (b: number) => S - b;
    for (const b of spread(C + 0.35, S - 0.35, 4)) { win(g, to(b), 4.35, 1.15, 1.95, look); win(g, to(b), 7.15, 1.15, 1.75, { ...look, arch: 0.2, head: BRICK }); }
    g.sheet(BRICK, quad(0, 3, g.length, TOP2));
    if (!k.far) { g.bar(BRICK, 0, g.length, 6.7, 6.84, 0, 0.05); teeth(g, 0, g.length, 9.45, BRICK); }
    crown(C, S, 0, 9.6);
    const sd = face(k, 'south', S, M, 0);
    for (const a of spread(M + 0.6, -0.5, 5)) { win(sd, a - M, 4.35, 1.1, 1.95, look); win(sd, a - M, 7.15, 1.1, 1.75, { ...look, arch: 0.2, head: BRICK }); }
    sd.sheet(BRICK, quad(0, 3, sd.length, TOP2)); teeth(sd, 0, sd.length, 9.75, BRICK);
    flat(k, MEMBRANE, BRICK, STONE, [[M, C], [M, S], [0, S], [0, C]], 9.8, 0.52, [0, 3]);
    vent(k, -2.6, 25, 9.8, 0.7, 0.2);
    // The glazed row: panes between dark posts under a stepped metal cornice.
    const row: P[] = [[0.15, 17.6], [0.9, 18.1], [1.55, 18.8], [1.55, 25.2], [0.6, 26.2], [-0.4, 27.2], [-0.9, 29.7], [-13.9, 29.9], [-15.0, 31.35], [-26.3, 31.3]].reverse() as P[];
    const FL = -1.02, EDGE = 3.0;
    row.slice(1).forEach((q, i) => {
      const p = row[i], e = k.wall(p, q), L = e.length;
      if (k.far) { plate(e, 0, L, FL, EDGE, 0, FL, 14); return e.sheet(BLACK, quad(0, EDGE, L, 3.6), 0.02, []); }
      if (L > 5) { // door in the long street side and in the terrace side
        const d = i === 5 ? L * 0.5 : L * 0.35;
        glazed(e, 0, d - 0.7, FL, EDGE - 0.1, -0.05, { frame: BLACK, base: BLACK, shop: 14, transom: 2.9, pane: 1.35, baseHigh: 0.65 });
        glazed(e, d + 0.7, L, FL, EDGE - 0.1, -0.05, { frame: BLACK, base: BLACK, shop: 14, transom: 2.9, pane: 1.35, baseHigh: 0.65 });
        leaf(e, d, 1.4, FL, 2.4, -0.04, BLACK, 14); plate(e, d - 0.7, d + 0.7, FL + 2.4, EDGE - 0.1, -0.05, FL, 14);
      } else glazed(e, 0, L, FL, EDGE - 0.1, -0.05, { frame: BLACK, base: BLACK, shop: 14, transom: 2.9, pane: 1.35, baseHigh: 0.65 });
      e.sheet(BLACK, quad(0, FOOT, L, FL), 0, []);
    });
    k.sweep(BLACK, row, false, [[-0.05, 2.75], [0.04, 2.8], [0.04, 3.1], [0.2, 3.18], [0.2, 3.34], [0.36, 3.42], [0.38, 3.58], [-0.12, 3.6], [-0.12, 3.2]]);
    k.poly(MEMBRANE, [...row.map((p): [number, number, number] => [p[0], 3.25, p[1]]), [M, 3.25, S - 0.5], [-26.3, 3.25, S - 0.5]].reverse() as [number, number, number][], [0, 1, 0]);
    k.block([...row, [-26.3, S]], FOOT, 3.3, 'concrete', false);
    k.touchPoly('concrete', [[-26, 3.3, S], [-26, 3.3, 31.3], [-15, 3.3, 31.3], [-0.5, 3.3, 29.8], [1.5, 3.3, 25], [1.5, 3.3, 18.5], [0, 3.3, 17.5]], [0, 1, 0]);
    for (const a of [-24.5, -21.8, -19, -13, -10, -7.4]) if (!k.far) unit(k, a, 28.6, 0.9, 0.7, 3.25, 0.7);

    // Middle and rear parts, taller, with a lift house and a square stair tower.
    const A = -26.8, R = -43.8, RN = 17.1, RS = 38.5, SE = -33.2, H = 13.05;
    const rows = [4.3, 7.3, 10.2], ms = face(k, 'south', 26.75, A, M);
    for (const a of spread(A + 0.6, M - 0.3, 4)) for (const y of rows) win(ms, a - A, y, 1.05, 1.75, round);
    ms.sheet(BRICK, quad(0, 3, ms.length, H)); teeth(ms, 0, ms.length, 12.3, BRICK);
    const me = face(k, 'east', M, RN, 26.75);
    for (const b of [19.5, 24]) win(me, 26.75 - b, 10.6, 1.05, 1.5, look);
    me.sheet(BRICK, quad(0, 9.5, me.length, H));
    const mn = face(k, 'north', RN, R, M);
    for (const a of spread(R + 1, W - 1, 8)) for (const y of [3.9, 7.0, 10.0]) if (y > 3.6 || a > -30) win(mn, M - a, y, 1.05, 1.7, look);
    mn.sheet(BRICK, quad(0, FOOT, mn.length, H)); teeth(mn, 0, mn.length, 12.3, BRICK);
    const rw = face(k, 'west', R, RN, RS);
    for (const b of spread(RN + 0.8, RS - 0.8, 7)) for (const y of [4.0, 7.0, 10.0]) win(rw, b - RN, y, 1.05, 1.7, look);
    rw.sheet(BRICK, quad(0, FOOT, rw.length, H)); teeth(rw, 0, rw.length, 12.3, BRICK);
    const rs = face(k, 'south', RS, R, SE);
    for (const a of spread(R + 0.6, SE - 0.6, 4)) for (const y of [1.0, 4.2, 7.2, 10.2]) if (y > k.ground(a, RS + 0.4) + 0.4) win(rs, a - R, y, 1.05, 1.7, look);
    rs.sheet(BRICK, quad(0, FOOT, rs.length, H)); teeth(rs, 0, rs.length, 12.3, BRICK);
    // Open galleries behind the big openings that look to the street.
    const re = face(k, 'east', SE, 31, RS), wide = 2.7;
    for (const [i, y] of [0.2, 4.1, 7.5].entries()) for (const s of [2.05, 5.4]) {
      if (k.far) { re.sheet(DARK, quad(s - wide / 2, y, s + wide / 2, y + 2.7), 0.03, []); continue; }
      const h = 2.35, q = quad(s - wide / 2, y, s + wide / 2, y + h); re.holes.push(q); re.band(BRICK, q, 0, -1.3); re.sheet(BRICK, q, -1.3, []);
      small(k, () => { re.sheet(GLASS, quad(s - 0.9, y + 0.1, s + 0.9, y + 2.1), -1.28, []); for (const t of [-0.95, -0.04, 0.87]) re.bar(WHITE, s + t, s + t + 0.08, y, y + 2.2, -1.28, -1.22); if (i) { re.bar(DARK, s - wide / 2, s + wide / 2, y + 1.0, y + 1.05, -0.1, -0.05); for (let j = 0; j <= 14; j++) re.bar(DARK, s - wide / 2 + (wide * j) / 14.2, s - wide / 2 + (wide * j) / 14.2 + 0.025, y, y + 1, -0.09, -0.065); } });
      re.bar(STONE, s - wide / 2 - 0.1, s + wide / 2 + 0.1, y + h, y + h + 0.3, 0, 0.03);
    }
    group(re, re.length / 2, 10.55, 5.6, 1.4, 4, look);
    re.sheet(BRICK, quad(0, FOOT, re.length, H)); teeth(re, 0, re.length, 12.3, BRICK);
    const rf = k.wall([SE, 31.3], [A - 3.9, 31.3]); rf.sheet(BRICK, quad(0, FOOT, rf.length, H));
    flat(k, MEMBRANE, BRICK, STONE, [[R, RN], [R, RS], [SE, RS], [SE, 31.3], [-30.6, 31.3], [-30.6, 26.75], [M, 26.75], [M, RN]], (p) => (p[0] > -30 ? 12.75 : 12.42), 0.45);
    k.box(BRICK, -30.5, -26.6, 19.7, 23.6, 12, 16.8, { top: MEMBRANE });
    if (!k.far) { const e = face(k, 'south', 23.6, -30.5, -26.6); e.bar(STONE, 0, e.length, 16.55, 16.85, 0, 0.08); }
    for (let i = 0; i < 6; i++) unit(k, -25.6 + i * 1.6, 19.4, 1.1, 0.9, 12.75, 1.35);
    for (const [a, b] of [[-35.4, 22], [-34.4, 27], [-39.6, 21], [-37, 34]]) unit(k, a, b, 1.8, 1.6, 12.42, 1.3);
    const T: [number, number, number, number] = [-31, -26.2, 26.3, 32.4], TT = 16.15;
    for (const [way, x, p, q] of [['south', T[3], T[0], T[1]], ['east', T[1], T[2], T[3]], ['west', T[0], T[2], T[3]], ['north', T[2], T[0], T[1]]] as ['south', number, number, number][]) {
      const e = face(k, way, x, p, q), c = e.length / 2;
      if ((way as string) === 'south' || (way as string) === 'east') {
        for (const y of [7.3, 10.4, 13.2]) { if (!k.far) { const loop = quad(c - 1.3, y, c + 1.3, y + 1.9); e.holes.push(loop); e.band(BRICK, loop, 0, -0.12); e.sheet(BRICK, loop, -0.12, []); small(k, () => e.bar(STONE, c - 1.4, c + 1.4, y - 0.14, y, 0, 0.06)); } else e.sheet(BRICK, quad(c - 1.3, y, c + 1.3, y + 1.9), 0.02, []); }
        win(e, c, 4.4, 0.8, 1.3, look); win(e, c, 10.75, 0.8, 1.2, look);
      }
      e.sheet(BRICK, quad(0, FOOT, e.length, TT));
    }
    k.sweep(STONE, [[T[0], T[2]], [T[0], T[3]], [T[1], T[3]], [T[1], T[2]]], true, [[0, TT - 0.3], [0.12, TT - 0.2], [0.3, TT], [0, TT + 0.02]]);
    const tip: [number, number, number] = [(T[0] + T[1]) / 2, 18, (T[2] + T[3]) / 2], e = 0.3, base: [number, number, number][] = [[T[0] - e, TT, T[2] - e], [T[0] - e, TT, T[3] + e], [T[1] + e, TT, T[3] + e], [T[1] + e, TT, T[2] - e]];
    base.forEach((p, i) => { const q = base[(i + 1) % 4]; k.poly(SHINGLE, [p, q, tip], [(p[0] + q[0]) / 2 - tip[0], 1, (p[2] + q[2]) / 2 - tip[2]]); });
    ground(k, f, bays, [[0.15, N], [W, N], [W, C]], FOOT, 4);
    k.block([[W, N], [W, C], [0.15, C], [0.15, N]], 2.9, TOP); k.block([[M, C], [M, S], [0, S], [0, C]], FOOT, TOP2); k.block([[-30.6, RN], [-30.6, 26.75], [M, 26.75], [M, RN]], FOOT, H); k.block([[R, RN], [R, RS], [SE, RS], [SE, RN]], FOOT, H); k.block([[SE, RN], [SE, 31.3], [-30.6, 31.3], [-30.6, RN]], FOOT, H); k.block([[T[0], T[2]], [T[0], T[3]], [T[1], T[3]], [T[1], T[2]]], FOOT, TT); k.block([[-25.6, 1.8], [-25.6, 16.6], [W, 16.6], [W, 1.8]], FOOT, 3.3);
    return k.finish();
  },
};

/** 69: a low house with two gables to the street and a porch between them. */
export const spring69: Landmark = {
  osmId: '214110939', name: '69 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -85.15, 278.72, 16), FOOT = -2, FLOOR = 0.12, W = -16.5, look: WindowLook = { ...wood, panes: 0 };
    const wing = (n: number, s: number, ridge: number, top: number, eave: number, a0: number) => {
      const f = face(k, 'east', 0, n, s), L = f.length, r = s - ridge;
      win(f, r, 3.35, 0.95, 1.35, look); group(f, r, 0.75, 2.4, 1.6, 2, { ...look, panes: 2 });
      f.sheet(GREYCLAP, [[0, FOOT], [L, FOOT], [L, eave], [r, top - 0.12], [0, eave]]); corners(f, -0.2, eave - 0.1, WHITE);
      if (!k.far) { f.bar(STONE, 0, L, FOOT, 0.1, 0, 0.04); f.bar(WHITE, 0, L, 2.75, 2.92, 0, 0.05); }
      gable(k, SHINGLE, WHITE, 'a', a0, 0.4, ridge, top, [ridge - n + 0.35, eave - 0.18], [s - ridge + 0.35, eave - 0.18]);
    };
    wing(0, 4.75, 2.35, 6.15, 4.95, -7); wing(12.3, 18.25, 15.2, 6.3, 4.85, W + 2);
    // Main roofs behind the two wings.
    gable(k, OLD, WHITE, 'a', W - 0.35, -7.3, 3.95, 7.2, [4.75, 4.75], [4.9, 4.7]);
    gable(k, OLD, WHITE, 'b', 1.2, 17.2, -7.3, 6.55, [2.65, 5.05], [2.7, 4.95]);
    const back = face(k, 'east', -4.75, 4.7, 12.4);
    group(back, 2.0, 0.7, 2.4, 1.6, 2, { ...look, panes: 2 }); solid(back, 4.7, 1, FLOOR, 2.1, { paint: mat('trim', '#7c2f28'), casing: WHITE, light: true }); win(back, 6.7, 0.9, 0.95, 1.5, look);
    back.sheet(GREYCLAP, quad(0, FOOT, back.length, 4.9));
    slab(k, OLD, WHITE, [[-1.75, 3.15, 4.7], [-1.75, 3.15, 12.35], [-4.75, 3.95, 12.35], [-4.75, 3.95, 4.7]]);
    k.box(STONE, -4.75, -1.9, 4.75, 12.3, FOOT, FLOOR, { solid: 'concrete' });
    const post = [4.95, 7.0, 9.6, 12.1];
    for (const b of post) k.box(WHITE, -2.2, -2.04, b - 0.08, b + 0.08, FLOOR, 3.1, { top: false, solid: 'concrete' });
    if (!k.far) for (const [p, q] of [[4.95, 7], [9.6, 12.1]]) { k.handrail(WHITE, [[-2.12, 1.0, p], [-2.12, 1.0, q]], () => FLOOR, 0.3, 'Porch rail'); }
    if (!k.far) k.steps(STONE, [-1.9, 8.3], [1, 0], 2.4, FLOOR, 2, 0.16, 0.32);
    // Sides and back.
    const n = face(k, 'north', -0.35, W, -5); for (const a of [-7.5, -11, -14]) { win(n, -5 - a, 1.1, 0.95, 1.5, look); }
    n.sheet(GREYCLAP, quad(0, FOOT, n.length, 4.8)); k.wall([0, 0], [-5, 0]).sheet(GREYCLAP, quad(0, FOOT, 5, 4.9));
    k.wall([-5, 4.75], [0, 4.75]).sheet(GREYCLAP, quad(0, FOOT, 5, 4.9)); k.wall([0, 12.3], [-9.8, 12.3]).sheet(GREYCLAP, quad(0, FOOT, 9.8, 4.8));
    const s = face(k, 'south', 18.25, W + 2, 0); for (const a of [-2.8, -6, -9.4, -12.4]) win(s, a - W - 2, 0.8, 0.95, 1.5, look);
    s.sheet(GREYCLAP, quad(0, FOOT, s.length, 4.85)); corners(s, 0, 4.7, WHITE);
    const w = face(k, 'west', W, -0.35, 8.6); win(w, 2.6, 1.2, 0.95, 1.4, look); win(w, 4.3, 4.2, 0.95, 1.4, look); solid(w, 6.6, 1, 0.25, 2.05, { paint: WHITE, casing: WHITE });
    w.sheet(GREYCLAP, [[0, FOOT], [w.length, FOOT], [w.length, 4.8], [4.3, 7.05], [0, 4.8]]);
    const w2 = face(k, 'west', W + 2, 12.3, 18.25); win(w2, 3, 3.3, 0.9, 1.3, look); w2.sheet(GREYCLAP, [[0, FOOT], [w2.length, FOOT], [w2.length, 4.85], [2.9, 6.15], [0, 4.8]]);
    k.wall([W, 8.6], [-9.8, 8.6]).sheet(GREYCLAP, quad(0, FOOT, 6.7, 4.8)); k.box(GREYCLAP, -12.9, -9.8, 8.6, 12.3, FOOT, 3.4, { top: false });
    slab(k, OLD, WHITE, [[-13.1, 3.4, 8.7], [-13.1, 3.4, 12.2], [-9.8, 4.7, 12.2], [-9.8, 4.7, 8.7]]);
    vent(k, -11, 6.6, 5.6, 0.8); vent(k, -6, 14.8, 6.1, 0.9, 0.14); vent(k, -13.6, 7.4, 5.1, 0.7);
    for (const o of [[-16.5, -0.35, -5, 8.6], [-9.8, 0, -4.75, 18.25], [-14.5, 12.3, 0, 18.25], [-5, 0, 0, 4.75], [-12.9, 8, -9.8, 12.4]]) k.block([[o[0], o[1]], [o[0], o[3]], [o[2], o[3]], [o[2], o[1]]], FOOT, 5);
    return k.finish();
  },
};

/** The bookstore: brick piers and tall glass in pale frames, the top storey set back, solar panels on the roof. */
export const bookstore: Landmark = {
  osmId: '842953686', name: 'Williams Bookstore',
  build(ctx) {
    const k = new Kit(ctx, -92.61, 303.35, 16), BRICK = mat('brickWall', '#a3634a'), FRAME = mat('trim', '#cdb27c'), CLAD = mat('metalPanel', '#4a4743'), FOOT = -3, TOP = 11.45, LOW = 8.7, FLOOR = -0.15, N = 0.1, S = 18.95, W = -25, IN = -2.95, C = 11.4, E = -1.95;
    const base = { frame: FRAME, base: CLAD, reveal: FRAME, transom: 2.7, pane: 1.5, baseHigh: 0.3 };
    // Slanting two-storey front between brick piers.
    const p0: P = [-1.7, C], p1: P = [0.2, N], f = k.wall(p0, p1), L = f.length, piers = [0, 4.9, 9.8, L - 0.65], bays: [number, number, number][] = [];
    for (let i = 0; i < 3; i++) {
      const a = piers[i] + 0.65, b = i === 2 ? L - 0.65 : piers[i + 1];
      bays.push(...shopfront(f, a, b, FLOOR - 0.05, 3.7, { ...base, shop: 21, doors: i === 0 ? [[a + 1.2, 1.9]] : [] }));
      shopfront(f, a, b, 4.55, 7.6, { ...base, shop: 22, transom: 2.2, baseHigh: 0.42 });
      if (!k.far) small(k, () => { for (let j = 0; j < 5; j++) f.bar(FRAME, a, b, 6.95 + j * 0.13, 7.0 + j * 0.13, 0.02, 0.16); });
    }
    f.sheet(BRICK, quad(0, FOOT, L, LOW));
    if (!k.far) { f.bar(STONE, 0, L, FOOT, 0.12, 0, 0.05); f.bar(STONE, 0, L, LOW - 0.14, LOW, -0.3, 0.05); f.bar(FRAME, 0, L, 3.75, 3.95, 0, 0.06); }
    // Terrace behind the parapet
    k.poly(BRICK, [f.at(0, LOW, -0.3), f.at(L, LOW, -0.3), f.at(L, 7.7, -0.3), f.at(0, 7.7, -0.3)], f.way(0, 0, -1));
    k.poly(MEMBRANE, [[IN, 7.7, C], [p0[0], 7.7, C], [p1[0], 7.7, N], [IN, 7.7, N]], [0, 1, 0]);
    const up = face(k, 'east', IN, N, C); shopfront(up, 0.5, up.length - 0.5, 7.75, 10.9, { ...base, base: FRAME, baseHigh: 0.15, shop: 23, transom: 9 }); up.sheet(CLAD, quad(0, 7.6, up.length, TOP));
    // Tall corner at the south end.
    const c = face(k, 'east', E, C, S), high = 10.6;
    const door = shopfront(c, 0.6, 3.6, FLOOR - 0.15, 3.3, { ...base, shop: 24, doors: [[2.1, 2]] }); shopfront(c, 4.1, 7.4, FLOOR - 0.15, 3.3, { ...base, shop: 24 });
    for (const [a, b] of [[0.6, 3.6], [4.1, 7.4]]) { shopfront(c, a, b, 4.3, 7.0, { ...base, shop: 25, transom: 9 }); shopfront(c, a, b, 7.7, high, { ...base, shop: 26, transom: 9 }); }
    c.sheet(CLAD, quad(0, FOOT, c.length, TOP));
    if (!k.far) small(k, () => { for (let s = 0.15; s < c.length; s += 0.4) for (const [y0, y1] of [[3.5, 4.2], [7.05, 7.6], [10.7, 11.3]]) c.bar(CLAD, s, s + 0.05, y0, y1, 0, 0.04); });
    k.box(CLAD, E, 0.1, 12.2, 16.7, 3.55, 3.85, { bottom: true, top: MEMBRANE });
    k.poly(CLAD, [f.at(0.6, 2.8, 0), f.at(0.6, 2.8, 1), f.at(L, 2.8, 1), f.at(L, 2.8, 0)], [0, 1, 0]); if (!k.far) f.bar(CLAD, 0.6, L, 2.68, 2.8, 0, 1.0);
    k.wall(p0, [IN, C]).sheet(BRICK, quad(0, FOOT, p0[0] - IN, LOW)); k.wall([E, C], [IN, C]).sheet(CLAD, quad(0, 7.6, -IN + E, TOP));
    // Brick panels and tall strips of glass along Walden Street and at the back.
    const south = face(k, 'south', S, W, E), panes = [2.2, 6.1, 10, 13.9, 17.8, 21.7];
    for (const s of panes) { shopfront(south, s - 0.95, s + 0.95, FLOOR, 3.4, { ...base, shop: 27, pane: 1 }); shopfront(south, s - 0.95, s + 0.95, 4.3, 10.6, { ...base, shop: 28, pane: 1, transom: 3.0 }); }
    south.sheet(BRICK, quad(0, FOOT, south.length, TOP));
    const north = k.wall([IN, N], [W, N]);
    for (const s of [3, 8, 13, 18]) for (const y of [4.6, 8.1]) group(north, s, y, 1.9, 2.2, 2, { frame: FRAME, reveal: FRAME, panes: 3 });
    north.sheet(BRICK, quad(0, FOOT, north.length, TOP));
    k.wall(p1, [IN, N]).sheet(BRICK, quad(0, FOOT, p1[0] - IN, LOW));
    const west = face(k, 'west', W, N, S); for (const s of [3, 8, 12.5, 17]) group(west, s, 8.0, 1.9, 2.2, 2, { frame: FRAME, reveal: FRAME, panes: 3 }); solid(west, 18.6, 1, k.far ? 4 : 1.8, 2.1, { paint: CLAD, casing: CLAD });
    west.sheet(BRICK, quad(0, FOOT, west.length, TOP));
    for (const e of [north, west, south]) if (!k.far) e.bar(STEEL, 0, e.length, TOP - 0.16, TOP + 0.02, 0, 0.07);
    if (!k.far) for (const e of [c, up]) e.bar(STEEL, 0, e.length, TOP - 0.16, TOP + 0.02, 0, 0.1);
    if (!k.far) small(k, () => { for (let j = 0; j < 4; j++) south.bar(STEEL, 0.8, south.length - 0.8, 7.45, 7.5, 0.15 + j * 0.2, 0.25 + j * 0.2); });
    flat(k, MEMBRANE, STEEL, STEEL, [[W, N], [W, S], [E, S], [E, C], [IN, C], [IN, N]], 11.25, 0.2);
    for (const [b, a1] of [[2.85, -4.3], [5.9, -4.3], [8.95, -3.9], [12.2, -4.1], [15.35, -2.6], [18.5, -2.6]]) solar(k, [-14.4, b], [1, 0], Math.round((a1 + 14.4) / 1.02), 1.02, 1.85, 11.42, 0.66);
    // Plant behind a screen.
    k.box(STEEL, -23.9, -20.4, 2, 8, 11.25, 13.6, { top: MEMBRANE }); k.box(STEEL, -23.4, -18.6, 9.8, 13.6, 11.25, 13.05, { top: MEMBRANE }); k.box(MEMBRANE, -19.8, -15.4, 13.7, 17.6, 11.25, 13.05);
    k.box(STEEL, -16.4, -16.2, 3, 13.6, 11.25, 13); unit(k, -18.2, 11.6, 1.2, 1.4, 11.25, 1.3); unit(k, -18.4, 5.4, 1.6, 2, 11.25, 0.7);
    ground(k, f, bays, [p1, [IN, N], [IN, C]], FOOT, 4); ground(k, c, door, [[E, C], [W, C], [W, S]], FOOT, 4);
    k.block([p0, p1, [IN, N], [IN, C]], 3.7, LOW); k.block([[W, C], [W, S], [E, S], [E, C]], 3.3, TOP); k.block([[W, N], [W, C + 0.1], [IN, C + 0.1], [IN, N]], FOOT, TOP);
    return k.finish();
  },
};
export const springWest: Landmark[] = [spring15, spring25, spring45, spring69, bookstore];

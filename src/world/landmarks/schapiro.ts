import { BRICK, CLEAR, colonnade, EDGE, facade, gable, lantern, SEAM, SILL, SOFFIT, STEEL, WHITE, ZINC, type Facade } from './brickhall';
import { Frame, Model, pitched, planeOf, type P2, type Paint, type Plane } from './kit';
import type { Landmark, LandmarkContext } from './types';

const PAVE: Paint = ['concrete', '#bdb8ab'], MOSS: Paint = ['flatRoof', '#8c8f55'], WARM: Paint = ['tintGlass', '#8b7a4c'];

export const schapiro: Landmark = {
  osmId: '214110693', name: 'Schapiro Hall',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, P2, , , , P6, P7, P8] = data.parts, low = data.base - 0.6, T = 0.35, BT = 4.85;
  const g = (f: Frame) => (s: number) => ground.heightAt(...f.flat(s, 0.8));
  const quad = (f: Frame, s0: number, s1: number, d0: number, d1: number): P2[] => [f.flat(s0, d0), f.flat(s1, d0), f.flat(s1, d1), f.flat(s0, d1)];
  const roof = { top: ZINC, under: SOFFIT, edge: EDGE, thick: T, seams: fine ? SEAM : undefined };

  // ---- the wing along the quad: ridge from west to east, hipped at the east end
  const A = Frame.wall(P2.p[0], P8.p[1]), deepA = -A.local(P6.p[2])[1], endA = A.len - 1.3;
  const planesA: Plane[] = [planeOf(P7, 0), planeOf(P7, 1), planeOf(P8, 1)], hA: Plane = (x, z) => Math.min(...planesA.map((p) => p(x, z)));
  pitched(m, quad(A, 0, endA, -deepA, 0), planesA, roof);
  // ---- the wing towards Main Street, with an open gable at its south end
  const B = Frame.wall(P1.p[0], P1.p[7]), deepB = -B.local(P1.p[5])[1], planesB: Plane[] = [planeOf(P1, 0), planeOf(P1, 1)], hB: Plane = (x, z) => Math.min(...planesB.map((p) => p(x, z)));
  const startB = B.local(P1.p[2])[0], longB = B.len + 6.4;
  pitched(m, quad(B, startB, longB, -deepB, 0), planesB, roof);

  const a0 = 0.8, a1 = endA - 1.3, over = 1.2;
  m.mass(quad(A, a0, a1, -deepA + over, -over), low, (x, z) => hA(x, z) - T);
  m.mass(quad(B, startB + 0.9, longB, -deepB + over, -over), low, (x, z) => hB(x, z) - T);
  const rows: [number, number][] = [[-2, -0.1], [1.75, 3.65]];
  const wall = (f: Frame, h: Plane, o: Partial<Facade> = {}) => facade(m, f, fine, { low, brick: BT, under: (s) => h(...f.flat(s, 0)) - T, ground: g(f), rows, step: 3.3, wide: 1.45, ...o });

  // South face of the quad wing: a tall glazed slot at the corner, then brick with shaded windows.
  const inner = A.local(B.flat(20, 2))[0], S = A.move(0, -over);
  m.glazing(S, inner - 2, inner + 3.4, low, BT, 0, { module: fine ? 1.35 : 6, bars: fine ? [-1.9, -0.6, 0.9, 2.2, 3.5] : [], frame: STEEL, glass: CLEAR });
  wall(S, hA, { from: inner + 3.4, to: a1, shades: true });
  // The short piece of the same wall on the far side of the other wing.
  wall(S, hA, { from: a0, to: A.local(B.flat(26, -deepB + over))[0] + 1.5, rows: [] });
  const Nw = A.move(0, -deepA + over).turn(2);
  wall(Nw, hA, { from: -a1, to: -a0, step: 3.4 });
  const W = A.move(a0, -deepA + over).turn(-1), wide = deepA - 2 * over;
  const Wf = new Frame(W.ox, W.oz, W.ux, W.uz, wide);
  wall(Wf, hA, { ribbon: false, step: 3.6 });
  gable(m, Wf, fine, BT + 0.14, (s) => hA(...Wf.flat(s, 0)) - T, wide / 2);
  // East end: brick piers and pergola.
  const E0 = A.move(a1, -over).turn(1), E = new Frame(E0.ox, E0.oz, E0.ux, E0.uz, wide);
  colonnade(m, E, fine, { from: 4.7, pitch: 3.25, count: 4, low, foot: -3.1, top: 4.35, wall: BT, reach: 2.5, width: 1.05 });
  facade(m, E, fine, { low: BT - 0.05, brick: BT, under: (s) => hA(...E.flat(s, 0)) - T, ground: g(E), rows: [], step: 9, wide: 1 });

  // ---- Main Street wing: brick outside, glass along the court
  const Bw0 = B.move(0, -deepB + over).turn(2), Bw = Bw0;
  wall(Bw, hB, { from: -B.len + 3, to: -startB - 0.9 });
  const Be = B.move(0, -over);
  facade(m, Be, fine, { low, brick: 5.15, under: (s) => hB(...Be.flat(s, 0)) - T, ground: g(Be), rows, step: 2.6, wide: 1.2, from: startB + 0.9, to: B.len - 3 });
  const bs = B.move(startB + 0.9, -deepB + over).turn(-1), Bs = new Frame(bs.ox, bs.oz, bs.ux, bs.uz, deepB - 2 * over);
  const pav = Bs.local(P0.p[7])[0];
  wall(Bs, hB, { ribbon: false, from: pav, to: Bs.len, step: 2.7, wide: 1.3 });
  m.wall(Bs, BRICK, 0, pav, low, BT);
  m.block(Bs, SILL, 0, pav, BT, BT + 0.14, -0.1, 0.07, { skip: 'bu' });
  gable(m, Bs, fine, BT + 0.14, (s) => hB(...Bs.flat(s, 0)) - T, Bs.len / 2);

  // Glazed gallery along the court. Its roof reaches out over the entrance at the south end.
  const g0 = startB + 5, g1 = 25, face = 2, top = 5.1, sill = Math.max(...[g0, 12, g1].map((s) => ground.heightAt(...B.flat(s, face + 0.5)))) + 0.06;
  m.mass(quad(B, g0, g1, -over, face), low, top);
  m.block(B, WHITE, startB + 0.9, g1 + 1.4, top - 0.28, top, -over, face + 0.55, { skip: 't', cast: true });
  m.face(MOSS, [B.at(startB + 1.1, top + 0.005, face + 0.35), B.at(g1 + 1.4, top + 0.005, face + 0.35), B.at(g1 + 1.4, top + 0.005, -over), B.at(startB + 1.1, top + 0.005, -over)]);
  m.wall(B, SILL, g0, g1, low, sill, [], { d: face });
  m.glazing(B, g0, g1, sill, top - 0.28, face, { cols: fine ? 13 : 2, bars: fine ? [-1.7, -0.3, 0.9, 2.2, 3.5] : [0.9], frame: STEEL, glass: CLEAR, bar: 0.07, out: 0.14, ends: true, solid: [[0.55, 0.9, ['metalPanel', '#7b8682']]] });
  if (fine) for (const y of [-0.3, 2.2, 3.9]) for (const d of [0.16, 0.34]) m.block(B, WHITE, g0, g1, y, y + 0.045, face + d, face + d + 0.09, { skip: 'b', cast: true });
  const door = B.move(g0, face).turn(-1), D = new Frame(door.flat(-(face + over), 0)[0], door.flat(-(face + over), 0)[1], door.ux, door.uz, face + over);
  m.glazing(D, 0, D.len, sill, top - 0.28, 0, { cols: fine ? 3 : 1, bars: fine ? [-0.55, 0.9, 3.4] : [], frame: STEEL, glass: WARM, ends: true });
  if (fine) {
    m.doors(D, 1.6, sill, 0.1, 2, STEEL, 0.95, 2.3);
    // Balcony over the doors, and slim round columns along the glass.
    m.block(D, WHITE, 0.2, D.len - 0.1, 0.62, 0.85, 0.05, 1.7, { cast: true });
    m.handrail([D.at(0.25, 1.9, 0.1), D.at(0.25, 1.9, 1.62), D.at(D.len - 0.15, 1.9, 1.62), D.at(D.len - 0.15, 1.9, 0.1)], { grind: false, drop: 1.05, mid: [0.2, 0.36, 0.52, 0.68, 0.84] });
    for (const s of [startB + 1.5, g0 + 4, g0 + 8, g0 + 12, g0 + 16]) m.tube(WHITE, B.at(s, low, face + 0.32), B.at(s, top - 0.28, face + 0.32), 0.11, 12, { cast: true, hit: 'concrete' });
    for (let d = 0; d < face + 0.4; d += 0.7) m.block(B, WHITE, startB + 0.3, startB + 0.9, top - 0.24, top - 0.12, d - 0.5, d - 0.42, { cast: true });
  }
  m.block(B, PAVE, startB + 0.9, g0, low, sill, -over, face + 0.5, { skip: 'ub', hit: 'concrete' });

  // ---- glass pavilion at the south-west corner, with a brick end wall
  const C = Frame.wall(P0.p[0], P0.p[8]), long = 9.3, fin = 1.55, roofY = P0.h[0][2];
  m.mass(quad(C, 0, C.len, -long, 0), low, roofY);
  m.block(C, BRICK, 0, fin, low, 6.15, -long, 0.35, { skip: 'u', cast: true, hit: 'brick' });
  m.block(C, WHITE, fin, C.len + 0.45, roofY - 0.3, roofY, -long, 0.45, { skip: 't', cast: true });
  m.face(MOSS, [C.at(fin, roofY + 0.005, 0.3), C.at(C.len + 0.3, roofY + 0.005, 0.3), C.at(C.len + 0.3, roofY + 0.005, -long), C.at(fin, roofY + 0.005, -long)]);
  const Ce0 = C.move(C.len, 0).turn(1), Ce = new Frame(Ce0.ox, Ce0.oz, Ce0.ux, Ce0.uz, long), base = Math.max(g(C)(1), g(C)(C.len), g(Ce)(long - 0.5)) + 0.12;
  for (const [f, s0, s1] of [[C, fin, C.len], [Ce, 0, long]] as [Frame, number, number][]) {
    m.wall(f, SILL, s0, s1, low, base);
    m.glazing(f, s0, s1, base, roofY - 0.3, 0, { cols: fine ? Math.round((s1 - s0) / 1.45) : 1, bars: fine ? [-1.4, 0.75, 1.15, 3.2] : [], frame: STEEL, glass: CLEAR, bar: 0.07, out: 0.13, ends: true });
  }
  if (fine) for (let d = 0.5; d < 1.5; d += 0.24) m.block(C, WHITE, fin, C.len + 0.45, roofY - 0.2, roofY - 0.14, d, d + 0.12, { cast: true });

  // ---- lantern on the ridge; the lidar shows it longer than the mapped part
  lantern(m, [1.45, -76.3], [15.1, -73.05], 1.7, hA, 13.6, fine);
}

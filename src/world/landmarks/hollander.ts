import { BRICK, CLEAR, colonnade, EDGE, facade, gable, lantern, louvred, ROOF, SEAM, SILL, SOFFIT, STEEL, STONE, WHITE, ZINC, type Facade } from './brickhall';
import { Frame, lineWall, Model, pitched, planeOf, wound, type P2, type Paint, type Plane } from './kit';
import type { Landmark, LandmarkContext } from './types';

const PAVE: Paint = ['concrete', '#bdb8ab'], PALE: Paint = ['cutStone', '#ddd8cc'], ROCK: Paint = ['stoneWall', '#cfcac0'];

export const hollander: Landmark = {
  osmId: '214110696', name: 'Hollander Hall',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, P2, P3, P4, , P6, P7, , P9] = data.parts, low = data.base - 0.6, T = 0.35, BT = 4.85, over = 1.2;
  const g = (f: Frame) => (s: number) => ground.heightAt(...f.flat(s, 0.8));
  const quad = (f: Frame, s0: number, s1: number, d0: number, d1: number): P2[] => [f.flat(s0, d0), f.flat(s1, d0), f.flat(s1, d1), f.flat(s0, d1)];
  const roof = { top: ZINC, under: SOFFIT, edge: EDGE, thick: T, seams: fine ? SEAM : undefined }, rows: [number, number][] = [[-2, -0.1], [1.75, 3.65]];

  // ---- the wing on the quad, open gable in the west, hip in the east
  const A = Frame.wall(P1.p[3], P3.p[3]), deepA = -A.local(P1.p[4])[1], planesA: Plane[] = [planeOf(P1, 0), planeOf(P1, 1), planeOf(P3, 1)], hA: Plane = (x, z) => Math.min(...planesA.map((p) => p(x, z)));
  pitched(m, quad(A, 0, A.len, -deepA, 0), planesA, roof);
  // ---- the long wing down the hill, open gable in the north
  const B = Frame.wall(P7.p[2], P7.p[1]), deepB = -B.local(P4.p[3])[1], planesB: Plane[] = [planeOf(P4, 0), planeOf(P7, 0)], hB: Plane = (x, z) => Math.min(...planesB.map((p) => p(x, z)));
  const inA = -9.5;
  pitched(m, quad(B, inA, B.len, -deepB, 0), planesB, roof);

  const a0 = 0.9, a1 = A.len - 1.1, b1 = B.len - 1, wideA = deepA - 2 * over, wideB = deepB - 2 * over;
  m.mass(quad(A, a0, a1, -deepA + over, -over), low, (x, z) => hA(x, z) - T);
  m.mass(quad(B, inA, b1, -deepB + over, -over), low, (x, z) => hB(x, z) - T);
  const wall = (f: Frame, h: Plane, o: Partial<Facade> = {}) => facade(m, f, fine, { low, brick: BT, under: (s) => h(...f.flat(s, 0)) - T, ground: g(f), rows, step: 3.1, wide: 1.35, ...o });
  const sized = (f: Frame, len: number) => new Frame(f.ox, f.oz, f.ux, f.uz, len);

  // South front: seven bays, a glazed entrance set into the brick, a louvred stair, and brick again to the corner.
  const S = A.move(0, -over), in0 = 26, in1 = 30.2, lv0 = 34, lv1 = 37.3;
  wall(S, hA, { from: a0, to: in0, shades: true }); wall(S, hA, { from: in1, to: lv0, shades: true, step: 9 }); wall(S, hA, { from: lv1, to: a1, shades: true, step: 3.4 });
  const sill = Math.max(g(S)(in0), g(S)(in1)) + 0.05;
  m.wall(S, STONE, in0, in1, low, sill, [], { d: -0.9 });
  m.glazing(S, in0, in1, sill, hA(...S.flat(28, 0)) - T, -0.9, { cols: fine ? 3 : 1, bars: fine ? [-0.6, 0.6, 1.1, 3.6, BT, 6.2] : [0.8], frame: STEEL, glass: CLEAR, bar: 0.07, out: 0.12 });
  for (const [s, f] of [[in0, S.turn(1)], [in1, S.turn(-1)]] as [number, Frame][]) {
    const d = s === in0 ? in0 : -in1, [p, q] = s === in0 ? [0, 0.9] : [-0.9, 0];
    m.face(BRICK, [f.at(p, sill - 0.5, d), f.at(q, sill - 0.5, d), f.at(q, BT, d), f.at(p, BT, d)]);
  }
  if (fine) {
    m.doors(S, (in0 + in1) / 2, sill, -0.78, 2, STEEL, 1, 2.35);
    m.block(S, WHITE, in0 + 0.1, in1 - 0.1, -0.2, 0.02, -0.8, 1.3, { cast: true });
  }
  m.block(S, PAVE, in0, in1, low, sill, -0.9, 1.6, { skip: 'ub', hit: 'concrete' });
  m.wall(S, STONE, lv0, lv1, low, Math.max(g(S)(lv0), g(S)(lv1)) + 0.1, [], { d: 0.2 });
  louvred(m, S, lv0, lv1, Math.max(g(S)(lv0), g(S)(lv1)) + 0.1, 7.2, 0.2, fine, 0.4);
  m.block(S, STEEL, lv0 - 0.05, lv1 + 0.05, 7.2, 7.28, -0.1, 0.6, {});
  // East end with brick piers.
  const E = sized(A.move(a1, -over).turn(1), wideA);
  colonnade(m, E, fine, { from: 4.6, pitch: 2.95, count: 4, low, foot: -3.6, top: 4.35, wall: BT, reach: 2.7, width: 1 });
  facade(m, E, fine, { low: BT - 0.05, brick: BT, under: (s) => hA(...E.flat(s, 0)) - T, ground: g(E), rows: [], step: 9, wide: 1 });
  // Back of this wing, and its west gable above the louvred bay.
  wall(A.move(0, -deepA + over).turn(2), hA, { from: -28, to: -a0, step: 3.3 });
  wall(A.move(0, -deepA + over).turn(2), hA, { from: -a1, to: -a1 + 13, rows: [] });
  const W = sized(A.move(a0, -deepA + over).turn(-1), wideA);
  wall(W, hA, { ribbon: false, to: 4.2, step: 3 }); m.wall(W, BRICK, 4.2, wideA, low, BT);
  gable(m, W, fine, BT, (s) => hA(...W.flat(s, 0)) - T, wideA / 2);
  const bay = (poly: P2[], y1: number, out: P2[][] = []) => {
    const p = wound(poly), y0 = Math.max(...p.map((q) => ground.heightAt(...q))) + 0.12, foot = Math.max(y0, -3);
    m.mass(p, low, y1); m.cap(ROOF, p, y1, true);
    p.forEach((_, i) => {
      const f = Frame.edge(p, i), c = f.flat(f.len / 2, 0);
      if (f.len < 0.1 || out.some((l) => Math.abs((c[0] - l[0][0]) * (l[1][1] - l[0][1]) - (c[1] - l[0][1]) * (l[1][0] - l[0][0])) / Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) < 0.3)) return;
      m.wall(f, STONE, 0, f.len, low, foot);
      louvred(m, f, 0, f.len, foot, y1 - 0.15, 0, fine, 0.44);
      m.block(f, STEEL, -0.03, f.len + 0.03, y1 - 0.15, y1 + 0.03, -0.2, 0.4, { skip: 'lr' });
    });
  };
  // The lidar puts this bay's outer wall about a metre and a half inside the mapped line.
  const w0 = A.move(a0, -2.4).turn(-1);
  bay([w0.flat(-7, 0), w0.flat(0, 0), w0.flat(0, 3.4), w0.flat(-7, 3.4)], P0.h[0][2], [[w0.flat(-7, 0), w0.flat(0, 0)]]);

  // ---- east side of the long wing: limestone base on the slope, brick in three lengths, a tall strip of glass
  const Be = B.move(0, -over), cut0 = 13.2, cut1 = 15.2, baseY = -2.75;
  wall(Be, hB, { from: 0.6, to: cut0, stone: baseY, step: 2.9 }); wall(Be, hB, { from: -5, to: 0.6, rows: [] }); wall(Be, hB, { from: cut1, to: 30.4, stone: baseY, step: 2.9 }); wall(Be, hB, { from: 30.8, to: b1, stone: baseY, step: 3.6 });
  m.wall(Be, PANEL2, 30.4, 30.8, low, (s) => hB(...Be.flat(s, 0)) - T, [], { d: -0.13 });
  m.wall(Be, STONE, cut0, cut1, low, baseY, [], { d: -0.02 });
  m.glazing(Be, cut0, cut1, baseY, 7.3, -0.05, { cols: 2, bars: fine ? [-1.4, -0.1, 1.2, 2.5, 3.8, 5.1, 6.3] : [], frame: STEEL, glass: CLEAR, out: 0.16, ends: true });
  // Garden entrance under the slope: a stone wall standing out from the building, with a glass porch behind it.
  const porch = Be.move(9.4, 0), py = Math.max(g(porch)(5), ground.heightAt(...porch.flat(5, 3.4)));
  m.block(porch, STONE, 0, 3.2, low, -2.2, 0, 4.4, { skip: 'ub', cast: true, hit: 'concrete' });
  m.block(porch, STEEL, 3.2, 8.4, -2.9, -2.72, 0, 3.8, { cast: true });
  m.glazing(porch, 3.2, 8.2, py, -2.9, 3.4, { cols: fine ? 4 : 1, rows: fine ? 2 : 1, frame: STEEL, glass: CLEAR, ends: true });
  m.glazing(new Frame(...porch.flat(8.2, 3.4), porch.uz, -porch.ux), 0, 3.4, py, -2.9, 0, { cols: 2, rows: 2, frame: STEEL, glass: CLEAR, ends: true });
  m.mass(quad(porch, 3.2, 8.2, 0, 3.4), low, -2.75);
  if (fine) m.doors(porch, 5.7, py, 3.5, 2, STEEL, 0.95, 2.3);
  m.block(porch, PAVE, 3.2, 9, low, py, 3.4, 5.4, { skip: 'ub', hit: 'concrete' });

  // North gable and the louvred bay hung on its east half, reaching round the corner.
  const N = sized(B.move(b1, -over).turn(1), wideB), Nw = wideB;
  m.wall(N, STONE, 0, Nw, low, -2.75);
  wall(N, hB, { ribbon: false, from: 9, to: Nw, low: -2.75, step: 3 }); m.wall(N, BRICK, 0, 9, -2.75, BT);
  gable(m, N, fine, BT, (s) => hB(...N.flat(s, 0)) - T, Nw / 2);
  bay([N.flat(-0.25, 0), N.flat(7.6, 0), N.flat(7.6, 2.6), N.flat(6.9, 3.6), N.flat(5, 4.2), N.flat(-0.25, 4.2)], P9.h[0][2], [[N.flat(0, 0), N.flat(1, 0)]]);
  // A garden wall carries the stone base on beyond the corner.
  const e = Be.flat(b1 + 4.3, 0.05), far1 = Be.flat(b1 + 13, 0.05);
  lineWall(m, STONE, [e, far1], low - 0.6, -4.9, 0.4, 'Stone wall');

  // ---- west side towards Lehman Hall: a low glazed walk and the round lecture room
  const Bw = B.move(0, -deepB + over).turn(2);
  facade(m, Bw, fine, { low, brick: 5.15, under: (s) => hB(...Bw.flat(s, 0)) - T, ground: g(Bw), rows, step: 3.2, wide: 1.35, from: -b1, to: 6 });
  const G = Frame.wall(P6.p[2], P6.p[5]), gt = P6.h[0][2], gy = Math.max(g(G)(1), g(G)(G.len - 1)) + 0.08;
  m.mass(P6.p, low, gt); m.cap(ROOF, wound(P6.p), gt, true);
  m.wall(G, STONE, 0, G.len, low, gy);
  m.glazing(G, 0, G.len, gy, gt - 0.25, 0, { cols: fine ? 20 : 2, bars: fine ? [-0.5, 0.7, 2.2, 3.6] : [], frame: STEEL, glass: CLEAR, out: 0.14, ends: true, solid: [[0.3, 0.7, ['metalPanel', '#7b8682']]] });
  m.block(G, WHITE, -0.4, G.len, gt - 0.25, gt + 0.02, -0.5, 0.5, { skip: 't', cast: true });
  const gn = Frame.wall(P6.p[3], P6.p[2]);
  m.wall(gn, STONE, 0, gn.len, low, gy); m.glazing(gn, 0, gn.len, gy, gt - 0.25, 0, { cols: 2, rows: 4, frame: STEEL, glass: CLEAR, ends: true });
  if (fine) { m.doors(G, G.len - 4, gy, 0.12, 2, STEEL, 0.95, 2.3); m.doors(G, 4.2, gy, 0.12, 2, STEEL, 0.95, 2.3); }
  const pod = wound(P2.p), py1 = 5.8;
  m.mass(pod, low, py1); m.cap(ROOF, pod, py1, true);
  pod.forEach((_, i) => {
    const f = Frame.edge(pod, i), c = G.local(f.flat(f.len / 2, 0));
    if (c[1] < 0.3) return;
    m.coursed(f, PALE, 0, f.len, low, py1 + 0.45, 0, 0.75);
    m.block(f, SILL, -0.03, f.len + 0.03, py1 + 0.45, py1 + 0.56, -0.35, 0.05, { skip: 'lr' });
    if (fine) m.face(PALE, [f.at(f.len, py1 - 0.02, -0.3), f.at(0, py1 - 0.02, -0.3), f.at(0, py1 + 0.45, -0.3), f.at(f.len, py1 + 0.45, -0.3)]);
  });

  // ---- lantern on the ridge, from the lidar
  lantern(m, [16.6, -147.7], [30.6, -143.85], 1.8, (x, z) => Math.max(hA(x, z), hB(x, z)), 13.6, fine);

  // ---- rough granite blocks along the walk in front, big enough to skate; their places are a guess
  for (const [s, d, l, w, h, t] of [[-1.5, 5.6, 2.3, 0.9, 0.5, 0.1], [1.6, 6.3, 1.7, 0.8, 0.42, -0.12], [22.4, 7.2, 2.6, 0.9, 0.48, 0.06], [31.2, 7, 2.1, 0.9, 0.45, -0.08], [34, 7.8, 2.4, 0.8, 0.5, 0.1]]) {
    const [x, z] = A.flat(s, d), f = new Frame(x, z, A.ux * Math.cos(t) - A.uz * Math.sin(t), A.uz * Math.cos(t) + A.ux * Math.sin(t)), y = Math.max(ground.heightAt(x, z), ground.heightAt(...f.flat(l, 0)));
    m.curbWall(f, ROCK, 0, l, y - 1, y + h, -w, 0, 'Granite block');
  }
}
const PANEL2: Paint = ['metalPanel', '#54595a'];

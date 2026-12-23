import { Frame, Model, openEdges, painted, windows, wound, type P2, type Paint, type V3 } from './kit';
import { shutter } from './sawyer';
import type { Landmark, LandmarkContext } from './types';

const SKIN: Paint = ['metalRoof', '#85868c'], RIB: Paint = ['metalRoof', '#6b6c72'], WOOD: Paint = ['timber', '#b5703f'], INNER: Paint = ['timber', '#8a4f2b'], WHITE: Paint = ['metalPanel', '#d9dcdb'], JOINT: Paint = ['trim', '#f2f3f1'];
const BRICK: Paint = ['brickWall', '#7f4233'], BLOCK: Paint = ['blockStone', '#a19f98'], RED: Paint = ['metalPanel', '#a32a24'], BLACK: Paint = ['metalPanel', '#2c2d2f'], ROOF: Paint = ['flatRoof', '#77777a'], PAVE: Paint = ['concrete', '#bdb8ab'], DARK: Paint = ['trim', '#3d4042'], STONE: Paint = ['concrete', '#bdb8ab'];

export const rink: Landmark = {
  osmId: '1026014847', name: 'Lansing Chapman Rink',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, , , , , P5] = data.parts, low = data.base - 0.6, flat = P0.h[0][2];
  // South end of the arch, west to east. The curve is the circle that best fits the lidar points on the roof.
  const S = Frame.wall(P0.p[5], P0.p[6]), W = S.len, crown = 1.69, R = 24.98, mid = W / 2;
  const north = S.local(P5.p[1])[1], length = -north;
  const arcAt = (t: number, r = R): [number, number] => [mid + Math.sin(t) * r, crown - R + Math.cos(t) * r];
  const n = fine ? 36 : 12, turn = Math.acos((-13.4 - crown + R) / R), T = (i: number) => -turn + (2 * turn * i) / n;
  const nor = (t: number): V3 => { const a = S.at(0, 0, 0), b = S.at(Math.sin(t), Math.cos(t), 0); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
  const over = 1.3;
  for (let i = 0; i < n; i++) {
    const [s0, y0] = arcAt(T(i)), [s1, y1] = arcAt(T(i + 1)), a = nor(T(i)), b = nor(T(i + 1));
    const p: V3[] = [S.at(s0, y0, 0), S.at(s1, y1, 0), S.at(s1, y1, north), S.at(s0, y0, north)];
    m.face(SKIN, p, [a, b, b, a]); m.shade(p);
    if (Math.min(y0, y1) < -9) m.hit('concrete', p);
    if (!fine) { m.face(WOOD, [S.at(s0, y0 - 1, 0.02), S.at(s1, y1 - 1, 0.02), S.at(s1, y1, 0.02), S.at(s0, y0, 0.02)]); continue; }
    // Edge of the roof deck, then the great laminated arch below it.
    const [u0, v0] = arcAt(T(i), R - 0.35), [u1, v1] = arcAt(T(i + 1), R - 0.35), [w0, z0] = arcAt(T(i), R - 1.35), [w1, z1] = arcAt(T(i + 1), R - 1.35);
    m.face(WOOD, [S.at(u0, v0, 0), S.at(u1, v1, 0), S.at(s1, y1, 0), S.at(s0, y0, 0)]);
    m.face(INNER, [S.at(u0, v0, -0.45), S.at(u1, v1, -0.45), S.at(u1, v1, 0), S.at(u0, v0, 0)]);
    m.face(WOOD, [S.at(w0, z0, -0.45), S.at(w1, z1, -0.45), S.at(u1, v1, -0.45), S.at(u0, v0, -0.45)]);
    const under: V3[] = [S.at(w0, z0, -over), S.at(w1, z1, -over), S.at(w1, z1, -0.45), S.at(w0, z0, -0.45)];
    m.face(INNER, under); m.shade(under);
    for (let d = -1.2; d > north + 0.5; d -= 2.44) m.face(RIB, [S.at(s0, y0, d + 0.05), S.at(s1, y1, d + 0.05), S.at(s1, y1, d - 0.05), S.at(s0, y0, d - 0.05)].map((q, k): V3 => { const e = k === 0 || k === 3 ? a : b; return [q[0] + e[0] * 0.03, q[1] + e[1] * 0.03, q[2] + e[2] * 0.03]; }), [a, b, b, a]);
  }
  // End walls: white panels in a grid.
  const inside = (y: number, r = R - 0.6) => Math.sqrt(Math.max(0, r * r - (y - crown + R) ** 2));
  const endWall = (f: Frame, centre: number, d: number, base: number, wall: Paint) => {
    const k = fine ? 28 : 12, reach = inside(base), pts: [number, number][] = [];
    for (let i = 0; i <= k; i++) { const s = -reach + (2 * reach * i) / k; pts.push([centre + s, crown - R + Math.sqrt((R - 0.6) ** 2 - s * s)]); }
    for (let i = 1; i <= k; i++) { const p = [f.at(pts[i - 1][0], base, d), f.at(pts[i][0], base, d), f.at(pts[i][0], pts[i][1], d), f.at(pts[i - 1][0], pts[i - 1][1], d)]; m.face(wall, p); m.shade(p); }
    if (!fine) return;
    for (let s = -reach + 1.2; s < reach; s += 1.45) { const y = crown - R + Math.sqrt((R - 0.7) ** 2 - s * s); if (y > base + 0.2) m.block(f, JOINT, centre + s - 0.02, centre + s + 0.02, base, y, d, d + 0.03, { skip: 'btu' }); }
    for (let y = base + 2.3; y < crown - 1.4; y += 3) { const s = inside(y, R - 0.7); m.block(f, JOINT, centre - s, centre + s, y - 0.02, y + 0.02, d, d + 0.03, { skip: 'blr' }); }
  };
  endWall(S, mid, -over, flat - 0.3, WHITE);
  const back = S.turn(2);
  endWall(back, -mid, length - over, low, WHITE);
  // North edge of the roof.
  for (let i = 0; i < n; i++) { const [s0, y0] = arcAt(T(i)), [s1, y1] = arcAt(T(i + 1)), [w0, z0] = arcAt(T(i), R - 0.9), [w1, z1] = arcAt(T(i + 1), R - 0.9); m.face(WOOD, [S.at(w1, z1, north), S.at(w0, z0, north), S.at(s0, y0, north), S.at(s1, y1, north)]); }
  // Inside of the shell: keeps the skater out and the sun from leaking through.
  m.prism(null, null, [S.flat(2, -over), S.flat(W - 2, -over), S.flat(W - 2, north + over), S.flat(2, north + over)], low, -9, { hit: 'concrete' });
  // Low concrete footings where the arches land.
  for (const [f, s] of [[S.turn(-1), 0], [S.turn(1), W]] as [Frame, number][]) {
    const k = Math.round(length / 6.1);
    if (fine) for (let i = 0; i <= k; i++) { const c = (length * i) / k; m.block(f, STONE, (s ? c : -c) - 0.45, (s ? c : -c) + 0.45, low - 0.4, -12.2, (s ? W : 0) + 1.2, (s ? W : 0) + 2.3, { skip: 'u', cast: true, hit: 'concrete' }); }
  }

  // ---- low block on the west, in grey masonry
  const p = P0.p, room: P2[] = [p[0], p[1], p[2], p[4], p[5], S.flat(0, 0), p[14], p[15], p[16]], all = [room];
  m.cap(ROOF, wound(room), flat, true); m.mass(room, low, flat);
  openEdges(room, all, (f) => {
    const c = S.local(f.flat(f.len / 2, 0));
    if (c[0] > 1 && c[1] < 0.5) return;
    const g = (s: number) => ground.heightAt(...f.flat(s, 0.8)), o = f.len > 6 ? windows(f, [[-11.9, -10.5]], 4, 1.8, { floor: g, cols: 2 }) : [];
    m.wall(f, BRICK, 0, f.len, low, flat + 0.35, fine ? o : [], { frame: DARK });
    if (!fine) painted(m, f, o);
    m.block(f, BLACK, -0.04, f.len + 0.04, flat + 0.35, flat + 0.5, -0.3, 0.06, { skip: 'lr' });
  });
  // Front rooms under the porch roof.
  const face = 2.6, f0 = 8.6, f1 = W - 1.1;
  const front: P2[] = [S.flat(f0, -over), S.flat(f1, -over), S.flat(f1, face), S.flat(f0, face)];
  m.mass(front, low, flat - 0.4);
  m.wall(S, BLOCK, f0, f1, low, flat - 0.3, fine ? [{ s0: f0 + 5, s1: f0 + 9.2, y0: -13, y1: -10.6, cols: 4, bars: [-10.95], deep: 0.25 }, { s0: f0 + 10.5, s1: f0 + 11.6, y0: -11.9, y1: -10.9, deep: 0.2 }] : [], { d: face, frame: DARK });
  m.wall(S.turn(1), BLOCK, -face, 0, low, flat - 0.3, [], { d: f1 });
  m.wall(S.turn(-1), BLOCK, 0, face, low, flat - 0.3, [], { d: -f0 });
  m.wall(S, BLOCK, 0, f0, low, flat - 0.3, [], { d: -0.02 });
  if (fine) for (let i = 0; i < 20; i++) if (i !== 7 && i !== 15) m.block(S, DARK, f0 + 13.2 + i * 0.27, f0 + 13.36 + i * 0.27, -10.95, -10.72, face, face + 0.03, { skip: 'b' });

  // ---- porch: a thin black roof edged in red, on red steel posts along a curving front
  const porch: P2[] = [p[14], p[13], p[12], p[11], p[10], p[9], p[8], p[7], p[6], S.flat(0, 0)], edge = wound(porch);
  m.cap(ROOF, edge, flat, true, { cast: true });
  m.cap(BLACK, edge, flat - 0.32, false, { cast: true });
  edge.forEach((_, i) => {
    const f = Frame.edge(edge, i), c = S.local(f.flat(f.len / 2, 0));
    if (c[1] < 0.5 && c[0] > 0 && c[0] < W - 0.5) return;
    m.block(f, BLACK, -0.02, f.len + 0.02, flat - 0.02, flat + 0.12, -0.1, 0.06, { skip: 'lr', cast: true });
    m.block(f, RED, 0, f.len, flat - 0.5, flat - 0.02, -0.12, 0, { skip: 'lr', cast: true });
    if (fine) for (let s = 0.3; s < f.len; s += 0.6) m.block(f, RED, s, s + 0.05, flat - 0.5, flat - 0.02, 0, 0.05, { skip: 'btu' });
  });
  m.cap(ROOF, [S.flat(0.5, -over - 0.1), S.flat(W - 0.5, -over - 0.1), S.flat(W - 0.5, 0.05), S.flat(0.5, 0.05)], flat, true);
  const slab = (x: number, z: number) => ground.heightAt(x, z) + 0.14;
  m.paved(PAVE, porch, S, slab);
  edge.forEach((_, i) => {
    const f = Frame.edge(edge, i), a = f.flat(0, 0), b = f.flat(f.len, 0), c = S.local(f.flat(f.len / 2, 0)), k = f.flat(f.len / 2, 0);
    if (c[1] > 1 && f.len > 2) for (const [u, v] of [[a, k], [k, b]]) m.ledge([u[0], slab(...u), u[1]], [v[0], slab(...v), v[1]], 'Porch curb');
  });
  const posts: P2[] = [p[13], p[12], p[11], p[10], p[9], p[8], [(p[8][0] + p[7][0]) / 2, (p[8][1] + p[7][1]) / 2], p[7], [(p[7][0] + p[6][0]) / 2, (p[7][1] + p[6][1]) / 2]];
  const middle = S.flat(mid, 6);
  for (const [x, z] of posts) {
    const l = Math.hypot(middle[0] - x, middle[1] - z), c: P2 = [x + ((middle[0] - x) / l) * 0.22, z + ((middle[1] - z) / l) * 0.22], f = new Frame(c[0], c[1], S.ux, S.uz);
    m.block(f, RED, -0.12, 0.12, low, flat - 0.3, -0.12, 0.12, { skip: 'tu', cast: true, hit: 'concrete' });
  }
  if (fine) {
    // Picnic table and stacked benches by the wall.
    const t = S.move(f0 + 11.5, face + 1.4), y = slab(...t.flat(1, 0));
    m.block(t, INNER, 0, 1.9, y + 0.7, y + 0.75, 0.55, 1.3, { cast: true });
    for (const d of [0.05, 1.52]) { m.curbWall(t, INNER, 0, 1.9, y + 0.4, y + 0.45, d, d + 0.28, 'Bench', d > 1 ? 'f' : 'b', 'wood'); }
    for (const s of [0.25, 1.6]) m.block(t, INNER, s, s + 0.06, y, y + 0.7, 0.1, 1.75, { skip: 'u' });
  }

  // ---- machine room at the north end, lower than the map data has it
  const N = Frame.wall(P5.p[4], P5.p[3]), deep = 6.5, room2: P2[] = [N.flat(0, 0), N.flat(N.len, 0), N.flat(N.len, -deep), N.flat(0, -deep)];
  const lot = Math.max(ground.heightAt(...N.flat(4, 1)), ground.heightAt(...N.flat(N.len - 4, 1)));
  m.mass(room2, low, -9.4); m.cap(ROOF, wound(room2), -9.4, true);
  for (let i = 0; i < 4; i++) {
    const f = Frame.edge(room2, i), isFront = Math.abs(f.ux * N.ux + f.uz * N.uz - 1) < 0.01, gate = { s0: 3, s1: 7, y0: lot + 0.03, y1: Math.min(lot + 3, -7.9), deep: 0.3, empty: true };
    m.wall(f, BRICK, 0, f.len, low, -7.5, isFront && fine ? [gate] : []);
    if (isFront) shutter(m, f, gate, fine);
    m.block(f, BLACK, -0.04, f.len + 0.04, -7.5, -7.36, -0.3, 0.06, { skip: fine ? 'lr' : 'ulrb' });
    if (fine) m.face(BRICK, [f.at(f.len, -9.42, -0.25), f.at(0, -9.42, -0.25), f.at(0, -7.5, -0.25), f.at(f.len, -7.5, -0.25)]);
  }
}

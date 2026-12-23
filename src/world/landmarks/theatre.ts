import { arc, Frame, Model, outside, roofOf, wound, type Opening, type P2, type Paint, type V3 } from './kit';
import { shutter } from './sawyer';
import type { Landmark, LandmarkContext } from './types';

const STONE: Paint = ['cutStone', '#cdb88f'], CAP: Paint = ['cutStone', '#d9cbaa'], PAVE: Paint = ['cutStone', '#b8b4aa'], BRICK: Paint = ['brickWall', '#96452f'], WHITE: Paint = ['trim', '#ddd6c4'];
const STEEL: Paint = ['trim', '#3d4344'], TIMBER: Paint = ['timber', '#b8552a'], SLATS: Paint = ['timber', '#c4924f'], INSIDE: Paint = ['tintGlass', '#4b4034'], ROOF: Paint = ['flatRoof', '#b3aca0'], DARKROOF: Paint = ['flatRoof', '#5d4b41'], PANE: Paint = ['glass', '#33404a'];

export const theatre: Landmark = {
  osmId: '214111337', name: "'62 Center for Theatre and Dance",
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [, P1, P2, P3, P4, P5, P6, P7, P8, P9, P10] = data.parts, low = data.base - 0.6, q = P1.p, h1 = roofOf(P1);
  const g = (f: Frame, s: number, d = 1) => ground.heightAt(...f.flat(s, d));
  // The map outline covers an open porch in the south-west. The lidar gives the real corners there.
  const A: P2 = [-344, -95.05], B: P2 = [-327.2, -90.95], C: P2 = [-310.1, -90.5];
  const main: P2[] = [...q.slice(0, 57), C, q[59], q[60], B, A, q[71], q[72], q[73], ...q.slice(76)];
  const all = [main, ...[P2, P3, P4, P5, P6, P7, P8, P9, P10].map((p) => p.p)];
  const rim = 0.55;

  // ---- the long low body in pale stone, curved along the drive
  m.cap(ROOF, wound(main), h1, true);
  m.mass(main, low, h1);
  const w = wound(main);
  const find = (a: P2) => w.findIndex((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.02);
  const wallOf = (a: P2, b: P2) => { const i = find(a), j = find(b); return Frame.edge(main, (i + 1) % w.length === j ? i : j); };
  const special = new Map<number, Opening[]>();
  const put = (a: P2, b: P2, make: (f: Frame) => Opening[]) => { const f = wallOf(a, b), i = w.findIndex((_, k) => { const e = Frame.edge(main, k); return Math.hypot(e.ox - f.ox, e.oz - f.oz) < 0.01; }); special.set(i, make(f)); };
  const row = (f: Frame, y0: number, y1: number, step: number, half: number, cols = 2): Opening[] => { const n = Math.max(1, Math.floor((f.len - 1) / step)); return Array.from({ length: n }, (_, i) => { const s = f.len / 2 + (i - (n - 1) / 2) * step; return { s0: s - half, s1: s + half, y0, y1, cols, bars: [y1 - 0.7], deep: 0.3 }; }); };
  put(q[3], q[4], (f) => [2.2, 6.4].map((s) => ({ s0: s, s1: s + 3, y0: g(f, s) + 0.04, y1: g(f, s) + 3.6, deep: 0.35, empty: true })));
  put(q[0], q[1], (f) => row(f, 3.6, 5.8, 3.4, 0.8));
  put(q[1], q[2], (f) => row(f, -0.6, 2, 3.2, 0.7));
  put(q[8], q[9], (f) => row(f, 2.6, 5, 2.8, 0.7));
  put(q[4], q[5], (f) => row(f, 3, 5.4, 3.6, 0.8));
  put(q[73], q[72], (f) => row(f, 2.6, 5.2, 3.6, 0.7));
  put(q[13], q[14], (f) => row(f, 2.8, 5.2, 2.7, 0.8));
  put(q[14], q[15], (f) => row(f, 2.8, 5.2, 3, 0.7));
  put(q[59], q[60], () => []);
  // A strip of windows runs low along the curve beside the entrance pavilion.
  for (const [a, b] of [[42, 43], [43, 44], [44, 45], [53, 54], [54, 55]]) put(q[a], q[b], (f) => { const y = Math.max(g(f, 0.2), g(f, f.len - 0.2)) + 0.3; return [{ s0: 0.02, s1: f.len - 0.02, y0: y, y1: y + 2.3, cols: 2, deep: 0.35 }]; });
  for (let i = 0; i < w.length; i++) {
    const f = Frame.edge(main, i);
    if (f.len < 0.05 || !outside(all, f)) continue;
    const y = h1(...f.flat(f.len / 2, 0)), o = special.get(i) ?? [];
    m.wall(f, STONE, 0, f.len, low, y + rim, fine ? o : [], { frame: STEEL });
    if (!fine) { for (const k of o) if (!k.empty) m.face(PANE, [f.at(k.s0, k.y0, 0.03), f.at(k.s1, k.y0, 0.03), f.at(k.s1, k.y1, 0.03), f.at(k.s0, k.y1, 0.03)]); }
    else {
      m.block(f, CAP, -0.05, f.len + 0.05, y + rim, y + rim + 0.12, -0.35, 0.06, { skip: 'lr' });
      m.face(STONE, [f.at(f.len, y - 0.02, -0.3), f.at(0, y - 0.02, -0.3), f.at(0, y + rim, -0.3), f.at(f.len, y + rim, -0.3)]);
      m.block(f, CAP, 0, f.len, 3.05, 3.13, 0, 0.03, { skip: 'blr' });
    }
    for (const k of o) if (k.empty) shutter(m, f, k, fine);
  }
  { // Loading dock beside the garage doors.
    const f = wallOf(q[3], q[4]), y = g(f, 9.5, 1);
    m.curbWall(f, ['concrete', '#bdb8ab'], f.len - 0.9 - 3.4, f.len - 0.05, low, y + 1.05, 0, 2.6, 'Loading dock', 'f');
  }

  // ---- big theatre: a drum of stone on the south, the tall brick stage tower behind it
  const K = Frame.wall(P6.p[0], P6.p[3]), hall = P5.h[0][2], edge = 12.3, mid: P2 = [11.8, 4], R = 15;
  const ring = [[-4.2, 0], [-4.2, 8.2], [-2.6, 8.2], ...arc(mid[0], mid[1], R, Math.PI - 0.42, -0.27, fine ? 30 : 12).filter((p) => p[1] >= 0 && p[0] > -2.6), [26.4, 0]] as P2[];
  const drum = wound(ring.map(([s, d]) => K.flat(s, d))), centre = K.flat(...mid);
  m.cap(ROOF, drum, hall, true);
  m.mass(drum, 5, hall, null);
  m.prism(null, ROOF, P5.p, low, 7.35, { hit: 'concrete' });
  for (let i = 0; i < drum.length; i++) {
    const f = Frame.edge(drum, i), c = K.local(f.flat(f.len / 2, 0));
    if (c[1] < 0.2) continue;
    const curved = c[0] > -2.5 && f.len < 5 && c[1] > 0.3;
    const round = curved ? (p: V3): V3 => { const x = p[0] - centre[0], z = p[2] - centre[1], l = Math.hypot(x, z); return [x / l, 0, z / l]; } : undefined;
    m.wall(f, STONE, 0, f.len, 6.6, edge, [], { round });
    if (!fine) continue;
    m.block(f, CAP, -0.03, f.len + 0.03, edge, edge + 0.12, -0.4, 0.06, { skip: 'lr', cast: true });
    m.face(STONE, [f.at(f.len, hall - 0.02, -0.35), f.at(0, hall - 0.02, -0.35), f.at(0, edge, -0.35), f.at(f.len, edge, -0.35)]);
    m.block(f, CAP, 0, f.len, 9.6, 9.68, 0, 0.03, { skip: 'blr' });
  }
  const box = (f: Frame, depth: number): P2[] => [f.flat(0, 0), f.flat(f.len, 0), f.flat(f.len, -depth), f.flat(0, -depth)];
  const tower = (south: Frame, depth: number, y0: number, y1: number, bays: number, side: number) => {
    const poly = wound(box(south, depth)), T = 0.35;
    m.mass(poly, y0, y1 - 0.9);
    m.cap(DARKROOF, poly, y1 - 0.9, true);
    for (let i = 0; i < 4; i++) {
      const f = Frame.edge(poly, i);
      const n = f.len > (south.len + depth) / 2 ? bays : side;
      if (fine) arches(m, f, n, y0, y1);
      else { m.wall(f, BRICK, 0, f.len, y0, y1); m.block(f, WHITE, 0, f.len, y1 - 1, y1 - 0.75, 0, 0.05, { skip: 'blr' }); m.block(f, WHITE, 0, f.len, y1 - 5.9, y1 - 5.65, 0, 0.05, { skip: 'blr' }); }
      m.block(f, WHITE, -0.06, f.len + 0.06, y1, y1 + 0.12, -T, 0.08, { cast: true });
      m.face(BRICK, [f.at(f.len, y1 - 0.92, -T), f.at(0, y1 - 0.92, -T), f.at(0, y1, -T), f.at(f.len, y1, -T)]);
    }
  };
  tower(K, 14.3, 7, 22.45, 5, 3);
  // The smaller stage tower stands in the lidar and in photographs but is not in the map data.
  const small = new Frame(-339.4, -120.35, K.ux, K.uz, 20.5);
  tower(small, 11, 7, 19.05, 4, 2);
  m.block(small, DARKROOF, 7.7, 14.2, 18, 20.55, -7.3, -3.4, { skip: 'u', cast: true });

  // ---- studios and workshops at the back
  const upper = (poly: P2[], y0: number, y1: number, wall: Paint, glass: (f: Frame, i: number) => Opening[]) => {
    const p = wound(poly);
    m.mass(p, low, y1);
    m.cap(ROOF, p, y1, true);
    for (let i = 0; i < p.length; i++) {
      const f = Frame.edge(p, i), open = outside(all, f), o = glass(f, i).filter((k) => k.y0 > (open ? g(f, (k.s0 + k.s1) / 2) + 0.2 : 7.5));
      m.wall(f, wall, 0, f.len, open ? low : y0, y1 + 0.35, fine ? o : [], { frame: STEEL });
      if (!fine) for (const k of o) m.face(PANE, [f.at(k.s0, k.y0, 0.03), f.at(k.s1, k.y0, 0.03), f.at(k.s1, k.y1, 0.03), f.at(k.s0, k.y1, 0.03)]);
      if (fine) { m.block(f, CAP, -0.05, f.len + 0.05, y1 + 0.35, y1 + 0.45, -0.3, 0.06, { skip: 'lr' }); m.face(wall, [f.at(f.len, y1 - 0.02, -0.25), f.at(0, y1 - 0.02, -0.25), f.at(0, y1 + 0.35, -0.25), f.at(f.len, y1 + 0.35, -0.25)]); }
    }
  };
  // Dance studio: glass on the sides that look south and east.
  const studio: P2[] = [P3.p[0], P8.p[1], P8.p[2], P3.p[3]];
  upper(studio, 6.8, P8.h[0][2], STONE, (f) => {
    const south = -f.uz * K.uz + -f.ux * -K.ux > 0.9 || (f.ux * K.ux + f.uz * K.uz) > 0.9, east = f.ux * -K.uz + f.uz * K.ux < -0.9 || f.uz < -0.9;
    if (south) return [{ s0: 0.8, s1: f.len - 0.8, y0: 7.9, y1: 10.2, cols: 13, bars: [9.6], deep: 0.25 }];
    return Array.from({ length: Math.floor((f.len - 1) / 3.6) }, (_, i, ) => { const n = Math.floor((f.len - 1) / 3.6), s = f.len / 2 + (i - (n - 1) / 2) * 3.6; return [[-0.4, 2.2], [4.6, 9.7]].map(([y0, y1]): Opening => ({ s0: s - (east ? 1.45 : 1), s1: s + (east ? 1.45 : 1), y0, y1, cols: 2, bars: y1 > 5 ? [6.2, 8] : [1.4], deep: 0.25 })); }).flat();
  });
  upper(P7.p, 6.8, P7.h[0][2], STONE, () => []);
  // A long glass monitor lights the rooms between the theatre and the east wing.
  const mon = Frame.wall(P7.p[4], P7.p[3]), run = Math.min(mon.len, 21.7), H = 11.2;
  m.prism(['metalPanel', '#8f8d86'], null, [mon.flat(0, -4), mon.flat(run, -4), mon.flat(run, 0), mon.flat(0, 0)], 7, (x, z) => (Math.abs(mon.local([x, z])[1]) < 0.1 ? H - 1.4 : H), { cast: true, skip: 'u' });
  const rows = fine ? 18 : 1, rake = (s: number, d: number): V3 => mon.at(s, H - 1.4 * (1 + d / 4) + 0.03, d);
  m.face(['metalPanel', '#8f8d86'], [rake(0, 0), rake(run, 0), rake(run, -4), rake(0, -4)].map((p): V3 => [p[0], p[1] - 0.03, p[2]]));
  for (let i = 0; i < rows; i++) { const a = (run * i) / rows + 0.15, b = (run * (i + 1)) / rows - 0.15; m.face(PANE, [rake(a, -0.25), rake(b, -0.25), rake(b, -3.75), rake(a, -3.75)]); }
  for (const p of [P9, P10]) { m.prism(STONE, ROOF, p.p, 6.5, roofOf(p), { cast: true, hit: 'concrete', skip: 'u' }); }
  const gap = Frame.wall(P10.p[1], P10.p[0]);
  m.wall(gap, STONE, 0, gap.len, low, 7.9);

  // West wing in brick.
  const p2 = wound(P2.p), y2 = roofOf(P2);
  m.cap(ROOF, p2, y2, true); m.mass(p2, low, y2);
  p2.forEach((_, i) => {
    const f = Frame.edge(p2, i);
    if (!outside(all, f)) return;
    m.wall(f, BRICK, 0, f.len, low, 5.1, fine && f.len > 6 ? row(f, 2, 3.9, 2.6, 0.75).concat(row(f, -2.9, -0.9, 2.6, 0.75)).filter((k) => k.y0 > g(f, k.s0) + 0.3) : [], { frame: STEEL });
    m.block(f, CAP, -0.05, f.len + 0.05, 5.1, 5.24, -0.3, 0.06, { skip: 'u' });
  });
  m.prism(BRICK, ROOF, [q[73], q[74], q[75], q[76]], low, 1.25, { cast: true, hit: 'brick', skip: 'u' });

  // ---- south-west entrance: a stone block around one big window
  const W = Frame.wall(A, B), high = 9.9, floor = -0.95, w0 = 2.3, w1 = 13.4, bay = 1.2, head = 5.6;
  const block = box(W, 9.4);
  m.mass(block, low, high); m.cap(ROOF, wound(block), high, true);
  for (let i = 0; i < 4; i++) {
    const f = Frame.edge(block, i), front = Math.abs(f.ux * W.ux + f.uz * W.uz - 1) < 0.01;
    m.wall(f, STONE, 0, f.len, front || i ? low : low, high + 0.4, front && fine ? [{ s0: w0, s1: w1, y0: floor, y1: head, empty: true, deep: 0.5 }] : []);
    m.block(f, CAP, -0.05, f.len + 0.05, high + 0.4, high + 0.52, -0.35, 0.06, { skip: 'u' });
    if (fine) m.block(f, CAP, 0, f.len, 6.9, 6.98, 0, 0.03, { skip: 'blr' });
  }
  m.glazing(W, w0, w1, floor, head, bay, { cols: fine ? 9 : 1, bars: fine ? [1.45, 2.85, 4.25] : [], frame: STEEL, bar: 0.08, out: 0.12, ends: true });
  for (const [f, a] of [[W.turn(1), w1], [W.turn(-1), -w0]] as [Frame, number][]) m.glazing(f, f === undefined ? 0 : a > 0 ? -bay : 0, a > 0 ? 0 : bay, floor, head, a > 0 ? a : a, { cols: 1, rows: fine ? 4 : 1, frame: STEEL, ends: true });
  m.block(W, ['metalPanel', '#6b6f6e'], w0 - 0.15, w1 + 0.15, head, head + 0.3, 0, bay + 0.45, { cast: true });
  m.block(W, null, w0, w1, low, head, 0, bay, { hit: 'concrete', cast: true });
  if (fine) for (const s of [6, 9.7]) { m.block(W, WHITE, s - 1.15, s + 1.15, floor, 1.75, bay + 0.1, bay + 0.45, { skip: 'b' }); m.doors(W, s, floor, bay + 0.45, 2, WHITE, 1, 2.35); }
  // Its terrace follows the outline on the map; steps on the south, a ramp at the west end.
  const deck: [number, number] = [1, 12.7], out = 5.6, foot = Math.min(g(W, 4, out + 1.2), g(W, 11, out + 1.2)) + 0.02;
  m.block(W, PAVE, deck[0], deck[1] + 1.4, low, floor, 0, out, { skip: 'ub', cast: true, hit: 'concrete' });
  m.steps(W, PAVE, deck[0] + 0.2, deck[1] + 1.4, floor, foot, out, 0.4, 0.15);
  m.ledge(W.at(deck[0], floor, out), W.at(deck[1] + 1.4, floor, out), 'Terrace edge');
  const side = W.move(deck[0], 0).turn(-1), lowEnd = g(W, -6, 3) + 0.03;
  m.ramp(side, PAVE, 1.8, 3.6, floor, lowEnd, 0, 7);
  if (fine) {
    for (const d of [1.8, 3.6]) m.handrail([W.at(deck[0], floor + 0.9, d), W.at(deck[0] - 7, lowEnd + 0.9, d)], { mid: [0.35, 0.65], name: 'Ramp rail' });
    for (const s of [4.2, 11.4]) m.handrail([W.at(s, floor + 0.88, out - 0.5), W.at(s, floor + 0.88, out), W.at(s, foot + 0.88, out + 1.2), W.at(s, foot + 0.88, out + 1.6)], { mid: [0.42] });
  }

  // ---- glazed lobby whose roof climbs towards the pavilion
  const L = Frame.wall(q[58], q[57]), lobby: P2[] = [q[58], q[57], q[56], C, q[59]];
  const rise = (x: number, z: number) => 4.75 + (1.1 * L.local([x, z])[0]) / L.len;
  m.mass(lobby, low, (x, z) => rise(x, z));
  m.prism(['metalPanel', '#a7a69e'], ROOF, lobby, (x, z) => rise(x, z) - 0.3, rise, { cast: true });
  const sillY = Math.max(g(L, 0.5), g(L, L.len - 0.5)) + 0.08, n = fine ? 9 : 3;
  m.wall(L, STONE, 0, L.len, low, sillY);
  for (let i = 0; i < n; i++) {
    const a = (L.len * i) / n, b = (L.len * (i + 1)) / n, top = rise(...L.flat(a, 0)) - 0.3, t2 = rise(...L.flat(b, 0)) - 0.3;
    m.glazing(L, a, b, sillY, top, 0, { cols: 1, bars: fine ? [0.95, 2.1, 3.25] : [], frame: STEEL, bar: 0.07, out: 0.13, ends: true, glass: INSIDE });
    m.face(STEEL, [L.at(a, top, 0.02), L.at(b, top, 0.02), L.at(b, t2, 0.02), L.at(a, top, 0.02)]);
  }
  const west = Frame.wall(q[59], q[58]);
  m.wall(west, STONE, 0, west.len, low, sillY); m.glazing(west, 0, west.len, sillY, 4.4, 0, { cols: 2, rows: fine ? 4 : 1, frame: STEEL, ends: true });

  // ---- entrance pavilion: a glass box under a flared timber roof
  const V = Frame.wall(P4.p[1], P4.p[0]), top = roofOf(P4)(...V.flat(V.len / 2, -9)), porch = -1.05, a0 = 3, a1 = V.len - 3, f0 = -2.7, back = -18.2, neck = 7.05, lip = top - 0.12;
  m.cap(ROOF, wound(P4.p), roofOf(P4), true);
  m.cap(null, wound([V.flat(0, 0), V.flat(V.len, 0), V.flat(V.len, back), V.flat(0, back)]), top, true, { cast: true });
  m.mass([V.flat(a0, f0), V.flat(a1, f0), V.flat(a1, back), V.flat(a0, back)], low, neck);
  const flare: V3[][] = [
    [V.at(a0, neck, f0), V.at(a1, neck, f0), V.at(V.len, lip, 0), V.at(0, lip, 0)],
    [V.at(a0, neck, back), V.at(a0, neck, f0), V.at(0, lip, 0), V.at(0, lip, back)],
    [V.at(a1, neck, f0), V.at(a1, neck, back), V.at(V.len, lip, back), V.at(V.len, lip, 0)],
  ];
  for (const p of flare) { m.face(TIMBER, p); m.shade(p); }
  for (const [f, len, d] of [[V, V.len, 0], [V.turn(-1), 18, 0], [V.turn(1), 18, V.len]] as [Frame, number, number][]) {
    // Side frames share the corner of the front one, so shift them along to the back edge.
    const s0 = f === V ? 0 : f.local(V.flat(d ? V.len : 0, d ? 0 : back))[0];
    m.block(f, ['metalPanel', '#57493d'], Math.min(s0, s0 + len), Math.max(s0, s0 + len), lip, top + 0.2, d - 0.25, d + 0.04, { cast: true });
  }
  if (fine) {
    // Board joints in the timber, drawn as thin dark lines that fan out with the flare.
    const seam = (p: V3, r: V3, u: V3) => { const k = 0.012, lift = 0.006; m.face(['timber', '#74341a'], [[p[0] - u[0] * k, p[1] - lift, p[2] - u[2] * k], [p[0] + u[0] * k, p[1] - lift, p[2] + u[2] * k], [r[0] + u[0] * k, r[1] - lift, r[2] + u[2] * k], [r[0] - u[0] * k, r[1] - lift, r[2] - u[2] * k]]); };
    const along: V3 = [V.ux, 0, V.uz], depth: V3 = [-V.uz, 0, V.ux], mix = (a: number, b: number, t: number) => a + (b - a) * t;
    for (let i = 1; i < 40; i++) seam(V.at(mix(a0, a1, i / 40), neck, f0), V.at(mix(0, V.len, i / 40), lip, 0), along);
    for (let i = 1; i < 44; i++) { const t = i / 44, d = mix(back, f0, t), e = mix(back, 0, t); seam(V.at(a0, neck, d), V.at(0, lip, e), [-depth[0], 0, -depth[2]]); seam(V.at(a1, neck, d), V.at(V.len, lip, e), depth); }
  }
  // Glass box: narrow panes at the corners and the middle, wide ones between, timber blinds behind the upper panes.
  const stripes = (f: Frame, s: number[], d: number, wide: (i: number) => boolean) => {
    for (let i = 1; i < s.length; i++) {
      m.glazing(f, s[i - 1], s[i], porch, neck, d, { cols: 1, bars: fine ? [1.35, 2.3, 3.25, 4.2, 5.15, 6.1, 6.75] : [1.35, 4.2], frame: STEEL, bar: 0.06, out: 0.13, ends: true, glass: INSIDE });
      if (fine && wide(i)) for (let y = 1.5; y < 6.6; y += 0.19) m.face(SLATS, [f.at(s[i - 1] + 0.08, y, d + 0.045), f.at(s[i] - 0.08, y, d + 0.045), f.at(s[i] - 0.08, y + 0.12, d + 0.045), f.at(s[i - 1] + 0.08, y + 0.12, d + 0.045)]);
    }
  };
  const full = a1 - a0, slim = 0.75, broad = (full - 3 * slim) / 4;
  const cuts = [0, slim, slim + broad, slim + 2 * broad, 2 * slim + 2 * broad, 2 * slim + 3 * broad, 2 * slim + 4 * broad, full].map((s) => a0 + s);
  stripes(V, fine ? cuts : [a0, V.len / 2, a1], f0, (i) => i !== 1 && i !== 4 && i !== 7);
  const deepSide = Array.from({ length: fine ? 10 : 3 }, (_, i, ) => (i * 14.8) / (fine ? 9 : 2));
  const SW = V.move(a0, back).turn(-1), SE = V.move(a1, f0).turn(1);
  stripes(SW, deepSide.map((s) => s + 0.7), 0, (i) => i % 2 === 0);
  stripes(SE, deepSide, 0, (i) => i % 2 === 0);
  if (fine) {
    const c = V.len / 2;
    m.block(V, ['metalPanel', '#6b6f6e'], c - 2.35, c + 2.35, 1.55, 1.85, f0 + 0.1, f0 + 1.5, { cast: true });
    m.block(V, ['metalPanel', '#8a8d8b'], c - 2.2, c + 2.2, porch, 1.55, f0 + 0.13, f0 + 0.3, { skip: 'b' });
    m.doors(V, c, porch, f0 + 0.3, 4, STEEL, 1, 2.4);
  }
  m.wall(V, STONE, 0, V.len, low, 8, [], { d: back - 0.02 });
  // Broad stone steps down to the walk and the lawn.
  const lowest = Math.min(g(V, V.len / 2, 1.5), g(V, 1, 1.5)) + 0.02, stairs = 4, tread = 0.42, ends: [number, number] = [-1.6, V.len + 2.2], fall = (porch - lowest) / stairs;
  for (let k = stairs - 1; k >= 0; k--) m.block(V, PAVE, ends[0] - k * tread, ends[1] + k * tread, low, porch - k * fall, k ? -12 : back + 0.3, -0.6 + k * tread, { skip: 'ub', cast: fine, hit: k ? 'stairs' : 'concrete' });
  m.ledge(V.at(ends[0], porch, -0.6), V.at(ends[1], porch, -0.6), 'Theatre steps');
  if (fine) {
    for (const s of [V.len / 2 - 2.6, V.len / 2 + 2.6, 1]) {
      const h = 0.88, end = -0.6 + stairs * tread;
      m.handrail([V.at(s, porch + h, -1.1), V.at(s, porch + h, -0.6), V.at(s, lowest + h, end), V.at(s, lowest + h, end + 0.4)], { mid: [0.42] });
    }
    // Teak benches east of the doors.
    for (const d of [-6.2, -9]) {
      const f = V.move(V.len + 0.6, d);
      for (const e of [0.05, 0.2, 0.35]) m.block(f, SLATS, 0, 1.9, porch + 0.41, porch + 0.45, e, e + 0.12, {});
      for (const s of [0.1, 1.72]) m.block(f, SLATS, s, s + 0.08, porch, porch + 0.41, 0.06, 0.46, { skip: 'u' });
      m.block(f, null, 0, 1.9, porch, porch + 0.45, 0.05, 0.47, { cast: true, hit: 'wood' });
      m.ledge(f.at(0, porch + 0.45, 0.47), f.at(1.9, porch + 0.45, 0.47), 'Bench');
    }
  }
}

/** Brick wall with blind arches between piers, and pale bands at the cornice and where the arches spring. */
function arches(m: Model, f: Frame, n: number, y0: number, y1: number) {
  const w = f.len / n, r = Math.min(1.6, w / 2 - 0.5), spring = y1 - 5.7, D = 0.2, k = 8;
  m.face(['brickWall', '#7a3526'], [f.at(0, y0, 0), f.at(f.len, y0, 0), f.at(f.len, y1, 0), f.at(0, y1, 0)]);
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * w, a = i * w, b = a + w;
    for (const [p, q] of [[a, c - r], [c + r, b]]) {
      m.face(BRICK, [f.at(p, y0, D), f.at(q, y0, D), f.at(q, y1, D), f.at(p, y1, D)]);
      m.block(f, WHITE, p, q, spring - 0.12, spring + 0.12, D, D + 0.05, { skip: 'b' });
    }
    m.face(BRICK, [f.at(c - r, y0, 0), f.at(c - r, spring, 0), f.at(c - r, spring, D), f.at(c - r, y0, D)]);
    m.face(BRICK, [f.at(c + r, y0, D), f.at(c + r, spring, D), f.at(c + r, spring, 0), f.at(c + r, y0, 0)]);
    const at = (t: number): [number, number] => [c - r * Math.cos((t * Math.PI) / k), spring + r * Math.sin((t * Math.PI) / k)];
    for (let t = 0; t < k; t++) {
      const [s0, h0] = at(t), [s1, h1] = at(t + 1);
      m.face(BRICK, [f.at(s0, h0, D), f.at(s1, h1, D), f.at(s1, y1, D), f.at(s0, y1, D)]);
      m.face(BRICK, [f.at(s0, h0, 0), f.at(s1, h1, 0), f.at(s1, h1, D), f.at(s0, h0, D)]);
    }
  }
  m.block(f, WHITE, 0, f.len, y1 - 1, y1 - 0.76, D, D + 0.05, { skip: 'b' });
  for (const [s, l] of [[0, true], [f.len, false]] as const) m.face(BRICK, l ? [f.at(s, y0, 0), f.at(s, y0, D), f.at(s, y1, D), f.at(s, y1, 0)] : [f.at(s, y0, D), f.at(s, y0, 0), f.at(s, y1, 0), f.at(s, y1, D)]);
}

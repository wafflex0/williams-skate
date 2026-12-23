import { Frame, Model, roofOf, wound, type Opening, type P2, type Paint, type V3 } from './kit';
import type { Landmark, LandmarkContext } from './types';

const BRICK: Paint = ['brickWall', '#8f4c39'], STONE: Paint = ['cutStone', '#bdb8ab'], PAVE: Paint = ['cutStone', '#b3b0a8'];
const PALE: Paint = ['trim', '#d9d6c6'], DARK: Paint = ['trim', '#45484a'], SOFFIT: Paint = ['timber', '#c9a878'], ROOF: Paint = ['flatRoof', '#a9a9a6'];
const GLASS: Paint = ['glass', '#2c3a44'];
/** The canopy edge, the drum with its slanting rim and the tall stone fin are measured in the lidar; the glazed hall is placed from photographs. */
const FLOOR = -0.05, DRUM = { s: 9.5, d: -10.05, r: 6.6 };

export const paresky: Landmark = {
  osmId: '214110965', name: 'Paresky Center',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, P2, P3, P4, P5, P6, P7] = data.parts, low = data.base - 0.6;
  // East front, seen from Chapin Hall Drive: s runs north from the south-east corner, d is east.
  const E = Frame.wall(P7.p[1], P7.p[0]), deep = -E.local(P7.p[3])[1], top = P7.h[0][2];
  const box = (s0: number, s1: number, d0: number, d1: number): P2[] => [E.flat(s0, d0), E.flat(s1, d0), E.flat(s1, d1), E.flat(s0, d1)];

  // ---- main block and roof storeys
  const flat = [P2, P6];
  for (const q of flat) { m.cap(ROOF, wound(q.p), roofOf(q), true); m.mass(q.p, low, roofOf(q)); }
  // The lean-to beside the yard. Its outline trails off in a sliver along the wall, left out here.
  for (const q of [P0, { ...P1, p: [P1.p[0], P1.p[1], P1.p[2], P1.p[5]] }]) m.prism(PALE, ['metalRoof', '#b9bab8'], q.p, low, roofOf(q), { cast: true, hit: 'concrete', skip: 'u' });
  m.prism(BRICK, ROOF, P5.p, P2.h[0][2] - 0.1, roofOf(P5), { cast: true, skip: 'u' });
  if (fine) m.parapet(BRICK, PALE, P5.p, roofOf(P5), 0.25, 0.25);
  // Two roof planes that lean outward over strips of high windows.
  for (const q of [P3, P4]) {
    m.prism(null, null, q.p, P2.h[0][2] - 0.1, roofOf(q), { cast: true });
    m.cap(['metalRoof', '#c4bfb2'], q.p, roofOf(q), true);
    const p = wound(q.p), y0 = P2.h[0][2];
    p.forEach((_, i) => {
      const f = Frame.edge(p, i), a = roofOf(q)(...f.flat(0.01, -0.01)), b = roofOf(q)(...f.flat(f.len - 0.01, -0.01));
      m.wall(f, ['metalPanel', '#8d8f8e'], 0, f.len, y0, (s) => a + ((b - a) * s) / f.len);
      const lowTop = Math.min(a, b) - 0.35;
      if (f.len > 15 && lowTop - y0 > 1) {
        m.glazing(f, 0.3, f.len - 0.3, y0 + 0.45, lowTop, 0.02, { module: fine ? 1.5 : 60, frame: DARK });
        if (fine) m.block(f, PALE, -0.1, f.len + 0.1, a - 0.25, a + 0.02, -0.1, 0.35, { cast: true });
      }
    });
  }

  // ---- outside walls of the main block
  const eave = P2.h[0][2], rim = 0.4;
  const paneled = (f: Frame, wall: Paint, s0: number, s1: number, o: Opening[], frame = PALE) => {
    m.wall(f, wall, s0, s1, low, eave + rim, fine ? o : [], { frame });
    if (!fine) for (const q of o) m.glazing(f, q.s0, q.s1, q.y0, q.y1, 0.02, { cols: 1, frame });
  };
  const south = Frame.wall(P2.p[1], P2.p[0]), bays = [17.2, 24.6, 32];
  paneled(south, BRICK, 0, 1.2, []);
  paneled(south, STONE, 1.2, 15.2, [{ s0: 1.6, s1: 14.8, y0: 6.1, y1: 8.1, cols: 9, bars: [7.5] }]);
  paneled(south, BRICK, 15.2, south.len, [
    ...bays.map((s): Opening => ({ s0: s, s1: s + 5.4, y0: 0.35, y1: 8.15, cols: 4, bars: [1, 2.9, 4.1, 5, 7.2], deep: 0.45 })),
  ]);
  if (fine) for (const s of bays) {
    m.block(south, PALE, s, s + 5.4, 4.12, 4.98, -0.42, -0.3, { skip: 'b' });
    m.block(south, PALE, s - 0.15, s + 5.55, 8.15, 8.4, -0.1, 0.12, { cast: true });
    m.block(south, PALE, s - 0.1, s + 5.5, 0.2, 0.36, -0.05, 0.12, { skip: 'bu' });
  }
  // The south wall carries on behind the drum, glazed, below a thin wedge of roof.
  const finAt = joinWith(south, E, -deep);
  m.wall(south, BRICK, south.len - 0.05, finAt, low, eave, fine ? [{ s0: south.len + 1, s1: finAt - 0.6, y0: 0.2, y1: 7.6, cols: 4, bars: [2.6, 4.2, 5.8], deep: 0.3 }] : [], { d: -0.01, frame: PALE });
  m.prism(null, null, [P2.p[0], south.flat(finAt, 0), south.flat(finAt, -0.5), south.flat(south.len, -0.5)], low, eave, { hit: 'concrete' });
  const wedge: P2[] = [P2.p[0], P2.p[17], P2.p[16], south.flat(finAt, 0)];
  m.prism(PALE, ROOF, wedge, eave - 0.32, eave, { cast: true });
  m.prism(PAVE, PAVE, wedge, low, FLOOR - 0.03, { hit: 'concrete', skip: 'u' });

  // North, west and the short return walls: an even rhythm, no picture shows them.
  const punched = (f: Frame, first: number): Opening[] => {
    const n = Math.floor((f.len - 1.6) / 3.6), out: Opening[] = [];
    for (let i = 0; i < n; i++) {
      const s = f.len / 2 + (i - (n - 1) / 2) * 3.6;
      for (const [y0, y1] of [[first, first + 2], [5.1, 7.5]]) out.push({ s0: s - 0.9, s1: s + 0.9, y0, y1, cols: 2, bars: [y1 - 0.6], sill: true });
    }
    return out;
  };
  const p2 = wound(P2.p), p6 = wound(P6.p);
  const outer = (poly: P2[], at: P2) => poly.findIndex((a, i) => { const b = poly[(i + 1) % poly.length]; return Math.hypot((a[0] + b[0]) / 2 - at[0], (a[1] + b[1]) / 2 - at[1]) < 0.3; });
  const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (const [poly, a, b] of [[p2, P2.p[3], P2.p[4]], [p2, P2.p[4], P2.p[5]], [p6, P6.p[0], P6.p[1]], [p6, P6.p[1], P6.p[2]], [p6, P6.p[2], P6.p[3]]] as [P2[], P2, P2][]) {
    const f = Frame.edge(poly, outer(poly, mid(a, b)));
    paneled(f, BRICK, 0, f.len, f.len > 8 ? punched(f, 0.9) : []);
  }
  // Corner of the back wall by the porch.
  const back = Frame.wall(P7.p[3], P6.p[3]);
  m.wall(back, BRICK, 0, back.len, low, eave + rim);

  // West: delivery yard. Its ground lies a metre lower, so the doors open onto a raised dock.
  const west = Frame.edge(p2, outer(p2, mid(P2.p[1], P2.p[2]))), yard = west.local(P1.p[5])[0];
  const lowRoof = 5.1;
  const dock: Opening[] = [yard + 2.2, yard + 6.2].map((s) => ({ s0: s, s1: s + 2.7, y0: 0.02, y1: 3, empty: true, deep: 0.3 }));
  paneled(west, BRICK, 0, west.len, [...dock.map((q) => (fine ? q : { ...q, empty: false })), { s0: yard + 10.4, s1: yard + 11.5, y0: 0.02, y1: 2.2, empty: true, deep: 0.2 },
    ...[1, 4.6, 8.2, 11.8, 15.4, 19].map((s): Opening => ({ s0: yard + s, s1: yard + s + 2, y0: lowRoof + 0.4, y1: 7.6, cols: 2 }))]);
  if (fine) {
    for (const q of dock) m.face(DARK, [west.at(q.s0, q.y0, -0.3), west.at(q.s1, q.y0, -0.3), west.at(q.s1, q.y1, -0.3), west.at(q.s0, q.y1, -0.3)]);
    for (const q of dock) for (let k = 0; k < 9; k++) m.block(west, ['metalPanel', '#c9cbc8'], q.s0, q.s1, q.y0 + k * 0.332, q.y0 + (k + 1) * 0.332 - 0.03, -0.3, -0.25 + (k % 2) * 0.01, { skip: 'blr' });
    m.block(west, ['metalPanel', '#5a5f62'], yard + 10.4, yard + 11.5, 0.02, 2.2, -0.2, -0.15);
    for (const q of dock) m.block(west, DARK, q.s0 - 0.3, q.s1 + 0.3, 3.15, 3.3, 0, 1.6, { cast: true });
  }
  m.curbWall(west, ['concrete', '#bdb8ab'], yard + 0.4, yard + 12.4, low, 0, 0, 2.2, 'Loading dock', 'f');
  if (fine) {
    m.steps(west.move(yard + 12.4, 0).turn(1), ['concrete', '#bdb8ab'], -2.2, -0.9, 0, ground.heightAt(...west.flat(yard + 14, 1.5)), 0, 0.3, 0.17);
    for (const s of [2, 4.9, 5.9, 8.9]) m.block(west, ['paint', '#26282a'], yard + s, yard + s + 0.25, -0.75, -0.1, 2.2, 2.32, { skip: 'b' });
  }

  // ---- roof edge
  m.parapet(BRICK, PALE, P2.p, eave, rim, 0.3, (i) => { const f = Frame.edge(p2, i), c = f.flat(f.len / 2, 0); return outside(data.parts.map((q) => q.p), f, c); });
  m.parapet(BRICK, PALE, P6.p, eave, rim, 0.3, (i) => { const f = Frame.edge(p6, i), c = f.flat(f.len / 2, 0); return outside(data.parts.map((q) => q.p), f, c); });

  // ---- floor of the porch, and the broad steps around it
  const steps = 5, rise = 0.13, tread = 0.42, end = 44.6;
  const ring = (k: number) => box(-0.3 - k * tread, end, -deep, 0.3 + k * tread);
  for (let k = steps - 1; k >= 0; k--) m.prism(PAVE, PAVE, ring(k), FLOOR - k * rise - 0.9, FLOOR - k * rise, { cast: fine, hit: k ? 'stairs' : 'concrete', skip: 'u', walls: () => true });
  m.ledge(E.at(-0.3, FLOOR, 0.3), E.at(end, FLOOR, 0.3), 'Paresky steps');
  // At the north end the floor slopes down to the walk beside Sage Hall.
  const slope = 51.5, foot = ground.heightAt(...E.flat(slope, -4)) + 0.03;
  const N = E.move(end, 0).turn(1);
  m.ramp(N, PAVE, -0.3, deep, FLOOR, foot, 0, slope - end);
  if (fine) {
    const at = (s: number, d: number, y: number) => E.at(s, y, d);
    for (const s of [24.6, 27.2, 36.2, 38.8]) {
      const h = 0.88, bottom = FLOOR - steps * rise;
      m.handrail([at(s, -0.2, FLOOR + h), at(s, 0.3, FLOOR + h), at(s, 0.3 + steps * tread, bottom + h), at(s, 0.7 + steps * tread, bottom + h)], { mid: [0.42], every: 1.2 });
    }
    m.handrail([at(end, 0.15, FLOOR + 0.9), at(slope, 0.15, foot + 0.9)], { mid: [0.3, 0.6], name: 'Ramp rail' });
  }

  // ---- canopy: beams, wooden underside, and a row of openings that let sun through
  const slab = 0.34, lights = 15, d1 = -2.3, d0 = -3.6, lit: [number, number][] = [];
  const pitch = E.len / lights;
  for (let i = 0; i < lights; i++) lit.push([i * pitch + 0.45, (i + 1) * pitch - 0.45]);
  const slabBox = (s0: number, s1: number, a: number, b: number, skip: string) => {
    m.block(E, null, s0, s1, top - slab, top, a, b, { cast: true });
    m.face(ROOF, [E.at(s0, top, b), E.at(s1, top, b), E.at(s1, top, a), E.at(s0, top, a)]);
    m.face(SOFFIT, [E.at(s0, top - slab, a), E.at(s1, top - slab, a), E.at(s1, top - slab, b), E.at(s0, top - slab, b)]);
    if (fine && !skip.includes('f')) m.face(PALE, [E.at(s0, top - slab, b), E.at(s1, top - slab, b), E.at(s1, top, b), E.at(s0, top, b)]);
    if (fine && !skip.includes('b')) m.face(PALE, [E.at(s1, top - slab, a), E.at(s0, top - slab, a), E.at(s0, top, a), E.at(s1, top, a)]);
  };
  if (fine) {
    slabBox(0, E.len, -deep, d0, 'b'); slabBox(0, E.len, d1, 0, 'f');
    let s = 0;
    for (const [a, b] of [...lit, [E.len, E.len] as [number, number]]) {
      if (a > s) slabBox(s, a, d0, d1, 'fb');
      if (b > a) {
        m.sheet(GLASS, [E.at(a, top - 0.06, d1), E.at(b, top - 0.06, d1), E.at(b, top - 0.06, d0), E.at(a, top - 0.06, d0)]);
        for (const [k, l] of [[a, 1], [b, -1]]) m.face(PALE, l > 0 ? [E.at(k, top - slab, d0), E.at(k, top, d0), E.at(k, top, d1), E.at(k, top - slab, d1)] : [E.at(k, top - slab, d1), E.at(k, top, d1), E.at(k, top, d0), E.at(k, top - slab, d0)]);
      }
      s = b;
    }
    // Tapered beams under every joint.
    for (let i = 0; i <= lights; i++) {
      const c = Math.max(0.35, Math.min(E.len - 0.35, i * pitch)), a = c - 0.11, b = c + 0.11, y = top - slab, inn = -7.2, out = -0.45;
      const p: V3[][] = [
        [E.at(b, y - 0.62, inn), E.at(b, y - 0.18, out), E.at(b, y, out), E.at(b, y, inn)].reverse() as V3[],
        [E.at(a, y - 0.62, inn), E.at(a, y - 0.18, out), E.at(a, y, out), E.at(a, y, inn)],
        [E.at(a, y - 0.18, out), E.at(b, y - 0.18, out), E.at(b, y, out), E.at(a, y, out)],
        [E.at(a, y - 0.62, inn), E.at(b, y - 0.62, inn), E.at(b, y - 0.18, out), E.at(a, y - 0.18, out)],
      ];
      for (const q of p) { m.face(PALE, q); m.shade(q); }
    }
    // Shorter ribs reach out over the south end, beyond the drum.
    for (const d of [-1.9, -4.2, -6.5, -8.8, -11]) m.block(E, PALE, 0.4, 4.6, top - slab - 0.34, top - slab, d - 0.1, d + 0.1, { skip: 't', cast: true });
  } else m.block(E, PALE, 0, E.len, top - slab, top, -deep, 0);
  // Thin bright edge around the whole roof.
  m.block(E, PALE, -0.06, E.len + 0.06, top - slab - 0.1, top + 0.06, -0.02, 0.08, { cast: fine });
  m.block(E, PALE, -0.08, 0, top - slab - 0.1, top + 0.06, -deep, 0.08, { cast: fine });
  m.block(E, PALE, E.len, E.len + 0.08, top - slab - 0.1, top + 0.06, -deep, 0.08, { cast: fine });

  // ---- glazed hall below the canopy
  const w0 = 14.7, w1 = 40.6, wall = -6.6, front = -5.1, under = top - slab, bandLo = 3.35, bandHi = 5.15, leg0 = 33.6, leg1 = 35.4;
  m.mass(box(w0, w1, -deep, wall), low, under);
  m.mass(box(leg0, w1, wall - 0.1, front), low, bandHi);
  if (fine) {
    m.glazing(E, w0, w1, bandHi, under, wall, { module: 1.55, bars: [under - 1.05], frame: DARK, out: 0.12 });
    m.glazing(E, w0, leg0, FLOOR, bandLo, wall, { module: 1.55, bars: [0.75, 2.45], frame: DARK, out: 0.12 });
    for (const s of [16.4, 28.9]) { m.block(E, PALE, s - 1.25, s + 1.25, FLOOR, 2.7, wall + 0.02, wall + 0.5, { skip: 'b' }); m.doors(E, s, FLOOR, wall + 0.5, 2, PALE, 1, 2.35); }
    m.tube(PALE, E.at(23, FLOOR, wall + 0.55), E.at(23, bandLo, wall + 0.55), 0.18, 12, { cast: true, hit: 'concrete' });
  } else {
    m.glazing(E, w0, w1, bandHi, under, wall, { cols: 1, frame: DARK });
    m.glazing(E, w0, leg0, FLOOR, bandLo, wall, { cols: 1, frame: DARK });
  }
  // Pale stone band that turns down to the ground beside the last window.
  m.block(E, STONE, w0, leg0, bandLo, bandHi, wall, front, { skip: 'brf', cast: true });
  m.coursed(E, STONE, w0, leg0, bandLo, bandHi, front);
  m.coursed(E, STONE, leg0, w1, bandLo, bandHi, front);
  m.wall(E, STONE, leg0, w1, FLOOR - 0.1, bandLo, [{ s0: leg1 + 0.2, s1: w1 - 0.35, y0: 0.75, y1: 3.2, cols: 4, bars: [2.5], deep: 0.25 }], { d: front, frame: DARK });
  m.face(STONE, [E.at(leg0, FLOOR - 0.1, wall), E.at(leg0, FLOOR - 0.1, front), E.at(leg0, bandHi, front), E.at(leg0, bandHi, wall)]);
  m.face(STONE, [E.at(leg0, bandHi, front), E.at(w1, bandHi, front), E.at(w1, bandHi, wall), E.at(leg0, bandHi, wall)]);
  m.block(E, STONE, w1 - 0.3, w1, FLOOR - 0.1, bandHi, -deep, front, { skip: 'fbul' });
  // North end of the hall.
  const NE = E.move(w1, 0).turn(1);
  m.glazing(NE, -wall, deep, bandHi, under, 0, { module: fine ? 1.4 : 20, bars: [under - 1.05], frame: DARK, out: 0.12 });
  if (fine) sign(m, E, 35.2, 4.15, front);

  // ---- drum
  const n = fine ? 48 : 16, step = (Math.PI * 2) / n, drumMid = E.flat(DRUM.s, DRUM.d);
  const rim2 = (p: P2) => 12.6 - 0.107 * (p[0] - drumMid[0] + p[1] - drumMid[1]);
  const at = (t: number, r: number): P2 => E.flat(DRUM.s + Math.cos(t) * r, DRUM.d + Math.sin(t) * r);
  const seg = (i: number, r = DRUM.r) => Frame.wall(at((i + 1) * step, r), at(i * step, r));
  // Angles run from north (0) through east to south (half way). The bay of windows faces east round to south-west.
  const round = (p: V3): V3 => { const x = p[0] - drumMid[0], z = p[2] - drumMid[1], l = Math.hypot(x, z); return [x / l, 0, z / l]; };
  const g0 = Math.round((100 / 360) * n), g1 = Math.round((235 / 360) * n), side = [Math.round((52 / 360) * n), Math.round((67 / 360) * n)];
  m.prism(null, null, Array.from({ length: 24 }, (_, i) => at((i / 24) * Math.PI * 2, DRUM.r - 0.02)), low, (x, z) => rim2([x, z]), { cast: true, hit: 'brick' });
  for (let i = 0; i < n; i++) {
    const f = seg(i), glazed = i >= g0 && i < g1;
    const o: Opening[] = glazed && fine ? [{ s0: 0, s1: f.len, y0: 0.62, y1: 3.95, cols: 1, bars: [2.55], deep: 0.12 }, { s0: 0, s1: f.len, y0: 6.05, y1: 8.45, cols: 1, deep: 0.12 }]
      : fine && side.includes(i) ? [{ s0: 0.05, s1: f.len - 0.05, y0: 0.7, y1: 3.4, cols: 1, bars: [1.6], deep: 0.15 }, { s0: 0.05, s1: f.len - 0.05, y0: 5.6, y1: 8.1, cols: 1, deep: 0.15 }] : [];
    if (glazed) {
      m.wall(f, STONE, 0, f.len, low, 0.62);
      if (fine) {
        m.wall(f, PALE, 0, f.len, 0.62, 8.6, o, { d: -0.05, frame: PALE, bar: 0.09, reveal: PALE });
        m.wall(f, BRICK, 0, f.len, 8.6, under);
        // Sunshade: thin blades standing off the wall on small uprights.
        for (let y = 0.95; y < 6; y += y < 4 ? 0.52 : 0.26) m.block(f, PALE, -0.02, f.len + 0.02, y, y + 0.05, 0.12, 0.4, { skip: 'blr', cast: true });
        m.block(f, PALE, -0.025, 0.025, 0.55, 6.1, 0.05, 0.36, { skip: 'b', cast: true });
      } else m.glazing(f, 0, f.len, 0.62, 8.5, 0, { cols: 1, frame: PALE });
    } else m.wall(f, BRICK, 0, f.len, low, under, o, { frame: PALE, round });
    const ya = rim2(f.flat(0, 0)), yb = rim2(f.flat(f.len, 0));
    m.wall(f, BRICK, 0, f.len, under, (s) => ya + ((yb - ya) * s) / f.len, [], { round });
    if (fine) {
      const q = seg(i, DRUM.r - 0.32).turn(2).move(-f.len, 0), g = seg(i, DRUM.r - 0.32);
      m.face(PALE, [f.at(0, ya, 0), f.at(f.len, yb, 0), g.at(g.len, yb, 0), g.at(0, ya, 0)]);
      m.wall(q, BRICK, f.len - g.len, f.len, top, (s) => yb + ((ya - yb) * s) / f.len);
    }
  }
  m.cap(ROOF, Array.from({ length: n }, (_, i) => at(i * step, DRUM.r)), fine ? top + 0.05 : (x, z) => rim2([x, z]), true);

  // ---- tall stone fin: a doorway at the south end, then a blade running over the roof and out past the north wall
  const fin0 = -deep - 1.1, fin1 = -deep - 0.25, finTop = 11.85, head = 9.05;
  m.block(E, null, -4.6, -1.7, low, finTop, fin0, fin1, { cast: true, hit: 'concrete' });
  m.block(E, null, -1.7, 52, head, finTop, fin0, fin1, { cast: true });
  m.block(E, null, E.len - 0.6, 52, low, head, fin0, fin1, { cast: true, hit: 'concrete' });
  const F2 = E.turn(2);
  const slabs = (s0: number, s1: number, y0: number) => { m.coursed(E, STONE, s0, s1, y0, finTop, fin1); m.coursed(F2, STONE, -s1, -s0, y0, finTop, -fin0); };
  slabs(-4.6, -1.7, low); slabs(-1.7, E.len, head); slabs(E.len, 52, low);
  m.block(E, STONE, -4.6, 52, finTop - 0.01, finTop, fin0, fin1, { skip: 'ufblr' });
  m.block(E, STONE, -1.7, 4, head, finTop, fin0, fin1, { skip: 'tfblr' });
  for (const [s, f] of [[-4.6, E.turn(-1)], [-1.7, E.turn(1)], [52, E.turn(1)]] as [number, Frame][]) {
    const o = E.local(f.flat(0, 0))[0], at0 = f === E ? 0 : s === -4.6 ? -(s - o) : s - o;
    m.coursed(f, STONE, s === -4.6 ? fin0 : -fin1, s === -4.6 ? fin1 : -fin0, low, s === -1.7 ? head : finTop, at0);
  }
  // Steel struts lean from the fin onto the canopy.
  if (fine) for (let s = 19; s < E.len; s += 5.2) m.tube(PALE, E.at(s, 11.2, fin1), E.at(s, top + 0.12, -4.4), 0.1, 6, { cast: true });
  // Under the canopy the hall's back wall and the main block meet behind this line.
  m.wall(E, BRICK, w1, E.local(P7.p[3])[0], low, under, fine ? [{ s0: 42, s1: 43.1, y0: FLOOR, y1: 2.2, empty: true, deep: 0.2 }] : [], { d: -deep });
  if (fine) m.block(E, DARK, 42, 43.1, FLOOR, 2.2, -deep - 0.2, -deep - 0.14);

  // ---- roof plant
  if (fine) for (const [x, z, w, h, l] of data.spikes) m.block(new Frame(x, z, E.ux, E.uz), ['metalPanel', '#b8bab8'], -w, w, h - l - 0.2, h, -w * 0.7, w * 0.7, { cast: true, skip: 'u' });
}

/** Where wall `f` carried on meets the line at depth d on board `e`. */
function joinWith(f: Frame, e: Frame, d: number): number {
  const a = e.local(f.flat(0, 0))[1], b = e.local(f.flat(1, 0))[1];
  return (d - a) / (b - a);
}
/** Whether a wall faces open air: nothing of the building stands just in front of it. */
function outside(polys: P2[][], f: Frame, c: P2): boolean {
  const x = c[0] - f.uz * 0.4, z = c[1] + f.ux * 0.4;
  return !polys.some((p) => { let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit; });
}

/** Thin roman capitals: strokes in units of a tenth of the letter height, `t` marks the thick ones. */
type Glyph = { w: number; l: [number, number, number, number, 't'?][] };
const foot = (x: number, y: number): [number, number, number, number] => [x - 0.9, y, x + 0.9, y];
const bowl = (x: number, y0: number, y1: number, r: number): Glyph['l'] => [[x, y1, x + r * 0.6, y1], [x + r * 0.6, y1, x + r, (y0 + 3 * y1) / 4], [x + r, (y0 + 3 * y1) / 4, x + r, (3 * y0 + y1) / 4, 't'], [x + r, (3 * y0 + y1) / 4, x + r * 0.6, y0], [x + r * 0.6, y0, x, y0]];
const LETTERS: Record<string, Glyph> = {
  P: { w: 5.6, l: [[1, 0, 1, 10, 't'], foot(1, 0.15), [0, 9.85, 1, 9.85], ...bowl(1, 4.7, 9.85, 3.9)] },
  A: { w: 8, l: [[0.8, 0, 3.8, 10], [3.8, 10, 7, 0, 't'], [2, 3.6, 5.8, 3.6], foot(0.8, 0.15), foot(7, 0.15)] },
  R: { w: 7, l: [[1, 0, 1, 10, 't'], foot(1, 0.15), [0, 9.85, 1, 9.85], ...bowl(1, 5, 9.85, 3.7), [3, 5, 6.2, 0, 't'], [5.8, 0.15, 7, 0.15]] },
  E: { w: 5.8, l: [[1, 0, 1, 10, 't'], [0, 9.85, 5, 9.85], [1, 5.2, 4, 5.2], [0, 0.15, 5.2, 0.15], [5, 9.9, 5, 8.6], [5.2, 0, 5.2, 1.5]] },
  S: { w: 5.4, l: [[4.6, 8.2, 3.6, 9.7], [3.6, 9.7, 1.6, 9.7], [1.6, 9.7, 0.7, 8.2], [0.7, 8.2, 1.3, 6.4], [1.3, 6.4, 4.2, 4, 't'], [4.2, 4, 4.8, 2], [4.8, 2, 3.8, 0.3], [3.8, 0.3, 1.5, 0.3], [1.5, 0.3, 0.5, 1.9]] },
  K: { w: 7.2, l: [[1, 0, 1, 10, 't'], foot(1, 0.15), foot(1, 9.85), [1.2, 4.2, 5.6, 9.9], [2.8, 6.2, 6.4, 0, 't'], foot(5.8, 9.85), foot(6.4, 0.15)] },
  Y: { w: 7.2, l: [[0.8, 10, 3.6, 4.8, 't'], [6.2, 10, 3.6, 4.8], [3.6, 0, 3.6, 5, 't'], foot(0.8, 9.85), foot(6.2, 9.85), foot(3.6, 0.15)] },
  C: { w: 7.4, l: [[6.4, 7.6, 5, 9.6], [5, 9.6, 2.8, 9.6], [2.8, 9.6, 1, 7.4], [1, 7.6, 1, 2.6, 't'], [1, 2.6, 2.8, 0.4], [2.8, 0.4, 5, 0.4], [5, 0.4, 6.5, 2.2], [6.4, 9.6, 6.4, 7.5]] },
  N: { w: 8, l: [[1, 0, 1, 10], [1, 10, 6.6, 0, 't'], [6.6, 0, 6.6, 10], foot(1, 0.15), [0, 9.85, 1.2, 9.85], foot(6.6, 9.85)] },
  T: { w: 6.8, l: [[3.2, 0, 3.2, 10, 't'], [0.2, 9.85, 6.2, 9.85], [0.2, 9.9, 0.2, 8.4], [6.2, 9.9, 6.2, 8.4], foot(3.2, 0.15)] },
};
function sign(m: Model, f: Frame, s: number, y: number, d: number, tall = 0.42) {
  const k = tall / 10;
  let x = s;
  for (const c of 'PARESKY CENTER') {
    const g = LETTERS[c];
    for (const [a, b, e, h, t] of g?.l ?? []) m.stroke(f, ['trim', '#2b2c2d'], [x + a * k, y + b * k], [x + e * k, y + h * k], t ? 0.05 : 0.018, d + 0.02);
    x += g ? g.w * k + 0.06 : 0.26;
  }
}

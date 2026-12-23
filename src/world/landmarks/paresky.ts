import { Frame, Model, outside, roofOf, wound, type Opening, type P2, type Paint, type V3 } from './kit';
import type { Landmark, LandmarkContext } from './types';

const BRICK: Paint = ['brickWall', '#8f4c39'], STONE: Paint = ['cutStone', '#b8af9d'], SLAT: Paint = ['metalPanel', '#b9b6a8'], SCREEN: Paint = ['metalPanel', '#85847b'], PAVE: Paint = ['cutStone', '#b3b0a8'];
const PALE: Paint = ['trim', '#d9d6c6'], EDGE: Paint = ['metalPanel', '#d9dad5'], DARK: Paint = ['trim', '#45484a'], SOFFIT: Paint = ['timber', '#c9a878'], ROOF: Paint = ['flatRoof', '#a9a9a6'];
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
  // The outline of the main block takes in a corner of open canopy beside the drum. That is roof only, not building.
  const line = Frame.wall(P2.p[1], P2.p[0]), l0 = E.local(line.flat(0, 0))[1], l1 = E.local(line.flat(1, 0))[1];
  const block: P2[] = [...P2.p.slice(0, 16), line.flat((-deep - l0) / (l1 - l0), 0)];
  for (const q of [{ ...P2, p: block }, P6]) { m.cap(ROOF, wound(q.p), roofOf(q), true); m.mass(q.p, low, roofOf(q)); }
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
  // South wing, from the west: grey panels under a recessed band of windows, then three slatted bays between brick piers.
  const south = Frame.wall(P2.p[1], P2.p[0]), meet = 46.1, bays = [22.2, 29.7, 37.2], bay = 5.1, panels = 17.8, recess = 1.1;
  m.wall(south, BRICK, 0, 0.9, low, eave + 0.1);
  m.coursed(south, STONE, 0.9, panels, low + 0.9, 6.35, 0, 0.62);
  m.face(STONE, [south.at(0.9, 6.35, 0), south.at(panels, 6.35, 0), south.at(panels, 6.35, -recess), south.at(0.9, 6.35, -recess)]);
  m.face(BRICK, [south.at(0.9, 6.35, -recess), south.at(4.6, 6.35, -recess), south.at(4.6, eave, -recess), south.at(0.9, eave, -recess)]);
  m.glazing(south, 4.6, panels, 6.35, 8.7, -recess, { cols: fine ? 9 : 1, bars: fine ? [8.1] : [], frame: DARK });
  for (const [s, f] of [[0.9, south.turn(1)], [panels, south.turn(-1)]] as [number, Frame][]) {
    const l = s === 0.9 ? [0, recess] : [-recess, 0];
    m.face(BRICK, [f.at(l[0], 6.35, s === 0.9 ? 0.9 : -panels), f.at(l[1], 6.35, s === 0.9 ? 0.9 : -panels), f.at(l[1], eave, s === 0.9 ? 0.9 : -panels), f.at(l[0], eave, s === 0.9 ? 0.9 : -panels)]);
  }
  m.block(south, EDGE, -0.1, panels + 0.15, 8.68, eave + 0.12, -recess, 0.35, { cast: true });
  m.wall(south, BRICK, panels, meet, low, eave + 0.1, fine ? [{ s0: 20.7, s1: 21.6, y0: 0.05, y1: 2.3, deep: 0.3 }, { s0: 20.7, s1: 21.6, y0: 5.2, y1: 8, deep: 0.3 }, ...bays.map((s): Opening => ({ s0: s, s1: s + bay, y0: 0.25, y1: 8.65, cols: 4, bars: [2.6, 4.2, 6.5], deep: 0.35 }))] : [], { frame: PALE });
  for (const s of bays) {
    if (!fine) { m.glazing(south, s, s + bay, 0.25, 8.65, 0.03, { cols: 1, bars: [4.2, 6.5], frame: PALE }); continue; }
    m.block(south, SCREEN, s, s + bay, 4.2, 6.4, -0.33, -0.27, { skip: 'b' });
    for (const y of [0.9, 1.75, 2.6, 3.3, 3.75, 4.15, 4.5, 4.85, 5.2, 5.55, 5.9, 6.25, 6.6]) m.block(south, SLAT, s, s + bay, y, y + 0.05, 0.02, 0.26, { skip: 'lr', cast: true });
    for (let k = 0; k <= 4; k++) m.block(south, SLAT, s + (bay * k) / 4 - 0.025 * (k === 0 ? 0 : k === 4 ? 2 : 1), s + (bay * k) / 4 + 0.025 * (k === 0 ? 2 : k === 4 ? 0 : 1), 0.25, 6.65, 0, 0.24, { skip: 'b' });
  }
  m.block(south, EDGE, panels + 0.15, meet, eave + 0.02, eave + 0.12, -0.3, 0.08, { skip: 'u' });
  m.prism(null, null, [P2.p[0], south.flat(meet, 0), south.flat(meet, -0.5), south.flat(south.len, -0.5)], low, eave, { hit: 'concrete' });
  // Behind the frame the canopy carries on a little way, as far as the lidar shows it.
  const tail: P2[] = [south.flat(41.3, 0), [-123.9, -88.4], [-120.9, -84.4], E.flat(0, -deep), south.flat(meet + 1, 0)];
  m.prism(PALE, ROOF, tail, top - 0.16, top, { cast: true });
  m.prism(PAVE, PAVE, [P2.p[0], P2.p[17], P2.p[16], south.flat(meet, 0)], low, FLOOR - 0.03, { hit: 'concrete', skip: 'u' });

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
  m.parapet(BRICK, PALE, block, eave, rim, 0.3, (i) => { const f = Frame.edge(wound(block), i), c = f.flat(f.len / 2, 0); return f.ux * south.ux + f.uz * south.uz < 0.99 && outside(data.parts.map((q) => q.p), f, c); });
  m.parapet(BRICK, PALE, P6.p, eave, rim, 0.3, (i) => { const f = Frame.edge(p6, i), c = f.flat(f.len / 2, 0); return outside(data.parts.map((q) => q.p), f, c); });

  // ---- floor of the porch, and the broad steps around it
  const steps = 4, rise = 0.16, tread = 0.55, end = 44.6;
  const ring = (k: number) => box(-0.3 - k * tread, end, -deep - 1.05, 0.3 + k * tread);
  for (let k = fine ? steps - 1 : 0; k >= 0; k--) m.prism(PAVE, PAVE, ring(k), FLOOR - k * rise - 0.9, FLOOR - k * rise, { cast: fine, hit: k ? 'stairs' : 'concrete', skip: 'u', walls: () => true });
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

  // ---- canopy: a thin plate, knife-edged at the front and the south end, deeper towards the building
  const thin = 0.14, taper = 3.6, slab = 0.5, round0 = 1.3, rows = [0, -round0, -3, -taper, -deep], hall = -6.6;
  const soffit = (s: number, d: number) => top - thin - (slab - thin) * Math.max(0, Math.min(1, -d / taper, s / taper));
  const lights: [number, number][] = [], pitch = 2.95;
  for (let s = 1.5; s + 2.2 < E.len; s += pitch) lights.push([s, s + 2.2]);
  const cuts = [...new Set([0, round0, taper, E.len, ...(fine ? lights.flat() : [])])].sort((a, b) => a - b);
  const under = top - slab;
  if (!fine) { m.block(E, PALE, 0, E.len, top - 0.2, top, -deep, 0); }
  else for (let i = 1; i < cuts.length; i++) for (let j = 1; j < rows.length; j++) {
    const [a, b, c, e] = [cuts[i - 1], cuts[i], rows[j], rows[j - 1]], open = j === 2 && lights.some(([l, r]) => a > l - 0.01 && b < r + 0.01);
    if (i === 1 && j === 1) {
      // The corner by the drum turns in a curve.
      const bend = Array.from({ length: 9 }, (_, k): P2 => { const t = (k / 8) * (Math.PI / 2); return [round0 - round0 * Math.cos(t), -round0 + round0 * Math.sin(t)]; });
      for (let k = 1; k < bend.length; k++) {
        const [p, q] = [bend[k - 1], bend[k]], mid = [round0, -round0] as const;
        const lid: V3[] = [E.at(mid[0], top, mid[1]), E.at(p[0], top, p[1]), E.at(q[0], top, q[1])], lining: V3[] = [E.at(mid[0], soffit(...mid), mid[1]), E.at(q[0], top - thin, q[1]), E.at(p[0], top - thin, p[1])];
        const rim: V3[] = [E.at(p[0], top - thin - 0.03, p[1]), E.at(q[0], top - thin - 0.03, q[1]), E.at(q[0], top + 0.05, q[1]), E.at(p[0], top + 0.05, p[1])];
        m.face(ROOF, lid); m.face(SOFFIT, lining); m.face(EDGE, rim);
        for (const t of [lid, lining, rim]) m.shade(t);
      }
      continue;
    }
    if (open) {
      m.sheet(GLASS, [E.at(a, top - 0.05, e), E.at(b, top - 0.05, e), E.at(b, top - 0.05, c), E.at(a, top - 0.05, c)]);
      for (const d of [c, e]) {
        const p: V3[] = [E.at(a, soffit(a, d), d), E.at(b, soffit(b, d), d), E.at(b, top, d), E.at(a, top, d)];
        m.face(PALE, d === c ? p : [...p].reverse()); m.shade(d === c ? p : [...p].reverse());
      }
      for (const [s, first] of [[a, lights.some((l) => Math.abs(l[0] - a) < 0.01)], [b, lights.some((l) => Math.abs(l[1] - b) < 0.01)]] as [number, boolean][]) {
        if (!first) continue;
        const p: V3[] = [E.at(s, soffit(s, c), c), E.at(s, top, c), E.at(s, top, e), E.at(s, soffit(s, e), e)];
        m.face(PALE, s === a ? p : [...p].reverse()); m.shade(s === a ? p : [...p].reverse());
      }
      continue;
    }
    const lid: V3[] = [E.at(a, top, e), E.at(b, top, e), E.at(b, top, c), E.at(a, top, c)];
    m.face(ROOF, lid); m.shade(lid);
    const f = (s: number, d: number) => E.at(s, soffit(s, d), d);
    for (const t of [[f(a, c), f(b, c), f(b, e)], [f(a, c), f(b, e), f(a, e)]] as V3[][]) { m.face(SOFFIT, t); m.shade(t); }
  }
  if (fine) {
    // Exposed ribs: straight out to the front and to the south end, one across the corner.
    const rib = (p: P2, q: P2) => {
      const f = Frame.wall(E.flat(...p), E.flat(...q)), y0 = soffit(...p), y1 = soffit(...q), w = 0.09;
      const side = (d: number): V3[] => [f.at(0, y0 - 0.36, d), f.at(f.len, y1 - 0.09, d), f.at(f.len, y1 + 0.03, d), f.at(0, y0 + 0.03, d)];
      const faces: V3[][] = [side(w), side(-w).reverse(), [f.at(0, y0 - 0.36, -w), f.at(f.len, y1 - 0.09, -w), f.at(f.len, y1 - 0.09, w), f.at(0, y0 - 0.36, w)], [f.at(f.len, y1 - 0.09, w), f.at(f.len, y1 - 0.09, -w), f.at(f.len, y1 + 0.03, -w), f.at(f.len, y1 + 0.03, w)]];
      for (const k of faces) { m.face(PALE, k); m.shade(k); }
    };
    const half = (k: number) => Math.sqrt(Math.max(0, DRUM.r ** 2 - k ** 2));
    for (let i = 1; i < lights.length; i++) { const s = lights[i][0] - (pitch - 2.2) / 2; if (s > 5) rib([s, Math.abs(s - DRUM.s) < DRUM.r ? Math.max(hall, DRUM.d + half(s - DRUM.s)) : hall], [s, -0.3]); }
    for (const d of [-5.2, -7.6, -10, -12]) rib([DRUM.s - half(d - DRUM.d), d], [0.3, d]);
    rib([DRUM.s - DRUM.r * 0.72, DRUM.d + DRUM.r * 0.69], [0.6, -0.6]);
  }
  // Bright metal edge.
  m.block(E, EDGE, fine ? round0 : -0.05, E.len + 0.05, top - thin - 0.03, top + 0.05, -0.02, 0.05, { cast: fine });
  m.block(E, EDGE, -0.05, 0, top - thin - 0.03, top + 0.05, -deep, fine ? -round0 : 0.05, { cast: fine });
  m.block(E, EDGE, E.len, E.len + 0.05, top - slab, top + 0.05, -deep, 0.05, { cast: fine });

  // ---- glazed hall below the canopy
  const w0 = 14.7, w1 = 40.6, wall = hall, front = -5.1, bandLo = 3.35, bandHi = 5.15, leg0 = 33.6, leg1 = 35.4;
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
  const n = fine ? 36 : 18, step = (Math.PI * 2) / n, drumMid = E.flat(DRUM.s, DRUM.d);
  const rim2 = (p: P2) => 12.6 - 0.107 * (p[0] - drumMid[0] + p[1] - drumMid[1]);
  const at = (t: number, r: number): P2 => E.flat(DRUM.s + Math.cos(t) * r, DRUM.d + Math.sin(t) * r);
  const seg = (i: number, r = DRUM.r) => Frame.wall(at((i + 1) * step, r), at(i * step, r));
  // Angles run from north (0) through east to south (half way). The bay of windows looks south-east, with brick on both sides.
  const round = (p: V3): V3 => { const x = p[0] - drumMid[0], z = p[2] - drumMid[1], l = Math.hypot(x, z); return [x / l, 0, z / l]; };
  const g0 = Math.round((94 / 360) * n), g1 = Math.round((198 / 360) * n), side = [Math.round((62 / 360) * n)];
  m.prism(null, null, Array.from({ length: 24 }, (_, i) => at((i / 24) * Math.PI * 2, DRUM.r - 0.02)), low, (x, z) => rim2([x, z]), { cast: true, hit: 'brick' });
  for (let i = 0; i < n; i++) {
    const f = seg(i), glazed = i >= g0 && i < g1;
    const o: Opening[] = glazed && fine ? [{ s0: 0, s1: f.len, y0: 0.95, y1: 4.25, cols: 1, bars: [2.7], deep: 0.12 }, { s0: 0, s1: f.len, y0: 6.75, y1: 8.6, cols: 1, deep: 0.12 }]
      : fine && side.includes(i) ? [{ s0: 0.05, s1: f.len - 0.05, y0: 0.7, y1: 3.4, cols: 1, bars: [1.6], deep: 0.15 }, { s0: 0.05, s1: f.len - 0.05, y0: 5.6, y1: 8.1, cols: 1, deep: 0.15 }] : [];
    if (glazed) {
      m.wall(f, STONE, 0, f.len, low, 0.62);
      if (fine) {
        m.wall(f, PALE, 0, f.len, 0.62, 8.72, o, { d: -0.05, frame: PALE, bar: 0.09, reveal: PALE });
        m.wall(f, BRICK, 0, f.len, 8.72, under);
        // Sunshade: thin blades standing off the wall on small uprights.
        for (const y of [1.05, 1.95, 2.85, 3.75, 4.3, 4.6, 4.9, 5.2, 5.5, 5.8, 6.1, 6.4]) m.block(f, SLAT, -0.03, f.len + 0.03, y, y + 0.05, 0.1, 0.36, { skip: 'blr', cast: true });
        m.block(f, SCREEN, 0, f.len, 4.25, 6.75, -0.05, -0.01, { skip: 'btulr' });
        m.block(f, SLAT, -0.025, 0.025, 0.7, 6.65, 0.03, 0.33, { skip: 'b', cast: true });
      } else m.glazing(f, 0, f.len, 0.62, 8.5, 0, { cols: 1, frame: PALE });
    } else m.wall(f, BRICK, 0, f.len, low, under, o, { frame: PALE, round });
    const ya = rim2(f.flat(0, 0)), yb = rim2(f.flat(f.len, 0));
    m.wall(f, BRICK, 0, f.len, under, (s) => ya + ((yb - ya) * s) / f.len, [], { round });
    if (fine) {
      m.face(DARK, [f.at(-0.02, ya - 0.02, 0.06), f.at(f.len + 0.02, yb - 0.02, 0.06), f.at(f.len + 0.02, yb + 0.07, 0.06), f.at(-0.02, ya + 0.07, 0.06)]);
      m.face(EDGE, [f.at(-0.02, ya + 0.07, 0.06), f.at(f.len + 0.02, yb + 0.07, 0.06), f.at(f.len, yb + 0.07, -0.02), f.at(0, ya + 0.07, -0.02)]);
      const q = seg(i, DRUM.r - 0.32).turn(2).move(-f.len, 0), g = seg(i, DRUM.r - 0.32);
      m.face(PALE, [f.at(0, ya, 0), f.at(f.len, yb, 0), g.at(g.len, yb, 0), g.at(0, ya, 0)]);
      m.wall(q, BRICK, f.len - g.len, f.len, top, (s) => yb + ((ya - yb) * s) / f.len);
    }
  }
  m.cap(ROOF, Array.from({ length: n }, (_, i) => at(i * step, DRUM.r)), fine ? top + 0.05 : (x, z) => rim2([x, z]), true);

  // ---- tall stone fin: a doorway at the south end, then a blade running over the roof and out past the north wall
  const fin0 = -deep - 1.1, fin1 = -deep - 0.25, finTop = 11.85, head = 9.6;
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
  // Tie rods from the frame hold up the corner of the canopy.
  if (fine) for (const [s, d] of [[1.6, -6.4], [2.4, -10.4]]) m.tube(EDGE, E.at(-0.4, 11.1, fin1), E.at(s, top + 0.05, d), 0.035, 5, { cast: true });
  // Bicycle racks beside the frame.
  if (fine) for (let k = 0; k < 4; k++) {
    const hoop = E.move(-6.1, -11 + k * 0.85), g = ground.heightAt(...hoop.flat(0, 0)) - 0.05, pts: V3[] = [[0, 0], [0, 0.7], [0.1, 0.84], [0.65, 0.84], [0.75, 0.7], [0.75, 0]].map(([s, y]) => hoop.at(s, g + y, 0));
    for (let i = 1; i < pts.length; i++) m.tube(['trim', '#a5a8aa'], pts[i - 1], pts[i], 0.024, 6, { cast: true, hit: 'concrete' });
  }
  // Steel struts lean from the fin onto the canopy.
  if (fine) for (let s = 19; s < E.len; s += 5.2) m.tube(PALE, E.at(s, 11.2, fin1), E.at(s, top + 0.12, -4.4), 0.1, 6, { cast: true });
  // Under the canopy the hall's back wall and the main block meet behind this line.
  m.wall(E, BRICK, w1, E.local(P7.p[3])[0], low, under, fine ? [{ s0: 42, s1: 43.1, y0: FLOOR, y1: 2.2, empty: true, deep: 0.2 }] : [], { d: -deep });
  if (fine) m.block(E, DARK, 42, 43.1, FLOOR, 2.2, -deep - 0.2, -deep - 0.14);

  // ---- roof plant
  if (fine) for (const [x, z, w, h, l] of data.spikes) m.block(new Frame(x, z, E.ux, E.uz), ['metalPanel', '#b8bab8'], -w, w, h - l - 0.2, h, -w * 0.7, w * 0.7, { cast: true, skip: 'u' });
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

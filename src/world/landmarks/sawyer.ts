import { addBuilding, BuildingMeshes } from '../buildings';
import type { BuildingData } from '../data';
import { append, Frame, Model, pulledIn, roofOf, type Opening, type P2, type Paint, type V3 } from './kit';
import type { Landmark, LandmarkContext, LandmarkResult } from './types';

const SLATE: Paint = ['blockStone', '#837b6f'], CLEAR: Paint = ['tintGlass', '#8da69b'], LOBBY: Paint = ['tintGlass', '#5d625c'], WARM: Paint = ['tintGlass', '#8a6a42'], LAMP: Paint = ['trim', '#ffe2ae'], BAND: Paint = ['metalPanel', '#8b8587'], DARK: Paint = ['trim', '#3f4346'], STONE: Paint = ['cutStone', '#a9a69e'];
const BRICK: Paint = ['brickWall', '#7e3a2d'], ROOF: Paint = ['flatRoof', '#a7a6a3'], EDGE: Paint = ['metalPanel', '#cfd0cd'], PANEL: Paint = ['metalPanel', '#6f7477'];
const PANE: Paint = ['glass', '#33474e'];

/** Stetson Hall shares this outline. Its share of the parts, for whoever draws it. */
export function stetsonPart(d: BuildingData): BuildingData {
  const [P0, P1, P2, , P4, , , P7, P8, P9, P10] = d.parts;
  return { ...d, area: 900, parts: [P0, P1, P2, P7, P8, P9, P10, { ...P4, p: P4.p.slice(0, 11) }], spikes: d.spikes.filter((s) => s[0] < 85) };
}

/** The library on its own, without Stetson Hall. */
export function buildSawyer(ctx: LandmarkContext): LandmarkResult { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); }

/** The whole outline: the library in detail, the old hall as the plain building. */
export const sawyer: Landmark = {
  osmId: '214110547', name: 'Sawyer Library',
  build(ctx) {
    const r = buildSawyer(ctx), old = new BuildingMeshes(ctx.far);
    addBuilding(old, stetsonPart(ctx.data), ctx.ground);
    if (ctx.far) append(r.meshes.get('farBuilding')!, old.one);
    else {
      for (const [k, b] of old.parts) { const to = r.meshes.get(k); if (to) append(to, b); else r.meshes.set(k, b); }
      append(r.meshes.get('caster')!, old.shell);
      r.collision.push({ positions: new Float32Array(old.shell.positions), indices: new Uint32Array(old.shell.indices), surface: 'concrete' });
    }
    return r;
  },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [, , , P3, P4, , P6, , , , , P11, P12, P13] = data.parts, low = data.base - 0.6;
  const q = P4.p, h4 = roofOf(P4), h6 = roofOf(P6), h3 = roofOf(P3);
  const main = [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 0, 10, 11, 12, 13, 14].map((i) => q[i]);
  const tall = pulledIn(main, [[q[18], q[19], 0.9], [q[19], q[20], 2.6], [q[20], q[21], 1.7]]);
  const wing = pulledIn(P6.p, [[P6.p[7], P6.p[8], 1], [P6.p[6], P6.p[7], 0.7]]);
  const g = (f: Frame, s: number, d = 1) => ground.heightAt(...f.flat(s, d));

  // ---- roofs: thin plates that reach past the walls
  const plate = (poly: P2[], h: (x: number, z: number) => number, t = 0.35) => m.prism(EDGE, ROOF, poly, (x, z) => h(x, z) - t, h, { cast: true });
  plate(main, h4, 0.45); plate(P6.p, h6); plate(P3.p, h3); plate(P13.p, roofOf(P13), 0.3);
  m.mass(tall.body, low, (x, z) => h4(x, z) - 0.3);
  m.mass(wing.body, low, (x, z) => h6(x, z) - 0.2);
  m.mass(P3.p, low, (x, z) => h3(x, z) - 0.2);
  m.mass(P13.p, low, (x, z) => roofOf(P13)(x, z) - 0.2);
  // The ridge roof between the library and Stetson Hall, with a strip of glass along the top.
  m.prism(PANEL, ['metalRoof', '#9a9c9d'], P11.p, 7.8, roofOf(P11), { cast: true });
  m.prism(PANEL, ['slateRoof', '#4a4c50'], P12.p, 7.8, roofOf(P12), { cast: true });
  m.wall(Frame.wall(P12.p[1], P12.p[0]), SLATE, 0, 13.9, low, 8.5);
  const ridge = Frame.wall(P12.p[6], P12.p[5]), panes = fine ? 14 : 1, on = (s: number, d: number): V3 => { const p = ridge.flat(s, -d); return [p[0], roofOf(P12)(...p) + 0.1, p[1]]; };
  for (let i = 0; i < panes; i++) {
    const a = 0.4 + ((ridge.len - 0.8) * i) / panes, b = 0.4 + ((ridge.len - 0.8) * (i + 1)) / panes - (fine ? 0.12 : 0);
    m.face(PANE, [on(a, 0.3), on(b, 0.3), on(b, 2.2), on(a, 2.2)]);
  }

  // ---- the tall east wall: folded slate panels, each ending in a slim corner window
  const floors = [-12.1, -6.95, -1.8, 3.35, 8.5], east = tall.wall(q[19], q[20]), bays = 9, pitch = east.len / bays, fold = 0.85, pane = 1.4;
  const eave = h4(...east.flat(0, 0)) - 0.4;
  // The base course steps with the folds and stands in a strip of gravel.
  if (!fine) m.block(east, STONE, 0, east.len, low, floors[0], -0.3, fold, { skip: 'bu' });
  for (let k = 0; fine && k < bays; k++) {
    const a = k * pitch, b = a + pitch - pane, c = a + pitch, out = (f: Frame, s0: number, s1: number, d: number) => m.block(f, STONE, s0, s1, low, floors[0], -0.4, d, { skip: 'bu', cast: true, hit: 'concrete' });
    const base = Frame.wall(east.flat(a, 0), east.flat(b, fold)); out(base, 0, base.len, 0.07); out(east, b - 0.03, c + 0.07, fold + 0.07);
    { const y = (s: number, d: number): V3 => { const p = east.flat(s, d); return [p[0], ground.heightAt(...p) + 0.03, p[1]]; }; m.face(['gravel', '#8f8a80'], [y(a, 1.9), y(c, 1.9), y(c, -0.2), y(a, -0.2)]); }
  }
  for (let k = 0; k < bays; k++) {
    const s0 = k * pitch, s1 = s0 + pitch - pane, s2 = s0 + pitch, panel = Frame.wall(east.flat(s0, 0), east.flat(s1, fold)), side = Frame.wall(east.flat(s2, fold), east.flat(s2, 0));
    // Two places where the slate gives way to a wider group of windows.
    const wide = [...([1, 2].includes(k) ? [[floors[2], floors[3]]] : []), ...(k === 4 ? [[floors[1], floors[2]]] : [])];
    m.wall(panel, SLATE, 0, panel.len, floors[0], eave, fine ? wide.map(([a, b]) => ({ s0: panel.len - 1.35, s1: panel.len - 0.02, y0: a + 0.12, y1: b - 0.14, bars: [a + 1.1, b - 1.1], deep: 0.1 })) : [], { frame: DARK, glass: CLEAR });
    if (fine) for (const [a, b] of wide) for (const y of [a + 1.1, b - 1.1]) m.block(panel, DARK, panel.len - 1.4, panel.len, y, y + 0.05, 0.02, 0.3, { skip: 'b', cast: true });
    if (!fine) {
      m.face(PANE, [east.at(s1, floors[0], fold), east.at(s2, floors[0], fold), east.at(s2, eave, fold), east.at(s1, eave, fold)]);
      m.wall(side, DARK, 0, side.len, floors[0], eave);
      continue;
    }
    for (let i = 0; i < 4; i++) {
      const a = floors[i] + (i ? 0.1 : 0), b = i === 3 ? eave : floors[i + 1] - 0.1, bars = [a + 1, b - 1];
      m.glazing(east, s1, s2, a, b, fold - 0.05, { cols: 1, bars, frame: DARK, glass: CLEAR, bar: 0.05, out: 0.09, ends: true });
      m.glazing(side, 0, side.len, a, b, -0.02, { cols: 1, bars, frame: DARK, glass: CLEAR, bar: 0.05, out: 0.05 });
      // Paired sunshade fins at every cross bar.
      for (const y of bars) for (const e of [0, 0.16]) m.block(east, DARK, s1 - 0.08, s2 + 0.2, y + e, y + e + 0.045, fold + 0.02, fold + 0.36, { skip: 'b', cast: true });
      if (!i) continue;
      for (const y of [-0.13, 0.03]) m.block(panel, BAND, 0, panel.len, floors[i] + y, floors[i] + y + 0.1, 0, 0.1, { skip: 'blr', cast: true });
      m.block(east, BAND, s1 - 0.05, s2 + 0.14, floors[i] - 0.14, floors[i] + 0.14, -0.05, fold + 0.2, { skip: 'b', cast: true });
    }
  }
  // Slatted underside of the roof where it reaches out over the wall.
  const rim = Frame.wall(q[20], q[19]), under = (sIn: number, d: number) => h4(...rim.flat(sIn, d)) - 0.45;
  m.face(['metalPanel', '#a9a59c'], [rim.at(0, under(0, -2.7) - 0.005, -2.7), rim.at(rim.len, under(rim.len, -2.7) - 0.005, -2.7), rim.at(rim.len, under(rim.len, 0) - 0.005, 0), rim.at(0, under(0, 0) - 0.005, 0)]);
  if (fine) for (let d = -2.6; d < -0.1; d += 0.21) {
    const y0 = under(0, d), y1 = under(rim.len, d), t = 0.05, w = 0.07, L = rim.len;
    m.face(EDGE, [rim.at(0, y0 - t, d), rim.at(L, y1 - t, d), rim.at(L, y1 - t, d + w), rim.at(0, y0 - t, d + w)]);
    m.face(EDGE, [rim.at(0, y0 - t, d + w), rim.at(L, y1 - t, d + w), rim.at(L, y1, d + w), rim.at(0, y0, d + w)]);
  }
  // Glazed corner beside it, floor to roof.
  const lobby = tall.wall(q[20], q[21]), eaveL = h4(...lobby.flat(0, 0)) - 0.4, gl = Math.max(g(lobby, 1), g(lobby, lobby.len - 1)) + 0.1;
  m.wall(lobby, STONE, 0, lobby.len, low, gl);
  m.glazing(lobby, 0, lobby.len, gl, eaveL, 0, { cols: fine ? 8 : 2, bars: [...floors.slice(1, 4), ...(fine ? floors.slice(0, 4).map((y) => y + 2.6) : [])], frame: EDGE, bar: 0.05, out: 0.12, ends: true, glass: LOBBY });
  if (fine) {
    // Lit ceilings and a warm ground floor behind the glass.
    m.face(WARM, [lobby.at(0.05, gl + 0.05, 0.03), lobby.at(lobby.len - 0.05, gl + 0.05, 0.03), lobby.at(lobby.len - 0.05, gl + 1.5, 0.03), lobby.at(0.05, gl + 1.5, 0.03)]);
    for (const y of [...floors.slice(1, 4), eaveL]) for (let k = 0; k < 6; k++) { const s = 0.5 + k * (lobby.len / 6); m.face(LAMP, [lobby.at(s, y - 0.62, 0.04), lobby.at(s + 1.2, y - 0.5, 0.04), lobby.at(s + 1.2, y - 0.44, 0.04), lobby.at(s, y - 0.56, 0.04)]); }
    for (const y of floors.slice(1, 4)) m.block(lobby, BAND, 0, lobby.len, y - 0.14, y + 0.14, 0.02, 0.2, { skip: 'blr' });
    for (const s of [0.25, 0.5, 0.75]) m.tube(EDGE, lobby.at(lobby.len * s, gl - 0.3, 0.42), lobby.at(lobby.len * s, eaveL, 0.42), 0.085, 10, { cast: true });
    m.doors(lobby, lobby.len - 2.3, gl, 0.14, 2, EDGE, 0.95, 2.3);
  }
  m.prism(STONE, STONE, [lobby.flat(-0.3, 0), lobby.flat(lobby.len + 0.2, 0), lobby.flat(lobby.len + 0.2, 2.4), lobby.flat(-0.3, 2.4)], low, gl - 0.02, { hit: 'concrete', cast: fine, skip: 'u' });

  // ---- plain slate walls with slim windows in regular bays; the north and west sides are not in any picture
  const slate = (f: Frame, y1: number, rows: number[], step = 3.7, half = 0.65, gates: Opening[] = []) => {
    const n = Math.floor((f.len - 1.2) / step), o: Opening[] = [...gates];
    for (let i = 0; i < n; i++) for (let r = 1; r < rows.length; r++) {
      const s = f.len / 2 + (i - (n - 1) / 2) * step, w: Opening = { s0: s - half, s1: s + half, y0: rows[r - 1] + 0.35, y1: rows[r] - 0.3, bars: [rows[r - 1] + 1.2, rows[r] - 1.2], deep: 0.3 };
      if (w.y1 < y1 - 0.2 && w.y0 > g(f, s) + 0.1 && !gates.some((k) => k.s0 < w.s1 + 0.2 && k.s1 > w.s0 - 0.2 && k.y1 > w.y0)) o.push(w);
    }
    m.wall(f, SLATE, 0, f.len, low, y1, fine ? o : [], { frame: DARK });
    if (fine) for (const y of rows.slice(1, -1)) m.block(f, BAND, 0, f.len, y - 0.1, y + 0.1, 0, 0.07, { skip: 'blr' });
    else for (const k of o) if (!k.empty) m.face(PANE, [f.at(k.s0, k.y0, 0.03), f.at(k.s1, k.y0, 0.03), f.at(k.s1, k.y1, 0.03), f.at(k.s0, k.y1, 0.03)]);
  };
  slate(Frame.wall(P13.p[3], P13.p[2]), 4.7, [-11.3, -7.2, -3.1, 1, 4.9]);
  const upper = tall.wall(q[15], q[16]);
  m.wall(upper, PANEL, 0, upper.len, 4.6, 8.3);
  m.glazing(upper, 0.5, upper.len - 0.5, 5.6, 7.9, 0.02, { module: fine ? 1.85 : 50, frame: DARK });
  m.wall(Frame.wall(q[16], P13.p[3]), SLATE, 0, 2.3, low, 4.7);
  // North, towards the parking lot: two garage doors at the level of the asphalt.
  const north = tall.wall(q[16], q[17]), lot = g(north, 6, 1.5), T = 0.45;
  const gates: Opening[] = [3.2, 7.4].map((s) => ({ s0: s, s1: s + 3.2, y0: lot + 0.02, y1: lot + 3.7, deep: 0.35, empty: true }));
  slate(north, 8.4, floors, 3.8, 0.7, gates);
  for (const k of gates) shutter(m, north, k, fine);
  // Brick stair walls that rise through the roof here.
  for (const s of [north.len - 11.2, north.len - 6.6]) m.block(north, BRICK, s, s + T, low, 9.55, -6.5, 0.2, { skip: 'u', cast: true, hit: 'brick' });
  slate(tall.wall(q[17], q[18]), 8.4, floors, 3.7, 0.6);
  slate(tall.wall(q[18], q[19]), 8.6, floors, 3.2, 0.5);
  // Where the roof stands above the lower wings.
  for (const [a, b] of [[21, 22], [22, 23], [23, 24], [24, 25], [25, 26], [33, 34], [12, 13], [11, 12], [13, 14], [14, 15], [35, 36], [34, 35], [36, 37]]) {
    const f = tall.wall(q[a], q[b]), y = h4(...f.flat(f.len / 2, 0)) - 0.4;
    m.wall(f, PANEL, 0, f.len, 4.8, y);
    if (f.len > 6) m.glazing(f, 0.4, f.len - 0.4, 6.1, y - 0.35, 0.02, { module: fine ? 1.5 : 50, frame: DARK });
  }

  // ---- south wing: three floors of glass behind sunshades
  const south = wing.wall(P6.p[7], P6.p[8]), top6 = h6(...south.flat(0, 0)) - 0.35, levels = [-7.35, -3.1, 1.15];
  m.wall(south, STONE, 0, south.len, low, levels[0]);
  m.glazing(south, 0, south.len, levels[0], top6, 0, { cols: fine ? 18 : 2, bars: fine ? levels.flatMap((y) => [y + 0.95, y + 3]) : [], frame: DARK, out: 0.12, solid: levels.slice(1).map((y): [number, number, Paint] => [y - 0.55, y + 0.15, BAND]), ends: true });
  if (fine) {
    for (let i = 0; i <= 9; i++) m.block(south, EDGE, (south.len * i) / 9 - 0.05, (south.len * i) / 9 + 0.05, levels[0] - 0.2, top6, 0.12, 0.75, { skip: 'btu', cast: true });
    for (const y of levels) for (const dy of [2.55, 3, 3.45]) m.block(south, EDGE, 0, south.len, y + dy, y + dy + 0.045, 0.3, 0.72, { cast: true });
  }
  const eastWing = wing.wall(P6.p[6], P6.p[7]);
  slate(eastWing, h6(...eastWing.flat(0, 0)) - 0.3, [-11.6, -7.35, -3.1, 1.15, 5.7], 3.5, 0.65);
  for (const [a, b] of [[4, 5], [5, 6]]) { const f = wing.wall(P6.p[a], P6.p[b]); m.wall(f, SLATE, 0, f.len, low, 5.4); }

  // ---- stair tower between two brick walls, glazed at the end
  const end = Frame.wall(q[30], q[29]), reach = 27.2, high = 9.5, w1 = 4.35, foot = g(end, 2);
  for (const [a, b] of [[-0.05, T], [w1 - T, w1]]) {
    m.block(end, BRICK, a, b, low, high, -reach, 0.02, { skip: 'u', cast: true, hit: 'brick' });
    if (fine) m.block(end, STONE, a - 0.04, b + 0.04, high, high + 0.08, -reach, 0.06, { skip: 'u' });
  }
  const inner = Frame.wall(q[33], q[32]);
  m.block(inner, BRICK, 0, inner.len, 5, high, -T, 0.02, { skip: 'u', cast: true });
  if (fine) m.block(inner, STONE, 0, inner.len, high, high + 0.08, -T - 0.04, 0.06, { skip: 'u' });
  m.block(end, null, T, w1 - T, low, 8.6, -5, -0.35, { hit: 'concrete', cast: true });
  m.cap(ROOF, [end.flat(T, -reach), end.flat(w1 - T, -reach), end.flat(w1 - T, -0.35), end.flat(T, -0.35)], 8.6, true);
  m.glazing(end, T, w1 - T, foot, 8.6, -0.35, { cols: fine ? 3 : 1, bars: fine ? [-4.9, -3.4, -0.8, 0.7, 3.3, 4.8, 6.7] : [-3.4, 0.7, 4.8], frame: DARK, bar: 0.08, out: 0.14 });
  if (fine) for (let y = foot + 3.1; y < 8.4; y += 0.68) m.block(end, EDGE, T, w1 - T, y, y + 0.05, -0.12, 0.28, { skip: 'lr', cast: true });

  // ---- west wing beside Stetson Hall
  const p3 = P3.p, sw = Frame.wall(p3[1], p3[0]), ww = Frame.wall(p3[2], p3[1]), link = Frame.wall(p3[3], p3[2]);
  const glassWall = (f: Frame, y: number[], cols: number) => {
    const y0 = Math.max(g(f, 0.3), g(f, f.len - 0.3)) + 0.2;
    m.wall(f, STONE, 0, f.len, low, y0);
    m.glazing(f, 0.05, f.len - 0.05, y0, 5.2, 0, { cols: fine ? cols : 1, bars: fine ? y.map((v) => v - 1.2) : [], frame: DARK, out: 0.14, solid: y.map((v): [number, number, Paint] => [v - 0.3, v + 0.25, BAND]), ends: true });
  };
  glassWall(sw, [-2.6, 1.3], 5);
  glassWall(link, [0.9], 7);
  slate(ww, 5.2, [-5, -1.6, 1.8, 5.6], 3.4, 0.6);
  if (fine) for (const y of [-0.2, 3.4]) m.block(link, EDGE, 0, link.len, y, y + 0.06, 0.1, 0.7, { cast: true });

  // ---- slate garden walls: one runs out from the west wing, one curves away from the door of the glazed corner
  const run = Frame.wall(sw.flat(0, 0), sw.flat(0, 9.2)), top = -5.15;
  m.curbWall(run, SLATE, 0, 9.2, low, top, -0.25, 0.25, 'Slate wall');
  if (fine) m.block(run, STONE, -0.05, 9.25, top - 0.09, top + 0.004, -0.3, 0.3);
  const from: P2 = [141.6, -82.4], bend: P2 = [151.6, -77.5], to: P2 = [152.4, -58], t = 0.26, curve: P2[] = [];
  for (let i = 0; i <= 11; i++) { const u = i / 11, w = (k: 0 | 1) => (1 - u) ** 2 * from[k] + 2 * u * (1 - u) * bend[k] + u * u * to[k]; curve.unshift([w(0), w(1)]); }
  for (let i = 1; i < curve.length; i++) {
    const f = Frame.wall(curve[i], curve[i - 1]), ya = ground.heightAt(...curve[i]) + 0.56, yb = ground.heightAt(...curve[i - 1]) + 0.56, b = low - 2, o = -0.05, L = f.len + 0.05;
    const faces: V3[][] = [
      [f.at(o, b, t), f.at(L, b, t), f.at(L, yb, t), f.at(o, ya, t)], [f.at(L, b, -t), f.at(o, b, -t), f.at(o, ya, -t), f.at(L, yb, -t)], [f.at(o, ya, t), f.at(L, yb, t), f.at(L, yb, -t), f.at(o, ya, -t)],
      ...(i === curve.length - 1 ? [[f.at(0, b, -t), f.at(0, b, t), f.at(0, ya, t), f.at(0, ya, -t)]] : []), ...(i === 1 ? [[f.at(L, b, t), f.at(L, b, -t), f.at(L, yb, -t), f.at(L, yb, t)]] : []),
    ];
    for (const p of faces) { m.face(SLATE, p); m.shade(p); m.hit('concrete', p); }
    // Rough flat stones along the top, uneven at the sides.
    if (fine) for (let k = 0; k < 4; k++) { const a = (f.len * k) / 4, e = ((i * 7 + k * 3) % 5) * 0.018, c = (s: number) => ya + ((yb - ya) * s) / f.len; m.block(f, ['blockStone', ['#6b6a66', '#77756f', '#5f5e5b'][(i + k) % 3]], a + 0.01, a + f.len / 4 - 0.01, c(a + f.len / 8) - 0.09, c(a + f.len / 8) + 0.004, -t - 0.03 - e, t + 0.03 + e, { skip: 'u' }); }
    for (const d of [t, -t]) m.ledge(f.at(0, ya, d), f.at(L, yb, d), 'Slate wall');
  }

  // ---- roof plant
  if (fine) for (const [x, z, w, y, l] of data.spikes) if (x > 85 && w < 3) m.block(new Frame(x, z, north.ux, north.uz), ['metalPanel', '#b4b7b6'], -w / 2, w / 2, y - l - 0.2, y, -w / 2, w / 2, { cast: true, skip: 'u' });
}

/** Roll-up door in an opening that was left empty. */
export function shutter(m: Model, f: Frame, q: Opening, fine: boolean, paint: Paint = ['metalPanel', '#b9bcbb'], slats = 8) {
  const d = -(q.deep ?? 0.22);
  m.face(fine ? DARK : paint, [f.at(q.s0, q.y0, fine ? d : 0.03), f.at(q.s1, q.y0, fine ? d : 0.03), f.at(q.s1, q.y1, fine ? d : 0.03), f.at(q.s0, q.y1, fine ? d : 0.03)]);
  if (!fine) return;
  const h = (q.y1 - q.y0) / slats;
  for (let k = 0; k < slats; k++) m.block(f, paint, q.s0, q.s1, q.y0 + k * h, q.y0 + (k + 1) * h - 0.025, d, d + 0.05, { skip: 'blr' });
}

import { BuildingMeshes, addBuilding } from '../buildings';
import { MeshBuilder } from '../geometry';
import { append } from './kit';
import { addTo, GLASS, Kit, mat, quad, type Elevation, type P, type V } from './masonry';
import { awning, board, BRONZE, brackets, chimney, corners, cornice, CREAM, DARK, downpipe, face, flat, gable, glazed, ground, group, lamp, leaf, MEMBRANE, plate, shopfront, slab, small, SOFFIT, solar, solid, spread, STEEL, STONE, TAR, teeth, unit, vent, WHITE, win, type WindowLook } from './shops';
import type { Landmark } from './types';

const CLAP = mat('clapboard', '#ece8de'), SHINGLE = mat('slateRoof', '#6d6f6a'), TAN = mat('slateRoof', '#9a9384'), COPPER = mat('metalRoof', '#6f9482');
const wood: WindowLook = { frame: WHITE, casing: WHITE, panes: 0 };

/** 18: white clapboard house, gable to the lawn, with a wooden stair and landing at its side door. */
export const spring18: Landmark = {
  osmId: '214110783', name: '18 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -25.33, 133.17, 15.4), BRICK = mat('brickWall', '#8a4f3c'), GREY = mat('trim', '#83888a'), FOOT = -2, FLOOR = 0.85, S = 15.1, E = 9.7, X = 11.9, R = 5.25, TOP = 9.08;
    const plinth = (f: Elevation) => { if (!k.far) { f.bar(BRICK, 0, f.length, FOOT, 0.45, 0, 0.03); f.bar(WHITE, 0, f.length, 0.45, 0.72, 0, 0.05); } };
    const f = face(k, 'west', 0, 0.2, S);
    for (const [i, s] of spread(0.3, 14.6, 5).entries()) { win(f, s, 4.45, 0.95, 1.65, wood); if (i !== 2) win(f, s, 1.4, 0.95, 1.8, wood); }
    solid(f, 7.45, 1.05, 0.3, 2.3, { paint: mat('trim', '#3c4a44'), casing: WHITE, light: true });
    f.sheet(CLAP, quad(0, FOOT, f.length, 6.7)); corners(f, 0.7, 6.5, WHITE); plinth(f);
    if (!k.far) { f.bar(WHITE, 0, f.length, 6.25, 6.6, 0, 0.05); slab(k, SHINGLE, WHITE, [f.at(6.4, 2.85, 0.85), f.at(8.5, 2.85, 0.85), f.at(8.5, 3.2, 0), f.at(6.4, 3.2, 0)]); for (const s of [6.55, 8.35]) f.strip(WHITE, [[s, 2.3], [s, 2.8]], 0.1, 0, 0.6); }
    k.box(STONE, -1.1, 0, 7, 8.4, FOOT, 0.24, { solid: 'concrete' });
    // South gable, seen from the street over the lawn.
    const g = face(k, 'south', S, 0, X);
    group(g, 1.85, 1.35, 2.1, 1.9, 2, wood); solid(g, 5.35, 1.0, FLOOR, 2.15, { paint: WHITE, casing: WHITE, light: true });
    for (const s of [1.7, 5.4, 7.6]) win(g, s, 4.45, 0.95, 1.65, wood);
    win(g, 8.6, 1.5, 0.95, 1.7, wood); win(g, R, 7.15, 0.75, 1.05, wood);
    g.sheet(CLAP, [[0, FOOT], [X, FOOT], [X, 5.95], [E, 6.65], [R, TOP - 0.1], [0, 6.65]]); corners(g, 0.7, 5.9, WHITE); plinth(g);
    const n = face(k, 'north', 0.2, 0, X);
    for (const s of [X - 2.4, X - 6.2]) { win(n, s, 1.5, 0.95, 1.7, wood); win(n, s, 4.45, 0.95, 1.65, wood); } win(n, X - R, 7.15, 0.75, 1.05, wood);
    n.sheet(CLAP, [[0, FOOT], [X, FOOT], [X, 6.65], [X - R, TOP - 0.1], [X - E, 6.65], [0, 5.95]]); corners(n, 0.7, 5.9, WHITE); plinth(n);
    const e = face(k, 'east', X, 0.2, S); for (const s of spread(0.4, 14.4, 4)) { win(e, s, 1.4, 0.95, 1.7, wood); win(e, s, 4.0, 0.9, 1.4, wood); }
    e.sheet(CLAP, quad(0, FOOT, e.length, 6.05)); plinth(e);
    gable(k, TAN, WHITE, 'b', -0.15, S + 0.35, R, TOP, [5.45, 6.6], [4.5, 6.78]);
    slab(k, mat('metalRoof', '#a9afb0'), WHITE, [[E, 6.8, 0], [E, 6.8, S + 0.2], [X + 0.25, 5.97, S + 0.2], [X + 0.25, 5.97, 0]]);
    chimney(k, BRICK, STONE, 4.6, 13.9, 0.6, 0.6, 8.6, 10.1);
    // The side stair: landing at the door, steps down towards the street.
    const a0 = 3.7, a1 = 6.7, b0 = S, b1 = S + 1.85, low = k.ground(1.6, S + 1);
    k.box(GREY, a0, a1, b0, b1, FLOOR - 0.12, FLOOR, { bottom: true });
    if (!k.far) { const w = face(k, 'south', b1 - 0.05, a0, a1); w.bar(WHITE, 0, w.length, FLOOR - 0.42, FLOOR - 0.12, 0, 0.05); for (const s of spread(0, 3, 3)) w.bar(CREAM, s - 0.42, s + 0.42, low - 0.2, FLOOR - 0.46, -0.03, 0); for (const s of [0.05, 1, 2, 2.95]) w.bar(WHITE, s - 0.06, s + 0.06, low - 0.3, FLOOR - 0.4, 0, 0.05); }
    k.block([[a0, b0], [a0, b1], [a1, b1], [a1, b0]], FOOT, FLOOR, 'stairs');
    const count = Math.max(4, Math.round((FLOOR - low) / 0.18)), rise = (FLOOR - low) / count, run = k.steps(GREY, [a0, (b0 + b1) / 2], [-1, 0], b1 - b0 - 0.1, FLOOR, count, rise, 0.29);
    // Boarded rail on the outside, a pipe along the wall.
    if (!k.far) {
      const t = 0.95, d = b1 - 0.02, bottom = a0 - run, y = low + rise;
      for (const [q, z] of [[d, 1], [d - 0.07, -1]]) { k.poly(WHITE, [[a0, FLOOR, q], [a1, FLOOR, q], [a1, FLOOR + t, q], [a0, FLOOR + t, q]], [0, 0, z]); k.poly(WHITE, [[bottom, y - 0.05, q], [a0, FLOOR - 0.05, q], [a0, FLOOR + t, q], [bottom, y + t, q]], [0, 0, z]); }
      const cap = (p: V, q: V) => k.poly(WHITE, [[p[0], p[1], p[2] - 0.11], [q[0], q[1], q[2] - 0.11], [q[0], q[1], q[2] + 0.05], [p[0], p[1], p[2] + 0.05]], [0, 1, 0]);
      cap([a0, FLOOR + t, d], [a1, FLOOR + t, d]); cap([bottom, y + t, d], [a0, FLOOR + t, d]);
      k.block([[a0, d - 0.08], [a0, d], [a1, d], [a1, d - 0.08]], FLOOR, FLOOR + t);
      k.ledge('Stair rail', [bottom, y + t, d - 0.04], [a0, FLOOR + t, d - 0.04]); k.ledge('Stair rail', [a0, FLOOR + t, d - 0.04], [a1, FLOOR + t, d - 0.04]);
      k.handrail(WHITE, [[bottom, y + 0.85, b0 + 0.12], [a0, FLOOR + 0.85, b0 + 0.12], [a0 + 0.8, FLOOR + 0.85, b0 + 0.12]], (p) => (p[0] >= a0 ? FLOOR : FLOOR - ((a0 - p[0]) / 0.29) * rise), 1.2, 'Side stair rail');
      k.handrail(WHITE, [[a1 - 0.04, FLOOR + t, d], [a1 - 0.04, FLOOR + t, b0 + 0.1]], () => FLOOR, 0.16, 'Landing rail');
    }
    k.block([[0, 0.2], [0, S], [X, S], [X, 0.2]], FOOT, 6);
    return k.finish();
  },
};

/** 30 to 36: the brick front of the athletic centre with its arcade, the pool hall behind it, and the generic rest. */
export const spring30: Landmark = {
  osmId: '843340559', name: 'Chandler Athletic Center',
  build(ctx) {
    const k = new Kit(ctx, -37.33, 165.89, 17), BRICK = mat('brickWall', '#93503c'), SLATE = mat('slateRoof', '#646c70'), PALE = mat('boardConcrete', '#dcd8c6'), METAL = mat('metalRoof', '#5d676d'), FOOT = -3, TOP = 10.2, ROOF = 9.36, HALL = 18.7;
    const look: WindowLook = { frame: BRONZE, reveal: BRICK, sill: STONE, head: STONE, panes: 0, headHigh: 0.3 };
    // North part: square piers under a stone beam; the corner is an open arcade.
    const N = 0.15, C = 23.1, FLOOR = 1.18, BEAM = 4.35, PIER = 1.15, IN = 2.6, f = face(k, 'west', 0, N, C);
    const pier = (a: number, b: number, wa: number, wb: number) => { k.box(BRICK, a, a + wa, b, b + wb, FOOT, BEAM, { top: false, solid: 'concrete' }); if (!k.far) k.box(STONE, a - 0.05, a + wa + 0.05, b - 0.05, b + wb + 0.05, FOOT, FLOOR + 0.28, { solid: 'concrete' }); };
    const line = [0, 4.2, 8.4, 12.55, 16.7, 21.8].map((v) => v);
    for (const b of line) pier(0, N + b, PIER, PIER);
    f.sheet(STONE, quad(0, BEAM, f.length, BEAM + 0.62));
    for (const [i, s] of spread(6.6, f.length - 0.3, 4).entries()) group(f, s, 5.85, i % 2 ? 2.3 : 2.9, 1.95, i % 2 ? 2 : 3, look);
    group(f, 3.1, 5.85, 2.6, 1.95, 2, look);
    f.sheet(BRICK, quad(0, BEAM + 0.62, f.length, TOP));
    if (!k.far) { f.bar(STONE, 0, f.length, TOP - 0.16, TOP, -0.3, 0.05); f.bar(BRICK, 0, f.length, 8.75, 8.9, 0, 0.05); f.bar(STONE, 0, f.length, BEAM - 0.02, BEAM + 0.62, 0, 0.04); }
    k.poly(STONE, [[0, BEAM, N], [0, BEAM, C], [IN, BEAM, C], [IN, BEAM, N]], [0, -1, 0]);
    k.poly(STONE, [[0, BEAM, N], [16, BEAM, N], [16, BEAM, N + IN], [0, BEAM, N + IN]], [0, -1, 0]);
    // Shop walls: deep behind the first two bays, close to the piers farther on.
    const shops: [number, number, number][] = [];
    const inner = k.wall([IN, N + IN], [IN, N + 8.4]), frame = { frame: DARK, base: STONE, transom: 2.45, pane: 1.5 };
    const show = (e: Elevation, s0: number, s1: number, door: number | null, shop: number) => {
      if (k.far) return plate(e, s0, s1, FLOOR + 0.2, BEAM, 0, FLOOR, shop);
      if (door === null) return glazed(e, s0, s1, FLOOR, BEAM, 0, { ...frame, shop });
      glazed(e, s0, door - 0.55, FLOOR, BEAM, 0, { ...frame, shop }); glazed(e, door + 0.55, s1, FLOOR, BEAM, 0, { ...frame, shop }); leaf(e, door, 1.1, FLOOR, 2.35, 0, DARK, shop); plate(e, door - 0.55, door + 0.55, FLOOR + 2.35, BEAM, 0, FLOOR, shop);
    };
    show(inner, 0, inner.length, 3.6, 31);
    const near = 0.75;
    line.slice(2).forEach((b, i) => { const s0 = N + b + PIER, s1 = i < 3 ? N + line[i + 3] : C, e = k.wall([near, s0], [near, s1]); if (s1 - s0 > 0.4) { show(e, 0, e.length, i === 1 ? 1.6 : i === 2 ? 2.4 : null, 32 + i); shops.push([s0, s1, near]); } });
    k.wall([IN, N + 8.4], [near, N + 8.4]).sheet(BRICK, quad(0, FOOT, IN - near, BEAM));
    k.box(STONE, 0, 16, N, N + 8.4, FOOT, FLOOR - 0.02, { solid: 'concrete' });
    // North side: the arcade goes on along the lawn, under paired windows.
    const E = 16.1, n = face(k, 'north', N, 0, E);
    for (const a of [4.55, 9.1, 13.6]) pier(a, N, 1.0, PIER);
    const side = k.wall([E, N + IN], [IN, N + IN]);
    show(side, 0.2, side.length, null, 36);
    n.sheet(STONE, quad(0, BEAM, n.length, BEAM + 0.62));
    for (const a of [3.1, 7.4, 11.8, 14.6]) group(n, E - a, 5.85, a > 14 ? 1.3 : 2.4, 1.95, a > 14 ? 1 : 2, look);
    n.sheet(BRICK, quad(0, BEAM + 0.62, n.length, TOP));
    if (!k.far) { n.bar(STONE, 0, n.length - 6.4, TOP - 0.16, TOP, -0.3, 0.05); n.bar(STONE, 0, n.length, BEAM - 0.02, BEAM + 0.62, 0, 0.04); }
    // Small gabled pavilion on the corner.
    const PW = 6.1, PS = 5.9, PR = 3.05, PT = 13.8, PE = 11.75;
    for (const [e, l] of [[face(k, 'north', N, 0, PW), true], [face(k, 'south', PS, 0, PW), false]] as [Elevation, boolean][]) { if (l) win(e, PR, 10.4, 1.0, 1.35, look); e.sheet(BRICK, [[0, l ? TOP - 0.02 : ROOF], [PW, l ? TOP - 0.02 : ROOF], [PW, PE], [PR, PT - 0.12], [0, PE]]); if (!k.far) for (const s of [0, PW]) e.bar(STONE, s ? PW - 0.5 : 0, s ? PW : 0.5, PE - 0.3, PE, 0, 0.1); }
    for (const e of [face(k, 'west', 0, N, PS), face(k, 'east', PW, N, PS)]) e.sheet(BRICK, quad(0, ROOF, e.length, PE));
    gable(k, SLATE, STONE, 'b', N - 0.2, PS + 0.1, PR, PT, [PR + 0.2, PE - 0.15], [PW - PR + 0.2, PE - 0.15]);
    // South part, a little taller and older, falling back to the hall.
    const S = 46.55, F = -0.45, s0 = face(k, 'west', F, C, S), at = (b: number) => b - C, H2 = 10.55, fl = (b: number) => 1.02 - (b - 23) * 0.036;
    const front = { frame: WHITE, base: BRICK, reveal: BRICK, transom: 2.35 };
    const bays = [
      ...shopfront(s0, at(23.7), at(29.2), fl(26), 4.1, { ...front, shop: 41, doors: [[at(26.4), 1.9]] }),
      ...shopfront(s0, at(31.3), at(37.0), fl(34), 4.0, { ...front, frame: DARK, base: DARK, shop: 42, doors: [[at(32.6), 1.7]] }),
      ...shopfront(s0, at(37.7), at(41.6), fl(39.5), 4.0, { ...front, frame: BRONZE, base: BRONZE, shop: 43, doors: [[at(40.6), 1.6]] }),
      ...shopfront(s0, at(42.3), at(46.1), fl(44), 4.0, { ...front, shop: 44, doors: [[at(43.3), 1.6]] }),
    ];
    solid(s0, at(30.3), 1.05, fl(30.3), 2.2, { paint: DARK, casing: WHITE, light: true });
    for (const b of spread(23.6, 46.2, 8)) win(s0, at(b), 5.6, 1.15, 2.0, { ...look, frame: CREAM });
    s0.sheet(BRICK, quad(0, FOOT, s0.length, H2));
    if (!k.far) { s0.bar(STONE, 0, s0.length, 4.55, 4.8, 0, 0.08); s0.bar(BRICK, 0, s0.length, 8.5, 8.64, 0, 0.05); teeth(s0, 0, s0.length, 9.3, BRICK); }
    cornice(k, CREAM, [s0.plan(0, 0), s0.plan(s0.length, 0)], false, 9.65, 0.7, 0.5); brackets(s0, 0.1, s0.length - 0.1, 9.55, 0.42, 0.32, 1.2, CREAM);
    board(s0, at(31.3), at(37.0), 4.05, 4.5, DARK, CREAM); board(s0, at(23.7), at(29.2), 4.12, 4.52, mat('trim', '#2f4a3a'), CREAM);
    awning(s0, at(37.6), at(41.7), 4.05, 1.0, 0.85, mat('trim', '#7a2a2a')); for (const b of [25, 28, 44.2]) lamp(s0, at(b), 4.9);
    const d = face(k, 'south', S, F, HALL);
    for (const a of spread(0.4, 18, 8)) { win(d, a - F, 5.6, 1.0, 1.9, { ...look, frame: CREAM }); if (a > 3 && a < 17) win(d, a - F, 1.7, 1.0, 1.6, { ...look, frame: CREAM }); }
    d.sheet(BRICK, quad(0, FOOT, d.length, 10.35)); if (!k.far) { d.bar(STONE, 0, d.length, 10.2, 10.38, -0.28, 0.05); downpipe(d, 9.6, 0, 10.1); }
    k.wall([F, C], [0.3, C]).sheet(BRICK, quad(0, FOOT, 0.75, H2)); k.wall([HALL, C], [F, C]).sheet(BRICK, quad(0, ROOF, HALL - F, H2));
    k.poly(MEMBRANE, [[0, ROOF, N], [E, ROOF, N], [E, ROOF, 5.6], [HALL, ROOF, 5.6], [HALL, ROOF, C], [0, ROOF, C]], [0, 1, 0]);
    k.poly(MEMBRANE, ([[F, C], [HALL, C], [HALL, S], [F, S]] as P[]).map((p): V => [p[0], 10.5 - (p[0] - F) * 0.052, p[1]]), [0, 1, 0]);
    if (!k.far) { // Inner faces of the parapets
      k.poly(BRICK, [[0.3, ROOF, 5.9], [0.3, ROOF, C], [0.3, TOP, C], [0.3, TOP, 5.9]], [1, 0, 0]); k.poly(STONE, [[0, TOP, 5.9], [0, TOP, C], [0.3, TOP, C], [0.3, TOP, 5.9]], [0, 1, 0]);
      k.poly(BRICK, [[6.1, ROOF, 0.45], [E, ROOF, 0.45], [E, TOP, 0.45], [6.1, TOP, 0.45]], [0, 0, 1]); k.poly(STONE, [[6.1, TOP, N], [E, TOP, N], [E, TOP, 0.45], [6.1, TOP, 0.45]], [0, 1, 0]);
    }
    const back = face(k, 'east', E, N, 5.6); back.sheet(BRICK, quad(0, FOOT, back.length, TOP));
    unit(k, 11.6, 15, 2.2, 1.6, ROOF, 1.7); unit(k, 14.8, 20.7, 2.6, 1.6, ROOF, 1.7); unit(k, 17, 25, 1.6, 1.6, 9.6, 1.4); unit(k, 9.4, 34.3, 1.6, 1.3, 9.95, 1.3); unit(k, 12.6, 34.4, 1.6, 1.3, 9.85, 1.3);
    for (const [a, b] of [[10.4, 7.4], [10.4, 8.6], [13.4, 9.6], [16, 10], [1.8, 29.2], [1.8, 35.5], [9.6, 38.6], [10.4, 44.8]]) vent(k, a, b, b < C ? ROOF : 10.5 - (a - F) * 0.052, 0.4);

    // The pool hall: pale walls, steep metal skirts, a broad flat roof.
    const h0: P = [HALL, 5.55], h1: P = [55.0, 47.7], EAVE = 11.4, IN2 = 4.6, HIGH = 14.66, ring: P[] = [[h0[0], h0[1]], [h0[0], h1[1]], [h1[0], h1[1]], [h1[0], h0[1]]], top: P[] = [[h0[0] + IN2, h0[1] + 4.2], [h0[0] + IN2, h1[1] - 4.2], [h1[0] - IN2, h1[1] - 4.2], [h1[0] - IN2, h0[1] + 4.2]];
    ring.forEach((p, i) => {
      const j = (i + 1) % 4, q = ring[j], e = k.wall(p, q);
      if (!k.far && i !== 0) for (let s = 3; s < e.length - 2; s += 4.4) e.relief(mat('boardConcrete', '#c9c4b0'), quad(s - 0.35, FOOT, s + 0.35, EAVE - 0.5), 0, 0.12);
      e.sheet(PALE, quad(0, FOOT, e.length, EAVE));
      if (!k.far) { e.bar(PALE, 0, e.length, EAVE - 0.4, EAVE + 0.06, 0, 0.16); }
      k.poly(METAL, [[p[0], EAVE, p[1]], [q[0], EAVE, q[1]], [top[j][0], HIGH, top[j][1]], [top[i][0], HIGH, top[i][1]]], [0, 1, 0]);
    });
    k.poly(MEMBRANE, top.map((p): V => [p[0], HIGH, p[1]]), [0, 1, 0]);
    k.block(ring, FOOT, HIGH - 1);
    ground(k, k.wall([near, N + 8.4], [near, C]), [], [[HALL, C], [HALL, N + 8.4]], FOOT, BEAM);
    k.block([[IN, N + IN], [IN, C], [E, C], [E, N + IN]], FOOT, BEAM); k.block([[0, N], [0, C], [E, C], [E, N]], BEAM, TOP);
    k.block([[E, 5.6], [E, C], [HALL, C], [HALL, 5.6]], FOOT, ROOF); k.block([[F, C], [F, S], [HALL, S], [HALL, C]], 4, H2 - 0.1); ground(k, s0, bays, [[F, S], [HALL, S], [HALL, C]].slice(1) as P[], FOOT, 5);
    const out = k.finish();

    // Farther back: the plain version of the other halls.
    const rest = { ...ctx.data, parts: ctx.data.parts.filter((p) => { const x = p.o[0], z = p.o[1]; const da = (x + 37.33) * Math.cos((17 * Math.PI) / 180) + (z - 165.89) * Math.sin((17 * Math.PI) / 180), db = -(x + 37.33) * Math.sin((17 * Math.PI) / 180) + (z - 165.89) * Math.cos((17 * Math.PI) / 180); return !(da < 50 && db < 36); }), spikes: ctx.data.spikes.filter((q) => q[0] > 20) };
    const more = new BuildingMeshes(ctx.far);
    addBuilding(more, rest, ctx.ground);
    if (ctx.far) { const b = new MeshBuilder(); append(b, more.one); addTo(out, 'farBuilding', b); return out; }
    for (const [kind, b] of more.parts) if (!b.empty) addTo(out, kind, b);
    addTo(out, 'caster', bare(more.shell)); addTo(out, 'caster', bare(more.shade));
    if (!more.shell.empty) out.collision.push({ positions: new Float32Array(more.shell.positions), indices: new Uint32Array(more.shell.indices), surface: 'concrete' });
    return out;
  },
};
const bare = (b: MeshBuilder) => { const c = new MeshBuilder(); append(c, b); c.colors.length = 0; return c; };

/** 46 to 52: a two-storey brick front with a long gabled hall behind it. */
export const spring46: Landmark = {
  osmId: '214110747', name: '46 to 52 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -52.23, 217.81, 14.46), BRICK = mat('brickWall', '#8d4c39'), FOOT = -3, N = -0.4, S = 15.6, W = -0.1, M = 8.3, TOP = 7.8, look: WindowLook = { frame: CREAM, reveal: BRICK, sill: STONE, head: STONE, panes: 0 };
    const f = face(k, 'west', W, N, S), at = (b: number) => b - N, front = { frame: DARK, base: DARK, reveal: STONE, transom: 2.35 };
    const bays = [...shopfront(f, at(0.2), at(6.3), 0.32, 3.35, { ...front, shop: 51, doors: [[at(4.9), 1.8]] }), ...shopfront(f, at(8.7), at(15.1), 0.12, 3.35, { ...front, frame: BRONZE, base: BRONZE, shop: 52, doors: [[at(10.2), 1.8]] })];
    solid(f, at(7.5), 1.05, 0.22, 2.25, { paint: DARK, casing: CREAM, light: true });
    for (const b of spread(N + 0.3, S - 0.3, 6)) win(f, at(b), 4.45, 1.15, 1.85, look);
    f.sheet(BRICK, quad(0, FOOT, f.length, TOP));
    if (!k.far) { f.bar(STONE, 0, f.length, 3.9, 4.1, 0, 0.09); teeth(f, 0, f.length, 6.75, BRICK); f.bar(BRICK, 0, f.length, 6.5, 6.62, 0, 0.05); f.bar(STONE, 0, f.length, TOP - 0.15, TOP + 0.02, -0.3, 0.09); f.bar(BRICK, 0, f.length, 7.0, 7.25, 0, 0.12); }
    board(f, at(0.2), at(6.3), 3.4, 3.88, mat('trim', '#25405a'), CREAM); board(f, at(8.7), at(15.1), 3.4, 3.88, mat('trim', '#5b2b25'), CREAM);
    awning(f, at(8.6), at(15.2), 3.4, 1.0, 0.85, mat('trim', '#d8d2c2'));
    for (const [e, w0] of [[face(k, 'north', N, W, M), 0], [face(k, 'south', S, W, M), 1]] as [Elevation, number][]) { for (const s of [2.2, 5.8]) { win(e, s, 4.45, 1.0, 1.7, look); if (w0) win(e, s, 1.0, 1.0, 1.7, look); } e.sheet(BRICK, quad(0, FOOT, e.length, TOP)); teeth(e, 0, e.length, 6.95, BRICK); }
    flat(k, TAR, BRICK, STONE, [[W, N], [W, S], [M, S], [M, N]], (p) => 7.45 - p[0] * 0.065, 0.34, [2]);
    face(k, 'east', M, N, S).sheet(BRICK, quad(0, 5, S - N, 7.3));
    // Cross roof between the front and the hall.
    gable(k, TAN, CREAM, 'b', N + 0.1, 11.3, 9.75, 8.62, [1.7, 7.7], [3.9, 6.9]);
    face(k, 'south', 11.3, M, 13.6).sheet(mat('clapboard', '#cfc9bb'), [[0, 5], [5.3, 5], [5.3, 6.9], [1.45, 8.5], [0, 7.6]]);
    face(k, 'north', N + 0.1, M, 13.6).sheet(BRICK, [[0, FOOT], [5.3, FOOT], [5.3, 7.7], [3.85, 8.5], [0, 6.9]]);
    k.poly(TAR, [[M, 6.85, 11.3], [13.7, 6.6, 11.3], [13.7, 6.6, S], [M, 6.85, S]], [0, 1, 0]);
    const HN = -0.45, HS = 15.35, E = 38.2, R = 7.35;
    gable(k, TAN, CREAM, 'a', 13.2, E + 0.25, R, 8.38, [R - HN + 0.25, 4.72], [HS - R + 0.25, 4.6]);
    for (const [e, y] of [[face(k, 'south', HS, M, E), 4.75], [face(k, 'north', HN, M, E), 4.8]] as [Elevation, number][]) {
      for (const s of spread(5.6, e.length - 0.5, 7)) win(e, s, 1.7, 1.15, 1.9, { ...look, arch: 0.15, head: BRICK });
      e.sheet(BRICK, quad(0, FOOT, e.length, y)); if (!k.far) { for (const s of spread(5.6 - 1.7, e.length + 1.2, 8)) if (s > 0.4 && s < e.length - 0.4) e.bar(BRICK, s - 0.25, s + 0.25, FOOT, y - 0.3, 0, 0.12); }
    }
    face(k, 'south', S, M, 13.7).sheet(BRICK, quad(0, 3, 5.4, 6.75));
    const e = face(k, 'east', E, HN, HS); win(e, 4.2, 1.2, 1.2, 1.7, look); win(e, 11.4, 1.2, 1.2, 1.7, look); win(e, HS - R, 5.2, 1.1, 1.4, look);
    e.sheet(BRICK, [[0, FOOT], [e.length, FOOT], [e.length, 4.8], [HS - R, 8.25], [0, 4.7]]);
    // Small lean-tos and a covered door at the back.
    k.box(BRICK, E, 40.6, 1.2, 9.6, FOOT, 3.0, { top: SHINGLE }); k.box(STEEL, 38.6, 40.2, 8.2, 9.6, 3.0, 4.9);
    slab(k, SHINGLE, CREAM, [[E, 3.2, 10.6], [E, 3.2, 14.4], [40.8, 2.7, 14.4], [40.8, 2.7, 10.6]]);
    chimney(k, BRICK, STONE, 6.3, 0.3, 0.8, 0.8, 7, 11.1); chimney(k, BRICK, STONE, 3.2, 14.4, 0.8, 0.8, 7, 9.0); unit(k, 10.6, 11.9, 1.6, 1.0, 6.8, 1.2);
    ground(k, f, bays, [[M, S], [M, N]], FOOT, 4);
    k.block([[W, N], [W, S], [M, S], [M, N]], 3.3, TOP); k.block([[M, HN], [M, HS], [E, HS], [E, HN]], FOOT, 5.5); k.block([[E, 1.2], [E, 9.6], [40.6, 9.6], [40.6, 1.2]], FOOT, 3);
    return k.finish();
  },
};

/** 56: a deep brick hall with a hipped front, a pediment and a heavy cornice. */
export const spring56: Landmark = {
  osmId: '214110749', name: '56 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -55.03, 241.74, 14.7), BRICK = mat('brickWall', '#7c3f33'), ROOF = mat('slateRoof', '#7a7f78'), FOOT = -2.5, N = -2.3, S = 14.4, W = 0.9, E = 28.0, EAVE = 7.45, look: WindowLook = { frame: CREAM, reveal: BRICK, sill: STONE, head: STONE, panes: 0, headHigh: 0.3 };
    const f = face(k, 'west', W, N, S), at = (b: number) => b - N, PN = 1.3, PS = 9.6, PM = 5.45, PA = -0.55, FL = 0.1;
    const front = { frame: DARK, base: BRICK, reveal: STONE, transom: 2.5 };
    const bays = [...shopfront(f, at(-1.7), at(0.9), FL, 3.4, { ...front, shop: 61 }), ...shopfront(f, at(10.1), at(13.8), FL, 3.4, { ...front, shop: 62, doors: [[at(11.2), 1.6]] })];
    for (const b of [-0.4, 10.9, 13.0]) win(f, at(b), 4.45, 1.1, 1.95, look);
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE - 0.4));
    // Projecting middle under a pediment.
    const p = face(k, 'west', PA, PN, PS), pb = shopfront(p, 0.5, p.length - 0.5, FL, 3.4, { ...front, frame: CREAM, base: STONE, shop: 63, doors: [[p.length / 2, 2.2]] });
    for (const s of [1.7, p.length / 2, p.length - 1.7]) win(p, s, 4.45, 1.2, 2.0, look);
    p.sheet(BRICK, quad(0, FOOT, p.length, EAVE - 0.4));
    for (const [q, r, l] of [[[PA, PS], [W, PS], 1.45], [[W, PN], [PA, PN], 1.45]] as [P, P, number][]) k.wall(q, r).sheet(BRICK, quad(0, FOOT, l, EAVE - 0.4));
    if (!k.far) for (const e of [f, p]) { e.bar(STONE, 0, e.length, 3.45, 3.85, 0, 0.07); for (const s of [0, e.length - 0.55]) e.bar(BRICK, s, s + 0.55, 3.85, EAVE - 0.5, 0, 0.09); }
    p.sheet(CREAM, [[0, EAVE], [p.length, EAVE], [p.length / 2, 9.72]], 0.02, []);
    if (!k.far) { const m = p.length / 2; p.strip(CREAM, [[-0.3, EAVE - 0.02], [m, 9.8], [p.length + 0.3, EAVE - 0.02]], 0.24, 0, 0.38); p.relief(CREAM, Array.from({ length: 12 }, (_, i): P => [m + 0.5 * Math.cos((i * Math.PI) / 6), 8.35 + 0.5 * Math.sin((i * Math.PI) / 6)]), 0.02, 0.1); p.sheet(GLASS, Array.from({ length: 12 }, (_, i): P => [m + 0.38 * Math.cos((i * Math.PI) / 6), 8.35 + 0.38 * Math.sin((i * Math.PI) / 6)]), 0.11, []); }
    gable(k, ROOF, CREAM, 'a', PA - 0.35, 5.2, PM, 9.92, [PM - PN + 0.35, EAVE], [PS - PM + 0.35, EAVE]);
    // Deep cornice all round the main block.
    const round: P[] = [[E, N], [W, N], [W, PN], [PA, PN], [PA, PS], [W, PS], [W, S], [E, S]], CT = EAVE - 0.75;
    k.sweep(CREAM, round, false, [[0, CT], [0.06, CT + 0.02], [0.06, CT + 0.3], [0.3, CT + 0.38], [0.34, CT + 0.52], [0.7, CT + 0.58], [0.74, CT + 0.76], [0, CT + 0.8]]);
    if (k.far) for (const [x, y] of [[0, 1], [1, 2], [3, 4], [5, 6], [6, 7]]) { const e = k.wall(round[x], round[y]); e.sheet(CREAM, quad(0, CT, e.length, EAVE), 0.3, []); }
    for (const e of [f, p]) brackets(e, 0.15, e.length - 0.15, CT + 0.05, 0.42, 0.42, 0.95, CREAM);
    // Hipped roof over the front, falling to the wall behind it.
    const o = 0.55, r = 10.12, x0 = W - o, x1 = 10.2, y0 = N - o, y1 = S + o, rx = 6.4;
    const A: V = [x0, EAVE, y0], B: V = [x0, EAVE, y1], C: V = [x1, 8.45, y1 - 1.1], D: V = [x1, 8.45, y0 + 1.1], P0: V = [rx, r, 2.4], P1: V = [rx, r, 9.8];
    k.poly(ROOF, [A, B, P1, P0], [-1, 1, 0]); k.poly(ROOF, [D, C, P1, P0], [1, 1, 0]); k.poly(ROOF, [A, [x1, EAVE, y0], D, P0], [0, 1, -1]); k.poly(ROOF, [B, [x1, EAVE, y1], C, P1], [0, 1, 1]);
    for (const way of ['north', 'south'] as const) {
      const e = face(k, way, way === 'north' ? N : S, W, E);
      for (const a of spread(2.2, E - 0.8, 6)) { const s = way === 'north' ? E - a : a - W; win(e, s, 3.4, 1.35, 2.6, { ...look, panes: 1, head: STONE }); if (k.ground(a, way === 'north' ? N - 0.5 : S + 0.5) < 0.6) win(e, s, 0.85, 1.35, 1.6, look); }
      e.sheet(BRICK, quad(0, FOOT, e.length, EAVE - 0.4)); downpipe(e, e.length / 2, 0.2, EAVE - 0.7);
      face(k, way, way === 'north' ? N - 0.02 : S + 0.02, x1, E).sheet(BRICK, quad(0, EAVE - 0.05, E - x1, 8.65));
    }
    const b = face(k, 'east', E, N, S); for (const s of spread(1, b.length - 1, 4)) win(b, s, 5.15, 1.1, 1.7, look); solid(b, 1.8, 1.1, 0.05, 2.2, { paint: DARK, casing: STONE });
    b.sheet(BRICK, quad(0, FOOT, b.length, 8.65)); k.wall([x1, S], [x1, N]).sheet(BRICK, quad(0, 7, S - N, 8.45));
    flat(k, TAR, BRICK, STONE, [[x1, N], [x1, S], [E, S], [E, N]], (q) => 7.45 - (q[0] - x1) * 0.022, 1.2, [0]);
    k.box(TAR, 10.4, 13.9, 2.4, 9.1, 7.3, 7.9); k.box(TAR, 18.4, 22, 5, 9.4, 7.2, 7.7); unit(k, 20, 3.8, 3.4, 2.5, 7.2, 2.1, mat('metalPanel', '#dcdcd6')); chimney(k, BRICK, STONE, 27.3, 9.4, 1.0, 1.1, 6, 12.4);
    // Low garage behind.
    const G = 38.2, GN = -2.6, GS = 9.1; for (const [way, x, u, v] of [['north', GN, E, G], ['south', GS, E, G], ['east', G, GN, GS]] as ['north', number, number, number][]) { const e = face(k, way, x, u, v); if ((way as string) === 'east') for (const s of [3, 8.4]) { e.sheet(WHITE, quad(s - 1.6, 0, s + 1.6, 2.9), 0.03, []); if (!k.far) small(k, () => { for (let y = 0.6; y < 2.9; y += 0.6) e.bar(SOFFIT, s - 1.6, s + 1.6, y, y + 0.03, 0.03, 0.045); }); } e.sheet(BRICK, quad(0, FOOT, e.length, 4.75)); }
    flat(k, TAR, BRICK, STEEL, [[E, GN], [E, GS], [G, GS], [G, GN]], 4.58, 0.14, [0]);
    slab(k, MEMBRANE, WHITE, [[E + 0.3, 4.05, GS], [E + 0.3, 4.05, 11], [36.8, 3.15, 11], [36.8, 3.15, GS]]); for (const a of [29, 36.4]) k.box(WHITE, a, a + 0.12, 10.8, 10.92, FOOT, 3.1, { top: false, solid: 'concrete' });
    ground(k, f, bays, [[E, S], [E, N]], FOOT, 4); ground(k, p, pb, [[W, PS], [W, PN]], FOOT, 4);
    k.block([[W, N], [W, S], [E, S], [E, N]], 3.4, 8.4); k.block([[PA, PN], [PA, PS], [W, PS], [W, PN]], 3.4, 7.4); k.block([[E, GN], [E, GS], [G, GS], [G, GN]], FOOT, 4.7);
    return k.finish();
  },
};

/** 60 to 64: a narrow three-storey front, a long low back wing and a gabled brick workshop. */
export const spring60: Landmark = {
  osmId: '214110802', name: '60 to 64 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -61.7, 261.84, 16.6), BRICK = mat('brickWall', '#a35a40'), GREY = mat('clapboard', '#b9bbb6'), FOOT = -3, N = -0.35, S = 10.35, W = -0.4, M = 19.9, TOP = 12.95, look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 };
    const f = face(k, 'west', W, N, S), at = (b: number) => b - N, bays = [...shopfront(f, at(0.2), at(4.5), 0.28, 3.4, { frame: DARK, base: DARK, reveal: BRICK, shop: 71, doors: [[at(3.5), 1.6]], transom: 2.4 }), ...shopfront(f, at(6.0), at(9.9), 0.18, 3.4, { frame: BRONZE, base: BRONZE, reveal: BRICK, shop: 72, doors: [[at(6.9), 1.6]], transom: 2.4 })];
    solid(f, at(5.25), 1.0, 0.24, 2.25, { paint: mat('trim', '#30483c'), casing: WHITE, light: true });
    for (const b of spread(0.1, 9.9, 4)) { win(f, at(b), 4.7, 1.1, 2.0, look); win(f, at(b), 8.3, 1.1, 1.85, { ...look, arch: 0.22, head: BRICK }); }
    f.sheet(BRICK, quad(0, FOOT, f.length, TOP));
    if (!k.far) { f.bar(STONE, 0, f.length, 4.0, 4.2, 0, 0.08); f.bar(BRICK, 0, f.length, 7.7, 7.84, 0, 0.05); teeth(f, 0, f.length, 11.2, BRICK); }
    cornice(k, CREAM, [f.plan(0, 0), f.plan(f.length, 0)], false, 11.9, 1.0, 0.6); brackets(f, 0.1, f.length - 0.1, 11.8, 0.5, 0.42, 0.85, CREAM);
    awning(f, at(0.1), at(4.6), 3.45, 1.1, 0.95, mat('trim', '#8c8a80')); board(f, at(6), at(9.9), 3.45, 3.95, BRONZE, CREAM);
    for (const [way, b] of [['north', N], ['south', S]] as const) { const e = face(k, way, b, W, M); for (const a of [3.5, 8.5, 13.5, 17.6]) for (const y of [4.7, 8.2]) win(e, way === 'north' ? M - a : a - W, y, 0.95, 1.75, { ...look, arch: 0.18, head: BRICK }); if (way === 'south') solid(e, 14.2, 1, -0.15, 2.1, { paint: DARK, casing: STONE }); const fall = (s: number) => 12.95; e.sheet(BRICK, quad(0, FOOT, e.length, fall(0))); if (!k.far) e.bar(STONE, 0, e.length, 12.82, 12.98, -0.3, 0.05); }
    face(k, 'east', M, N, S).sheet(BRICK, quad(0, 6, S - N, 11.7));
    flat(k, MEMBRANE, BRICK, MEMBRANE, [[W, N], [W, S], [M, S], [M, N]], (p) => 12.88 - (p[0] - W) * 0.066, 0, []);
    if (!k.far) for (const [b, s] of [[N + 0.3, 1], [S - 0.3, -1]]) k.poly(MEMBRANE, [[W, 12.95, b], [M, 12.95, b], [M, 11.5, b], [W, 12.8, b]], [0, 0, s]);
    // Lower parts behind.
    const E = 24.1, U = 36.2; for (const [way, b] of [['north', N], ['south', S]] as const) { const e = face(k, way, b, M, E); win(e, 2, 4.6, 0.95, 1.5, look); e.sheet(GREY, quad(0, FOOT, e.length, 7.85)); } face(k, 'east', E, N, S).sheet(GREY, quad(0, 3, S - N, 7.75));
    flat(k, MEMBRANE, GREY, WHITE, [[M, N], [M, S], [E, S], [E, N]], (p) => 7.8 - (p[0] - M) * 0.055, 0.12, [0]);
    unit(k, 21.6, 5.1, 2.8, 2.2, 7.7, 2.35); k.box(GREY, 23.6, 26.2, N, 1.7, 5, 9.15, { top: MEMBRANE });
    const w1 = 6.25; for (const [way, b, y] of [['north', N, 6.05], ['south', S + 0.6, 3.4]] as const) { const e = face(k, way, b, E, U); for (const s of spread(0.5, e.length - 0.5, 4)) win(e, s, way === 'north' ? 3.2 : 0.4, 1.0, 1.4, { ...look, reveal: GREY }); e.sheet(GREY, quad(0, FOOT, e.length, y)); }
    face(k, 'east', U, N, S).sheet(GREY, quad(0, 3, S - N, 5.8)); face(k, 'south', w1, E, U).sheet(GREY, quad(0, 4, U - E, 6)); face(k, 'east', U, w1, S + 0.6).sheet(GREY, quad(0, FOOT, S + 0.6 - w1, 3.4));
    k.poly(mat('flatRoof', '#8b8f8f'), [[E, 6.05, N], [U, 6.05, N], [U, 5.75, w1], [E, 5.9, w1]], [0, 1, 0]); slab(k, SHINGLE, SOFFIT, [[E, 4.92, w1], [U, 4.78, w1], [U, 3.3, S + 0.85], [E, 3.4, S + 0.85]]);
    unit(k, 28, 2, 1.6, 1.4, 6, 1.2); unit(k, 31.6, 3, 1.4, 1.2, 5.9, 1.1); if (!k.far) for (const b of [1, 4.6]) k.box(STEEL, 26.6, 35, b, b + 0.35, 6.0, 6.3);
    // Brick workshop with a gable to the yard.
    const GN = -0.35, GS = 9.75, X = 47.1, R = 4.65;
    const south = face(k, 'south', GS, U, X); for (const s of [3.0, 7.7]) win(south, s, 0.15, 1.9, 2.2, { ...look, arch: 0.45, head: BRICK, panes: 1 }); south.sheet(BRICK, quad(0, FOOT, south.length, 4.45));
    const north = face(k, 'north', GN, U, X); for (const s of [3, 7.7]) win(north, s, 1.4, 1.1, 1.6, look); north.sheet(BRICK, quad(0, FOOT, north.length, 4.55));
    const east = face(k, 'east', X, GN, GS); win(east, GS - R, 4.3, 0.9, 1.3, look); for (const s of [2.4, 7.6]) win(east, s, 0.7, 1.1, 1.8, { ...look, arch: 0.2, head: BRICK }); east.sheet(BRICK, [[0, FOOT], [east.length, FOOT], [east.length, 4.55], [GS - R, 6.75], [0, 4.45]]);
    face(k, 'west', U, GN, GS).sheet(BRICK, [[0, 3], [GS - GN, 3], [GS - GN, 4.45], [R - GN, 6.75], [0, 4.55]]);
    gable(k, SHINGLE, CREAM, 'a', U - 0.1, X + 0.3, R, 6.93, [R - GN + 0.3, 4.4], [GS - R + 0.3, 4.12]);
    ground(k, f, bays, [[M, S], [M, N]], FOOT, 4);
    k.block([[W, N], [W, S], [M, S], [M, N]], 3.4, 12.2); k.block([[M, N], [M, S], [E, S], [E, N]], FOOT, 7.6); k.block([[E, N], [E, S + 0.6], [U, S + 0.6], [U, N]], FOOT, 3.4); k.block([[U, GN], [U, GS], [X, GS], [X, GN]], FOOT, 4.6);
    return k.finish();
  },
};

/** 66: the big brick block with tall arched windows, a stair tower and a green metal porch towards the car park. */
export const spring66: Landmark = {
  osmId: '214110805', name: '66 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -65.76, 277.57, 12.85), BRICK = mat('brickWall', '#98523f'), FOOT = -2.5, N = -1.0, S = 27.55, W = -0.2, E = 18.95, TOP = 14.4, look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 }, tall: WindowLook = { ...look, arch: 0.4, headHigh: 0.28 };
    const f = face(k, 'west', W, N, S), at = (b: number) => b - N, fl = (b: number) => 0.72 - b * 0.031;
    const front = { frame: DARK, base: DARK, reveal: STONE, transom: 2.6 };
    const bays = [
      ...shopfront(f, at(-0.3), at(6.6), fl(1), 4.0, { ...front, shop: 81, doors: [[at(4.9), 1.9]] }), ...shopfront(f, at(7.4), at(12.4), fl(8), 4.0, { ...front, frame: BRONZE, base: BRONZE, shop: 82, doors: [[at(8.7), 1.8]] }),
      ...shopfront(f, at(14.3), at(19.4), fl(15), 4.0, { ...front, shop: 83, doors: [[at(18.1), 1.8]] }), ...shopfront(f, at(20.2), at(26.9), fl(22), 4.0, { ...front, frame: WHITE, base: BRICK, shop: 84, doors: [[at(23.5), 2.1]] })];
    solid(f, at(13.35), 1.15, fl(13), 2.35, { paint: DARK, casing: STONE, light: true });
    for (const b of spread(-0.6, 27.2, 9)) { win(f, at(b), 5.5, 1.25, 2.2, tall); win(f, at(b), 9.5, 1.25, 2.1, tall); }
    f.sheet(BRICK, quad(0, FOOT, f.length, TOP));
    if (!k.far) { f.bar(STONE, 0, f.length, 4.55, 4.85, 0, 0.1); f.bar(BRICK, 0, f.length, 8.85, 9.0, 0, 0.06); teeth(f, 0, f.length, 12.55, BRICK, 0.22, 0.09, 0.42); for (const s of [0, at(13.35) - 0.35, f.length - 0.7]) f.bar(BRICK, s, s + 0.7, 4.85, 12.4, 0, 0.1); }
    cornice(k, STONE, [f.plan(0, 0), f.plan(f.length, 0)], false, 13.15, 1.1, 0.7); brackets(f, 0.1, f.length - 0.1, 13.05, 0.55, 0.5, 1.15, STONE);
    board(f, at(7.4), at(12.4), 4.05, 4.5, BRONZE, CREAM); board(f, at(14.3), at(19.4), 4.05, 4.5, DARK, CREAM); board(f, at(20.2), at(26.9), 4.05, 4.5, mat('trim', '#28493a'), CREAM);
    awning(f, at(-0.4), at(6.7), 4.05, 1.1, 1.0, mat('trim', '#2f6b4a')); for (const b of [22, 25]) lamp(f, at(b), 4.75);
    // South side: three rows, the ground floor with a great dark arch near the street.
    const s = face(k, 'south', S, W, E);
    if (k.far) s.sheet(DARK, quad(2.4, -0.2, 5.2, 3.4), 0.03, []); else win(s, 3.8, -0.1, 2.9, 2.5, { frame: BRONZE, reveal: BRICK, head: STONE, headHigh: 0.35, arch: 1.0, panes: 3, deep: 0.35 });
    for (const [i, a] of [3.6, 7.5, 11.4, 15.3].entries()) { win(s, a - W, 5.5, 1.2, 2.2, tall); win(s, a - W, 9.5, 1.2, 2.1, tall); if (i) win(s, a - W, 1.2, 1.2, 2.0, tall); }
    s.sheet(BRICK, quad(0, FOOT, s.length, TOP)); teeth(s, 0, s.length, 13.3, BRICK, 0.2, 0.08, 0.42);
    const n = face(k, 'north', N, W, E); for (const a of [3, 7.6, 12.2, 16.8]) for (const y of [5.5, 9.5]) win(n, E - a, y, 1.1, 2.0, tall); n.sheet(BRICK, quad(0, FOOT, n.length, TOP));
    for (const e of [s, n]) for (const a of e === s ? [5.5, 13.4] : [5.6, 13.6]) k.prism(BRICK, [e.plan(e === s ? a - 0.6 : E - a - 0.6, 0.32), e.plan(e === s ? a + 0.6 : E - a + 0.6, 0.32), e.plan(e === s ? a + 0.6 : E - a + 0.6, -0.4), e.plan(e === s ? a - 0.6 : E - a - 0.6, -0.4)], 7.9, 14.95, { top: STONE });
    // Back: two rows of small windows above the porch.
    const b = face(k, 'east', E, N, S); for (const v of spread(0.2, 20.6, 8)) { win(b, S - v, 5.7, 0.95, 1.55, look); win(b, S - v, 9.6, 0.95, 1.55, look); }
    for (const v of [4.6, 9.4, 15.6]) win(b, S - v, 1.0, 1.3, 1.7, look); solid(b, S - 7, 1.1, -0.1, 2.2, { paint: DARK, casing: WHITE, light: true }); solid(b, S - 13, 1.1, -0.2, 2.2, { paint: DARK, casing: WHITE, light: true });
    b.sheet(BRICK, quad(0, FOOT, b.length, 13.3)); if (!k.far) b.bar(WHITE, 0, b.length, 12.85, 13.1, 0, 0.18);
    const fall = (a: number) => 14.27 - a * 0.0615; k.poly(MEMBRANE, [[W, fall(0), N], [E + 0.15, fall(E), N], [E + 0.15, fall(E), S], [W, fall(0), S]], [0, 1, 0]);
    if (!k.far) for (const [q, d] of [[N + 0.32, 1], [S - 0.32, -1]]) { k.poly(BRICK, [[W, fall(0) - 0.05, q], [E, fall(E) - 0.05, q], [E, TOP, q], [W, TOP, q]], [0, 0, d]); k.poly(STONE, [[W, TOP, q], [E, TOP, q], [E, TOP, d > 0 ? N : S], [W, TOP, d > 0 ? N : S]], [0, 1, 0]); }
    for (const [a, v] of [[7.6, 7.6], [3.4, 11.8], [7.4, 21], [13, 14.6]]) k.box(SOFFIT, a - 0.5, a + 0.5, v - 0.5, v + 0.5, 13.3, fall(a) + 0.45, { top: GLASS }); for (const v of [6.6, 12.8, 15.3, 20.2]) vent(k, 10.4, v, fall(10.4), 0.5, 0.12);
    // Stair tower with a green hipped roof.
    const t0 = 17.9, t1 = 21.6, u0 = 21.55, u1 = 27.4, tw = 13.35; for (const [way, x, p, q] of [['east', t1, u0, u1], ['north', u0, E, t1], ['south', u1, E, t1]] as ['east', number, number, number][]) { const e = face(k, way, x, p, q), c = e.length / 2; if ((way as string) !== 'north') for (const y of [2.6, 6.2, 9.9]) win(e, c, y, 0.95, 1.6, look); e.sheet(BRICK, quad(0, FOOT, e.length, tw)); }
    const cx = (t0 + t1) / 2 + 0.3, r: V[] = [[cx, 14.3, u0 + 1.6], [cx, 14.3, u1 - 1.6]], o = 0.35, G = COPPER;
    k.poly(G, [[t0, tw, u0 - o], [t0, tw, u1 + o], r[1], r[0]], [-1, 1, 0]); k.poly(G, [[t1 + o, tw, u0 - o], [t1 + o, tw, u1 + o], r[1], r[0]], [1, 1, 0]); k.poly(G, [[t0, tw, u0 - o], [t1 + o, tw, u0 - o], r[0]], [0, 1, -1]); k.poly(G, [[t0, tw, u1 + o], [t1 + o, tw, u1 + o], r[1]], [0, 1, 1]);
    if (!k.far) { k.poly(SOFFIT, [[t0, tw - 0.02, u0 - o], [t1 + o, tw - 0.02, u0 - o], [t1 + o, tw - 0.02, u1 + o], [t0, tw - 0.02, u1 + o]], [0, -1, 0]); k.sweep(WHITE, [[E, u1], [t1, u1], [t1, u0], [E, u0]], false, [[0, tw - 0.3], [0.1, tw - 0.28], [0.32, tw - 0.12], [0.36, tw], [0, tw]]); }
    // Porch: a long green metal roof with two low gables, on posts.
    const p0 = 1.6, p1 = 21.4, edge = 23.1, yb = 4.68, ye = 3.75; slab(k, COPPER, WHITE, [[E, yb, p0], [E, yb, p1], [edge, ye, p1], [edge, ye, p0]]);
    for (const c of [9.6, 17.2]) { for (const d of [-1, 1]) k.poly(COPPER, [[E, 4.66, c], [edge + 0.1, 4.5, c], [edge + 0.1, ye, c + d * 2.1], [E + 0.4, yb - 0.08, c + d * 0.4]], [0, 1, d]); k.poly(WHITE, [[edge + 0.08, ye - 0.05, c - 2.1], [edge + 0.08, ye - 0.05, c + 2.1], [edge + 0.08, 4.5, c]], [1, 0, 0]); }
    k.box(STONE, E, 22.9, p0 + 0.2, p1 - 0.2, FOOT, -0.05, { solid: 'concrete' }); if (!k.far) k.ledge('Porch edge', [22.9, -0.05, p0 + 0.3], [22.9, -0.05, p1 - 0.3]);
    const posts = spread(p0 - 1.3, p1 + 1.3, 7); for (const v of posts) k.box(WHITE, 22.62, 22.78, v - 0.08, v + 0.08, -0.05, ye - 0.1, { top: false, solid: 'concrete' });
    if (!k.far) posts.slice(1).forEach((v, i) => { if (i !== 1 && i !== 3) k.handrail(WHITE, [[22.7, 0.85, posts[i]], [22.7, 0.85, v]], () => -0.05, 0.45, 'Porch rail'); });
    ground(k, f, bays, [[E, S], [E, N]], FOOT, 5); k.block([[W, N], [W, S], [E, S], [E, N]], 4, 13.2); k.block([[E, u0], [E, u1], [t1, u1], [t1, u0]], FOOT, tw);
    return k.finish();
  },
};

/** The Log: white gabled front house, a long low wing with solar panels, a cross house behind and a raised terrace. */
export const theLog: Landmark = {
  osmId: '214110838', name: 'The Log',
  build(ctx) {
    const k = new Kit(ctx, -68.77, 309.21, 12.7), WALL = mat('clapboard', '#e4e1d8'), ROOF = mat('slateRoof', '#4c5559'), LIGHT = mat('slateRoof', '#808681'), TRIM = mat('trim', '#4b4038'), FOOT = -2, look: WindowLook = { frame: TRIM, casing: TRIM, panes: 1 }, N = -0.6, S = 18.4, W = -4.35, E = 4.35, MID = 8.3;
    // Front house. The south half stands a little higher than the north half.
    const f = face(k, 'west', W, N, S), at = (b: number) => b - N;
    for (const b of [1.1, 3.4, 5.7]) win(f, at(b), 1.2, 1.0, 1.6, look); for (const b of [10.6, 16.2]) group(f, at(b), 0.95, 2.3, 1.7, 2, look); solid(f, at(13.4), 1.15, 0.1, 2.25, { paint: TRIM, casing: WHITE, light: true });
    f.sheet(WALL, [[0, FOOT], [f.length, FOOT], [f.length, 5.35], [at(11.7), 5.35], [at(9.1), 7.25], [at(6.2), 4.95], [0, 4.4]]); win(f, at(9.1), 4.5, 1.0, 1.5, look);
    const sg = face(k, 'south', S, W, E); for (const s of [2.1, 6.6]) { win(sg, s, 0.7, 1.0, 1.7, look); win(sg, s, 3.4, 0.95, 1.45, look); } win(sg, 4.4, 5.9, 0.8, 1.1, look);
    sg.sheet(WALL, [[0, FOOT], [8.7, FOOT], [8.7, 5.3], [4.13, 8.2], [0, 5.45]]); corners(sg, -0.3, 5.2, WHITE);
    const ng = face(k, 'north', N, W, E); win(ng, 2.4, 0.9, 1.0, 1.6, look); win(ng, 6.4, 0.9, 1.0, 1.6, look); win(ng, 4.9, 4.2, 0.95, 1.4, look); ng.sheet(WALL, [[0, FOOT], [8.7, FOOT], [8.7, 4.35], [4.57, 7.55], [0, 4.45]]);
    const e = face(k, 'east', E, 13.3, S); win(e, 2.4, 0.95, 1.0, 1.5, look); e.sheet(WALL, quad(0, FOOT, e.length, 5.4)); face(k, 'east', E, N, 5.6).sheet(WALL, quad(0, FOOT, 5.6 - N, 4.6));
    face(k, 'north', MID, W, E).sheet(WALL, [[0, 5], [8.7, 5], [8.7, 5.45], [4.57, 8.2], [0, 5.3]]);
    slab(k, LIGHT, WHITE, [[-0.22, 8.36, MID], [-0.22, 8.36, S + 0.3], [4.38, 5.25, S + 0.3], [4.38, 5.25, MID]]);
    slab(k, LIGHT, WHITE, [[-0.22, 8.36, MID], [-0.22, 8.36, S + 0.3], [-5.02, 5.3, S + 0.3], [-5.02, 5.3, 11.8], [-1.7, 7.42, 9.15], [-1.7, 7.42, MID]]); gable(k, LIGHT, WHITE, 'b', N - 0.25, MID + 0.1, -0.22, 7.72, [3.65, 4.8], [4.55, 4.4]);
    // Low roof over the entrance side, on posts.
    slab(k, ROOF, TRIM, [[-6.75, 3.0, 9.3], [-6.75, 3.0, S + 0.25], [W, 3.75, S + 0.25], [W, 3.75, 9.3]]); slab(k, ROOF, TRIM, [[-6.1, 3.55, -0.4], [-6.1, 3.55, 5.9], [-3.8, 4.83, 5.9], [-3.8, 4.83, -0.4]]);
    k.box(STONE, -6.4, W, N + 0.4, S, FOOT, 0.12, { solid: 'concrete' }); if (!k.far) k.ledge('Porch edge', [-6.4, 0.12, N + 0.6], [-6.4, 0.12, S - 0.2]);
    for (const b of [-0.1, 4, 8, 9.8, 12.2, 14.6, 18.2]) k.box(TRIM, -6.2, -6.04, b - 0.08, b + 0.08, 0.1, b < 9 ? 3.45 : 3.05, { top: false, solid: 'concrete' });
    // Long wing with its ridge towards the street.
    const X = 30.7, WN = 5.7, WS = 12.0; gable(k, ROOF, TRIM, 'a', W - 0.45, X + 0.25, 9.1, 7.42, [3.3, 4.78], [3.4, 4.7]);
    slab(k, ROOF, TRIM, [[E, 4.9, 12.25], [17.4, 4.9, 12.25], [17.4, 3.68, 14.0], [E, 3.68, 14.0]]);
    const ws = face(k, 'south', 13.3, E, 17.6); for (const [i, s] of spread(0.3, ws.length - 0.3, 5).entries()) if (i !== 2) group(ws, s, 1.25, 1.9, 1.75, 2, look); solid(ws, ws.length / 2, 1.6, 0.72, 2.2, { paint: TRIM, casing: WHITE, light: true }); ws.sheet(WALL, quad(0, FOOT, ws.length, 4.2));
    const wn = face(k, 'north', WN, E, X); for (const s of spread(1, wn.length - 1, 7)) win(wn, s, 1.2, 1.0, 1.5, look); wn.sheet(WALL, quad(0, FOOT, wn.length, 5.15)); face(k, 'south', WS, 24.8, X).sheet(WALL, quad(0, FOOT, X - 24.8, 5.1));
    const we = face(k, 'east', X, WN, WS); win(we, 3.2, 1.0, 1.0, 1.5, look); we.sheet(WALL, [[0, FOOT], [WS - WN, FOOT], [WS - WN, 5.15], [WS - 9.1, 7.2], [0, 5.1]]);
    slab(k, ROOF, TRIM, [[E, 4.82, 5.95], [18, 4.82, 5.95], [18, 3.5, 3.85], [E, 3.5, 3.85]]); { const g = face(k, 'north', 4.0, E, 18); for (const s of spread(0.5, g.length - 0.5, 4)) win(g, s, 1.0, 0.95, 1.4, look); g.sheet(WALL, quad(0, FOOT, g.length, 3.7)); }
    // Two small cross gables on the shaded side.
    for (const [a, b, h, half] of [[10.25, 3.75, 5.5, 1.75], [26.75, 2.7, 5.95, 1.5]]) { gable(k, ROOF, TRIM, 'b', b - 0.2, 7.2, a, h, [half + 0.2, h - 0.75 * (half + 0.2)], [half + 0.2, h - 0.75 * (half + 0.2)]); const g = face(k, 'north', b, a - half, a + half); win(g, half, 2.9, 0.9, 1.2, look); g.sheet(WALL, [[0, FOOT], [half * 2, FOOT], [half * 2, h - 0.8 * half], [half, h - 0.1], [0, h - 0.8 * half]]); }
    // Solar panels: a double row along the sunny side.
    { const y = (b: number) => 7.42 - (b - 9.1) * 0.8 + 0.09; for (const [b0, b1] of [[9.4, 10.7], [10.75, 12.05]]) for (const [a0, n] of [[5.2, 11], [24.3, 6]]) solar(k, [a0, b1], [1, 0], n, 1.02, b1 - b0, y(b1), y(b0) - y(b1)); }
    // Cross house at the back with a flat-roofed kitchen.
    const Cw = 17.7, Ce = 24.8, Cn = -1.7, Cs = 21.0, R = 21.62; gable(k, ROOF, TRIM, 'b', Cn - 0.25, Cs + 0.3, R, 6.35, [4.1, 3.75], [3.2, 4.35]);
    const cs = face(k, 'south', Cs, Cw, 29.7); win(cs, 1.9, 0.8, 1.0, 1.5, look); win(cs, 5.4, 0.8, 1.0, 1.5, look); win(cs, R - Cw, 3.7, 0.9, 1.2, look); cs.sheet(WALL, [[0, FOOT], [cs.length, FOOT], [cs.length, 3.75], [Ce - Cw, 3.75], [Ce - Cw, 4.3], [R - Cw, 6.2], [0, 3.8]]);
    const cn = face(k, 'north', Cn, Cw, Ce); win(cn, Ce - R, 3.7, 0.9, 1.2, look); win(cn, 1.8, 0.8, 1, 1.5, look); cn.sheet(WALL, [[0, FOOT], [cn.length, FOOT], [cn.length, 3.8], [Ce - R, 6.2], [0, 4.3]]);
    const cw = face(k, 'west', Cw, Cn, Cs); for (const b of [1.4, 15.8, 18.8]) win(cw, b - Cn, 0.9, 1.0, 1.5, look); cw.sheet(WALL, quad(0, FOOT, cw.length, 3.85));
    face(k, 'east', Ce, Cn, 6).sheet(WALL, quad(0, FOOT, 6 - Cn, 4.3)); { const g = face(k, 'east', 29.7, 13.6, Cs); solid(g, 3, 1, -0.7, 2.1, { paint: SOFFIT, casing: WHITE }); g.sheet(WALL, quad(0, FOOT, g.length, 3.75)); } k.wall([29.7, 13.6], [Ce, 13.6]).sheet(WALL, quad(0, FOOT, 4.9, 3.75)); k.poly(MEMBRANE, [[Ce, 3.72, 12], [Ce, 3.72, Cs], [29.8, 3.72, Cs], [29.8, 3.72, 12]], [0, 1, 0]);
    k.box(WALL, Ce, 28.4, 1.9, 6, FOOT, 3.75, { top: MEMBRANE });
    chimney(k, mat('brickWall', '#8a4d3c'), STONE, -0.2, 0.3, 0.75, 0.75, 6.5, 9.35); chimney(k, mat('brickWall', '#8a4d3c'), STONE, 10.25, 3.25, 1.0, 1.0, -1, 8.05); chimney(k, mat('brickWall', '#8a4d3c'), STONE, 29.3, 8.3, 0.7, 0.7, 6.5, 8.2);
    // Raised terrace between the houses, walled, with two steps down to the lane.
    const T = 0.7, tn = 13.3, ts = 17.45, t0 = E, t1 = Cw - 0.4, CAP = mat('cutStone', '#bdb8aa'), WALLS = mat('stoneWall', '#a39d90');
    k.box(mat('trim', '#a9a294'), t0, t1, tn, ts, FOOT, T, { solid: 'concrete' });
    k.parapet(WALLS, CAP, [6.4, ts - 0.2], [t1, ts - 0.2], 0.4, FOOT, T + 0.55, 'Terrace wall');
    if (!k.far) {
      const low = k.ground(5.4, ts + 1), c = Math.max(2, Math.round((T - low) / 0.165)); k.steps(CAP, [5.35, ts], [0, 1], 1.9, T, c, (T - low) / c, 0.32);
      for (const a of [4.42, 6.28]) k.handrail(DARK, [[a, T + 0.85, ts - 0.05], [a, low + 0.95, ts + (c - 1) * 0.32]], (p) => p[1] - 0.85, 1.4, 'Terrace rail');
      const cloth = mat('trim', '#d8d3c4'); for (const a of [7.6, 9.8, 12, 14.2, 16]) { small(k, () => { k.lathe(SOFFIT, a, 15.3, [[0.03, T], [0.03, T + 2.4]], 6); k.lathe(SOFFIT, a, 15.3, [[0.45, T + 0.7], [0.45, T + 0.74], [0, T + 0.74]], 10, false); }); k.lathe(cloth, a, 15.3, [[1.05, T + 2.1], [0.05, T + 2.6]], 8, false); k.lathe(cloth, a, 15.3, [[0.05, T + 2.58], [1.05, T + 2.08]], 8, false); k.block([[a - 0.4, 14.9], [a - 0.4, 15.7], [a + 0.4, 15.7], [a + 0.4, 14.9]], T, T + 0.74); }
    }
    for (const [a0, b0, a1, b1, y] of [[W, N, E, S, 5.3], [E, 4, 17.7, 13.3, 4.1], [Cw, Cn, Ce, Cs, 4.5], [Ce, WN, X, WS, 5], [Ce, 13.6, 29.7, Cs, 3.7]]) k.block([[a0, b0], [a0, b1], [a1, b1], [a1, b0]], FOOT, y);
    return k.finish();
  },
};

/** 84: a square cream house under a low hipped roof with wide eaves, porches front and back. */
export const spring84: Landmark = {
  osmId: '214110935', name: '84 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -79.61, 332.6, 16), WALL = mat('clapboard', '#ebe3c9'), ROOF = mat('slateRoof', '#9b8f80'), FOOT = -1.5, N = 0.25, S = 10.95, W = 0.1, E = 12.9, OUT = 6.72, o = 0.75, look: WindowLook = { ...wood };
    const f = face(k, 'west', W, N, S), c = f.length / 2; for (const s of [1.7, c, f.length - 1.7]) s === c ? group(f, s, 4.1, 1.9, 1.5, 2, look) : win(f, s, 4.0, 1.0, 1.7, look);
    win(f, 1.9, 1.0, 1.15, 1.75, look); win(f, f.length - 1.9, 1.0, 1.15, 1.75, look); solid(f, c, 1.05, 0.55, 2.2, { paint: mat('trim', '#5c3a2c'), casing: WHITE, light: true });
    const e = face(k, 'east', E, N, S); for (const s of [1.4, 4.3, 6.4, 9.3]) win(e, s, 4.1, 0.95, 1.5, look); win(e, 3, 0.9, 1.0, 1.6, look); solid(e, 7.4, 1, 0.45, 2.1, { paint: WHITE, casing: WHITE, light: true });
    const s = face(k, 'south', S, W, E), n = face(k, 'north', N, W, E); for (const g of [s, n]) for (const v of [1.9, 5, 8, 11]) { win(g, v, 1.0, 1.0, 1.7, look); win(g, v, 4.0, 1.0, 1.7, look); }
    for (const g of [f, e, s, n]) { g.sheet(WALL, quad(0, FOOT, g.length, OUT)); corners(g, 0.4, 6.2, WHITE, 0.18); if (!k.far) { g.bar(STONE, 0, g.length, FOOT, 0.35, 0, 0.05); g.bar(WHITE, 0, g.length, 6.15, 6.5, 0, 0.05); g.bar(WHITE, 0, g.length, 3.35, 3.5, 0, 0.04); } }
    const x0 = W - o, x1 = E + o, z0 = N - o, z1 = S + o, r0: V = [6.4, 9.32, 5.7], r1: V = [7.5, 9.32, 5.7], A: V = [x0, OUT, z0], B: V = [x0, OUT, z1], C: V = [x1, OUT, z1], D: V = [x1, OUT, z0];
    k.poly(ROOF, [A, B, r0], [-1, 1, 0]); k.poly(ROOF, [C, D, r1], [1, 1, 0]); k.poly(ROOF, [D, A, r0, r1], [0, 1, -1]); k.poly(ROOF, [B, C, r1, r0], [0, 1, 1]);
    if (!k.far) { k.poly(WHITE, [A, B, C, D].map((p): V => [p[0], OUT - 0.18, p[2]]), [0, -1, 0]); for (const [p, q] of [[A, B], [B, C], [C, D], [D, A]]) k.poly(WHITE, [[p[0], OUT - 0.2, p[2]], [q[0], OUT - 0.2, q[2]], [q[0], OUT + 0.02, q[2]], [p[0], OUT + 0.02, p[2]]], [(p[0] + q[0]) / 2 - 6.5, 0, (p[2] + q[2]) / 2 - 5.6]); for (const g of [f, s, n, e]) brackets(g, 0.2, g.length - 0.2, OUT - 0.42, 0.24, 0.5, 1.2, WHITE, 0.1); }
    // Roof house over the front, with a chimney beside it.
    const d = face(k, 'west', 0.35, 4.3, 6.75); group(d, 1.22, 7.45, 1.5, 0.85, 2, { ...wood }); d.sheet(WALL, quad(0, 6.9, 2.45, 8.6)); for (const [b, z] of [[4.3, -1], [6.75, 1]]) k.poly(WALL, [[0.35, 7, b], [0.35, 8.6, b], [4.6, 8.6, b]], [0, 0, z]);
    gable(k, ROOF, WHITE, 'a', -0.2, 5.4, 5.52, 9.0, [1.6, 8.45], [1.6, 8.45]); chimney(k, CREAM, STONE, 8.1, 5.9, 0.7, 0.7, 8.8, 10.0);
    // Porches.
    k.box(STONE, -2.35, W, 0.2, S + 0.2, FOOT, 0.5, { solid: 'concrete' }); slab(k, ROOF, WHITE, [[-2.6, 3.62, -0.1], [-2.6, 3.62, S + 0.4], [W, 3.98, S + 0.4], [W, 3.98, -0.1]]);
    const posts = [0.45, 4.35, 6.85, 10.95]; for (const b of posts) k.box(WHITE, -2.25, -2.03, b - 0.11, b + 0.11, 0.5, 3.45, { top: false, solid: 'concrete' });
    if (!k.far) { for (const [p, q] of [[0.45, 4.35], [6.85, 10.95]]) k.handrail(WHITE, [[-2.14, 1.35, p], [-2.14, 1.35, q]], () => 0.5, 0.18, 'Porch rail'); const low = k.ground(-3, 5.6), m = Math.max(1, Math.round((0.5 - low) / 0.17)); k.steps(STONE, [-2.35, 5.6], [-1, 0], 2.2, 0.5, m, (0.5 - low) / m, 0.32); }
    k.box(STONE, E, 15.1, 0.3, S - 0.6, FOOT, 0.4, { solid: 'concrete' }); slab(k, mat('metalRoof', '#a7adae'), WHITE, [[E, 3.6, 0], [E, 3.6, S], [15.3, 3.3, S], [15.3, 3.3, 0]]); for (const b of [0.5, 3.8, 7, 10.1]) k.box(WHITE, 14.85, 15.0, b - 0.08, b + 0.08, 0.4, 3.25, { top: false, solid: 'concrete' });
    if (!k.far) { k.steps(STONE, [15.1, 7.8], [1, 0], 1.5, 0.4, 4, 0.15, 0.3); k.handrail(WHITE, [[14.92, 1.25, 0.5], [14.92, 1.25, 3.8]], () => 0.4, 0.2, 'Porch rail'); k.handrail(WHITE, [[14.92, 1.25, 3.8], [14.92, 1.25, 7]], () => 0.4, 0.2, 'Porch rail'); }
    k.block([[W, N], [W, S], [E, S], [E, N]], FOOT, 6.9);
    return k.finish();
  },
};

/** 100: two long brick wings set off from each other, joined by a taller gabled hall with a glass face. */
export const spring100: Landmark = {
  osmId: '214110928', name: '100 Spring Street',
  build(ctx) {
    const k = new Kit(ctx, -87.68, 372.37, 12.5), BRICK = mat('brickWall', '#7f4438'), ROOF = mat('metalRoof', '#6a7880'), FRAME = mat('trim', '#3a4247'), FOOT = -2, TOP = 10.42, look: WindowLook = { frame: WHITE, reveal: BRICK, sill: STONE, head: STONE, panes: 0 }, rows = [1.0, 4.2, 7.3];
    const wall = (e: Elevation, n: number, clear: (s: number, y: number) => boolean = () => true, top = TOP) => { for (const s of spread(0.5, e.length - 0.5, n)) for (const y of rows) if (clear(s, y)) win(e, s, y, 1.1, 1.75, look); e.sheet(BRICK, quad(0, FOOT, e.length, top)); if (!k.far) { e.bar(STONE, 0, e.length, TOP - 0.15, TOP + 0.02, -0.28, 0.06); e.bar(BRICK, 0, e.length, 9.55, 9.7, 0, 0.05); e.bar(STONE, 0, e.length, FOOT, 0.25, 0, 0.04); } };
    // North wing
    const A = 6.75, B = 18.65, N = -17.85, J = 0.2; wall(face(k, 'west', A, N, J), 6, (s, y) => y > 2 || s < 12); wall(face(k, 'east', B, N, J), 6); wall(face(k, 'north', N, A, B), 3); face(k, 'south', J, 15.4, B).sheet(BRICK, quad(0, FOOT, B - 15.4, TOP));
    flat(k, MEMBRANE, BRICK, STEEL, [[A, N], [A, J], [B, J], [B, N]], (p) => 10.34 - (p[0] - A) * 0.02, 0.12);
    // South wing
    const C = -0.1, D = 13.0, K = 7.8, S = 21.9; wall(face(k, 'west', C, K, S), 5); wall(face(k, 'east', D, K, S), 5, (s, y) => y > 4 || s < 6); wall(face(k, 'south', S, C, D), 4, (_, y) => y > 4);
    flat(k, MEMBRANE, BRICK, STEEL, [[C, K], [C, S], [D, S], [D, K]], (p) => 10.34 - (p[0] - C) * 0.02, 0.12);
    // Middle hall: gable walls of glass between brick edges.
    const H0 = -0.35, H1 = 15.4, G0 = -0.1, G1 = 7.75, R = 3.4, RT = 12.72;
    for (const way of ['west', 'east'] as const) {
      const e = face(k, way, way === 'west' ? H0 : H1, G0, G1), L = e.length, r = way === 'west' ? R - G0 : G1 - R, gl: P[] = [[1.1, 0.2], [L - 1.1, 0.2], [L - 1.1, 10.9], [r, 11.75], [1.1, 10.9]];
      if (k.far) e.sheet(GLASS, gl, 0.04, []);
      else {
        e.holes.push(gl); e.band(BRICK, gl, 0, -0.2); e.sheet(GLASS, gl, -0.2, []);
        small(k, () => { for (const y of [0.2, 2.7, 3.9, 6.9, 7.3, 10.2]) e.bar(FRAME, 1.1, L - 1.1, y, y + 0.09, -0.2, -0.08); for (let i = 0; i <= 4; i++) { const s = 1.1 + ((L - 2.29) * i) / 4; e.bar(FRAME, s, s + 0.09, 0.2, 10.85, -0.2, -0.08); } for (const y of [3.0, 6.95]) e.bar(mat('metalPanel', '#59646b'), 1.1, L - 1.1, y, y + 0.8, -0.19, -0.12); });
        if (way === 'west') leaf(e, L / 2, 1.8, 0.2, 2.4, -0.07, FRAME, 91);
      }
      e.sheet(BRICK, [[0, FOOT], [L, FOOT], [L, 11.55], [r, RT - 0.1], [0, 11.55]]);
    }
    for (const [way, b] of [['north', G0], ['south', G1]] as const) { const e = face(k, way, b, H0, H1); e.sheet(BRICK, quad(0, FOOT, e.length, 11.55)); }
    gable(k, ROOF, STEEL, 'a', H0 - 0.35, H1 + 0.3, R, RT, [R - G0 + 0.35, 11.52], [G1 - R + 0.35, 11.32]);
    unit(k, 13.6, 5.4, 1.4, 1.1, 11.9, 1.1); for (const [a, b] of [[5.2, 5.6], [8.7, 5.9], [11.4, 6]]) vent(k, a, b, 11.9, 0.8, 0.13); for (const [a, b] of [[3, 13], [8, 12], [6, 17], [11, 16], [12.5, -3.6], [12.4, -9.6]]) vent(k, a, b, 10.2, 0.35);
    // One-storey parts: entrance corner, porch on the street, back rooms, south porch.
    k.box(BRICK, D, B - 0.1, G1, 15.3, FOOT, 3.0, { top: MEMBRANE }); k.box(BRICK, H1, B - 0.1, 0.6, G1 + 0.1, FOOT, 3.0, { top: MEMBRANE }); { const g = face(k, 'east', B - 0.1, 0.6, 15.3); for (const s of spread(0.5, g.length - 0.5, 5)) win(g, s, 0.95, 1.2, 1.4, look); g.sheet(BRICK, quad(0, FOOT, g.length, 3.0), 0.01); if (!k.far) g.bar(STEEL, 0, g.length, 2.86, 3.06, 0, 0.08); } unit(k, 14.6, 9.6, 1.8, 1.4, 3.0, 1.7);
    const PORCH = mat('metalRoof', '#8c979c'); slab(k, PORCH, WHITE, [[-1.75, 3.55, 6.6], [-1.75, 3.55, 17.4], [C, 3.85, 17.4], [C, 3.85, 6.6]]); k.box(STONE, -1.7, C, 6.7, 17.3, FOOT, 0.14, { solid: 'concrete' }); if (!k.far) k.ledge('Porch edge', [-1.7, 0.14, 6.9], [-1.7, 0.14, 17.1]); for (const b of spread(5, 19, 5)) k.box(WHITE, -1.6, -1.44, b - 0.08, b + 0.08, 0.14, 3.45, { top: false, solid: 'concrete' });
    slab(k, PORCH, WHITE, [[-0.6, 3.55, 0.1], [A, 3.75, 0.1], [A, 3.1, -4.9], [4.1, 3.1, -4.9], [-0.6, 3.2, -2.9]]); for (const [a, b] of [[-0.3, -2.6], [4.2, -4.6]]) k.box(WHITE, a - 0.09, a + 0.09, b - 0.09, b + 0.09, FOOT, 3.05, { top: false, solid: 'concrete' });
    slab(k, PORCH, WHITE, [[2.4, 3.8, S], [11.1, 3.8, S], [11.1, 3.05, 24.7], [2.4, 3.05, 24.7]]); for (const a of [2.7, 5.4, 8.1, 10.8]) k.box(WHITE, a - 0.08, a + 0.08, 24.4, 24.56, FOOT, 3.0, { top: false, solid: 'concrete' }); k.box(STONE, 2.5, 11, S, 24.6, FOOT, 0.1, { solid: 'concrete' });
    { const g = face(k, 'south', S, 2.4, 11.1); if (k.far) plate(g, 0.4, g.length - 0.4, 0.5, 2.7, 0.04, 0, 92); else { glazed(g, 0.4, 3.6, 0.1, 2.8, 0.03, { frame: FRAME, base: BRICK, shop: 92 }); glazed(g, 5.1, 8.3, 0.1, 2.8, 0.03, { frame: FRAME, base: BRICK, shop: 92 }); leaf(g, 4.35, 1.2, 0.1, 2.3, 0.04, FRAME, 92); } }
    for (const [a0, b0, a1, b1, y] of [[A, N, B, J, TOP], [C, K, D, S, TOP], [H0, G0, H1, G1, 11.5], [D, 0.6, B - 0.1, 15.3, 3]]) k.block([[a0, b0], [a0, b1], [a1, b1], [a1, b0]], FOOT, y);
    return k.finish();
  },
};
export const springEast: Landmark[] = [spring18, spring30, spring46, spring56, spring60, spring66, theLog, spring84, spring100];

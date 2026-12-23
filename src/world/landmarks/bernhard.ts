import { GLASS, Kit, mat, quad, type P, type V } from './masonry';
import type { Landmark } from './types';

const BOARD = mat('boardConcrete', '#b2b1ac'), EDGE = mat('trim', '#a9a59c'), DARK = mat('trim', '#24272a'), LEAD = mat('flatRoof', '#a3a29d'), PAVE = mat('trim', '#b7b2a7'), IRON = mat('trim', '#5a5d60');

const FOOT = -1.4, TOP = 11.15, SOFFIT = 6.1, DECK = 3.6;

/** Bernhard Music Center: a long windowless concrete box over a recessed glass storey, joined to Chapin Hall. */
export const bernhard: Landmark = {
  osmId: '214110741', name: 'Bernhard Music Center',
  build(ctx) {
    const k = new Kit(ctx, -45.5, -151, 14.928);
    const out: P[] = [[8.75, -5.4], [28.7, -5.4], [28.7, -20.9], [26.3, -20.9], [26.3, -35.4], [23.5, -35.4], [23.5, -46.2], [8.75, -46.2]];
    out.forEach((p, i) => {
      const q = out[(i + 1) % out.length], f = k.wall(p, q), front = i === 0, link = i === 7;
      // The box stops short of the ground at the front and beside Chapin Hall.
      f.sheet(BOARD, front ? [[12.2, SOFFIT], [12.2, FOOT], [f.length, FOOT], [f.length, TOP], [0, TOP], [0, SOFFIT]] : quad(0, link ? SOFFIT : FOOT, f.length, TOP));
      if (k.far) return;
      // Board marks: thin shadow lines at every pour.
      k.casts = false;
      for (let y = front || link ? SOFFIT + 0.45 : 0.4; y < TOP - 0.2; y += 0.45) f.sheet(EDGE, quad(0, y, f.length, y + 0.035), 0.012, []);
      for (let s = 2.4; s < f.length - 0.5; s += 2.4) f.sheet(EDGE, quad(s, front ? SOFFIT : FOOT, s + 0.03, TOP - 0.25), 0.014, []);
      k.casts = true;
      f.mould(IRON, 0, f.length, [[0, TOP - 0.22], [0.05, TOP - 0.22], [0.05, TOP + 0.05], [-0.3, TOP + 0.05], [-0.3, TOP - 0.1]]);
    });
    k.poly(LEAD, out.map(([a, b]) => [a, 11.02, b]), [0, 1, 0]);
    k.block([[8.75, -46.2], [8.75, -8], [23.5, -8], [23.5, -46.2]], FOOT, TOP);
    k.block([[21, -35.4], [21, -5.4], [26.3, -5.4], [26.3, -35.4]], FOOT, TOP);
    k.block([[21, -20.9], [21, -5.4], [28.7, -5.4], [28.7, -20.9]], FOOT, TOP);

    // Glass storey, set back under the box and running across to Chapin Hall.
    const floor = 2.72, glazed = (p: P, q: P, y0: number, y1: number) => {
      const f = k.wall(p, q), n = Math.max(1, Math.round(f.length / 1.6));
      f.sheet(GLASS, quad(0, y0, f.length, y1), 0, []);
      if (k.far) return;
      for (let i = 0; i <= n; i++) { const s = (f.length * i) / n; f.bar(DARK, Math.max(0, s - 0.04), Math.min(f.length, s + 0.04), y0, y1, 0, 0.09); }
      for (const y of [y0, y0 + 2.2, y1 - 0.3]) f.bar(DARK, 0, f.length, y, y + (y > y0 + 2.5 ? 0.3 : 0.08), 0, 0.1);
    };
    glazed([2.35, -7.4], [21, -7.4], floor, 5.8);
    k.box(BOARD, 2.35, 21, -8, -7.35, FOOT, floor, { solid: 'concrete' });
    k.poly(DARK, [[8.75, SOFFIT, -5.4], [21, SOFFIT, -5.4], [21, SOFFIT, -8], [8.75, SOFFIT, -8]], [0, -1, 0]);
    k.wall([20.95, -5.4], [20.95, -8]).sheet(BOARD, quad(0, FOOT, 2.6, SOFFIT));
    // Low roofs of the link, and the raised court between the two buildings.
    k.box(BOARD, 2.2, 8.75, -10, -5.6, 5.78, SOFFIT, { top: LEAD, bottom: true });
    k.box(BOARD, 2.2, 8.75, -46.1, -41.9, FOOT, SOFFIT, { top: LEAD, solid: 'concrete' });
    k.box(BOARD, 6.2, 8.75, -41.9, -10, 5.78, SOFFIT, { top: LEAD, bottom: true });
    glazed([7.2, -41.9], [7.2, -10], DECK, 5.8);
    glazed([2.35, -10], [2.35, -7.4], floor, 5.8);
    k.box(PAVE, 0.05, 7.2, -41.9, -10, FOOT, DECK, { solid: 'concrete' });
    k.block([[2.2, -10], [2.2, -7.4], [8.75, -7.4], [8.75, -10]], FOOT, SOFFIT);
    // Railed ramp rising from Chapin Hall's steps to a landing above the lawn. Heights are measured.
    const z0 = -7.4, z1 = -1.5, low = 2.05;
    k.box(BOARD, 9, 12.9, z0, z1, FOOT, floor, { top: PAVE, solid: 'concrete' });
    const top: V[] = [[3.6, low, z0], [3.6, low, z1], [9, floor, z1], [9, floor, z0]], side: V[] = [[3.6, FOOT, z1], [9, FOOT, z1], [9, floor, z1], [3.6, low, z1]];
    k.poly(PAVE, top, [0, 1, 0]);
    k.touchPoly('concrete', top, [0, 1, 0]);
    k.poly(BOARD, side, [0, 0, 1]);
    k.touchPoly('concrete', side, [0, 0, 1]);
    for (const h of [0.95, 0.5]) for (const line of [[[3.7, low, z1 - 0.1], [9, floor, z1 - 0.1], [12.8, floor, z1 - 0.1], [12.8, floor, z0 + 2]]] as V[][]) {
      if (h > 0.9) k.handrail(IRON, line.map(([a, y, b]): V => [a, y + h, b]), (p) => p[1] - h, 1.8, 'Music centre rail');
      else if (!k.far) for (let i = 1; i < line.length; i++) { const f = k.wall([line[i - 1][0], line[i - 1][2]], [line[i][0], line[i][2]]); for (const y of [0.25, 0.5, 0.72]) f.strip(IRON, [[0, line[i - 1][1] + y], [f.length, line[i][1] + y]], 0.03, -0.01, 0.01, false); }
    }
    return k.finish();
  },
};

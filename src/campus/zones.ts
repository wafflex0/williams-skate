import type { Zone } from '../art/planting';
import type { CampusLevel } from '../world/campus';
import { patch, walls, type Cover } from './cover';

type P = [number, number];
const strip = (a: P, b: P, side: P, near: number, far: number): P[] =>
  [[a[0] + side[0] * near, a[1] + side[1] * near], [b[0] + side[0] * near, b[1] + side[1] * near], [b[0] + side[0] * far, b[1] + side[1] * far], [a[0] + side[0] * far, a[1] + side[1] * far]];

/**
 * Where bushes, beds and ferns are planted: strips along paths and streets, and beds against college walls.
 * These are our own additions for the look of the place, not mapped gardens. Every plant also has to pass
 * `where`, which reads the real surfaces: nothing stands on paving, by a door or at a corner.
 */
export function plantingZones(level: CampusLevel, cover: Cover): Zone[] {
  const { campus, ground } = level, zones: Zone[] = [];
  const verge = (x: number, z: number) => cover.grows(x, z) > 3 && !near(x, z, 0.45);
  const near = (x: number, z: number, d: number) => !ground.isGreenExact(x + d, z) || !ground.isGreenExact(x - d, z) || !ground.isGreenExact(x, z + d) || !ground.isGreenExact(x, z - d);
  for (const way of campus.ways) for (let i = 1; i < way.p.length; i++) {
    const a = way.p[i - 1], b = way.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 2 || !ground.has(...a) || !ground.has(...b)) continue;
    for (const s of [-1, 1]) zones.push({ kind: 'verge', outline: strip(a, b, [(-(b[1] - a[1]) / len) * s, ((b[0] - a[0]) / len) * s], way.w / 2 - 0.3, way.w / 2 + 2.6), where: verge });
  }
  const bed = (x: number, z: number) => cover.grows(x, z) > 0 && !near(x, z, 1.5) && patch(x, z, 31, 3) > 0.42;
  for (const b of campus.buildings) {
    if (!b.campus || b.area < 150) continue;
    for (const w of walls(b)) if (w.len > 4) zones.push({ kind: 'foundation', outline: strip(w.a, w.b, w.out, 0.45, 1.5), shade: w.out[1] < 0 ? 0.6 : 0.2, density: 0.7, where: bed });
  }
  return zones;
}

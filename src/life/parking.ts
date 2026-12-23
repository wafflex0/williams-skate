import { inside } from '../world/buildings';
import type { CampusData } from '../world/data';
import type { CampusGround } from '../world/ground';
import { Line, spot } from './network';
import type { Blocks, WalkGraph } from './paths';
import { Random } from './random';
import data from './traffic.json';

export interface Stall { x: number; z: number; yaw: number }

/** Cars in the real car parks: nose to the edge, on asphalt, clear of drives, paths and buildings. */
export function stalls(campus: CampusData, ground: CampusGround, blocks: Blocks, walks: WalkGraph, random = new Random(77)): Stall[] {
  const out: Stall[] = [], asphalt = campus.kinds.indexOf('asphalt'), s = spot();
  const drives = campus.ways.filter((w) => w.k === asphalt).map((w) => ({ r: w.w / 2, line: Line.of(w.p) }));
  for (const lot of data.parking as [number, number][][]) {
    const first = lot[0], last = lot[lot.length - 1];
    const p = first[0] === last[0] && first[1] === last[1] ? lot.slice(0, -1) : lot;
    const near = drives.filter((d) => { d.line.nearest(p[0][0], p[0][1], s); return Math.hypot(s.x - p[0][0], s.z - p[0][1]) < 160; });
    const paths = walks.walks.filter((w) => { w.line.nearest(p[0][0], p[0][1], s); return Math.hypot(s.x - p[0][0], s.z - p[0][1]) < 160; });
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 6) return;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const side = inside(p, (a[0] + b[0]) / 2 - dz * 1.5, (a[1] + b[1]) / 2 + dx * 1.5) ? 1 : -1, nx = -dz * side, nz = dx * side;
      const n = Math.floor((len - 1) / 2.75);
      for (let k = 0; k < n; k++) {
        const t = len / 2 + (k - (n - 1) / 2) * 2.75;
        const x = a[0] + dx * t + nx * 3, z = a[1] + dz * t + nz * 3;
        let good = true;
        for (const f of [-2.3, 0, 2.3]) for (const g of [-0.95, 0.95]) {
          const u = x + nx * f + dx * g, v = z + nz * f + dz * g;
          good &&= inside(p, u, v) && ground.has(u, v) && ground.kindAt(u, v) === asphalt && !blocks.solid(u, v, 0.5);
        }
        good &&= !near.some((d) => { d.line.nearest(x, z, s); return Math.hypot(s.x - x, s.z - z) < d.r + 1.6; });
        good &&= !paths.some((w) => { w.line.nearest(x, z, s); return Math.hypot(s.x - x, s.z - z) < w.way.w / 2 + 2; });
        good &&= !out.some((o) => Math.hypot(o.x - x, o.z - z) < 2.6 || (Math.hypot(o.x - x, o.z - z) < 5 && Math.abs(Math.sin(o.yaw - Math.atan2(nx, nz))) > 0.3));
        if (good && random.chance(0.72)) out.push({ x, z, yaw: Math.atan2(nx, nz) + (random.chance(0.8) ? 0 : Math.PI) });
      }
    });
  }
  return out;
}

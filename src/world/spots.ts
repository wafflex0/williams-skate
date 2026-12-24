import { Vector3 } from 'three';
import type { Post, Spot } from '../level';
import { inside } from './buildings';
import type { CampusData } from './data';
import type { CampusGround } from './ground';

/** A place to start: beside `near`, looking towards `view`. The exact point is searched for on the mapped paths. */
interface Wish { name: string; near: string; view: string; at?: [x: number, z: number, dx: number, dz: number] }
const wishes: Wish[] = [
  { name: 'Thompson Chapel', near: 'Thompson Memorial Chapel', view: 'Hopkins Hall' },
  { name: 'Berkshire Quad', near: 'Prospect House', view: 'East College' },
  { name: 'Paresky and Chapin', near: 'Paresky Student Center', view: 'Chapin Hall' },
  { name: 'Science Quad', near: 'Hopper Science Center', view: 'Morley Science Labs, Schow Science Library and Thompson Labs' },
  { name: 'Spring Street', near: 'Lasell Gymnasium and Simon Squash Center', view: 'The Log', at: [-23.4, 75.4, -0.3, 0.954] }, // the top of the street, looking down it,
  { name: 'Hopkins Hall', near: 'Hopkins Hall', view: 'Griffin Hall' },
  { name: 'Mission Park hill', near: 'Mission Park', view: 'Mission Park' },
  { name: 'Sawyer', near: 'Sawyer Library and Stetson Hall', view: 'Hollander Hall' },
];

const AHEAD = 32;
/** Paved points along real ways with a clear, gently falling run ahead and a view of the place. Best one for each wish. */
export function spots(campus: CampusData, ground: CampusGround, posts: Post[]): Spot[] {
  const paved = (x: number, z: number) => { const k = ground.kindAt(x, z); return k === 1 || k === 2 || k === 3; };
  const find = (n: string) => campus.buildings.find((b) => b.name === n);
  return wishes.flatMap(({ name, near, view, at: fixed }) => {
    if (fixed && ground.has(fixed[0], fixed[1])) return [{ name, pos: new Vector3(fixed[0], ground.heightAt(fixed[0], fixed[1]), fixed[1]), yaw: Math.atan2(-fixed[2], -fixed[3]) }];
    const at = find(near), to = find(view);
    if (!at || !to) return [];
    const hard = campus.buildings.filter((b) => Math.hypot(b.x - at.x, b.z - at.z) < 220);
    const trunks = posts.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) < 200);
    let best = -Infinity, spot: Spot | null = null;
    for (const w of campus.ways) {
      if (!['footway', 'pedestrian', 'path', 'cycleway', 'service', 'residential', 'unclassified'].includes(w.c)) continue;
      for (const line of [w.p, [...w.p].reverse()]) for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        for (let t = 1; t < len; t += 4) {
          const x = a[0] + d[0] * t, z = a[1] + d[1] * t, away = Math.hypot(x - at.x, z - at.z);
          if (away > 90 || !paved(x, z)) continue;
          const y = ground.heightAt(x, z);
          let run = 0, steep = 0, open = true;
          for (let s = 1, h = y; s <= AHEAD && open; s++) {
            const px = x + d[0] * s, pz = z + d[1] * s, now = ground.heightAt(px, pz);
            if (Math.abs(now - h) > 0.13 || hard.some((q) => q.parts.some((r) => inside(r.p, px, pz))) || trunks.some((p) => Math.hypot(p.x - px, p.z - pz) < 1)) open = false;
            else if (paved(px, pz)) run++;
            steep = Math.max(steep, h - now);
            h = now;
          }
          if (!open && run < 12) continue;
          // The camera sits 4 m behind and needs room too.
          if (hard.some((q) => q.parts.some((r) => inside(r.p, x - d[0] * 4, z - d[1] * 4)))) continue;
          const fall = (y - ground.heightAt(x + d[0] * 20, z + d[1] * 20)) / 20;
          const v = [to.x - x, to.z - z], far = Math.hypot(v[0], v[1]), facing = (v[0] * d[0] + v[1] * d[1]) / far;
          const score = run / AHEAD * 2 + (facing > 0.5 ? 1 + facing : facing) - Math.abs(fall - 0.035) * 22 - Math.max(0, away - 45) / 45 - Math.abs(far - 70) / 120;
          if (score > best) { best = score; spot = { name, pos: new Vector3(x, y, z), yaw: Math.atan2(-d[0], -d[1]) }; }
        }
      }
    }
    return spot ? [spot] : [];
  });
}

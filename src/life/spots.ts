import type { CampusData } from '../world/data';
import { spot } from './network';
import type { WalkGraph } from './paths';

export interface StartSpot { name: string; x: number; z: number; yaw: number }

const places: [string, string][] = [
  ['Hopkins Hall', 'Hopkins Hall'], ['Thompson Chapel', 'Thompson Memorial Chapel'], ['Griffin Hall', 'Griffin Hall'], ['Chapin Hall', 'Chapin Hall'],
  ['Sawyer Library', 'Sawyer Library and Stetson Hall'], ['Paresky Center', 'Paresky Student Center'], ['Science Center', 'Hopper Science Center'],
  ['Spring Street', 'Williams Bookstore'], ['Mission Park', 'Mission Park'],
];

/** Good places to start: on a path next to a well-known building, looking down the longer side of it. */
export function startSpots(campus: CampusData, walks: WalkGraph): StartSpot[] {
  const out: StartSpot[] = [], s = spot();
  for (const [name, building] of places) {
    const b = campus.buildings.find((q) => q.name === building);
    if (!b) continue;
    let best = Infinity, pick: StartSpot | null = null;
    for (const w of walks.walks) {
      if (w.drive || w.line.length < 22 || w.way.w < 1.9) continue;
      const at = Math.min(w.line.length - 4, Math.max(4, w.line.nearest(b.x, b.z, s)));
      if (walks.crossingsOf[w.id].some((c) => at > c.from - 2 && at < c.to + 2)) continue;
      w.line.sample(at, s);
      const d = Math.hypot(s.x - b.x, s.z - b.z) - Math.min(20, w.line.length / 4);
      if (d >= best) continue;
      best = d;
      const back = at > w.line.length / 2 ? -1 : 1;
      pick = { name, x: s.x, z: s.z, yaw: Math.atan2(-s.dx * back, -s.dz * back) };
    }
    if (pick) out.push(pick);
  }
  return out;
}

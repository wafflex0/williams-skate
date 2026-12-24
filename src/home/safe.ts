import { Vector3 } from 'three';
import type { Post } from '../level';
import type { Physics } from '../physics';
import { Grid, yawOf, type P, type Places } from './places';

export interface Start {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Metres from the point asked for. */
  moved: number;
}

const BODY = 1, REACH = 260, RUNWAY = 24;
const WATER = 5, TRACK = 7, MULCH = 10;
/** Paving of any kind: streets, paths, gravel, running track and courts, but no water, curb or planting bed. */
const hard = (kind: number) => (kind > 0 && kind < WATER) || (kind >= TRACK && kind < MULCH);
const ring = Array.from({ length: 16 }, (_, i): P => [Math.sin((i * Math.PI) / 8), Math.cos((i * Math.PI) / 8)]);

/** Finds safe ground to start from: rideable, open, nearly level, and clear of buildings, trees, water, steps and walls. */
export class SafeStart {
  private readonly posts = new Grid<Post>(8);
  private readonly steps = new Grid<{ a: P; b: P; w: number }>(8);

  constructor(private readonly places: Places, private readonly physics: Physics | null) {
    const { level } = places;
    for (const p of level.posts ?? []) { const r = p.radius + BODY; this.posts.add(p, p.x - r, p.z - r, p.x + r, p.z + r); }
    for (const s of level.campus.steps) {
      const m = s.w / 2 + 1.5;
      this.steps.add(s, Math.min(s.a[0], s.b[0]) - m, Math.min(s.a[1], s.b[1]) - m, Math.max(s.a[0], s.b[0]) + m, Math.max(s.a[1], s.b[1]) + m);
    }
  }

  /** `yaw`: the way we would like to face, if there is room. */
  find(x: number, z: number, yaw?: number): Start | null {
    [x, z] = this.onMap(x, z);
    let lawn: Start | null = null;
    for (let r = 0; r < REACH; r += 0.75) {
      if (lawn && r > lawn.moved + 25) return lawn; // grass will do when the nearest path is much farther
      const n = Math.max(1, Math.round((2 * Math.PI * r) / 1.2));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        const kind = this.places.level.ground.kindAt(px, pz), paved = hard(kind);
        if ((!paved && (lawn || kind !== 0)) || !this.clear(px, pz)) continue;
        const face = this.facing(px, pz, yaw);
        if (face === null || !this.solid(px, pz)) continue;
        const s: Start = { x: px, y: this.places.level.ground.heightAt(px, pz), z: pz, yaw: face, moved: r };
        if (paved) return s;
        lawn = s;
      }
    }
    return lawn;
  }

  /** The nearest point that is on the map, a little way in from the edge. */
  private onMap(x: number, z: number): P {
    const { tile, tiles } = this.places.level.campus, IN = 14;
    let best = Infinity, out: P = [x, z];
    for (const [tx, tz] of tiles) {
      const has = (c: number, r: number) => tiles.some(([a, b]) => a === tx + c && b === tz + r);
      const px = Math.max(tx * tile + (has(-1, 0) ? 0 : IN), Math.min((tx + 1) * tile - (has(1, 0) ? 0 : IN), x)), pz = Math.max(tz * tile + (has(0, -1) ? 0 : IN), Math.min((tz + 1) * tile - (has(0, 1) ? 0 : IN), z));
      const d = Math.hypot(px - x, pz - z);
      if (d < best) { best = d; out = [px, pz]; }
    }
    return out;
  }

  /** Quick look at the map data. */
  clear(x: number, z: number): boolean {
    const g = this.places.level.ground;
    if (![-12, 12].every((d) => g.has(x + d, z) && g.has(x, z + d))) return false;
    if ((g.kindAt(x, z) !== 0 && !hard(g.kindAt(x, z))) || g.greenAt(x, z) === 'woodland' || g.greenAt(x, z) === 'gardenBed') return false;
    if (this.places.toBuilding(x, z) < 1.4 || this.blocked(x, z, BODY)) return false;
    for (const s of this.steps.at(x, z)) {
      const run = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), d = [(s.b[0] - s.a[0]) / run, (s.b[1] - s.a[1]) / run];
      const along = (x - s.a[0]) * d[0] + (z - s.a[1]) * d[1], side = Math.abs((z - s.a[1]) * d[0] - (x - s.a[0]) * d[1]);
      if (along > -1.2 && along < run + 1.2 && side < s.w / 2 + 1) return false;
    }
    const y = g.heightAt(x, z);
    return ring.every(([dx, dz], i) => i % 2 || (Math.abs(g.heightAt(x + dx * 0.7, z + dz * 0.7) - y) < 0.13 && Math.abs(g.heightAt(x + dx * 1.4, z + dz * 1.4) - y) < 0.25 && g.kindAt(x + dx * 1.4, z + dz * 1.4) !== WATER));
  }
  private blocked(x: number, z: number, room: number) { return this.posts.at(x, z).some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + room); }

  /** The best way to face, or null if boxed in. Along the path if there is one. */
  private facing(x: number, z: number, yaw?: number): number | null {
    const way = this.places.wayAt(x, z);
    const run = ([dx, dz]: P) => {
      const g = this.places.level.ground;
      let paved = 0, h = g.heightAt(x, z), s = 1;
      const from = h;
      for (; s <= RUNWAY; s++) {
        const px = x + dx * s, pz = z + dz * s, now = g.heightAt(px, pz), kind = g.kindAt(px, pz);
        if (!g.has(px, pz) || kind === WATER || Math.abs(now - h) > 0.2 || this.blocked(px, pz, 0.5) || this.places.toBuilding(px, pz) < 0.6) break;
        if (hard(kind)) paved++;
        h = now;
      }
      return { long: s - 1, score: paved + (s - 1) * 0.3 + Math.max(-4, Math.min(4, (from - h) * 2)) }; // a little downhill is welcome
    };
    if (yaw !== undefined && run([-Math.sin(yaw), -Math.cos(yaw)]).long >= 5) return yaw;
    const ways: P[] = way ? [way.dir, [-way.dir[0], -way.dir[1]]] : ring;
    let best: P | null = null, top = -Infinity;
    for (const d of ways) { const r = run(d); if (r.long >= 5 && r.score > top) { top = r.score; best = d; } }
    return best && yawOf(...best);
  }

  /** Asks the physics too: it knows walls, hedges and porches that the map does not. */
  private solid(x: number, z: number): boolean {
    if (!this.physics) return true;
    const y = this.places.level.ground.heightAt(x, z);
    const down = this.physics.ray(new Vector3(x, y + 1.9, z), new Vector3(0, -1, 0), 4, true);
    if (!down || Math.abs(down.point.y - y) > 0.12 || down.normal.y < 0.96) return false;
    if (this.physics.ray(new Vector3(x, y + 0.3, z), new Vector3(0, 1, 0), 2.2, true)) return false;
    return ring.every(([dx, dz], i) => i % 2 || [0.45, 1.2].every((h) => !this.physics!.ray(new Vector3(x, y + h, z), new Vector3(dx, 0, dz), 0.8, true)));
  }
}

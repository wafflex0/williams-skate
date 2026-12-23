import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { rails, solids, type Solid } from './park';
import type { Surface } from './tuning';

export interface Hit {
  dist: number;
  point: Vector3;
  normal: Vector3;
  surface: Surface | 'rail';
}

/** Side faces plus end caps of an extruded profile, as triangles. */
export function extrude(s: Solid): { positions: number[]; indices: number[] } {
  const n = s.profile.length;
  const positions: number[] = [];
  const indices: number[] = [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [z0, y0] = s.profile[i];
    const [z1, y1] = s.profile[(i + 1) % n];
    area += z0 * y1 - z1 * y0;
  }
  // Wind so that outward faces are counter-clockwise when seen from outside.
  const pts = area < 0 ? [...s.profile].reverse() : s.profile;
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const k = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (let i = 0; i < n; i++) {
    const [z0, y0] = pts[i];
    const [z1, y1] = pts[(i + 1) % n];
    quad([s.x0, y0, z0], [s.x1, y0, z0], [s.x1, y1, z1], [s.x0, y1, z1]);
  }
  return { positions, indices: [...indices, ...caps(s, pts, positions)] };
}

function caps(s: Solid, pts: [number, number][], positions: number[]): number[] {
  // Ear clipping: quarter-pipe profiles are not convex.
  const out: number[] = [];
  const left = positions.length / 3;
  for (const [z, y] of pts) positions.push(s.x0, y, z);
  const right = positions.length / 3;
  for (const [z, y] of pts) positions.push(s.x1, y, z);
  const idx = pts.map((_, i) => i);
  const cross = (a: number, b: number, c: number) =>
    (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[c][0] - pts[a][0]) * (pts[b][1] - pts[a][1]);
  let guard = 500;
  while (idx.length > 2 && guard-- > 0) {
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length];
      const b = idx[i];
      const c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 0) {
        if (Math.abs(cross(a, b, c)) < 1e-9) { idx.splice(i, 1); break; }
        continue;
      }
      const blocked = idx.some((p) => p !== a && p !== b && p !== c && cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0);
      if (blocked) continue;
      out.push(left + a, left + b, left + c, right + a, right + c, right + b);
      idx.splice(i, 1);
      break;
    }
  }
  return out;
}

export class Physics {
  private world!: RAPIER.World;
  private surfaces = new Map<number, Surface | 'rail'>();

  static async create(): Promise<Physics> {
    await RAPIER.init();
    const p = new Physics();
    p.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    for (const s of solids) {
      const g = extrude(s);
      const c = p.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(g.positions), new Uint32Array(g.indices)));
      p.surfaces.set(c.handle, s.surface);
    }
    for (const r of rails) {
      if (r.kind !== 'rail') continue;
      const c = p.world.createCollider(RAPIER.ColliderDesc.convexHull(railHull(r.a, r.b))!);
      p.surfaces.set(c.handle, 'rail');
    }
    p.world.step();
    return p;
  }

  ray(origin: Vector3, dir: Vector3, max: number, includeRails = false): Hit | null {
    const h = this.world.castRayAndGetNormal(
      new RAPIER.Ray(origin, dir), max, false, undefined, undefined, undefined, undefined,
      includeRails ? undefined : (c) => this.surfaces.get(c.handle) !== 'rail',
    );
    if (!h) return null;
    const normal = new Vector3(h.normal.x, h.normal.y, h.normal.z);
    if (normal.dot(dir) > 0) normal.negate();
    return {
      dist: h.timeOfImpact,
      point: origin.clone().addScaledVector(dir, h.timeOfImpact),
      normal,
      surface: this.surfaces.get(h.collider.handle) ?? 'asphalt',
    };
  }
}

/** Thin slab hanging below the rail line: rolling into a rail stops you. */
function railHull(a: Vector3, b: Vector3): Float32Array {
  const out: number[] = [];
  for (const p of [a, b]) for (const dx of [-0.03, 0.03]) for (const dy of [0, -0.3]) out.push(p.x + dx, p.y + dy, p.z);
  return new Float32Array(out);
}

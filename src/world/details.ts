import { ShapeUtils, Vector2, Vector3 } from 'three';
import type { Rail } from '../park';
import type { CampusData } from './data';
import { MeshBuilder } from './geometry';
import type { CampusGround } from './ground';

type P = [number, number];
const LIFT = 0.012;

/** A painted stripe that follows the ground, in short pieces. */
function stripe(b: MeshBuilder, g: CampusGround, a: P, c: P, width: number) {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  if (len < 0.05) return;
  const n = Math.ceil(len / 0.7), ox = (-(c[1] - a[1]) / len) * width / 2, oz = ((c[0] - a[0]) / len) * width / 2;
  let last = -1;
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((c[0] - a[0]) * i) / n, z = a[1] + ((c[1] - a[1]) * i) / n;
    const nor = g.normalAt(x, z);
    const l = b.vertex(x - ox, g.heightAt(x - ox, z - oz) + LIFT, z - oz, ...nor, x - ox, z - oz);
    b.vertex(x + ox, g.heightAt(x + ox, z + oz) + LIFT, z + oz, ...nor, x + ox, z + oz);
    if (last >= 0) b.indices.push(last, last + 1, l, last + 1, l + 1, l);
    last = l;
  }
}

/** Road centre lines, zebra crossings and field lines, split by tile so they cull. */
export function markings(campus: CampusData, g: CampusGround): Map<string, MeshBuilder> {
  const out = new Map<string, MeshBuilder>();
  const white: [number, number, number] = [0.8, 0.8, 0.77], yellow: [number, number, number] = [0.74, 0.45, 0.05];
  const at = (p: P, tint: [number, number, number]) => {
    const k = `${Math.floor(p[0] / campus.tile)},${Math.floor(p[1] / campus.tile)}`;
    let v = out.get(k);
    if (!v) out.set(k, (v = new MeshBuilder()));
    v.tint = tint;
    return v;
  };
  for (const m of campus.marks) for (let i = 1; i < m.line.length; i++) {
    const a = m.line[i - 1], c = m.line[i], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (!g.has(...a) || !g.has(...c) || len < 0.05) continue;
    const d: P = [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
    if (m.kind === 'centre') {
      for (const s of [-0.12, 0.12]) stripe(at(a, yellow), g, [a[0] - d[1] * s, a[1] + d[0] * s], [c[0] - d[1] * s, c[1] + d[0] * s], m.width);
    } else if (m.kind === 'field') stripe(at(a, white), g, a, c, m.width);
    else for (let s = 0.45; s < len - 0.2; s += 1.05) {
      const x = a[0] + d[0] * s, z = a[1] + d[1] * s, w = m.width / 2;
      stripe(at(a, white), g, [x - d[1] * w, z + d[0] * w], [x + d[1] * w, z - d[0] * w], 0.45);
    }
  }
  return out;
}

const CURB = 0.14;
/** Parking and traffic islands stand a curb's height proud of the road, so you can ollie onto them and grind the edge. */
export function islands(campus: CampusData, g: CampusGround): { stone: MeshBuilder; turf: MeshBuilder; shell: MeshBuilder; rails: Rail[] } {
  const stone = new MeshBuilder(), turf = new MeshBuilder(), shell = new MeshBuilder(), rails: Rail[] = [];
  for (const raw of campus.islands) {
    if (!raw.every((p) => g.has(...p))) continue;
    const pts = raw.map((p) => new Vector2(...p));
    if (ShapeUtils.area(pts) < 0) pts.reverse();
    const top = (p: Vector2) => g.heightAt(p.x, p.y) + CURB;
    const n = pts.length;
    const inner = pts.map((b, i) => {
      const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n];
      const u = b.clone().sub(a).normalize(), v = c.clone().sub(b).normalize();
      const m = new Vector2(-u.y - v.y, u.x + v.x), k = 0.16 / Math.max(0.5, 1 + u.dot(v));
      return b.clone().addScaledVector(m, k);
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], b = pts[j], len = a.distanceTo(b);
      const nx = (b.y - a.y) / len, nz = -(b.x - a.x) / len;
      for (const m of [stone, shell]) {
        const k = m.vertex(a.x, top(a) - 0.5, a.y, nx, 0, nz, 0, 0);
        m.vertex(b.x, top(b) - 0.5, b.y, nx, 0, nz, len, 0);
        m.vertex(b.x, top(b), b.y, nx, 0, nz, len, 0.5);
        m.vertex(a.x, top(a), a.y, nx, 0, nz, 0, 0.5);
        m.indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      const k = stone.vertex(a.x, top(a), a.y, 0, 1, 0, a.x, a.y);
      for (const q of [b, inner[j], inner[i]]) stone.vertex(q.x, top(q), q.y, 0, 1, 0, q.x, q.y);
      stone.indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
      if (len > 2.5) rails.push({ name: 'Curb', kind: 'ledge', unseen: true, a: new Vector3(a.x, top(a), a.y), b: new Vector3(b.x, top(b), b.y) });
    }
    for (const [m, ring] of [[turf, inner], [shell, pts]] as const) {
      const first = m.positions.length / 3;
      for (const q of ring) m.vertex(q.x, top(q), q.y, 0, 1, 0, q.x, q.y);
      for (const [a, b, c] of ShapeUtils.triangulateShape([...ring], [])) {
        const up = (ring[b].x - ring[a].x) * (ring[c].y - ring[a].y) - (ring[c].x - ring[a].x) * (ring[b].y - ring[a].y) < 0;
        m.indices.push(first + a, first + (up ? b : c), first + (up ? c : b));
      }
    }
  }
  return { stone, turf, shell, rails };
}

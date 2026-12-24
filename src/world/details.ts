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
    } else if (m.kind !== 'crossing') stripe(at(a, white), g, a, c, m.width);
    else {
      const w = m.width / 2;
      /** A bar along the traffic, `s` metres over the street, from `u` to `v` metres beside the middle of the crossing. */
      const bar = (s: number, u: number, v: number, wide: number) => stripe(at(a, white), g, [a[0] + d[0] * s - d[1] * u, a[1] + d[1] * s + d[0] * u], [a[0] + d[0] * s - d[1] * v, a[1] + d[1] * s + d[0] * v], wide);
      if (m.style === 'lines') for (const u of [-w, w]) stripe(at(a, white), g, [a[0] - d[1] * u, a[1] + d[0] * u], [c[0] - d[1] * u, c[1] + d[0] * u], 0.3);
      else if (m.style === 'blocks') for (let s = 0.7; s < len - 0.3; s += 1.35) for (const e of [-1, 1]) bar(s + e * 0.2, e * w, e * (w - 0.95), 0.6);
      else if (m.style === 'framed' || m.style === 'worn') {
        for (const u of [-w, w]) {
          if (m.style === 'framed') stripe(at(a, white), g, [a[0] - d[1] * u, a[1] + d[0] * u], [c[0] - d[1] * u, c[1] + d[0] * u], 0.22);
          else for (let s = 0; s < len - 0.2; s += 1.15) stripe(at(a, s > 1.8 && s < len - 2.2 ? [0.42, 0.42, 0.41] : white), g, [a[0] + d[0] * s - d[1] * u, a[1] + d[1] * s + d[0] * u], [a[0] + d[0] * Math.min(len, s + 0.95) - d[1] * u, a[1] + d[1] * Math.min(len, s + 0.95) + d[0] * u], 0.2);
        }
        for (let s = 0.5; s < len; s += 0.85) if (m.style === 'framed' || s < 1.6 || s > len - 1.1) bar(s, w, -w, 0.28);
      }
      else for (let s = 0.45; s < len - 0.2; s += 1.05) bar(s, w, -w, 0.45);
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

/** The four corners of a marble block: along one side, then back along the other. */
export function blockCorners({ line: [a, c], w }: CampusData['blocks'][number]): P[] {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]), ox = (-(c[1] - a[1]) * w) / len / 2, oz = ((c[0] - a[0]) * w) / len / 2;
  return [[a[0] - ox, a[1] - oz], [c[0] - ox, c[1] - oz], [c[0] + ox, c[1] + oz], [a[0] + ox, a[1] + oz]];
}

/** The white marble blocks of the rock garden by Chapin Hall: solid, low enough to ollie, with edges to grind. */
export function marbleBlocks(campus: CampusData, g: CampusGround): { stone: MeshBuilder; shell: MeshBuilder; rails: Rail[] } {
  const stone = new MeshBuilder(), shell = new MeshBuilder(), rails: Rail[] = [];
  stone.tint = [0.86, 0.85, 0.82];
  for (const b of campus.blocks ?? []) {
    const { line: [a, c], h } = b, p = blockCorners(b), len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (!g.has(...a) || !g.has(...c)) continue;
    const lie = p.map((q) => g.heightAt(...q)), low = Math.min(...lie) - 0.1;
    // The top follows the slope along the block and is level across it.
    const ends = [(lie[0] + lie[3]) / 2 + h, (lie[1] + lie[2]) / 2 + h], top = [ends[0], ends[1], ends[1], ends[0]];
    for (const m of [stone, shell]) {
      for (let i = 0; i < 4; i++) {
        const q = p[i], r = p[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]), nx = (r[1] - q[1]) / l, nz = -(r[0] - q[0]) / l;
        const k = m.vertex(q[0], low, q[1], nx, 0, nz, 0, 0);
        m.vertex(r[0], low, r[1], nx, 0, nz, l, 0);
        m.vertex(r[0], top[(i + 1) % 4], r[1], nx, 0, nz, l, h);
        m.vertex(q[0], top[i], q[1], nx, 0, nz, 0, h);
        m.indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      const k = m.vertex(p[0][0], top[0], p[0][1], 0, 1, 0, 0, 0);
      for (let i = 1; i < 4; i++) m.vertex(p[i][0], top[i], p[i][1], 0, 1, 0, p[i][0] - p[0][0], p[i][1] - p[0][1]);
      m.indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    if (len > 1.4) for (const [q, r] of [[0, 1], [3, 2]]) rails.push({ name: 'Marble block', kind: 'ledge', unseen: true, a: new Vector3(p[q][0], top[q], p[q][1]), b: new Vector3(p[r][0], top[r], p[r][1]) });
  }
  return { stone, shell, rails };
}

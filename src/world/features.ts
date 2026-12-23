import { Box3, Mesh, Vector3 } from 'three';
import type { Gap, Rail } from '../park';
import type { Breaks, CampusData, StepData, WallData } from './data';
import { MeshBuilder } from './geometry';
import type { Surface } from '../tuning';
import { rolls, type CampusGround } from './ground';
import { worldMaterial, type WorldKind } from './materials';

type P = [number, number];
type V = [number, number, number];

const COPING = 0.35, LIP = 0.04, RAIL = 0.76;
const STONE: V = [0.42, 0.4, 0.37], METAL: V = [0.03, 0.032, 0.035];

/** Two triangles facing `n`, whichever way round the corners come. */
function quad(b: MeshBuilder, q: V[], n: V, uv: P[]) {
  const e = q[1].map((v, k) => v - q[0][k]), f = q[2].map((v, k) => v - q[0][k]);
  const front = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] > 0;
  const i = b.vertex(...q[0], ...n, ...uv[0]);
  for (let k = 1; k < 4; k++) b.vertex(...q[k], ...n, ...uv[k]);
  b.indices.push(...(front ? [i, i + 1, i + 2, i, i + 2, i + 3] : [i, i + 2, i + 1, i, i + 3, i + 2]));
}

/** Position on a flight: `t` metres up the run from the bottom riser, `side` metres to the right of the middle. */
const frame = (s: StepData) => {
  const run = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const d: P = [(s.b[0] - s.a[0]) / run, (s.b[1] - s.a[1]) / run];
  return { run, d, at: (t: number, side: number): P => [s.a[0] + d[0] * t - d[1] * side, s.a[1] + d[1] * t + d[0] * side] };
};

/** n risers and n - 1 treads between the measured bottom and top. */
function flight(b: MeshBuilder, s: StepData) {
  const { run, d, at } = frame(s), n = s.n, w = s.w / 2, rise = (s.hi - s.lo) / n, tread = run / (n - 1);
  const back: V = [-d[0], 0, -d[1]];
  for (let i = 0; i < n; i++) {
    const t0 = i * tread, t1 = t0 + tread, y0 = s.lo + i * rise, y1 = y0 + rise;
    const l = at(t0, -w), r = at(t0, w), l1 = at(t1, -w), r1 = at(t1, w);
    const low = i ? y0 : y0 - 0.4;
    quad(b, [[l[0], low, l[1]], [r[0], low, r[1]], [r[0], y1, r[1]], [l[0], y1, l[1]]], back, [[0, low], [s.w, low], [s.w, y1], [0, y1]]);
    if (i === n - 1) break;
    quad(b, [[l[0], y1, l[1]], [r[0], y1, r[1]], [r1[0], y1, r1[1]], [l1[0], y1, l1[1]]], [0, 1, 0], [[0, t0], [s.w, t0], [s.w, t1], [0, t1]]);
    for (const [p, q, side] of [[l, l1, -1], [r, r1, 1]] as const)
      quad(b, [[p[0], y0 - 0.7, p[1]], [q[0], y0 - 0.7, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [-d[1] * side, 0, d[0] * side], [[t0, y0 - 0.7], [t1, y0 - 0.7], [t1, y1], [t0, y1]]);
  }
}

/** Handrails are in none of the sources. Any flight of four or more risers gets a pair, as building rules ask; they are marked as guesses. */
function handrails(s: StepData): Rail[] {
  if (s.n < 4) return [];
  const { run, at } = frame(s), w = s.w / 2 - 0.1;
  return (s.w > 7 ? [-w, 0, w] : [-w, w]).map((side) => {
    const [ax, az] = at(run + 0.25, side), [bx, bz] = at(-0.25, side);
    return { name: 'Handrail', kind: 'rail', unseen: true, guess: true, a: new Vector3(ax, s.hi + RAIL, az), b: new Vector3(bx, s.lo + RAIL, bz) };
  });
}

function drawRail(b: MeshBuilder, r: Rail) {
  const axis = r.b.clone().sub(r.a), len = axis.length();
  const n = Math.max(1, Math.round(len / 1.8));
  tube(b, r.a, r.b, 0.024);
  for (let i = 0; i <= n; i++) {
    const p = r.a.clone().lerp(r.b, n === 1 && !i ? 0.06 : Math.min(0.96, Math.max(0.04, i / n)));
    tube(b, p, p.clone().setY(p.y - RAIL - 0.25), 0.02);
  }
}
function tube(b: MeshBuilder, a: Vector3, c: Vector3, radius: number) {
  const d = c.clone().sub(a).normalize(), u = new Vector3(d.y > 0.9 || d.y < -0.9 ? 1 : 0, d.y > 0.9 || d.y < -0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u);
  const first = b.positions.length / 3;
  for (let i = 0; i <= 6; i++) {
    const n = u.clone().multiplyScalar(Math.cos((i * Math.PI) / 3)).addScaledVector(v, Math.sin((i * Math.PI) / 3));
    for (const p of [a, c]) b.vertex(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius, n.x, n.y, n.z, i / 6, 0);
    if (i) b.indices.push(first + 2 * i - 2, first + 2 * i, first + 2 * i - 1, first + 2 * i - 1, first + 2 * i, first + 2 * i + 1);
  }
}

/** A stone face from the low ground to the high ground, with a coping you can grind. */
function wall(b: MeshBuilder, w: WallData): Rail[] {
  const n = w.p.length;
  const left = (i: number): P => {
    // Mitred normal towards the high side.
    const dir = (a: P, c: P): P => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; };
    const u = dir(w.p[Math.max(0, i - 1)], w.p[Math.max(1, i)]), v = dir(w.p[Math.min(n - 2, i)], w.p[Math.min(n - 1, i + 1)]);
    const k = 1 / Math.max(0.6, 1 + u[0] * v[0] + u[1] * v[1]);
    return [(u[0] + v[0]) * k, (u[1] + v[1]) * k];
  };
  const pt = (i: number, off: number, y: number): V => { const o = left(i); return [w.p[i][0] + o[0] * off, y, w.p[i][1] + o[1] * off]; };
  let run = 0;
  for (let i = 1; i < n; i++) {
    const j = i - 1, len = Math.hypot(w.p[i][0] - w.p[j][0], w.p[i][1] - w.p[j][1]);
    const o: V = [-(w.p[i][1] - w.p[j][1]) / len, 0, (w.p[i][0] - w.p[j][0]) / len]; // towards the low side
    const ty = [w.top[j] + LIP, w.top[i] + LIP], fy = [w.foot[j] - 0.5, w.foot[i] - 0.5];
    quad(b, [pt(j, -0.03, fy[0]), pt(i, -0.03, fy[1]), pt(i, -0.03, ty[1]), pt(j, -0.03, ty[0])], o, [[run, fy[0]], [run + len, fy[1]], [run + len, ty[1]], [run, ty[0]]]);
    quad(b, [pt(j, -0.03, ty[0]), pt(i, -0.03, ty[1]), pt(i, COPING, ty[1]), pt(j, COPING, ty[0])], [0, 1, 0], [[run, 0], [run + len, 0], [run + len, COPING], [run, COPING]]);
    quad(b, [pt(j, COPING, ty[0] - 0.4), pt(i, COPING, ty[1] - 0.4), pt(i, COPING, ty[1]), pt(j, COPING, ty[0])], [-o[0], 0, -o[2]], [[run, 0], [run + len, 0], [run + len, 0.4], [run, 0.4]]);
    if (j === 0 || i === n - 1) {
      const e = j === 0 ? 0 : i, s = j === 0 ? -1 : 1, y = w.top[e] + LIP, f = w.foot[e] - 0.5;
      quad(b, [pt(e, -0.03, f), pt(e, COPING, f), pt(e, COPING, y), pt(e, -0.03, y)], [-o[2] * -s, 0, o[0] * -s], [[0, f], [COPING, f], [COPING, y], [0, y]]);
    }
    run += len;
  }
  // Long straight stretches become one ledge each.
  const at = (i: number) => new Vector3(...pt(i, 0.05, w.top[i] + LIP)), out: Rail[] = [];
  for (let i = 0; i < n - 1;) {
    let j = i + 1;
    const fits = (e: number) => { const a = at(i), d = at(e).sub(a).normalize(); for (let k = i + 1; k < e; k++) { const q = at(k).sub(a); if (q.addScaledVector(d, -q.dot(d)).length() > 0.07) return false; } return true; };
    while (j + 1 < n && fits(j + 1)) j++;
    if (at(i).distanceTo(at(j)) > 1.4) out.push({ name: 'Wall', kind: 'ledge', unseen: true, a: at(i), b: at(j) });
    i = j;
  }
  return out;
}

/** Clearing a flight in one go scores, more for more steps. */
function gap(s: StepData): Gap | null {
  if (s.n < 3 || s.hi - s.lo > 4) return null;
  const { run, at } = frame(s), w = s.w / 2 + 0.8;
  const zone = (t0: number, t1: number, y0: number, y1: number) => new Box3().setFromPoints([t0, t1].flatMap((t) => [-w, w].flatMap((side) => { const [x, z] = at(t, side); return [new Vector3(x, y0, z), new Vector3(x, y1, z)]; })));
  const place = s.near.replace(/ (Hall|House|Student Center|Building|Center)$/, '').replace(/ \(.*\)| and .*/g, '');
  return { name: `${place} ${s.n} Stair`, points: s.n * 80, from: zone(run - 0.3, run + 5, s.hi - 0.5, s.hi + 0.8), to: zone(-9, 0.1, s.lo - 1.5, s.lo + 0.6) };
}

/** Every flight of steps and retaining wall that the sources show. */
export function features(campus: CampusData, breaks: Breaks, ground: CampusGround) {
  const tiles = new Map<string, Map<WorldKind, MeshBuilder>>();
  const pick = (p: P, kind: WorldKind, tint: V | null) => {
    const k = `${Math.floor(p[0] / campus.tile)},${Math.floor(p[1] / campus.tile)}`;
    let t = tiles.get(k);
    if (!t) tiles.set(k, (t = new Map()));
    let b = t.get(kind);
    if (!b) t.set(kind, (b = new MeshBuilder()));
    b.tint = tint;
    return b;
  };
  const steps = new MeshBuilder(), shell = new MeshBuilder();
  /** High ground at breaks, by how it rolls. */
  const cover = new Map<Surface, MeshBuilder>();
  const rails: Rail[] = [], gaps: Gap[] = [];
  for (const s of campus.steps) {
    flight(steps, s);
    flight(pick(s.a, 'concrete', null), s);
    for (const r of handrails(s)) { rails.push(r); drawRail(pick(s.a, 'trim', METAL), r); }
    const g = gap(s);
    if (g) gaps.push(g);
  }
  for (const w of breaks.walls) {
    rails.push(...wall(shell, w));
    wall(pick(w.p[0], 'stoneWall', STONE), w);
  }
  for (const [tile, c] of Object.entries(breaks.cover)) {
    const at = tile.split(',').map((v) => (Number(v) + 0.5) * campus.tile) as P;
    for (const [kind, { v, i }] of Object.entries(c.kinds)) {
      const roll = rolls[campus.kinds[Number(kind)]];
      let b = cover.get(roll);
      if (!b) cover.set(roll, (b = new MeshBuilder()));
      const first = b.positions.length / 3;
      for (let k = 0; k < v.length; k += 3) b.vertex(v[k], v[k + 1], v[k + 2], 0, 1, 0, 0, 0);
      for (const q of i) b.indices.push(first + q);
    }
    for (const f of c.faces) {
      const q = [0, 1, 2, 3].map((k) => f.slice(k * 3, k * 3 + 3) as V);
      const dx = q[1][0] - q[0][0], dz = q[1][2] - q[0][2], l = Math.hypot(dx, dz) || 1;
      let n: V = [dz / l, 0, -dx / l];
      // The open side is the lower one.
      const mx = (q[0][0] + q[1][0]) / 2, mz = (q[0][2] + q[1][2]) / 2;
      if (ground.heightAt(mx + n[0] * 0.05, mz + n[2] * 0.05) > ground.heightAt(mx - n[0] * 0.05, mz - n[2] * 0.05)) n = [-n[0], 0, -n[2]];
      for (const b of [shell, pick(at, 'stoneWall', STONE)]) quad(b, q, n, [[0, q[0][1]], [l, q[1][1]], [l, q[2][1]], [0, q[3][1]]]);
    }
  }
  const meshes = [...tiles.values()].flatMap((t) => [...t].map(([kind, b]) => {
    const m = new Mesh(b.build(), worldMaterial(kind));
    m.name = kind;
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }));
  return { meshes, steps, shell, cover, rails, gaps };
}

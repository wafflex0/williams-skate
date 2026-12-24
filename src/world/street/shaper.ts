import type { MeshBuilder } from '../geometry';

export type RGB = [number, number, number];
type V = [number, number, number];

/** Small round and square shapes, written into one mesh at a place and turn. y is up, z is the front. */
export class Shaper {
  private x = 0; private y = 0; private z = 0; private s = 0; private c = 1;
  constructor(private readonly b: MeshBuilder) {}

  at(x: number, y: number, z: number, yaw: number) { this.x = x; this.y = y; this.z = z; this.s = Math.sin(yaw); this.c = Math.cos(yaw); }
  private put(p: V, n: V): number {
    const { s, c } = this, X = this.x + p[0] * c + p[2] * s, Z = this.z - p[0] * s + p[2] * c;
    return this.b.vertex(X, this.y + p[1], Z, n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c, X, Z);
  }
  /** Four corners in turn, seen from the side `n` points to. */
  private quad(q: V[], n: V) {
    const [a, b, c, d] = q.map((p) => this.put(p, n)), e = [0, 1, 2].map((k) => q[1][k] - q[0][k]), f = [0, 1, 2].map((k) => q[2][k] - q[0][k]);
    const front = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] > 0;
    this.b.indices.push(...(front ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
  }

  box(tint: RGB, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0) {
    this.b.tint = tint;
    const s = Math.sin(turn), c = Math.cos(turn), p = (i: number, j: number, k: number): V => [x + (i * w * c + k * d * s) / 2, y + (j * h) / 2, z + (k * d * c - i * w * s) / 2];
    this.quad([p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1)], [0, 1, 0]);
    this.quad([p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)], [0, -1, 0]);
    for (const e of [-1, 1]) {
      this.quad([p(-1, -1, e), p(1, -1, e), p(1, 1, e), p(-1, 1, e)], [s * e, 0, c * e]);
      this.quad([p(e, -1, -1), p(e, -1, 1), p(e, 1, 1), p(e, 1, -1)], [c * e, 0, -s * e]);
    }
  }

  /** An outline of radius and height, turned about an upright line. */
  lathe(tint: RGB, line: [number, number][], n: number, x = 0, z = 0) {
    this.b.tint = tint;
    for (let i = 1; i < line.length; i++) {
      const [r0, y0] = line[i - 1], [r1, y1] = line[i], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l, first = this.b.positions.length / 3;
      for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); this.put([x + s * r0, y0, z + c * r0], [s * nr, ny, c * nr]); this.put([x + s * r1, y1, z + c * r1], [s * nr, ny, c * nr]); }
      for (let k = 0; k < n; k++) { const a = first + k * 2; if (r0) this.b.indices.push(a, a + 2, a + 1); if (r1) this.b.indices.push(a + 1, a + 2, a + 3); }
    }
  }
  dome(tint: RGB, x: number, y: number, z: number, r: number, h: number) { this.lathe(tint, [[r, y], [r * 0.95, y + h * 0.45], [r * 0.6, y + h * 0.85], [0, y + h]], 7, x, z); }

  /** A round bar along points. */
  tube(tint: RGB, line: V[], r: number, n: number) {
    this.b.tint = tint;
    const first = this.b.positions.length / 3;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], q = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]), d: V = [(q[0] - a[0]) / l, (q[1] - a[1]) / l, (q[2] - a[2]) / l];
      const h: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], cross = (e: V, f: V): V => [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      let u = cross(h, d); const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
      const v = cross(d, u);
      for (let k = 0; k <= n; k++) { const t = (k / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), m: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; this.put([p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r], m); }
    });
    for (let i = 0; i + 1 < line.length; i++) for (let k = 0; k < n; k++) { const a = first + i * (n + 1) + k, b = a + n + 1; this.b.indices.push(a, a + 1, b, b, a + 1, b + 1); }
  }

  /** Four upright walls and a top over a four-cornered place, in map metres. */
  prism(tint: RGB, p: [number, number][], top: number[], low: number[]) {
    this.at(0, 0, 0, 0);
    this.b.tint = tint;
    const mx = p.reduce((s, q) => s + q[0], 0) / 4, mz = p.reduce((s, q) => s + q[1], 0) / 4;
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4], j = (i + 1) % 4, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
      if ((a[0] - mx) * nx + (a[1] - mz) * nz < 0) { nx = -nx; nz = -nz; }
      this.quad([[a[0], low[i], a[1]], [b[0], low[j], b[1]], [b[0], top[j], b[1]], [a[0], top[i], a[1]]], [nx, 0, nz]);
    }
    const run = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), k = (top[1] - top[0]) / run, l = Math.hypot(1, k);
    this.quad(p.map((q, i): V => [q[0], top[i], q[1]]), [(-k * (p[1][0] - p[0][0])) / run / l, 1 / l, (-k * (p[1][1] - p[0][1])) / run / l]);
  }

  /** Flat on the ground, at the height the ground has there. */
  disc(tint: RGB, r: number, y: (x: number, z: number) => number) {
    this.b.tint = tint;
    const n = 16, mid = this.b.vertex(this.x, y(this.x, this.z), this.z, 0, 1, 0, 0, 0);
    for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r; this.b.vertex(x, y(x, z), z, 0, 1, 0, 0, 0); if (k) this.b.indices.push(mid, mid + k, mid + k + 1); }
  }
  patch(tint: RGB, x: number, z: number, w: number, d: number, y: (x: number, z: number) => number) {
    this.b.tint = tint;
    const at = (i: number, k: number) => { const u = x + (i * w) / 2, v = z + (k * d) / 2, X = this.x + u * this.c + v * this.s, Z = this.z - u * this.s + v * this.c; return this.b.vertex(X, y(X, Z), Z, 0, 1, 0, 0, 0); };
    const a = at(-1, -1), b = at(-1, 1), c = at(1, 1), e = at(1, -1);
    this.b.indices.push(a, b, c, a, c, e);
  }
}

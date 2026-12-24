import type { CampusLevel } from '../world/campus';
import type { BuildingData } from '../world/data';
import { Grid, type P } from './places';

/** Warm paper, autumn trees, college buildings in purple. */
export const inks = {
  edge: '#a3956f', street: '#fffaf0', path: '#f7e9cd', brick: '#e8b596', gravel: '#eadcb6', curb: '#cfc2a0', water: '#8fbcc6',
  town: '#cdbd9d', stone: '#7b6a52', line: '#ffffff', centre: '#e3a92b',
};
const greens: Record<string, [number, number, number]> = { lawn: [214, 213, 152], rough: [221, 208, 160], sportsField: [189, 204, 128], gardenBed: [222, 182, 134], woodland: [194, 182, 118] };
const leaf = ['#d9822b', '#e2a23a', '#c4552d', '#cf6b2a', '#e7b94a', '#a8a244', '#b8452f'], pine = ['#5f7a4c', '#52704a', '#6c8350'];
const LIGHT = [-0.55, 0.62, -0.56]; // from the north west, as on most printed maps
const SHADE: P = [0.42, 0.42]; // shadow of one metre of height

/** The part of a polygon where a * x + b * z <= c. */
function cut(p: P[], a: number, b: number, c: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < p.length; i++) {
    const q = p[i], r = p[(i + 1) % p.length], dq = a * q[0] + b * q[1] - c, dr = a * r[0] + b * r[1] - c;
    if (dq <= 0) out.push(q);
    if ((dq < 0 && dr > 0) || (dq > 0 && dr < 0)) { const t = dq / (dq - dr); out.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]); }
  }
  return out;
}
const tone = (rgb: [number, number, number], k: number) => `rgb(${rgb.map((v) => Math.round(Math.max(0, Math.min(255, k > 1 ? v + (255 - v) * (k - 1) : v * k)))).join()})`;

interface Roof { b: BuildingData; faces: { p: P[]; color: string }[]; rings: P[][]; high: number }
export const TILE = 256;
/** Beyond the mapped tiles, which fade into it. */
export const OUTSIDE = '#d6cfa0';
const FADE = 44;
/** Pixels per metre a tile can be drawn at. */
export const SCALES = [0.5, 1, 2, 4, 8];

/** Draws the campus, a tile at a time, from the same data the game is built from. */
export class MapArt {
  private readonly base = new Map<string, HTMLCanvasElement>();
  private readonly paving = new Map<string, Map<number, Path2D>>();
  private readonly roofs = new Grid<Roof>(TILE);
  private readonly trees = new Grid<CampusLevel['trees'][number]>(TILE);
  private readonly scratch = document.createElement('canvas');
  private readonly marks: { kind: string; path: Path2D; width: number }[];
  private readonly steps: { box: P[]; treads: [P, P][] }[];
  private readonly walls = new Path2D();

  constructor(private readonly level: CampusLevel) {
    const { campus } = level;
    for (const b of campus.buildings) {
      const r = roof(b), all = r.rings.flat(), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]), m = b.height * SHADE[0] + 1;
      this.roofs.add(r, Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + m, Math.max(...zs) + m);
    }
    for (const t of [...level.trees, ...level.extraTrees]) { const r = t.crown + 6; this.trees.add(t, t.x - r, t.z - r, t.x + r, t.z + r); }
    this.marks = campus.marks.map((m) => { const path = new Path2D(); m.line.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p))); return { kind: m.kind, path, width: m.width }; });
    this.steps = campus.steps.map((s) => {
      const run = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), d = [(s.b[0] - s.a[0]) / run, (s.b[1] - s.a[1]) / run], w = s.w / 2;
      const at = (t: number, side: number): P => [s.a[0] + d[0] * t - d[1] * side, s.a[1] + d[1] * t + d[0] * side];
      return { box: [at(0, -w), at(run, -w), at(run, w), at(0, w)], treads: Array.from({ length: s.n }, (_, i): [P, P] => [at((run * i) / (s.n - 1), -w), at((run * i) / (s.n - 1), w)]) };
    });
    for (const r of level.rails) if (r.name === 'Wall') { this.walls.moveTo(r.a.x, r.a.z); this.walls.lineTo(r.b.x, r.b.z); }
  }

  /** One tile at `scale` pixels per metre. */
  draw(tx: number, tz: number, scale: number): HTMLCanvasElement {
    const out = document.createElement('canvas'), size = TILE * scale, X = tx * TILE, Z = tz * TILE;
    out.width = out.height = size;
    const g = out.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.ground(tx, tz), 1, 1, TILE, TILE, 0, 0, size, size);
    const world = (c: CanvasRenderingContext2D) => { c.setTransform(scale, 0, 0, scale, -X * scale, -Z * scale); c.lineJoin = 'round'; };

    // Paving: outlines first, then all the fills over their inner halves
    const paving = this.surfaces(tx, tz);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.lineJoin = 'round';
    if (scale >= 1) { g.strokeStyle = inks.edge; g.lineWidth = Math.max(0.5, 1.1 / scale); g.globalAlpha = 0.55; for (const [k, p] of paving) if (k !== 5) g.stroke(p); g.globalAlpha = 1; }
    const fills: [number, string][] = [[5, inks.water], [6, inks.curb], [4, inks.gravel], [1, inks.street], [2, inks.path], [3, inks.brick], [7, '#d9a08e'], [8, '#b9cba8'], [9, '#b7abc9'], [10, inks.gravel]];
    for (const [k, color] of fills) {
      const p = paving.get(k);
      if (!p) continue;
      g.fillStyle = g.strokeStyle = color;
      g.lineWidth = scale < 1 ? 1.2 : 0.09; // hides the hairlines between triangles, and keeps paths visible from afar
      g.fill(p); g.stroke(p);
    }

    world(g);
    if (scale >= 1) for (const m of this.marks) {
      if (scale < 2 && m.kind !== 'field') continue;
      g.strokeStyle = m.kind === 'centre' ? inks.centre : inks.line;
      g.globalAlpha = m.kind === 'crossing' ? 1 : 0.8;
      if (m.kind === 'crossing') { g.strokeStyle = '#cfc6b4'; g.setLineDash([0.5, 0.6]); g.lineWidth = m.width; } else g.lineWidth = Math.max(m.kind === 'field' ? 0.25 : 0.3, 0.9 / scale);
      g.stroke(m.path);
      g.setLineDash([]);
    }
    g.globalAlpha = 1;
    for (const s of this.steps) {
      if (s.box.every((p) => p[0] < X - 9 || p[0] > X + TILE + 9) || s.box.every((p) => p[1] < Z - 9 || p[1] > Z + TILE + 9)) continue;
      g.fillStyle = scale >= 4 ? '#fffdf6' : inks.stone;
      trace(g, s.box); g.fill();
      if (scale < 4) continue;
      g.strokeStyle = inks.stone; g.lineWidth = 0.13;
      g.beginPath();
      for (const [a, b] of s.treads) { g.moveTo(...a); g.lineTo(...b); }
      g.stroke();
    }
    if (scale >= 1) { g.strokeStyle = inks.stone; g.lineWidth = Math.max(0.4, 1 / scale); g.stroke(this.walls); }

    // Shadows, all in one flat tone
    const roofs = this.roofs.at(X + 1, Z + 1), trees = this.trees.at(X + 1, Z + 1), sh = this.scratch;
    sh.width = sh.height = size;
    const s = sh.getContext('2d')!;
    world(s);
    s.fillStyle = '#4a2f45';
    for (const r of roofs) for (const ring of r.rings) shadow(s, ring, Math.min(r.b.height, 20));
    if (scale >= 1) { s.beginPath(); for (const t of trees) { const r = crown(t), o = Math.min(3.2, t.height * 0.16); s.moveTo(t.x + o + r, t.z + o); s.arc(t.x + o, t.z + o, r, 0, 7); } s.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 0.26;
    g.drawImage(sh, 0, 0);
    g.globalAlpha = 1;
    world(g);

    for (const r of roofs) {
      for (const f of r.faces) { g.fillStyle = g.strokeStyle = f.color; g.lineWidth = 0.12; trace(g, f.p); g.fill(); g.stroke(); }
      if (scale < 1) continue;
      g.strokeStyle = r.b.campus ? '#35134f' : '#93805f';
      g.lineWidth = Math.max(0.22, 0.8 / scale);
      for (const ring of r.rings) { if (r.rings.length > 1 && scale < 4) g.globalAlpha = 0.45; trace(g, ring); g.stroke(); g.globalAlpha = 1; }
    }

    // Trees by colour: one path each, a lit side on the larger scales
    const groups = new Map<string, CampusLevel['trees'][number][]>();
    for (const t of trees) {
      const h = Math.abs(Math.round(t.x * 13.7 + t.z * 7.3)), set = t.kind === 'conifer' ? pine : leaf, c = set[h % set.length], l = groups.get(c);
      if (l) l.push(t); else groups.set(c, [t]);
    }
    const dots = (l: CampusLevel['trees'], k: number, off: number) => { g.beginPath(); for (const t of l) { const r = crown(t); g.moveTo(t.x - off * r + r * k, t.z - off * r); g.arc(t.x - off * r, t.z - off * r, r * k, 0, 7); } g.fill(); };
    for (const [c, l] of groups) {
      g.globalAlpha = scale > 1 ? 0.88 : 0.55;
      g.fillStyle = c; dots(l, 1, 0);
      if (scale >= 2) { g.fillStyle = '#fff'; g.globalAlpha = 0.17; dots(l, 0.62, 0.24); }
    }
    g.globalAlpha = 1;
    this.fade(g, tx, tz);
    return out;
  }

  /** Softens the sides and corners that have no neighbour. */
  private fade(g: CanvasRenderingContext2D, tx: number, tz: number) {
    const has = (c: number, r: number) => this.level.campus.tiles.some(([a, b]) => a === tx + c && b === tz + r), X = tx * TILE, Z = tz * TILE;
    const stops = (f: CanvasGradient) => { f.addColorStop(0, OUTSIDE); f.addColorStop(1, `${OUTSIDE}00`); return f; };
    for (const [c, r] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (has(c, r)) continue;
      const x = X + (c > 0 ? TILE : 0), z = Z + (r > 0 ? TILE : 0);
      g.fillStyle = stops(g.createLinearGradient(x, z, x - c * FADE, z - r * FADE));
      g.fillRect(X, Z, TILE, TILE);
    }
    for (const [c, r] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (has(c, r) || !has(c, 0) || !has(0, r)) continue;
      const x = X + (c > 0 ? TILE : 0), z = Z + (r > 0 ? TILE : 0);
      g.fillStyle = stops(g.createRadialGradient(x, z, 0, x, z, FADE));
      g.fillRect(X, Z, TILE, TILE);
    }
  }

  /** Lawns, fields and woods with the lie of the land, one pixel a metre with a border so tiles join. */
  private ground(tx: number, tz: number): HTMLCanvasElement {
    const id = `${tx},${tz}`, had = this.base.get(id);
    if (had) return had;
    const g = this.level.ground, n = TILE + 2, c = document.createElement('canvas'), h = g.heights;
    c.width = c.height = n;
    const x = c.getContext('2d')!, img = x.createImageData(n, n), d = img.data, last = greens.lawn;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      const wx = tx * TILE + q - 0.5, wz = tz * TILE + r - 0.5, kind = g.greenAt(wx, wz), rgb = kind ? greens[kind] : last;
      // slope of the height grid, ignoring walls and the edge of the map
      const col = Math.min(g.cols - 2, Math.max(1, Math.round((wx - g.x0) / g.cell))), row = Math.min(g.rows - 2, Math.max(1, Math.round((wz - g.z0) / g.cell))), i = row * g.cols + col;
      let sx = (h[i + 1] - h[i - 1]) / 2, sz = (h[i + g.cols] - h[i - g.cols]) / 2;
      if (Math.abs(sx) > 1 || Math.abs(sz) > 1) sx = sz = 0;
      const lit = (-sx * 1.7 * LIGHT[0] + LIGHT[1] - sz * 1.7 * LIGHT[2]) / Math.hypot(sx * 1.7, 1, sz * 1.7) / LIGHT[1], k = 1 + (lit - 1) * 0.42, o = (r * n + q) * 4;
      const stripe = kind === 'sportsField' && Math.floor((wx + wz * 0.35) / 7) % 2 ? 1.03 : 1;
      for (let v = 0; v < 3; v++) d[o + v] = rgb[v] * k * stripe;
      d[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    this.base.set(id, c);
    return c;
  }

  /** The exact outlines of each kind of paving, in metres from the tile's corner. */
  private surfaces(tx: number, tz: number): Map<number, Path2D> {
    const id = `${tx},${tz}`, had = this.paving.get(id);
    if (had) return had;
    const out = new Map<number, Path2D>(), t = this.level.surfaces.find((q) => q.tx === tx && q.tz === tz), of = (k: number) => { let p = out.get(k); if (!p) out.set(k, (p = new Path2D())); return p; };
    if (t) {
      const sq = this.level.campus.square, n = TILE / sq;
      for (let r = 0; r < n; r++) for (let c = 0; c < n;) {
        const code = t.codes[r * n + c], k = code >= 254 ? 0 : code & 127;
        let e = c + 1;
        while (k && e < n && t.codes[r * n + e] < 254 && (t.codes[r * n + e] & 127) === k) e++;
        if (k) of(k).rect(c * sq, r * sq, (e - c) * sq, sq);
        c = e;
      }
      for (const [k, { v, i }] of t.cuts) if (k) {
        const p = of(k);
        for (let q = 0; q < i.length; q += 3) {
          const at = (j: number): P => [v[i[q + j] * 2] / 128, v[i[q + j] * 2 + 1] / 128], [a, b, c] = [at(0), at(1), at(2)];
          const flip = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0; // all wound like the squares
          p.moveTo(...a); p.lineTo(...(flip ? c : b)); p.lineTo(...(flip ? b : c)); p.closePath();
        }
      }
    }
    this.paving.set(id, out);
    return out;
  }
}

const crown = (t: { crown: number }) => Math.max(1.3, t.crown * 0.82);
function trace(g: CanvasRenderingContext2D, p: P[]) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); }

/** The ring swept along the shadow. */
function shadow(g: CanvasRenderingContext2D, ring: P[], height: number) {
  const [ox, oz] = [SHADE[0] * height, SHADE[1] * height];
  trace(g, ring.map(([x, z]) => [x + ox, z + oz])); g.fill();
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    trace(g, [a, b, [b[0] + ox, b[1] + oz], [a[0] + ox, a[1] + oz]]); g.fill();
  }
}

/** Splits each part of a roof into its planes and lights them. */
function roof(b: BuildingData): Roof {
  const rgb: [number, number, number] = b.campus ? [104, 58, 140] : [208, 192, 160], faces: Roof['faces'] = [];
  const parts = [...b.parts].sort((p, q) => Math.max(...p.h.map((v) => v[2])) - Math.max(...q.h.map((v) => v[2])));
  for (const { p, o, h } of parts) h.forEach(([sx, sz, y], i) => {
    let face: P[] = p.map(([x, z]) => [x - o[0], z - o[1]]);
    h.forEach(([tx, tz, ty], k) => { if (k !== i && face.length) face = cut(face, sx - tx, sz - tz, ty - y); });
    if (face.length < 3) return;
    const lit = Math.max(0.42, (-sx * LIGHT[0] + LIGHT[1] - sz * LIGHT[2]) / Math.hypot(sx, 1, sz) / LIGHT[1]);
    faces.push({ p: face.map(([x, z]) => [x + o[0], z + o[1]]), color: tone(rgb, 1 + (lit - 1) * 0.55) });
  });
  return { b, faces, rings: parts.map((q) => q.p), high: b.height };
}

import type { BuildingData } from '../world/data';
import { MapArt, OUTSIDE, SCALES, TILE } from './mapart';
import { shortName, type Feature, type FeatureKind, type P, type Places } from './places';

export type Target = { kind: 'building'; b: BuildingData } | { kind: 'feature'; f: Feature } | { kind: 'point'; x: number; z: number };
export const centre = (t: Target): P => (t.kind === 'building' ? [t.b.x, t.b.z] : t.kind === 'feature' ? [t.f.x, t.f.z] : [t.x, t.z]);
const same = (a: Target | null, b: Target | null) => a?.kind === b?.kind && (a?.kind === 'building' ? a.b === (b as { b: BuildingData }).b : a?.kind === 'feature' ? a.f === (b as { f: Feature }).f : a === b);

export const badge: Record<FeatureKind, string> = { spot: '#ffbe0a', stairs: '#b8371c', rail: '#1c6784', ledge: '#7a4a1e', hill: '#2f6b3c' };
/** Small drawings on a 16 by 16 field. */
export const glyph: Record<FeatureKind, string> = {
  spot: 'M1.5 5.5c.9 1.9 2 2.4 3.4 2.4h6.2c1.4 0 2.5-.5 3.4-2.4M5 10.9a1.1 1.1 0 1 0 .01 0M11 10.9a1.1 1.1 0 1 0 .01 0',
  stairs: 'M1.5 13.5h3.6v-3.4h3.4V6.7h3.4V3.3h2.8',
  rail: 'M1.5 5.2l13 4.6M4 6.2v6.6M11.8 9v5',
  ledge: 'M1.5 6h13v6.5h-13zM1.5 6l2.4-2.6h10.6v2.6',
  hill: 'M1.5 13.2C6 12.6 6 4 9 4c2.2 0 2.4 5 5.5 9.2M1.5 13.2h13',
};
const glyphs = Object.fromEntries(Object.entries(glyph).map(([k, d]) => [k, new Path2D(d)])) as Record<FeatureKind, Path2D>;

const MIN = 0.28, MAX = 9;
const INK = '#2a1438', HALO = '#fff8e6';
const LANDMARKS = ['Hopkins Hall', 'Thompson Memorial Chapel', 'Chapin Hall', 'Paresky Student Center', 'Mission Park', 'Griffin Hall', 'Sawyer Library and Stetson Hall', "'62 Center for Theatre and Dance", 'Lasell Gymnasium and Simon Squash Center', 'Cole Field House', 'Weston Hall', 'Greylock Hall', 'Oakley Center', 'Lawrence Hall (Williams College Museum of Art)'];

/** The map on a canvas: pan, zoom, hover, pick. Draws only when something changed. */
export class MapView {
  x = -90; z = 20; s = 1;
  /** Screen edges covered by panels, so the interesting part stays in view. */
  inset = { left: 0, right: 0, top: 0, bottom: 0 };
  readonly filters = new Set<FeatureKind>(['spot', 'stairs', 'rail', 'ledge', 'hill']);
  selected: Target | null = null;
  hover: Target | null = null;
  /** Where "Skate here" would start. */
  start: { x: number; z: number; yaw: number } | null = null;
  player: { x: number; z: number; yaw: number } | null = null;
  onPick: (t: Target) => void = () => {};
  onHover: (t: Target | null, px: number, py: number) => void = () => {};
  dirty = true;
  /** True while a finger or mouse is moving the map. */
  busy = false;

  private readonly g: CanvasRenderingContext2D;
  private readonly tiles = new Map<string, { c: HTMLCanvasElement; used: number }>();
  private readonly list: [number, number][];
  private readonly rings = new Map<BuildingData, Path2D>();
  private readonly labels: { b: BuildingData; text: string; weight: number; wide: number }[];
  private readonly streets: { name: string; a: P; b: P; long: number }[];
  private w = 1; private h = 1; private dpr = 1; private turn = 0;
  private to: { x: number; z: number; s: number } | null = null;
  private drift: P = [0, 0];
  private pointers = new Map<number, P>();
  private moved = 0; private pinch = 0; private lastMove = 0;
  private cross = false;
  private was = 0;

  constructor(readonly canvas: HTMLCanvasElement, private readonly places: Places, private readonly art: MapArt, private readonly calm: boolean) {
    this.g = canvas.getContext('2d')!;
    this.list = places.level.campus.tiles;
    this.labels = places.named.map((b) => ({ b, text: shortName(b.name!), weight: (LANDMARKS.includes(b.name!) ? 9000 : 0) + (b.campus ? 1200 : 0) + b.area, wide: 0 })).sort((a, b) => b.weight - a.weight);
    const longest = new Map<string, { name: string; a: P; b: P; long: number }[]>();
    for (const w of places.level.campus.ways) if (w.n) for (let i = 1; i < w.p.length; i++) {
      const [a, b] = [w.p[i - 1], w.p[i]], long = Math.hypot(a[0] - b[0], a[1] - b[1]), l = longest.get(w.n) ?? [];
      if (long > 25) l.push({ name: w.n, a, b, long });
      longest.set(w.n, l);
    }
    this.streets = [...longest.values()].flatMap((l) => l.sort((a, b) => b.long - a.long).slice(0, 5));
    this.listen();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    this.w = r.width; this.h = r.height; this.dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr);
    this.dirty = true;
  }

  /** Panels opened or closed: the map itself stays where it is. */
  cover(inset: { left: number; right: number; top: number; bottom: number }) {
    const was = this.mid();
    this.inset = inset;
    const now = this.mid();
    for (const c of [this, this.to]) if (c) { c.x += (now[0] - was[0]) / c.s; c.z += (now[1] - was[1]) / c.s; }
  }

  /** Middle of the uncovered part of the screen. */
  private mid(): P { const i = this.inset; return [(this.w + i.left - i.right) / 2, (this.h + i.top - i.bottom) / 2]; }
  toScreen(x: number, z: number): P { const m = this.mid(); return [(x - this.x) * this.s + m[0], (z - this.z) * this.s + m[1]]; }
  toWorld(px: number, py: number): P { const m = this.mid(); return [(px - m[0]) / this.s + this.x, (py - m[1]) / this.s + this.z]; }

  /** Shows the heart of the campus. */
  home(now = false) {
    const i = this.inset, w = Math.max(200, this.w - i.left - i.right), h = Math.max(200, this.h - i.top - i.bottom);
    this.go(-85, 25, Math.max(0.55, Math.min(w / 800, h / 820)), now);
  }
  go(x: number, z: number, s = this.s, now = false) {
    this.drift = [0, 0];
    this.to = { x, z, s: Math.max(MIN, Math.min(MAX, s)) };
    if (now || this.calm) { Object.assign(this, this.to); this.to = null; }
    this.dirty = true;
  }
  zoom(k: number, px?: number, py?: number, smooth = true) {
    const m = this.mid(), [ax, ay] = [px ?? m[0], py ?? m[1]], from = this.to ?? this, s = Math.max(MIN, Math.min(MAX, from.s * k));
    const wx = (ax - m[0]) / from.s + from.x, wz = (ay - m[1]) / from.s + from.z;
    this.go(wx - (ax - m[0]) / s, wz - (ay - m[1]) / s, s, !smooth);
  }

  /** Marks that have room, with how many more hide behind each. Zooming in brings those out. */
  private room(): [Feature, number][] {
    const gap = this.s >= 1.7 ? 21 : this.s < 0.8 ? 11 : 13, out: { f: Feature; x: number; y: number; more: number }[] = [], order = ['spot', 'hill', 'stairs', 'rail', 'ledge'];
    const all = this.places.features.filter((f) => this.shows(f)).map((f) => { const [x, y] = this.toScreen(f.x, f.z); return { f, x, y, more: 0 }; }).filter((q) => q.x > -40 && q.y > -40 && q.x < this.w + 40 && q.y < this.h + 40);
    const first = (f: Feature) => (this.selected?.kind === 'feature' && this.selected.f === f ? -1 : order.indexOf(f.kind));
    for (const q of all.sort((a, b) => first(a.f) - first(b.f))) {
      const near = out.find((o) => Math.hypot(o.x - q.x, o.y - q.y) < (o.f.kind === 'spot' ? gap + 4 : gap));
      if (near && q.f.kind !== 'spot') near.more++; else out.push(q);
    }
    return out.map((o) => [o.f, o.more]);
  }

  // ---- what is under a point
  private shows(f: Feature) { return f.kinds.some((k) => this.filters.has(k)); }
  private face(f: Feature): FeatureKind { return f.kinds.find((k) => this.filters.has(k)) ?? f.kind; }
  pick(px: number, py: number, reach = 13): Target {
    let best = this.s < 1 ? Math.min(reach, 9) : reach, found: Feature | null = null;
    for (const [f] of this.room()) {
      const [x, y] = this.toScreen(f.x, f.z), d = Math.hypot(x - px, y - py) - (f.kind === 'spot' ? 5 : 0);
      if (d < best) { best = d; found = f; }
    }
    const [x, z] = this.toWorld(px, py), b = this.places.buildingAt(x, z);
    // A finger on a building means the building, unless a mark is right under it
    if (found && !(b && best > 9)) return { kind: 'feature', f: found };
    return b ? { kind: 'building', b } : { kind: 'point', x, z };
  }

  // ---- input
  private listen() {
    const c = this.canvas, at = (e: PointerEvent | WheelEvent): P => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const spread = () => { const [a, b] = [...this.pointers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P }; };
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      try { c.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      if (!this.pointers.size) this.moved = 0; else this.moved = 99;
      this.pointers.set(e.pointerId, at(e));
      if (this.pointers.size === 2) this.pinch = spread().d;
      this.to = null; this.drift = [0, 0]; this.cross = false; this.dirty = true;
    });
    c.addEventListener('pointermove', (e) => {
      const p = at(e), q = this.pointers.get(e.pointerId);
      if (!q) {
        if (e.pointerType !== 'touch') { const t = this.pick(...p), h = t.kind === 'point' ? null : t; if (!same(h, this.hover)) { this.hover = h; this.dirty = true; } c.style.cursor = h ? 'pointer' : ''; this.onHover(h, ...p); }
        return;
      }
      if (this.pointers.size === 1) {
        const d: P = [p[0] - q[0], p[1] - q[1]];
        this.moved += Math.hypot(...d);
        if (this.moved > 5) {
          this.x -= d[0] / this.s; this.z -= d[1] / this.s;
          const now = performance.now(), dt = Math.max(8, now - this.lastMove);
          this.drift = [this.drift[0] * 0.6 + (d[0] / dt) * 0.4, this.drift[1] * 0.6 + (d[1] / dt) * 0.4];
          this.lastMove = now; this.busy = true; this.onHover(null, 0, 0); c.style.cursor = 'grabbing';
        }
        this.pointers.set(e.pointerId, p);
      } else {
        const before = spread().m;
        this.pointers.set(e.pointerId, p);
        const { d, m } = spread();
        this.x -= (m[0] - before[0]) / this.s; this.z -= (m[1] - before[1]) / this.s;
        if (d > 10 && this.pinch > 10) this.zoom(d / this.pinch, ...m, false);
        this.pinch = d; this.busy = true;
      }
      this.clamp(); this.dirty = true;
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      c.style.cursor = '';
      if (this.pointers.size) return;
      if (this.moved <= 5 && e.type === 'pointerup') { this.drift = [0, 0]; this.onPick(this.pick(...at(e), e.pointerType === 'touch' ? 24 : 13)); }
      else if (this.calm || performance.now() - this.lastMove > 60) this.drift = [0, 0];
      this.busy = false; this.dirty = true;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.hover = null; this.onHover(null, 0, 0); this.dirty = true; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoom(Math.exp(-Math.max(-160, Math.min(160, d)) * (e.ctrlKey ? 0.01 : 0.0022)), ...at(e));
    }, { passive: false });
    c.addEventListener('keydown', (e) => {
      const step = 90, move: Record<string, P> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }, m = move[e.key];
      if (m) this.pan(...m);
      else if (e.key === '+' || e.key === '=') this.zoom(1.5);
      else if (e.key === '-') this.zoom(1 / 1.5);
      else if (e.key === 'Enter' || e.key === ' ') this.pickMiddle();
      else return;
      this.cross = true; this.dirty = true;
      e.preventDefault();
    });
    c.addEventListener('blur', () => { this.cross = false; this.dirty = true; });
  }
  /** Moves by screen pixels, for keys and gamepad. */
  pan(px: number, py: number) { const f = this.to ?? this; this.go(f.x + px / f.s, f.z + py / f.s, f.s); this.clamp(); this.cross = true; }
  pickMiddle() { if (this.to) { Object.assign(this, this.to); this.to = null; } this.onPick(this.pick(...this.mid())); }
  private clamp() {
    const { x0, z0, cols, rows, cell } = this.places.level.ground, t = this.to ?? this;
    t.x = Math.max(x0, Math.min(x0 + cols * cell, t.x)); t.z = Math.max(z0, Math.min(z0 + rows * cell, t.z));
  }

  // ---- drawing
  /** Call every frame while the map is showing. */
  frame(now: number) {
    const dt = Math.min(50, now - this.was || 16);
    this.was = now;
    if (this.to) {
      const k = 1 - Math.exp(-dt / 85), t = this.to;
      this.s *= Math.pow(t.s / this.s, k); this.x += (t.x - this.x) * k; this.z += (t.z - this.z) * k;
      if (Math.abs(t.s / this.s - 1) < 2e-3 && Math.hypot(t.x - this.x, t.z - this.z) * this.s < 0.4) { Object.assign(this, t); this.to = null; }
      this.dirty = true;
    } else if (!this.pointers.size && Math.hypot(...this.drift) > 0.02) {
      this.x -= (this.drift[0] * dt) / this.s; this.z -= (this.drift[1] * dt) / this.s;
      const k = Math.exp(-dt / 260); this.drift = [this.drift[0] * k, this.drift[1] * k];
      this.clamp(); this.dirty = true;
    }
    if (this.player && !this.calm) this.dirty = true; // the pulse
    if (this.dirty) { this.dirty = false; this.draw(now); }
  }
  /** Draws one coarse tile that is still missing, so the map is there at once when opened. False when all are done. */
  prepare(): boolean {
    const t = this.list.find(([a, b]) => !this.tiles.has(`${a},${b},0`));
    if (t) this.make(t[0], t[1], 0);
    return !!t;
  }
  private make(tx: number, tz: number, level: number) { this.tiles.set(`${tx},${tz},${level}`, { c: this.art.draw(tx, tz, SCALES[level]), used: this.turn }); }

  private draw(now: number) {
    const { g, dpr, s } = this, m = this.mid();
    this.turn++;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = OUTSIDE;
    g.fillRect(0, 0, this.w, this.h);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const [x0, z0] = this.toWorld(0, 0), [x1, z1] = this.toWorld(this.w, this.h);
    let level = SCALES.findIndex((v) => v >= s * dpr * 0.8);
    if (level < 0) level = SCALES.length - 1;
    const missing: [number, number, number][] = [];
    for (const [tx, tz] of this.list) {
      if ((tx + 1) * TILE < x0 || tx * TILE > x1 || (tz + 1) * TILE < z0 || tz * TILE > z1) continue;
      let have = this.tiles.get(`${tx},${tz},${level}`);
      if (!have) {
        missing.push([Math.hypot((tx + 0.5) * TILE - this.x, (tz + 0.5) * TILE - this.z), tx, tz]);
        for (const l of [level - 1, level + 1, level - 2, level - 3, level + 2, 0]) if ((have = this.tiles.get(`${tx},${tz},${l}`))) break;
      }
      if (!have) continue;
      have.used = this.turn;
      // whole pixels, so neighbours meet without a seam
      const px = (v: number) => Math.round(v * dpr) / dpr;
      const ax = px((tx * TILE - this.x) * s + m[0]), ay = px((tz * TILE - this.z) * s + m[1]), bx = px(((tx + 1) * TILE - this.x) * s + m[0]), by = px(((tz + 1) * TILE - this.z) * s + m[1]);
      g.drawImage(have.c, ax, ay, bx - ax, by - ay);
    }
    if (missing.length) {
      // One a frame, nearest the middle first; none while the map is being thrown about, if something is there already
      const [, tx, tz] = missing.sort((a, b) => a[0] - b[0])[0];
      if (!this.busy || !this.tiles.has(`${tx},${tz},0`)) { this.make(tx, tz, level); this.trim(); }
      this.dirty = true;
    }
    this.rest(g, now);
  }
  /** Forgets the pictures not used for longest. */
  private trim() {
    let total = 0;
    for (const t of this.tiles.values()) total += t.c.width ** 2;
    for (const [k, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used)) {
      if (total < 45e6 || t.used >= this.turn - 1) break;
      if (k.endsWith(',0')) continue;
      total -= t.c.width ** 2; t.c.width = 0; this.tiles.delete(k);
    }
  }

  private outline(b: BuildingData) {
    let p = this.rings.get(b);
    if (!p) { p = new Path2D(); for (const { p: ring } of b.parts) { const area = ring.reduce((s, q, i) => { const n = ring[(i + 1) % ring.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0), r = area < 0 ? [...ring].reverse() : ring; r.forEach((q, i) => (i ? p!.lineTo(...q) : p!.moveTo(...q))); p.closePath(); } this.rings.set(b, p); }
    return p;
  }
  private inWorld(f: () => void) { const { g, s, dpr } = this, m = this.mid(); g.save(); g.setTransform(s * dpr, 0, 0, s * dpr, (m[0] - this.x * s) * dpr, (m[1] - this.z * s) * dpr); f(); g.restore(); }

  /** Everything on top of the ground: highlights, markers, names. */
  private rest(g: CanvasRenderingContext2D, now: number) {
    const { s } = this, taken: [number, number, number, number][] = [];
    const free = (x: number, y: number, w: number, h: number) => { const r: [number, number, number, number] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; if (taken.some((t) => t[0] < r[2] && t[2] > r[0] && t[1] < r[3] && t[3] > r[1])) return false; taken.push(r); return true; };
    const seen = (x: number, y: number, m = 40) => x > -m && y > -m && x < this.w + m && y < this.h + m;

    for (const [t, strong] of [[this.hover, false], [this.selected, true]] as const) if (t?.kind === 'building') this.inWorld(() => {
      const p = this.outline(t.b);
      g.lineJoin = 'round';
      g.strokeStyle = strong ? INK : HALO; g.lineWidth = (strong ? 7 : 5) / s; g.stroke(p);
      g.fillStyle = strong ? '#ffbe0a' : '#8a4fb8'; g.fill(p, 'nonzero');
      if (strong) { g.strokeStyle = '#ffbe0a'; g.lineWidth = 3 / s; g.stroke(p); }
    });
    const line = this.selected?.kind === 'feature' ? this.selected.f.line : null;
    if (line && this.selected?.kind === 'feature' && this.selected.f.kind !== 'spot') this.inWorld(() => {
      g.lineCap = g.lineJoin = 'round';
      for (const [c, w] of [[INK, 8], ['#ffbe0a', 4]] as const) { g.strokeStyle = c; g.lineWidth = w / s; g.beginPath(); line.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
    });

    // Skate features: dots from afar, badges close up
    const big = s >= 1.7, spots: Feature[] = [];
    for (const [f, more] of this.room()) {
      const [x, y] = this.toScreen(f.x, f.z);
      const kind = this.face(f), on = same(this.hover, { kind: 'feature', f }) || same(this.selected, { kind: 'feature', f });
      if (f.kind === 'spot') { spots.push(f); continue; }
      const r = on ? 12 : big ? 9.5 : s < 0.8 ? 3 : 4;
      if (more && big) slab(g, x + 3.5, y + 3.5, r, '#8d7a63', HALO, 1.6); // more of them here
      slab(g, x, y, r, badge[kind], on || big ? HALO : '#fff8e6cc', big || on ? 1.6 : 1);
      if (big || on) { drawGlyph(g, kind, x, y, r * 1.25, '#fff'); free(x, y, r * 2, r * 2); }
    }
    for (const f of spots) {
      const [x, y] = this.toScreen(f.x, f.z), on = same(this.hover, { kind: 'feature', f }) || same(this.selected, { kind: 'feature', f }), r = on ? 15 : 12.5;
      slab(g, x, y, r, badge.spot, INK, 2);
      drawGlyph(g, 'spot', x, y, r * 1.3, INK);
      free(x, y, r * 2.4, r * 2.1);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const f of spots) if (s > 0.42) {
      const [x, y] = this.toScreen(f.x, f.z);
      g.font = 'italic 850 13px "Archivo Display", sans-serif';
      const w = g.measureText(f.name).width;
      if (!free(x, y + 23, w + 6, 16)) continue;
      write(g, f.name, x, y + 23, INK, HALO, 4.5);
    }

    // Names: the largest and best known first, as many as fit
    g.font = '640 12.5px "Archivo Text", sans-serif';
    for (const l of this.labels) {
      if (l.weight < 9000 && s * Math.sqrt(l.b.area) < 26 && s < 3) continue;
      const [x, y] = this.toScreen(l.b.x, l.b.z);
      if (!seen(x, y)) continue;
      l.wide ||= g.measureText(l.text).width;
      const lines = l.wide > 96 ? halves(l.text) : [l.text], w = lines.length > 1 ? Math.max(...lines.map((t) => g.measureText(t).width)) : l.wide;
      if (!free(x, y, w + 8, lines.length * 14 + 3)) continue;
      lines.forEach((t, i) => write(g, t, x, y + (i - (lines.length - 1) / 2) * 14, INK, HALO, 4));
    }
    if (s > 0.8) {
      g.font = '560 11.5px "Archivo Text", sans-serif';
      for (const t of this.streets) {
        const [x, y] = this.toScreen((t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2), w = g.measureText(t.name).width;
        let a = Math.atan2(t.b[1] - t.a[1], t.b[0] - t.a[0]);
        const c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
        if (!seen(x, y) || t.long * s < w * 0.8 || !free(x, y, w * c + 14 * n, w * n + 14 * c)) continue;
        if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
        g.save(); g.translate(x, y); g.rotate(a); write(g, t.name, 0, 0, '#75624a', '#fffaf0', 3); g.restore();
      }
    }

    // Where "Skate here" starts
    if (this.start) {
      const [x, y] = this.toScreen(this.start.x, this.start.z), t = this.selected;
      if (t?.kind === 'point') {
        const [px, py] = this.toScreen(t.x, t.z);
        if (Math.hypot(px - x, py - y) > 14) { g.strokeStyle = INK; g.lineWidth = 2; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(px, py, 3.5, 0, 7); g.fillStyle = INK; g.fill(); }
      }
      arrow(g, x, y, this.start.yaw, 15, '#fff', INK);
    }
    if (this.player) {
      const [x, y] = this.toScreen(this.player.x, this.player.z), k = this.calm ? 0.4 : (now / 1600) % 1;
      g.strokeStyle = '#5b2a86'; g.globalAlpha = 1 - k; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 12 + k * 20, 0, 7); g.stroke(); g.globalAlpha = 1;
      arrow(g, x, y, this.player.yaw, 15, '#5b2a86', '#fff');
      g.font = 'italic 850 13px "Archivo Display", sans-serif';
      write(g, 'You', x, y - 25, '#5b2a86', '#fff', 4.5);
    }
    if (this.cross) { const [x, y] = this.mid(); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * 5, y + b * 5); g.lineTo(x + a * 15, y + b * 15); } g.stroke(); }
  }
  /** Metres shown by a scale bar of about 90 pixels, and its exact width. */
  bar(): { metres: number; px: number } {
    const metres = [5, 10, 20, 50, 100, 200, 500].reduce((a, b) => (Math.abs(b * this.s - 90) < Math.abs(a * this.s - 90) ? b : a));
    return { metres, px: metres * this.s };
  }
}

function halves(t: string): string[] {
  const words = t.split(' ');
  let best = [t], len = t.length;
  for (let i = 1; i < words.length; i++) { const p = [words.slice(0, i).join(' '), words.slice(i).join(' ')], l = Math.max(p[0].length, p[1].length); if (l < len) { len = l; best = p; } }
  return best;
}
function write(g: CanvasRenderingContext2D, t: string, x: number, y: number, ink: string, halo: string, w: number) { g.strokeStyle = halo; g.lineWidth = w; g.strokeText(t, x, y); g.fillStyle = ink; g.fillText(t, x, y); }
/** A small leaning block, the shape used all through the menus. */
function slab(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, edge: string, w: number) {
  const k = r * 0.28;
  g.beginPath(); g.moveTo(x - r + k, y - r); g.lineTo(x + r + k, y - r); g.lineTo(x + r - k, y + r); g.lineTo(x - r - k, y + r); g.closePath();
  g.fillStyle = fill; g.fill(); g.strokeStyle = edge; g.lineWidth = w; g.stroke();
}
function drawGlyph(g: CanvasRenderingContext2D, k: FeatureKind, x: number, y: number, size: number, c: string) {
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 16, size / 16);
  g.strokeStyle = c; g.lineWidth = 2; g.lineCap = g.lineJoin = 'round'; g.stroke(glyphs[k]); g.restore();
}
function arrow(g: CanvasRenderingContext2D, x: number, y: number, yaw: number, r: number, fill: string, edge: string) {
  g.save(); g.translate(x, y); g.rotate(-yaw);
  g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, r * 0.8); g.lineTo(0, r * 0.38); g.lineTo(-r * 0.72, r * 0.8); g.closePath();
  g.lineJoin = 'round'; g.strokeStyle = edge; g.lineWidth = 5; g.stroke(); g.fillStyle = fill; g.fill(); g.restore();
}

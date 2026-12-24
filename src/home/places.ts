import type { Rail } from '../park';
import type { BuildingData, StepData } from '../world/data';
import { inside } from '../world/buildings';
import type { CampusLevel } from '../world/campus';

export type P = [number, number];
export type FeatureKind = 'spot' | 'stairs' | 'rail' | 'ledge' | 'hill';
/** Something on the map to click: a start place, or something to skate. */
export interface Feature {
  kind: FeatureKind;
  /** Which filters show it. A flight with handrails is both stairs and a rail. */
  kinds: FeatureKind[];
  name: string;
  fact: string;
  x: number;
  z: number;
  /** Where to begin, and which way to face. */
  start: { x: number; z: number; yaw: number };
  /** Drawn when selected. */
  line: P[];
}

/** Direction of travel to the game's yaw. */
export const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
/** "Lawrence Hall (Williams College Museum of Art)" is long for a label. */
export const shortName = (n: string) => n.replace(/ \(.*\)/, '').replace(/^(Lasell Gymnasium|Sawyer Library|Parking Garage|Tyler House|Faculty House|Human Resources|First Congregational).*/, '$1').replace(/^Morley Science Labs.*/, 'Morley Science Labs').replace(/^First Congregational$/, 'First Church').replace("'62 Center for Theatre and Dance", "'62 Center").replace(/^New Williams College Museum of Art$/, 'New Museum of Art');
const metres = (m: number) => `${m < 10 ? Math.round(m * 10) / 10 : Math.round(m)} m`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function toSegment(x: number, z: number, a: P, b: P): { d: number; t: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return { d: Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), t };
}

/** Things filed by square, for quick "what is near here". */
export class Grid<T> {
  private cells = new Map<number, T[]>();
  constructor(readonly size: number) {}
  private key(c: number, r: number) { return (r + 4096) * 8192 + c + 4096; }
  add(item: T, x0: number, z0: number, x1: number, z1: number) {
    for (let r = Math.floor(z0 / this.size); r <= Math.floor(z1 / this.size); r++) for (let c = Math.floor(x0 / this.size); c <= Math.floor(x1 / this.size); c++) {
      const k = this.key(c, r), l = this.cells.get(k);
      if (l) l.push(item); else this.cells.set(k, [item]);
    }
  }
  at(x: number, z: number): readonly T[] { return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? []; }
}

export interface Segment { a: P; b: P; w: number; name: string | null; kind: string }
const MARGIN = 3;
/**
 * The building heights in the map data stop at the roof where a tower is slender. The chapel's is from the closer look at the
 * lidar in src/world/landmarks/thompson.ts, ground to pinnacle; the others are not measured to the tip, so nothing is said.
 */
const TOWERS: Record<string, number | null> = { 'Thompson Memorial Chapel': 46.4, 'Griffin Hall': null, 'Hopkins Hall': null, 'West College': null };

/** Answers questions about the campus for the map: what is here, what is it like, what can be skated. */
export class Places {
  readonly features: Feature[];
  /** Named buildings, for the search box. */
  readonly named: BuildingData[];
  readonly segments = new Grid<Segment>(24);
  private readonly buildings = new Grid<{ b: BuildingData; ring: P[] }>(24);

  constructor(readonly level: CampusLevel) {
    const { campus } = level;
    for (const b of campus.buildings) for (const { p } of b.parts) {
      const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
      this.buildings.add({ b, ring: p }, Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN, Math.max(...xs) + MARGIN, Math.max(...zs) + MARGIN);
    }
    for (const w of campus.ways) for (let i = 1; i < w.p.length; i++) {
      const a = w.p[i - 1], b = w.p[i], m = w.w / 2 + 2;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
      this.segments.add({ a, b, w: w.w, name: w.n, kind: w.c }, Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m);
    }
    this.named = campus.buildings.filter((b) => b.name).sort((a, b) => a.name!.localeCompare(b.name!));
    this.features = [...this.spots(), ...this.stairs(), ...this.rails(), ...this.ledges(), ...this.hills()];
  }

  buildingAt(x: number, z: number): BuildingData | null {
    for (const { b, ring } of this.buildings.at(x, z)) if (inside(ring, x, z)) return b;
    return null;
  }

  /** Metres to the nearest wall, 0 inside. Anything beyond 3 m counts as 3 m. */
  toBuilding(x: number, z: number): number {
    let d = MARGIN;
    for (const { ring } of this.buildings.at(x, z)) {
      if (inside(ring, x, z)) return 0;
      for (let i = 0; i < ring.length; i++) d = Math.min(d, toSegment(x, z, ring[i], ring[(i + 1) % ring.length]).d);
    }
    return d;
  }

  /** The path or street under a point. */
  wayAt(x: number, z: number): { segment: Segment; dir: P } | null {
    let best = Infinity, out: Segment | null = null;
    for (const s of this.segments.at(x, z)) {
      const { d } = toSegment(x, z, s.a, s.b);
      if (d < s.w / 2 + 1 && d / s.w < best) { best = d / s.w; out = s; }
    }
    if (!out) return null;
    const dx = out.b[0] - out.a[0], dz = out.b[1] - out.a[1], l = Math.hypot(dx, dz);
    return { segment: out, dir: [dx / l, dz / l] };
  }

  /** Short facts about a building, only from the data. Guesses in the data are left out. */
  facts(b: BuildingData): string[] {
    const out: string[] = [], look = b.look && b.look.confidence !== 'low' ? b.look : null;
    const walls = { brickWall: 'brick', stoneWall: 'stone', clapboard: 'clapboard', concrete: 'concrete', glass: 'glass' }[b.wall];
    const size = [look?.storeys ? plural(look.storeys, 'storey', 'storeys').replace(/^(\d*)\.5/, (_, n: string) => `${n === '0' ? '' : n}½`) : '', b.wallEvidence ? walls : ''].filter(Boolean).join(', ');
    if (size) out.push(size[0].toUpperCase() + size.slice(1));
    const tall = b.name && b.name in TOWERS ? TOWERS[b.name] : Math.max(b.height, b.top);
    if (tall) out.push(`${metres(Math.round(tall))} tall`);
    if (look?.features.length) out.push(((f) => f[0].toUpperCase() + f.slice(1))(look.features.slice(0, 2).join(', ')));
    return out;
  }
  /** Skate features close by, in words. */
  nearby(x: number, z: number, reach = 60): string {
    const n = (k: FeatureKind) => this.features.filter((f) => f.kind !== 'spot' && f.kinds.includes(k) && Math.hypot(f.x - x, f.z - z) < reach).length;
    const found = ([['stairs', 'set of stairs', 'sets of stairs'], ['rail', 'rail', 'rails'], ['ledge', 'ledge', 'ledges'], ['hill', 'hill', 'hills']] as const).flatMap(([k, one, many]) => (n(k) ? [plural(n(k), one, many)] : []));
    return found.join(', ');
  }
  ground(x: number, z: number): string {
    const g = this.level.ground, kind = this.level.campus.kinds[g.kindAt(x, z)], way = this.wayAt(x, z);
    const street = way && !['footway', 'path', 'cycleway', 'steps', 'service'].includes(way.segment.kind);
    const what = { asphalt: street ? 'Street' : way ? 'Asphalt path' : 'Asphalt', concrete: way ? 'Concrete path' : 'Concrete', brickPaving: 'Brick paving', gravel: 'Gravel', water: 'Water', curb: 'Curb', track: 'Running track', court: 'Court', courtInner: 'Court', mulch: 'Planting bed' }[kind];
    if (what) return what;
    return { lawn: 'Grass', rough: 'Long grass', sportsField: 'Sports field', gardenBed: 'Garden', woodland: 'Woods' }[g.greenAt(x, z) ?? 'lawn'];
  }

  private spots(): Feature[] {
    return (this.level.spots ?? []).map((s) => ({
      kind: 'spot', kinds: ['spot'], name: s.name, fact: 'Start spot', x: s.pos.x, z: s.pos.z,
      start: { x: s.pos.x, z: s.pos.z, yaw: s.yaw }, line: [[s.pos.x, s.pos.z], [s.pos.x - Math.sin(s.yaw) * 12, s.pos.z - Math.cos(s.yaw) * 12]],
    }));
  }

  private stairs(): Feature[] {
    return this.level.campus.steps.filter((s) => s.n >= 3).map((s) => {
      const run = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), d: P = [(s.a[0] - s.b[0]) / run, (s.a[1] - s.b[1]) / run]; // downhill
      const x = (s.a[0] + s.b[0]) / 2, z = (s.a[1] + s.b[1]) / 2, rails = this.railsOn(s);
      return {
        kind: 'stairs', kinds: rails ? ['stairs', 'rail'] : ['stairs'], name: `${shortName(s.near)} ${s.n} stair`,
        fact: [`Drops ${metres(s.hi - s.lo)}`, `${metres(s.w)} wide`, rails ? plural(rails, 'rail', 'rails') : ''].filter(Boolean).join(', '),
        x, z, start: { x: s.b[0] - d[0] * 8, z: s.b[1] - d[1] * 8, yaw: yawOf(...d) }, line: [s.b, s.a],
      };
    });
  }
  private railsOn(s: StepData) {
    const x = (s.a[0] + s.b[0]) / 2, z = (s.a[1] + s.b[1]) / 2;
    return this.level.rails.filter((r) => r.kind === 'rail' && Math.hypot((r.a.x + r.b.x) / 2 - x, (r.a.z + r.b.z) / 2 - z) < s.w / 2 + 0.1).length;
  }

  /** Handrails of the modelled buildings, whose steps are not in the map data. One mark for each group. */
  private rails(): Feature[] {
    const out: Feature[] = [], steps = this.level.campus.steps;
    for (const r of this.level.rails) {
      const x = (r.a.x + r.b.x) / 2, z = (r.a.z + r.b.z) / 2, l = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      if (r.kind !== 'rail' || l < 1 || steps.some((s) => Math.hypot((s.a[0] + s.b[0]) / 2 - x, (s.a[1] + s.b[1]) / 2 - z) < s.w / 2 + 1) || out.some((f) => Math.hypot(f.x - x, f.z - z) < 6)) continue;
      const [hi, lo] = r.a.y > r.b.y ? [r.a, r.b] : [r.b, r.a], d: P = [(lo.x - hi.x) / l, (lo.z - hi.z) / l];
      out.push({ kind: 'rail', kinds: ['rail'], name: `${this.near(x, z)} rail`, fact: `${metres(r.a.distanceTo(r.b))} long${hi.y - lo.y > 0.2 ? `, drops ${metres(hi.y - lo.y)}` : ''}`, x, z, start: { x: hi.x - d[0] * 7, z: hi.z - d[1] * 7, yaw: yawOf(...d) }, line: [[r.a.x, r.a.z], [r.b.x, r.b.z]] });
    }
    return out;
  }

  /** Wall tops, joined end to end. Curbs are left out: there are hundreds. */
  private ledges(): Feature[] {
    const rest = this.level.rails.filter((r) => r.kind === 'ledge' && r.name !== 'Curb'), out: Feature[] = [];
    while (rest.length) {
      const group: Rail[] = [rest.pop()!];
      for (let i = 0; i < group.length; i++) for (let k = rest.length - 1; k >= 0; k--) {
        const near = [group[i].a, group[i].b].some((p) => [rest[k].a, rest[k].b].some((q) => p.distanceTo(q) < 1.5));
        if (near) group.push(...rest.splice(k, 1));
      }
      const long = group.reduce((a, b) => (a.a.distanceTo(a.b) > b.a.distanceTo(b.b) ? a : b)), length = group.reduce((l, r) => l + r.a.distanceTo(r.b), 0);
      const x = (long.a.x + long.b.x) / 2, z = (long.a.z + long.b.z) / 2, y = (long.a.y + long.b.y) / 2, l = Math.hypot(long.b.x - long.a.x, long.b.z - long.a.z);
      if (length < 5 || !l) continue;
      const g = this.level.ground, d: P = [(long.b.x - long.a.x) / l, (long.b.z - long.a.z) / l];
      const high = y - Math.min(...[-1.2, 1.2].map((s) => g.heightAt(x - d[1] * s, z + d[0] * s)));
      if (high < 0.25) continue;
      out.push({
        kind: 'ledge', kinds: ['ledge'], name: `${this.near(x, z)} ledge`, fact: `${metres(length)} long, ${metres(high)} high`,
        x, z, start: { x: long.a.x - d[0] * 6, z: long.a.z - d[1] * 6, yaw: yawOf(...d) }, line: [[long.a.x, long.a.z], [long.b.x, long.b.z]],
      });
    }
    return out;
  }
  /** The nearest named building, in short. */
  private near(x: number, z: number) {
    let best = 90, name = 'Campus';
    for (const b of this.named) { const d = Math.hypot(b.x - x, b.z - z) - Math.sqrt(b.area) / 2; if (d < best) { best = d; name = shortName(b.name!); } }
    return name;
  }

  /** Long paved runs that keep falling. */
  private hills(): Feature[] {
    const g = this.level.ground, found: (Feature & { drop: number })[] = [], STEP = 4;
    for (const w of this.level.campus.ways) for (const p of [w.p, [...w.p].reverse()]) {
      const pts: P[] = [];
      for (let i = 1, left = 0; i < p.length; i++) {
        const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        for (; left <= l; left += STEP) pts.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * left / l, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * left / l]);
        left -= l;
      }
      const ys = pts.map(([x, z]) => (g.has(x, z) && [1, 2, 3].includes(g.kindAt(x, z)) ? g.heightAt(x, z) : NaN));
      for (let i = 0; i < pts.length - 1;) {
        let j = i;
        while (j + 1 < pts.length && ys[j] - ys[j + 1] > STEP * 0.025) j++;
        const long = (j - i) * STEP, drop = ys[i] - ys[j];
        if (long >= 48 && drop >= 3.5 && drop / long > 0.045) {
          const line = pts.slice(i, j + 1), m = line[line.length >> 1], d: P = [line[2][0] - line[0][0], line[2][1] - line[0][1]];
          found.push({ kind: 'hill', kinds: ['hill'], name: `${w.n || this.near(...m)} hill`, fact: `${metres(long)} long, drops ${metres(drop)}`, x: line[0][0], z: line[0][1], start: { x: line[1][0], z: line[1][1], yaw: yawOf(...d) }, line, drop });
        }
        i = Math.max(j, i + 1);
      }
    }
    const out: Feature[] = [];
    for (const { drop: _, ...f } of found.sort((a, b) => b.drop - a.drop)) if (out.length < 18 && out.every((o) => Math.hypot(o.x - f.x, o.z - f.z) > 60)) out.push(f);
    return out;
  }

  /** Search by name: buildings, then streets, spots and features. Matches the starts of words first. */
  search(text: string, most = 7): (BuildingData | Feature)[] {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const rank = (n: string) => { const s = n.toLowerCase(), i = s.indexOf(q); return i < 0 ? 9 : i === 0 ? 0 : /[ (,'-]/.test(s[i - 1]) ? 1 : 3; };
    const all = [...this.named.map((b) => ({ it: b as BuildingData | Feature, n: b.name!, plus: 0 })), ...this.features.map((f) => ({ it: f as BuildingData | Feature, n: f.name, plus: f.kind === 'spot' ? -0.5 : 0.5 }))];
    return all.map((a) => ({ ...a, r: rank(a.n) + a.plus })).filter((a) => a.r < 9 - 0.5).sort((a, b) => a.r - b.r || a.n.localeCompare(b.n)).slice(0, most).map((a) => a.it);
  }
}

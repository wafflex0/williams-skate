import * as THREE from 'three';
import { loadTexture } from './assets';
import { noiseTexture } from './materials';
import { quality } from './quality';
import { sunColor, sunDirection } from './sky';

/**
 * TREES, FROM A LIST
 * ==================
 *
 *   await loadTrees();                                  // once
 *   const forest = new Forest(renderer, [
 *     { x: 12, y: 0, z: -30, height: 14, kind: 'maple' },
 *     { x: 20, y: 1.5, z: -44, height: 18, kind: 'conifer' },
 *   ]);
 *   scene.add(forest.group);
 *   forest.update(camera);                              // every frame; cheap when nothing moved
 *
 * TreeSpec
 *   x, y, z   foot of the trunk (y = ground height; the root flare is buried a little)
 *   height    metres, real tree height; everything scales with it. Sensible: 5..28
 *   kind      'maple' | 'oak' | 'elm' | 'birch' | 'conifer' (default 'maple'), or 'shrub'
 *             (heights 0.6..2.5: burning bush, evergreen and golden), 'street' (high arching crown
 *             for lining paths; two rows meet overhead) or 'hedge' (one clipped block, as long as
 *             tall and 0.7 as deep, running along `yaw`); 'raised' and 'pine' are a leafy tree and a
 *             conifer whose low branches are taken off, for beside paths
 *   color     optional leaf colour; otherwise a fall colour is picked from the position,
 *             so the same list always gives the same trees
 *
 * Three levels of detail: full model, simplified model, and a flat picture of the
 * model rendered at start-up from eight sides (one draw call for all distant trees).
 * Changes are cross-faded by dithering. Distances come from the quality setting.
 * A few thousand trees are fine. `forest.trunks` gives {x, z, radius} for collision.
 * crownRadius(kind, height) tells how much ground a tree shades.
 */
export type TreeKind = 'maple' | 'oak' | 'elm' | 'birch' | 'conifer' | 'shrub' | 'hedge' | 'street' | 'raised' | 'pine';
/** `width` narrows the crown (1 = as modelled). */
export interface TreeSpec { x: number; y: number; z: number; height: number; kind?: TreeKind; color?: THREE.ColorRepresentation; yaw?: number; width?: number }

const H0 = 12; // models are built 12 m tall

interface Species {
  crownBase: number; crownW: number; trunk: number; limbs: number; rise: number;
  cards: number; cardSize: number; cells: number[]; colors: number[]; bark: number;
}
const needled = (kind: TreeKind): kind is 'conifer' | 'pine' => kind === 'conifer' || kind === 'pine';
const broad: Record<Exclude<TreeKind, 'conifer' | 'pine'>, Species> = {
  street: { crownBase: 0.34, crownW: 0.56, trunk: 0.24, limbs: 13, rise: 0.9, cards: 1050, cardSize: 1.2, cells: [0, 1], bark: 0xb5aca2, colors: [0xcf5a1a, 0xd98a22, 0xc4481c, 0xd9a02a, 0xb43a1e] },
  raised: { crownBase: 0.5, crownW: 0.33, trunk: 0.2, limbs: 11, rise: 0.95, cards: 720, cardSize: 1.1, cells: [0, 1], bark: 0xb5aca2, colors: [0xcf5a1a, 0xd98a22, 0xc4481c, 0xd9a02a, 0xb43a1e] },
  hedge: { crownBase: 0, crownW: 0.42, trunk: 0.1, limbs: 0, rise: 0, cards: 520, cardSize: 1.7, cells: [3], bark: 0x9a9086, colors: [0x3f7028, 0x47782c] },
  maple: { crownBase: 0.22, crownW: 0.36, trunk: 0.21, limbs: 11, rise: 0.75, cards: 820, cardSize: 1.25, cells: [0, 1], bark: 0xb5aca2, colors: [0xc4501c, 0xd2691e, 0xb8391a, 0xd98a22, 0xcf5f1a, 0xa83a1c] },
  oak: { crownBase: 0.24, crownW: 0.44, trunk: 0.26, limbs: 12, rise: 0.5, cards: 860, cardSize: 1.25, cells: [2], bark: 0x9a9086, colors: [0x9a5a26, 0x8c6a2c, 0x7d7430, 0xa0622a] },
  elm: { crownBase: 0.28, crownW: 0.38, trunk: 0.2, limbs: 10, rise: 1.15, cards: 760, cardSize: 1.2, cells: [3], bark: 0xa39a8e, colors: [0xd0a02c, 0xb99a30, 0x7f8a34, 0x6d7f30] },
  shrub: { crownBase: 0.02, crownW: 0.58, trunk: 0.16, limbs: 10, rise: 0.8, cards: 420, cardSize: 1.9, cells: [3], bark: 0x9a9086, colors: [0x9c2a26, 0x4d7a2c, 0x5c8a30, 0xa84428, 0x466f2c, 0xb98f34] },
  birch: { crownBase: 0.2, crownW: 0.25, trunk: 0.12, limbs: 13, rise: 1.0, cards: 560, cardSize: 1.0, cells: [3], bark: 0xf0ece2, colors: [0xdcae30, 0xd9b93c, 0xc9a02a] },
};
export function crownRadius(kind: TreeKind, height: number) { return height * (needled(kind) ? 0.19 : broad[kind].crownW); }

const VARIANTS: [TreeKind, number][] = [['maple', 11], ['maple', 25], ['maple', 38], ['oak', 5], ['oak', 19], ['elm', 7], ['elm', 31], ['birch', 3], ['shrub', 9], ['shrub', 22], ['hedge', 2], ['street', 4], ['street', 17], ['raised', 6], ['raised', 23],
  // conifers last: the distant pictures count them from the end
  ['conifer', 13], ['conifer', 29], ['pine', 8], ['pine', 33]];
const NEEDLED = VARIANTS.filter(([k]) => needled(k)).length;

// ---------------------------------------------------------------- model building

class Builder {
  p: number[] = []; n: number[] = []; uv: number[] = []; t: number[] = []; i: number[] = [];
  /** Tapered tube along points. */
  tube(pts: THREE.Vector3[], radii: number[], sides: number, sway: number) {
    const start = this.p.length / 3;
    const ref = new THREE.Vector3(0.31, 0.11, 0.94);
    let len = 0;
    pts.forEach((p, k) => {
      if (k) len += p.distanceTo(pts[k - 1]);
      const d = (pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(0, k - 1)])).normalize();
      const a = new THREE.Vector3().crossVectors(d, ref).normalize(), b = new THREE.Vector3().crossVectors(d, a);
      const wrap = Math.max(1, Math.round((radii[0] * 6.28) / 0.9));
      for (let s = 0; s <= sides; s++) {
        const g = (s / sides) * Math.PI * 2;
        const o = a.clone().multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g));
        this.p.push(p.x + o.x * radii[k], p.y + o.y * radii[k], p.z + o.z * radii[k]);
        this.n.push(o.x, o.y, o.z);
        this.uv.push((s / sides) * wrap, len / 1.1);
        this.t.push(0, 1, sway * (k / (pts.length - 1)));
      }
    });
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sides; s++) {
      const a = start + k * (sides + 1) + s, b = a + sides + 1;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  /** Leaf card: root at `at`, pointing along dir, lit as part of the crown. */
  card(at: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, w: number, h: number, cell: number, cells: number, light: THREE.Vector3, shade: number, fold = 0.18) {
    const k = this.p.length / 3;
    const face = new THREE.Vector3().crossVectors(side, dir).normalize();
    const u0 = (cell % cells) / cells, v0 = 1 - (Math.floor(cell / cells) + 1) / cells, s = 1 / cells;
    for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]]) {
      const q = at.clone().addScaledVector(dir, v * h).addScaledVector(side, (u - 0.5) * w).addScaledVector(face, (u === 0.5 ? 1 : 0) * w * fold - v * v * h * 0.12);
      this.p.push(q.x, q.y, q.z);
      const nn = light.clone().addScaledVector(side, (u - 0.5) * 0.5).normalize();
      this.n.push(nn.x, nn.y, nn.z);
      this.uv.push(u0 + u * s, v0 + v * s);
      this.t.push(1, shade, 1 + v);
    }
    this.i.push(k, k + 1, k + 3, k + 3, k + 1, k + 4, k + 1, k + 2, k + 4, k + 4, k + 2, k + 5);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aTree', new THREE.Float32BufferAttribute(this.t, 3));
    g.setIndex(this.i);
    return g;
  }
}

function random(seed: number) {
  let s = seed * 7919 + 13;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5; i++) r();
  return r;
}

/** Curved limb: bends toward `lift` as it goes. */
function limb(from: THREE.Vector3, dir: THREE.Vector3, length: number, segs: number, lift: number, wobble: number, r: () => number) {
  const pts = [from.clone()], d = dir.clone();
  for (let i = 0; i < segs; i++) {
    d.add(new THREE.Vector3((r() - 0.5) * wobble, lift / segs + (r() - 0.5) * wobble * 0.6, (r() - 0.5) * wobble)).normalize();
    pts.push(pts[i].clone().addScaledVector(d, length / segs));
  }
  return pts;
}
const along = (pts: THREE.Vector3[], t: number) => {
  const f = Math.min(0.9999, t) * (pts.length - 1), i = Math.floor(f);
  return { p: pts[i].clone().lerp(pts[i + 1], f - i), d: pts[i + 1].clone().sub(pts[i]).normalize() };
};

function broadleaf(sp: Species, seed: number, detail: 0 | 1): THREE.BufferGeometry {
  const r = random(seed), b = new Builder();
  const lod = detail === 0;
  const wood = (pts: THREE.Vector3[], r0: number, r1: number, sides: number, sway: number) => {
    const use = lod || pts.length < 4 ? pts : pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
    b.tube(use, use.map((_, i) => r0 + (r1 - r0) * (i / (use.length - 1)) ** 0.8), lod ? sides : Math.max(3, sides - 3), sway);
  };
  const centre = new THREE.Vector3(0, H0 * (sp.crownBase + (1 - sp.crownBase) * 0.46), 0);
  const ry = H0 * (1 - sp.crownBase) * 0.55, rx = H0 * sp.crownW;
  // How far a ray can go inside the crown, which is a lumpy egg.
  const lumps = Array.from({ length: 9 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.35, r() - 0.5).normalize(), a: 0.75 + r() * 0.42 }));
  const reach = (d: THREE.Vector3) => {
    let k = 0.86;
    for (const l of lumps) k += (l.a - 0.9) * Math.max(0, d.dot(l.d) - 0.55) * 2.0;
    return k;
  };
  const inside = (p: THREE.Vector3) => {
    const q = p.clone().sub(centre); const n = new THREE.Vector3(q.x / rx, q.y / ry, q.z / rx);
    const l = n.length(); return l / reach(n.divideScalar(l || 1));
  };

  // Trunk with root flare, running up into the crown as a leader
  const trunk = limb(new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(0, 1, 0), H0 * 0.86, 9, 0.8, 0.13, r);
  trunk[1].y = 0.45;
  const tr = trunk.map((_, i) => sp.trunk * [1.75, 1.08, 0.97, 0.88, 0.74, 0.6, 0.46, 0.33, 0.2, 0.06][i]);
  b.tube(lod ? trunk : trunk.filter((_, i) => i < 2 || i % 2 === 1), lod ? tr : tr.filter((_, i) => i < 2 || i % 2 === 1), lod ? 11 : 6, 0.2);

  const tips: { p: THREE.Vector3; d: THREE.Vector3 }[] = [], ends: THREE.Vector3[] = [];
  let ang = r() * 6;
  for (let i = 0; i < sp.limbs; i++) {
    const t = i / (sp.limbs - 1);
    const h = sp.crownBase * 0.95 + t * 0.52;
    const at = along(trunk, h / 0.86);
    ang += 2.4 + (r() - 0.5) * 0.7;
    const out = 1.25 - t * 0.6;
    const dir = new THREE.Vector3(Math.cos(ang) * out, sp.rise * (0.28 + t * 0.95), Math.sin(ang) * out).normalize();
    let L = 0.5;
    while (L < H0 && inside(at.p.clone().addScaledVector(dir, L)) < 0.86) L += 0.2;
    const pts = limb(at.p, dir, L, 6, 0.35, 0.3, r);
    const r0 = sp.trunk * (0.50 - t * 0.24);
    wood(pts, r0, r0 * 0.18, 7, 0.5);
    const subs = 5;
    for (let j = 0; j < subs; j++) {
      const a = along(pts, 0.28 + 0.68 * (j / (subs - 1)));
      const side = new THREE.Vector3((r() - 0.5) * 2, (r() - 0.25) * 1.2, (r() - 0.5) * 2).normalize();
      const sd = a.d.clone().multiplyScalar(0.55).add(side).normalize();
      const sl = L * (0.24 + r() * 0.26);
      const sp2 = limb(a.p, sd, sl, 4, 0.25, 0.4, r);
      wood(sp2, r0 * 0.34 * (1 - j * 0.12), 0.012, 4, 0.8);
      for (let q = 0; q < 4; q++) tips.push(along(sp2, 0.3 + q * 0.23));
      if (j % 2 === 0) ends.push(sp2[sp2.length - 1]);
    }
    for (let q = 0; q < 3; q++) tips.push(along(pts, 0.6 + q * 0.2));
    ends.push(pts[pts.length - 1]);
  }
  for (let q = 0; q < 8; q++) tips.push(along(trunk, 0.66 + q * 0.045));
  ends.push(trunk[trunk.length - 1], along(trunk, 0.8).p);

  // Foliage hangs in separate pads around the ends of the limbs, with sky and wood showing between.
  const pads: { c: THREE.Vector3; r: number }[] = [];
  const pad = (c: THREE.Vector3, size: number) => {
    if (inside(c) > 1.02) c.lerp(centre, 0.12);
    if (pads.every((p) => p.c.distanceTo(c) > (p.r + size) * 0.52)) pads.push({ c, r: size });
  };
  for (const [k, t] of ends.entries()) pad(t.clone(), sp.crownW * H0 * (0.27 + r() * 0.12) * (k % 3 ? 0.85 : 1));
  for (let k = 0; k < 160 && pads.length < 40; k++) pad(tips[Math.floor(r() * tips.length)].p.clone().add(new THREE.Vector3(0, 0.2, 0)), sp.crownW * H0 * (0.19 + r() * 0.12));
  const area = pads.reduce((a, p) => a + p.r * p.r, 0);
  const count = lod ? sp.cards * 1.2 : sp.cards * 0.42, grow = lod ? 0.86 : 1.5;
  const v = new THREE.Vector3();
  for (const p of pads) for (let c = Math.round((count * p.r * p.r) / area); c > 0; c--) {
    const d = new THREE.Vector3(r() - 0.5, r() - 0.40, r() - 0.5).normalize();
    const at = p.c.clone().add(v.copy(d).multiplyScalar(p.r * (0.45 + 0.6 * Math.sqrt(r()))).multiply(new THREE.Vector3(1, 0.62, 1)));
    const depth = Math.min(1.1, inside(at));
    const outward = at.clone().sub(centre).multiply(v.set(1 / rx, 1 / ry, 1 / rx)).normalize();
    // sprays reach outward and droop at the ends
    const dir = new THREE.Vector3(d.x, d.y * 0.35 - 0.12, d.z).addScaledVector(outward, 0.35).add(v.set(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5)).normalize();
    const side = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.45, r() - 0.5).cross(dir).normalize();
    const size = sp.cardSize * grow * (0.72 + r() * 0.5);
    const top = d.y * 0.5 + 0.5;
    const shade = THREE.MathUtils.clamp((0.40 + 0.62 * top) * (0.60 + 0.42 * depth * depth), 0.32, 1);
    b.card(at.addScaledVector(dir, -size * 0.4), dir, side, size, size, sp.cells[Math.floor(r() * sp.cells.length)], 2, d.clone().multiplyScalar(0.8).addScaledVector(outward, 0.45).add(v.set(0, 0.22, 0)), shade);
  }
  return b.geometry();
}

/** Clipped block of small leaves round a dark core, H0 long (z) and tall. */
function hedge(sp: Species, seed: number, detail: 0 | 1): THREE.BufferGeometry {
  const r = random(seed), b = new Builder(), lod = detail === 0, hx = H0 * 0.35, hz = H0 * 0.5;
  for (let k = 0; k < 3; k++) b.tube([new THREE.Vector3(0, 0, (k - 1) * 4), new THREE.Vector3(0, H0 * 0.55, (k - 1) * 4)], [0.35, 0.2], 5, 0.1);
  const n = lod ? sp.cards : sp.cards * 0.4, size = sp.cardSize * (lod ? 1 : 1.5);
  for (let i = 0; i < n; i++) {
    const face = r(), y = Math.pow(r(), 0.85) * H0, z = (r() - 0.5) * 2 * hz;
    const out = face < 0.36 ? new THREE.Vector3(1, 0.1, 0) : face < 0.72 ? new THREE.Vector3(-1, 0.1, 0) : new THREE.Vector3(0, 1, 0);
    const at = out.y > 0.5 ? new THREE.Vector3((r() - 0.5) * 2 * hx, H0 * 0.985, z) : new THREE.Vector3(out.x * hx, y, z);
    at.addScaledVector(out, -r() * 0.5);
    const dir = new THREE.Vector3(r() - 0.5, r() - 0.2, r() - 0.5).addScaledVector(out, 0.25).normalize();
    const side = out.clone().cross(dir).normalize();
    b.card(at.addScaledVector(dir, -size * 0.5), dir, side, size, size, 3, 2, out.clone().add(new THREE.Vector3((r() - 0.5) * 0.5, 0.25, (r() - 0.5) * 0.5)), 0.45 + 0.5 * THREE.MathUtils.clamp(at.y / H0, 0, 1) ** 0.7, 0.1);
  }
  return b.geometry();
}

/**
 * Spruce, or a white pine with a bare lower trunk: whorls of drooping branches. Each branch carries short side twigs
 * all along it, so that no single spray is drawn so large that its needles look stretched from close by.
 */
function conifer(seed: number, detail: 0 | 1, bare: boolean): THREE.BufferGeometry {
  const r = random(seed), b = new Builder(), lod = detail === 0, base = bare ? 0.31 : 0.09;
  const trunk = limb(new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(0, 1, 0), H0 * 1.0, 8, 0.9, 0.03, r);
  b.tube(trunk, trunk.map((_, i) => 0.2 * (1 - i / 8) ** 0.85 + 0.012 + (i ? 0 : 0.12)), lod ? 9 : 5, 0.1);
  const airy = 0.85 + r() * 0.3, whorls = Math.round((lod ? 42 : 21) * (bare ? 0.8 : 1));
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1);
    const y = H0 * (base + (0.99 - base) * t);
    const L = ((bare ? 2.2 : 2.35) * (1 - t) ** (bare ? 0.6 : 0.8) + 0.22) * airy * (0.85 + r() * 0.3);
    const n = Math.round((lod ? 11 : 8) * (1 - t * 0.35));
    const a0 = r() * 6;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * 6.283 + (r() - 0.5) * 0.5, l = L * (0.72 + r() * 0.45);
      const tilt = (bare ? -0.08 : -0.30) + t * (bare ? 0.55 : 0.75) + (r() - 0.5) * 0.25;
      const dir = new THREE.Vector3(Math.cos(a), tilt, Math.sin(a)).normalize();
      const flat = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const at = new THREE.Vector3(0, y + (r() - 0.5) * 0.2, 0);
      if (lod && t < 0.8 && l > 0.9) b.tube([at.clone(), at.clone().addScaledVector(dir, l * 0.85)], [0.028, 0.008], 3, 0.4);
      const light = new THREE.Vector3(Math.cos(a) * 0.8, 0.55, Math.sin(a) * 0.8);
      if (!lod) {
        const roll = (r() - 0.5) * 0.9 - 0.35;
        const side = flat.clone().multiplyScalar(Math.cos(roll)).add(new THREE.Vector3(0, Math.sin(roll), 0));
        b.card(at, dir, side, Math.max(0.35, l * 1.15), l * 1.08, 0, 1, light, 0.42 + 0.58 * Math.min(1, 0.35 + t * 0.4), -0.12);
        continue;
      }
      const steps = Math.max(1, Math.round((l - 0.3) / 0.42));
      for (let q = 0; q <= steps; q++) {
        const f = q / (steps + 0.6), tip = q === steps, along = 0.12 + f * 0.6;
        // twigs leave the branch left and right in turn, shorter towards its end; the last one goes on straight
        const swing = tip ? 0 : (q % 2 ? 1 : -1) * (0.75 + r() * 0.35), size = Math.min(1.05, 0.5 + l * 0.22) * (tip ? 0.95 : 1.1 - f * 0.35) * (0.88 + r() * 0.24);
        const out = dir.clone().multiplyScalar(Math.cos(swing)).addScaledVector(flat, Math.sin(swing)).add(new THREE.Vector3(0, -0.06, 0)).normalize();
        const roll = (r() - 0.5) * 0.8 + (q % 2 ? 0.3 : -0.3);
        const side = new THREE.Vector3(-out.z, 0, out.x).normalize().multiplyScalar(Math.cos(roll)).add(new THREE.Vector3(0, Math.sin(roll), 0));
        b.card(at.clone().addScaledVector(dir, l * along), out, side, size * 0.92, size, 0, 1, light, 0.42 + 0.58 * Math.min(1, f * 0.7 + 0.3 + t * 0.4), -0.12);
      }
    }
  }
  return b.geometry();
}

// ---------------------------------------------------------------- materials

const DITHER = /* glsl */`float treeDither() { vec3 p = fract(vec3(gl_FragCoord.xyx + TREE_SEED) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }`;
const clock = { value: 0 }, clockWas = { value: 0 };
let leafMap: THREE.Texture, needleMap: THREE.Texture, barkMap: THREE.Texture, barkNra: THREE.Texture;

export async function loadTrees() {
  [leafMap, needleMap, barkMap, barkNra] = await Promise.all([
    loadTexture('leafcards.webp', true, false), loadTexture('conifer.webp', true, false), loadTexture('bark.webp', true), loadTexture('bark_n.jpg', false),
  ]);
}

const TREE_VERT_HEAD = /* glsl */`
attribute vec3 aTree; attribute vec4 aInst;
varying vec3 vTree; varying vec4 vInst; varying vec2 vTuv; varying vec3 vTpos;
uniform float uTime, uTimeWas;
vec3 sway(vec3 p, float t) {
  float ph = t * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.21;
  p.xz += vec2(sin(ph), cos(ph * 0.83)) * 0.018 * aTree.z * smoothstep(0.0, 10.0, position.y);
  if (aTree.x > 0.5) p += 0.022 * (aTree.z - 0.6) * sin(t * vec3(3.1, 3.7, 2.9) + position.yzx * 2.3);
  return p;
}
#define MOTION_POS sway(position, uTimeWas)`;
const TREE_VERT = /* glsl */`
#include <begin_vertex>
vTree = aTree; vInst = aInst; vTuv = uv; vTpos = position;
transformed = sway(transformed, uTime);`;
const TREE_CUT = /* glsl */`
{
  float d = treeDither();
  if (vInst.a < 0.0 ? d < 1.0 + vInst.a : d > vInst.a) discard;   // cross-fade between detail levels
}
vec4 tLeafS = texture2D(tLeaf, vTuv);
if (vTree.x > 0.5) {
  vec2 lod = fwidth(vTuv) * uLeafPx;
  if (tLeafS.a * (1.0 + 0.13 * clamp(log2(max(lod.x, lod.y)), 0.0, 4.0)) < 0.45) discard;
}`;

function treeMaterial(needles: boolean, barkTint: number) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
  const uniforms = {
    tLeaf: { value: needles ? needleMap : leafMap }, tBark: { value: barkMap }, tBarkN: { value: barkNra }, tNoise: { value: noiseTexture() }, uTime: clock, uTimeWas: clockWas,
    uLeafPx: { value: needles ? 512 : 1024 }, uBark: { value: new THREE.Color(barkTint) }, uSunDir: { value: sunDirection }, uSunCol: { value: sunColor },
  };
  m.defines = { ...m.defines, MATTE: '', FOLIAGE: '', TREE_SEED: 'uNoise.x * 7.0' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${TREE_VERT_HEAD}`).replace('#include <begin_vertex>', TREE_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vTree; varying vec4 vInst; varying vec2 vTuv; varying vec3 vTpos;
        uniform sampler2D tLeaf, tBark, tBarkN, tNoise; uniform vec3 uBark, uSunDir, uSunCol; uniform float uLeafPx;
        ${DITHER}`)
      .replace('#include <map_fragment>', /* glsl */`${TREE_CUT}
        if (vTree.x > 0.5) { // a spray of leaves seen edge-on, or right at the lens, is only a streak: thin it out
          float away = length(vViewPosition);
          vec3 flat_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          float show = max(smoothstep(0.10, 0.42, abs(dot(flat_, vViewPosition)) / away), smoothstep(16.0, 34.0, away)) * smoothstep(0.7, 2.2, away);
          if (treeDither() > show) discard;
        }
        bool leaf = vTree.x > 0.5;
        vec3 bn = vec3(0.5, 0.5, 0.8);
        if (leaf) {
          ${needles ? /* glsl */`diffuseColor.rgb = tLeafS.rgb * vInst.rgb;` : /* glsl */`
          // Leaves inside the crown stay greener; patches of the crown turn at different times.
          float turn = texture2D(tNoise, vTpos.xz * 0.031 + vTpos.y * 0.027).r;
          vec3 fall = mix(vInst.rgb, vInst.rgb * vec3(0.80, 1.18, 0.95), smoothstep(0.45, 0.8, turn));
          fall = mix(vec3(0.115, 0.125, 0.030), fall, smoothstep(0.25, 0.70, vTree.y + (turn - 0.5) * 0.4));
          diffuseColor.rgb = tLeafS.rgb * 1.75 * fall;`}
        } else {
          diffuseColor.rgb = texture2D(tBark, vTuv).rgb * uBark * 2.6;
          bn = texture2D(tBarkN, vTuv).rgb;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = leaf ? 0.62 : bn.b;')
      .replace('#include <normal_fragment_begin>', /* glsl */`
        vec3 normal = normalize(vNormal);          // crown normals: never flipped for back faces
        vec3 nonPerturbedNormal = normal;
        if (!leaf) {
          vec3 q0 = dFdx(vViewPosition), q1 = dFdy(vViewPosition); vec2 s0 = dFdx(vTuv), s1 = dFdy(vTuv);
          vec3 T = normalize(q0 * s1.y - q1 * s0.y + 1e-6);
          normal = normalize(normal + T * (bn.r - 0.5) * 1.6);
        }`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <aomap_fragment>', /* glsl */`
        reflectedLight.indirectDiffuse *= vTree.y;
        reflectedLight.indirectSpecular *= vTree.y * 0.22;
        reflectedLight.directDiffuse *= 0.45 + 0.55 * vTree.y;
        reflectedLight.directSpecular *= leaf ? 0.12 : 0.6;
        if (leaf) {
          // light coming through the leaves when looking toward the sun
          vec3 s = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float through = pow(clamp(dot(-geometryViewDir, s) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 1.7 + 0.16;
          reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * ${needles ? '0.8' : '3.0'} * through * (vTree.y - 0.2);
        }`);
  };
  m.customProgramCacheKey = () => `tree:${needles}`;
  // Shadows need the same cut-outs.
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.defines = { TREE_SEED: '0.0' };
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${TREE_VERT_HEAD}`).replace('#include <begin_vertex>', TREE_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTree; varying vec4 vInst; varying vec2 vTuv; uniform sampler2D tLeaf; uniform float uLeafPx;\n${DITHER}`)
      .replace('#include <map_fragment>', `${TREE_CUT}\n  { vec2 g = floor(vTree.xz * 1.4 + vTree.y * 0.9); if (vTuv.x >= 0.0 && fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453) < 0.46) discard; } // gaps in the crown: flecks of sun on the ground`);
  };
  depth.customProgramCacheKey = () => 'tree-depth';
  return { m, depth };
}

// ---------------------------------------------------------------- distant pictures

const VIEWS = 8, TILE = 256;
interface Model { kind: TreeKind; near: THREE.BufferGeometry; mid: THREE.BufferGeometry; size: number; needles: boolean; bark: number }

function bakePictures(renderer: THREE.WebGLRenderer, models: Model[]) {
  const target = () => {
    const t = new THREE.WebGLRenderTarget(VIEWS * TILE, models.length * TILE, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    t.texture.anisotropy = 4;
    return t;
  };
  const colour = target(), extra = target();
  const old = renderer.getRenderTarget(), oldClear = new THREE.Color(), oldAlpha = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.getClearColor(oldClear);
  renderer.autoClear = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  for (const [pass, t] of [[0, colour], [1, extra]] as const) {
    renderer.setRenderTarget(t);
    // transparent texels keep a leaf-like colour, so mip levels have no dark rim
    renderer.setClearColor(pass ? new THREE.Color().setRGB(0.5, 0.5, 1) : new THREE.Color().setRGB(0.55, 0.55, 0.52), 0);
    renderer.clear();
    models.forEach((model, row) => {
      const mat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide, defines: { PASS: pass },
        uniforms: { tLeaf: { value: model.needles ? needleMap : leafMap }, tBark: { value: barkMap }, uBark: { value: new THREE.Color(model.bark) } },
        vertexShader: `attribute vec3 aTree; varying vec3 vTree; varying vec2 vU; varying vec3 vN;
          void main() { vTree = aTree; vU = uv; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D tLeaf, tBark; uniform vec3 uBark; varying vec3 vTree; varying vec2 vU; varying vec3 vN;
          void main() {
            vec4 l = texture2D(tLeaf, vU);
            bool leaf = vTree.x > 0.5;
            if (leaf && l.a < 0.4) discard;
            #if PASS == 0
              vec3 c = leaf ? l.rgb : texture2D(tBark, vU).rgb * uBark * 1.5;
              gl_FragColor = vec4(sqrt(c), 1.0);
            #else
              vec3 n = normalize(vN);
              gl_FragColor = vec4(n.xy * 0.5 + 0.5, leaf ? 1.0 : 0.0, vTree.y);
            #endif
          }`,
      });
      const mesh = new THREE.Mesh(model.near, mat);
      mesh.frustumCulled = false;
      const s = model.size;
      cam.left = -s / 2; cam.right = s / 2; cam.bottom = 0; cam.top = s;
      cam.updateProjectionMatrix();
      const stage = new THREE.Scene();
      stage.add(mesh);
      for (let v = 0; v < VIEWS; v++) {
        const a = (v / VIEWS) * Math.PI * 2;
        cam.position.set(Math.sin(a) * 40, 0, Math.cos(a) * 40);
        cam.lookAt(0, 0, 0);
        t.viewport.set(v * TILE + 1, row * TILE + 1, TILE - 2, TILE - 2);
        t.scissor.copy(t.viewport);
        t.scissorTest = true;
        renderer.setRenderTarget(t);
        renderer.render(stage, cam);
      }
      mat.dispose();
    });
    t.viewport.set(0, 0, VIEWS * TILE, models.length * TILE);
    t.scissorTest = false;
  }
  renderer.setRenderTarget(old);
  renderer.setClearColor(oldClear, oldAlpha);
  renderer.autoClear = auto;
  return { colour: colour.texture, extra: extra.texture };
}

const BAND = 4, uMid = { value: 0 }; // metres over which one level of detail fades into the next
function pictureMaterial(tex: { colour: THREE.Texture; extra: THREE.Texture }, rows: number) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.defines = { ...m.defines, MATTE: '', FOLIAGE: '', TREE_SEED: 'uNoise.x * 7.0' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tPic: { value: tex.colour }, tExt: { value: tex.extra }, uRows: { value: rows }, uMid, uSunDir: { value: sunDirection }, uSunCol: { value: sunColor } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aInst; attribute vec3 aPic; varying vec4 vInst; varying vec2 vA, vB; varying float vF; varying vec3 vR, vC; uniform float uRows, uMid;`)
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 toCam = cameraPosition - instanceMatrix[3].xyz; toCam.y = 0.0; toCam = normalize(toCam);
        vC = toCam; vR = vec3(toCam.z, 0.0, -toCam.x);
        vec3 transformed = (vR * position.x + vec3(0.0, position.y, 0.0)) * aPic.z;
        float turn = (atan(toCam.x, toCam.z) - aPic.y) / 6.2831853 * ${VIEWS}.0;
        turn = mod(turn, ${VIEWS}.0);
        float i = floor(turn); vF = turn - i;
        vec2 st = vec2(position.x + 0.5, position.y);
        vA = vec2((i + st.x) / ${VIEWS}.0, (aPic.x + st.y) / uRows);
        vB = vec2((mod(i + 1.0, ${VIEWS}.0) + st.x) / ${VIEWS}.0, (aPic.x + st.y) / uRows);
        // Shown from where the models end; the same sums as in Forest.update. Bushes are lost in the grass past 130 m.
        float tall = instanceMatrix[1][1] * ${H0}.0, away = distance(cameraPosition.xz, instanceMatrix[3].xz);
        float f1 = clamp((away - uMid * (tall < 3.0 ? 0.3 : max(0.6, tall / 13.0))) / ${BAND}.0, 0.0, 1.0);
        if (f1 <= 0.0 || (tall < 3.0 && away > 130.0)) transformed = vec3(0.0);
        // Farther out every tree gets its own girth and height, so that the few models do not show as a pattern
        float own = smoothstep(30.0, 110.0, away);
        transformed *= mix(vec3(1.0), vec3(1.0, 0.0, 1.0) * (0.82 + 0.42 * fract(aPic.y * 7.31)) + vec3(0.0, 0.88 + 0.22 * fract(aPic.y * 3.77), 0.0), own);
        vInst = vec4(aInst.rgb, f1 < 1.0 ? -f1 : 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vInst; varying vec2 vA, vB; varying float vF; varying vec3 vR, vC; uniform sampler2D tPic, tExt; uniform vec3 uSunDir, uSunCol; uniform float uRows;\n${DITHER}`)
      .replace('#include <map_fragment>', /* glsl */`
        float dd = treeDither();
        if (vInst.a < 0.0 ? dd < 1.0 + vInst.a : dd > vInst.a) discard;
        vec2 pdx = dFdx(vA), pdy = dFdy(vA);
        float turnMix = smoothstep(0.32, 0.68, vF);
        vec4 pic = mix(textureGrad(tPic, vA, pdx, pdy), textureGrad(tPic, vB, pdx, pdy), turnMix);
        vec4 ext = mix(textureGrad(tExt, vA, pdx, pdy), textureGrad(tExt, vB, pdx, pdy), turnMix);
        float lod = log2(max(1.0, max(length(pdx), length(pdy)) * ${VIEWS * TILE}.0));
        if (pic.a * (1.0 + 0.22 * lod) < 0.5) discard;
        ext.ba = clamp(ext.ba / max(pic.a, 0.05), 0.0, 1.0);
        vec3 alb = pic.rgb * pic.rgb;
        bool needles = vA.y * uRows > ${rows - NEEDLED}.0; // the conifers are the last models
        float shade = clamp(ext.a, 0.25, 1.0);
        vec3 fall = mix(vec3(0.115, 0.125, 0.030), vInst.rgb, smoothstep(0.25, 0.70, shade));
        diffuseColor.rgb = mix(alb * 1.75, needles ? alb * vInst.rgb : alb * 1.75 * fall, ext.b);`)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        vec2 e = ext.rg * 2.0 - 1.0;
        vec3 wn = vR * e.x + vec3(0.0, e.y, 0.0) + vC * sqrt(max(0.0, 1.0 - dot(e, e)));
        vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <aomap_fragment>', /* glsl */`
        reflectedLight.indirectDiffuse *= shade * 0.95;
        reflectedLight.indirectSpecular *= shade * 0.2;
        reflectedLight.directSpecular *= 0.12;
        // no shadow map this far out: let crown depth darken the sunlight instead
        reflectedLight.directDiffuse *= 0.22 + 0.62 * shade * shade;
        vec3 s = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * (needles ? 0.8 : 3.0) * (pow(clamp(dot(-geometryViewDir, s) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 1.35 + 0.13) * (shade - 0.2) * ext.b;`);
  };
  m.customProgramCacheKey = () => 'tree-picture';
  return m;
}

// ---------------------------------------------------------------- forest

let made: Model[] | null = null;
function modelsOf(): Model[] {
  return (made ??= VARIANTS.map(([kind, seed]) => {
    const make = (d: 0 | 1) => (needled(kind) ? conifer(seed, d, kind === 'pine') : kind === 'hedge' ? hedge(broad.hedge, seed, d) : broadleaf(broad[kind], seed, d));
    const near = make(0), mid = make(1);
    near.computeBoundingBox();
    const b = near.boundingBox!;
    return { kind, near, mid, size: Math.max(b.max.y, 2 * Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z)) * 1.02, needles: needled(kind), bark: needled(kind) ? 0x9c8878 : broad[kind].bark };
  }));
}

const BINS = 10; // per model metre
const reaches = new Map<TreeKind, Float32Array>();
/** How far leaves and branches reach from the trunk anywhere lower than `below` metres above the foot, for the widest model of a kind. */
export function reachBelow(kind: TreeKind, height: number, below: number, width = 1): number {
  let r = reaches.get(kind);
  if (!r) {
    r = new Float32Array(H0 * 1.2 * BINS);
    for (const m of modelsOf()) if (m.kind === kind) for (const g of [m.near, m.mid]) {
      const p = g.getAttribute('position').array, idx = g.index!.array;
      for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) {
        const a = idx[i + e] * 3, b = idx[i + ((e + 1) % 3)] * 3;
        for (let k = 0; k < 5; k++) { // points along the edge: a spray can dip below the line only at its tip
          const x = p[a] + ((p[b] - p[a]) * k) / 5, y = p[a + 1] + ((p[b + 1] - p[a + 1]) * k) / 5, z = p[a + 2] + ((p[b + 2] - p[a + 2]) * k) / 5;
          const bin = Math.max(0, Math.min(r.length - 1, Math.floor(y * BINS)));
          r[bin] = Math.max(r[bin], Math.hypot(x, z));
        }
      }
    }
    for (let i = 1; i < r.length; i++) r[i] = Math.max(r[i], r[i - 1]);
    reaches.set(kind, r);
  }
  const s = height / H0, bin = Math.floor((below / s) * BINS);
  return bin < 0 ? 0 : r[Math.min(r.length - 1, bin)] * s * width;
}

let shared: { models: Model[]; mats: { m: THREE.Material; depth: THREE.Material }[]; picture: THREE.Material } | null = null;
function prepare(renderer: THREE.WebGLRenderer) {
  if (shared) return shared;
  const models = modelsOf();
  const byBark = new Map<string, { m: THREE.Material; depth: THREE.Material }>();
  const mats = models.map((m) => {
    const k = `${m.needles}${m.bark}`;
    if (!byBark.has(k)) byBark.set(k, treeMaterial(m.needles, m.bark));
    return byBark.get(k)!;
  });
  return (shared = { models, mats, picture: pictureMaterial(bakePictures(renderer, models), models.length) });
}

interface Tree { x: number; y: number; z: number; s: number; w: number; yaw: number; variant: number; color: THREE.Color; m: THREE.Matrix4; h: number }
/** Trees of one patch of ground, tested against the view together. */
interface Cell { x: number; y: number; z: number; r: number; trees: Tree[] }
interface Batch { mesh: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute; n: number }

export class Forest {
  readonly group = new THREE.Group();
  readonly trunks: { x: number; z: number; radius: number }[] = [];
  private cells: Cell[] = [];
  private tallest = 0;
  private near: Batch[] = [];
  private mid: Batch[] = [];
  private lastPos = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private all: Batch[] = [];
  private dir = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private ball = new THREE.Sphere();

  constructor(renderer: THREE.WebGLRenderer, specs: TreeSpec[]) {
    const { models, mats, picture } = prepare(renderer);
    const counts = models.map(() => 0), trees: Tree[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const t of specs) {
      const h = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1;
      const h2 = (h * 137.31) % 1, h3 = (h * 731.77) % 1;
      const kind = t.kind ?? 'maple';
      const options = models.map((m, i) => (m.kind === kind ? i : -1)).filter((i) => i >= 0);
      const variant = options[Math.floor(h * options.length)];
      const color = new THREE.Color();
      if (t.color !== undefined) color.set(t.color);
      else if (needled(kind)) color.setRGB(0.42 + h2 * 0.16, 0.60 + h3 * 0.14, 0.62 + h2 * 0.14);
      else { const c = broad[kind].colors; color.set(c[Math.floor(h2 * c.length)]).offsetHSL((h3 - 0.5) * 0.02, (h - 0.5) * 0.08, (h3 - 0.5) * 0.05); }
      const s = t.height / H0, w = s * (t.width ?? 1), yaw = t.yaw ?? h3 * Math.PI * 2;
      counts[variant]++;
      this.trunks.push({ x: t.x, z: t.z, radius: (needled(kind) ? 0.2 : broad[kind].trunk) * s });
      trees.push({ x: t.x, y: t.y, z: t.z, s, w, yaw, variant, color, h: t.height, m: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(w, s, w)) });
    }
    const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, depth: THREE.Material | null, count: number): Batch => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
      g.setIndex(geo.index);
      const inst = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aInst', inst);
      const mesh = new THREE.InstancedMesh(g, mat, Math.max(1, count));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      if (depth) { mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; }
      this.group.add(mesh);
      return { mesh, inst, n: 0 };
    };
    models.forEach((m, i) => {
      this.near.push(batch(m.near, mats[i].m, mats[i].depth, counts[i]));
      this.mid.push(batch(m.mid, mats[i].m, mats[i].depth, counts[i]));
    });
    // Distant pictures never change: every tree has one, and the shader folds away those with a model.
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), far = batch(quad, picture, null, trees.length);
    const pic = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, trees.length) * 3), 3), flat = new THREE.Matrix4();
    trees.forEach((t, i) => {
      far.mesh.setMatrixAt(i, flat.makeScale(t.w, t.s, t.w).setPosition(t.x, t.y, t.z)); // the picture turns itself
      far.inst.setXYZW(i, t.color.r, t.color.g, t.color.b, 1);
      pic.setXYZ(i, t.variant, t.yaw, models[t.variant].size);
    });
    for (const a of [far.mesh.instanceMatrix, far.inst, pic]) { a.setUsage(THREE.StaticDrawUsage); a.needsUpdate = true; }
    far.mesh.geometry.setAttribute('aPic', pic);
    far.mesh.count = trees.length;
    far.mesh.visible = trees.length > 0;
    const S = 40, cells = new Map<string, Cell>();
    for (const t of trees) {
      const k = `${Math.floor(t.x / S)},${Math.floor(t.z / S)}`;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { x: (Math.floor(t.x / S) + 0.5) * S, y: t.y, z: (Math.floor(t.z / S) + 0.5) * S, r: 0, trees: [] }));
      c.trees.push(t);
      c.r = Math.max(c.r, S * 0.71 + t.h * 1.1 + Math.abs(t.y - c.y));
      this.tallest = Math.max(this.tallest, t.h);
    }
    this.cells = [...cells.values()];
    this.group.name = 'forest';
    this.all = [...this.near, ...this.mid];
    quality.onChange(() => this.lastPos.set(1e9, 0, 0));
  }

  update(camera: THREE.PerspectiveCamera, time = performance.now() / 1000) {
    const t = time % 1000;
    clockWas.value = Math.abs(t - clock.value) < 0.2 ? clock.value : t;
    clock.value = t;
    const dir = camera.getWorldDirection(this.dir);
    if (camera.position.distanceToSquared(this.lastPos) < 0.25 && dir.dot(this.lastDir) > 0.9995) return;
    this.lastPos.copy(camera.position);
    this.lastDir.copy(dir);
    camera.updateMatrixWorld();
    const q = quality.now;
    const frustum = this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const ball = this.ball, all = this.all;
    for (const b of all) b.n = 0;
    const put = (b: Batch, t: Tree, fade: number) => {
      t.m.toArray(b.mesh.instanceMatrix.array, b.n * 16);
      b.inst.setXYZW(b.n++, t.color.r, t.color.g, t.color.b, fade);
    };
    uMid.value = q.treeMid;
    const px = camera.position.x, pz = camera.position.z, reach = q.treeMid * Math.max(0.6, this.tallest / 13) + BAND, shade = q.shadowRadius * 1.45 + this.tallest * 2;
    for (const c of this.cells) {
      const away = Math.hypot(c.x - px, c.z - pz) - c.r;
      if (away > reach) continue;
      ball.center.set(c.x, c.y, c.z);
      ball.radius = c.r;
      if (away < shade || frustum.intersectsSphere(ball)) this.pick(c.trees, put, px, pz);
    }
    for (const b of all) {
      b.mesh.count = b.n;
      b.mesh.visible = b.n > 0;
      if (!b.n) continue;
      b.mesh.instanceMatrix.clearUpdateRanges(); b.mesh.instanceMatrix.addUpdateRange(0, b.n * 16); b.mesh.instanceMatrix.needsUpdate = true;
      b.inst.clearUpdateRanges(); b.inst.addUpdateRange(0, b.n * 4); b.inst.needsUpdate = true;
    }
  }

  /** Chooses the level of detail of each tree. */
  private pick(trees: Tree[], put: (b: Batch, t: Tree, fade: number) => void, px: number, pz: number) {
    const q = quality.now, { ball, frustum } = this;
    for (const t of trees) {
      const d = Math.hypot(t.x - px, t.z - pz);
      ball.center.set(t.x, t.y + t.h * 0.5, t.z);
      ball.radius = t.h * 0.62 + 1.5;
      const shades = d < q.shadowRadius * 1.45 + t.h * 2, seen = frustum.intersectsSphere(ball);
      if (!shades && !seen) continue;
      const scale = t.h < 3 ? 0.3 : Math.max(0.6, t.h / 13); // big trees keep detail farther out
      const n0 = q.treeNear * scale, n1 = q.treeMid * scale;
      const f0 = THREE.MathUtils.clamp((d - n0) / BAND, 0, 1), f1 = THREE.MathUtils.clamp((d - n1) / BAND, 0, 1);
      // A tree out of view only casts shadow, so the simple model will do.
      if (seen && f0 < 1) put(this.near[t.variant], t, f0 > 0 ? 1 - f0 : 1);
      if (seen ? f0 > 0 && f1 < 1 : f1 < 1) put(this.mid[t.variant], t, !seen ? 1 : f0 < 1 ? -f0 : f1 > 0 ? 1 - f1 : 1);
    }
  }
}

/**
 * How deep in the shade of the nearest trees a point is, 0..1: use it for fallen leaves.
 * Quick for any number of trees.
 */
export function canopy(trees: TreeSpec[]): (x: number, z: number) => number {
  const S = 16, cells = new Map<number, [number, number, number][]>(), key = (i: number, j: number) => i * 73856 + j;
  for (const t of trees) {
    if (t.height < 4) continue;
    const r = crownRadius(t.kind ?? 'maple', t.height) * 1.8;
    for (let i = Math.floor((t.x - r) / S); i <= Math.floor((t.x + r) / S); i++) for (let j = Math.floor((t.z - r) / S); j <= Math.floor((t.z + r) / S); j++) {
      const k = key(i, j), list = cells.get(k);
      if (list) list.push([t.x, t.z, r]); else cells.set(k, [[t.x, t.z, r]]);
    }
  }
  return (x, z) => {
    let k = 0;
    for (const [tx, tz, r] of cells.get(key(Math.floor(x / S), Math.floor(z / S))) ?? []) k = Math.max(k, 1 - Math.hypot(tx - x, tz - z) / r);
    return k;
  };
}

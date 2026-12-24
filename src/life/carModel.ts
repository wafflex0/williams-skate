import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial,
  PlaneGeometry, Vector3, Vector4, type Material,
} from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR_DRAWN, SHAPES, type Car } from './traffic';
import type { View } from './view';

/** What a triangle belongs to. Glass, lamps, grille and panel gaps are drawn onto the body by the shader. */
enum Part { body, paint, black, tyre, rim, chrome, bed }

interface Body {
  /** Height along the middle: [z, y] from tail to nose. */
  top: [number, number][];
  /** Height of the shoulder below the windows. */
  belt: [number, number][];
  /** Where windscreen and rear window begin and end, front positive. */
  cowl: number; roofFront: number; roofBack: number; backGlass: number;
  roof: number; clearance: number; wheel: number;
  /** How much the sides lean in towards the roof. */
  lean: number;
  /** Middle height of head and tail lamps. */
  lamp: number; tail: number;
  bed?: boolean; cladding?: boolean;
}
const bodies: Body[] = [
  { // sedan
    top: [[-2.3, 0.62], [-2.27, 0.86], [-2.18, 1.0], [-1.95, 1.05], [-1.62, 1.09], [-0.95, 1.38], [-0.35, 1.45], [0.25, 1.4], [1.05, 1.0], [1.6, 0.93], [2.0, 0.83], [2.2, 0.72], [2.28, 0.6], [2.3, 0.48]],
    belt: [[-2.3, 0.58], [-2.2, 0.88], [-1.8, 0.97], [0, 0.93], [1.05, 0.91], [1.8, 0.8], [2.2, 0.64], [2.3, 0.45]],
    cowl: 1.02, roofFront: 0.22, roofBack: -0.92, backGlass: -1.66, roof: 1.45, clearance: 0.19, wheel: 0.33, lean: 0.27, lamp: 0.66, tail: 0.84,
  },
  { // small SUV
    top: [[-2.32, 0.7], [-2.3, 1.0], [-2.2, 1.25], [-1.95, 1.58], [-1.6, 1.65], [-0.5, 1.69], [0.35, 1.61], [1.12, 1.14], [1.65, 1.06], [2.05, 0.95], [2.24, 0.82], [2.31, 0.66], [2.325, 0.52]],
    belt: [[-2.32, 0.66], [-2.22, 1.02], [-1.8, 1.09], [0, 1.05], [1.1, 1.03], [1.85, 0.91], [2.22, 0.74], [2.325, 0.49]],
    cowl: 1.08, roofFront: 0.36, roofBack: -1.88, backGlass: -2.24, roof: 1.69, clearance: 0.24, wheel: 0.36, lean: 0.24, lamp: 0.78, tail: 0.98, cladding: true,
  },
  { // hatchback
    top: [[-2.1, 0.62], [-2.08, 0.9], [-1.98, 1.12], [-1.65, 1.38], [-1.3, 1.46], [-0.4, 1.5], [0.3, 1.43], [1.05, 1.02], [1.5, 0.95], [1.85, 0.84], [2.03, 0.72], [2.09, 0.58], [2.1, 0.47]],
    belt: [[-2.1, 0.58], [-2.0, 0.92], [-1.6, 0.98], [0, 0.94], [1.05, 0.92], [1.7, 0.8], [2.02, 0.63], [2.1, 0.44]],
    cowl: 1.0, roofFront: 0.28, roofBack: -1.52, backGlass: -1.98, roof: 1.5, clearance: 0.19, wheel: 0.32, lean: 0.25, lamp: 0.67, tail: 0.88,
  },
  { // pickup
    top: [[-2.8, 0.7], [-2.78, 1.1], [-2.7, 1.2], [-1.4, 1.2], [-0.92, 1.21], [-0.85, 1.24], [-0.6, 1.74], [0, 1.86], [0.55, 1.8], [1.3, 1.26], [1.9, 1.2], [2.45, 1.11], [2.7, 0.98], [2.78, 0.8], [2.8, 0.62]],
    belt: [[-2.8, 0.66], [-2.72, 1.12], [-2.4, 1.17], [0, 1.15], [1.3, 1.14], [2.2, 1.06], [2.68, 0.88], [2.8, 0.58]],
    cowl: 1.26, roofFront: 0.58, roofBack: -0.56, backGlass: -0.84, roof: 1.86, clearance: 0.3, wheel: 0.4, lean: 0.24, lamp: 0.9, tail: 0.98, bed: true, cladding: true,
  },
];
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smooth curve through points that never overshoots them. */
function curve(p: [number, number][], x: number): number {
  const n = p.length;
  if (x <= p[0][0]) return p[0][1];
  if (x >= p[n - 1][0]) return p[n - 1][1];
  let i = 0;
  while (x > p[i + 1][0]) i++;
  const d = (k: number) => (p[k + 1][1] - p[k][1]) / (p[k + 1][0] - p[k][0]);
  const slope = (k: number) => { if (!k || k === n - 1) return k ? d(n - 2) : d(0); const a = d(k - 1), b = d(k); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, u = 1 - t;
  return u * u * (1 + 2 * t) * p[i][1] + t * t * (3 - 2 * t) * p[i + 1][1] + h * t * u * (u * slope(i) - t * slope(i + 1));
}

class Builder {
  p: number[] = []; part: number[] = []; wheel: number[] = [];
  spin: [number, number, number] = [0, 0, 0];
  tri(a: Vector3, b: Vector3, c: Vector3, part: Part, rows?: [number, number, number]) {
    if (new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).lengthSq() < 1e-12) return;
    [a, b, c].forEach((v, i) => { this.p.push(v.x, v.y, v.z); this.part.push(part, rows ? rows[i] : 0); this.wheel.push(...this.spin); });
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, part: Part, r0 = 0, r1 = 0) { this.tri(a, b, c, part, [r0, r1, r1]); this.tri(a, c, d, part, [r0, r1, r0]); }
  /** A box with its edges cut off. */
  box(cx: number, cy: number, cz: number, w: number, h: number, l: number, part: Part, bevel = 0) {
    const P = (x: number, y: number, z: number) => new Vector3(cx + x, cy + y, cz + z), W = w / 2, H = h / 2, L = l / 2, e = bevel;
    const ring = (x: number, k: number) => [P(x, -H + k, -L + e), P(x, -H + e, -L + k), P(x, H - e, -L + k), P(x, H - k, -L + e), P(x, H - k, L - e), P(x, H - e, L - k), P(x, -H + e, L - k), P(x, -H + k, L - e)];
    const rs = [ring(-W, e), ring(-W + e, 0), ring(W - e, 0), ring(W, e)];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) this.quad(rs[r][i], rs[r][(i + 1) % 8], rs[r + 1][(i + 1) % 8], rs[r + 1][i], part);
    for (let i = 1; i < 7; i++) { this.tri(rs[0][0], rs[0][i + 1], rs[0][i], part); this.tri(rs[3][0], rs[3][i], rs[3][i + 1], part); }
  }
  build(): BufferGeometry {
    let g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g = toCreasedNormals(g, 0.75);
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 2));
    g.setAttribute('aWheel', new BufferAttribute(new Float32Array(this.wheel), 3));
    return mergeVertices(g, 1e-4);
  }
}

/** Which of the seventeen lines along the body each level of detail keeps. The shader reads these numbers: 9 is the shoulder, 10 to 12 the side windows, 13 on the roof. */
const ROWS = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], [0, 2, 4, 7, 9, 10, 12, 13, 15, 16], [0, 4, 8, 10, 12, 13, 16]];

/** A car body: smooth cross-sections from tail to nose, rounded in plan and at the shoulders, with arches cut out and wheels that have depth. */
function carBody(shape: number, detail: 0 | 1 | 2): BufferGeometry {
  const S = SHAPES[shape], B = bodies[shape], b = new Builder(), L = S.length / 2, W = S.width / 2, axle = S.axle / 2, arch = B.wheel + 0.055, rows = ROWS[detail];
  const zs: number[] = [];
  const add = (...z: number[]) => z.forEach((v) => { if (Math.abs(v) <= L && !zs.some((q) => Math.abs(q - v) < 0.018)) zs.push(v); });
  const ends = [[0, 0.012, 0.04, 0.09, 0.16, 0.26, 0.4, 0.58], [0, 0.03, 0.12, 0.3], [0, 0.1]][detail];
  if (detail < 2) for (const a of [axle, -axle]) { const n = [12, 5][detail]; for (let i = 0; i <= n; i++) add(a - Math.cos((i / n) * Math.PI) * arch); if (!detail) add(a - arch - 0.03, a + arch + 0.03); }
  for (const e of ends) add(L - e, -L + e);
  add(B.cowl, B.roofFront, B.roofBack, B.backGlass, (B.roofFront + B.roofBack) / 2);
  if (detail < 2) add((B.cowl + B.roofFront) / 2, (B.backGlass + B.roofBack) / 2);
  if (!detail) for (let i = 1; i < 6; i++) add(mix(B.roofFront, B.cowl, i / 6), mix(B.backGlass, B.roofBack, i / 6), mix(B.roofBack, B.roofFront, i / 6));
  if (B.bed) add(B.backGlass - 0.05, B.backGlass - 0.07, -L + 0.09, -L + 0.07);
  zs.sort((a, c) => a - c);

  const ring = (z: number): Vector3[] => {
    const nose = smooth(axle, L, z), rear = smooth(-axle, -L, z), e = Math.max(clamp((z - L + 0.34) / 0.34), clamp((-L + 0.34 - z) / 0.34));
    const w = W * (1 - 0.05 * nose - 0.035 * rear) * (1 - 0.3 * (1 - Math.sqrt(1 - Math.min(0.985, e ** 2.6)))); // rounded corners seen from above
    const top = curve(B.top, z), belt = Math.min(curve(B.belt, z), top - 0.035);
    let low = B.clearance + 0.05 * Math.max(nose, rear) + 0.16 * e ** 3, flare = 0;
    if (detail < 2) for (const a of [axle, -axle]) {
      const d = Math.abs(z - a);
      if (d < arch) low = Math.max(low, B.wheel + Math.sqrt(arch * arch - d * d));
      flare = Math.max(flare, 0.014 * (1 - smooth(arch - 0.02, arch + 0.12, d)));
    }
    low = Math.min(low, belt - 0.12);
    const c = clamp((top - belt - 0.07) / (B.roof - belt - 0.07)), side = (y: number) => w + flare * (1 - smooth(low, low + 0.16, y)) - 0.035 * ((y - 0.62 * belt) / 0.4) ** 2;
    const in0 = w - 0.075, in1 = mix(w - 0.15, Math.min(w - 0.1, W - B.lean), c), y1 = top - mix(0.022, 0.085, c), crown = mix(0.022, 0.03, c);
    const p: [number, number][] = [[side(low) - 0.05, low], [side(low) - 0.008, low + 0.006], [side(low + 0.03), low + 0.03]];
    for (let i = 1; i <= 4; i++) { const y = mix(low + 0.03, belt - 0.1, i / 4); p.push([side(y), y]); }
    p.push([side(belt - 0.055) - 0.004, belt - 0.055], [w - 0.035, belt - 0.018], [in0, belt], [in0 - 0.012, belt + 0.004 + 0.02 * c]);
    p.push([mix(in0 - 0.012, in1, 0.5) + 0.014 * c, mix(belt + 0.02 * c, y1, 0.52)], [in1, y1], [in1 - 0.045, top - mix(0.018, 0.04, c)]);
    for (const t of [0.66, 0.33, 0]) p.push([in1 * t, top - crown * t * t]);
    if (B.bed && z < B.backGlass - 0.06 && z > -L + 0.08) for (const i of [14, 15, 16]) p[i][1] = belt - 0.42;
    if (B.bed && z < B.backGlass - 0.06 && z > -L + 0.08) p[14][0] = in1 - 0.05;
    return rows.map((i) => new Vector3(p[i][0], p[i][1], z));
  };
  const rings = zs.map(ring), flip = (v: Vector3) => new Vector3(-v.x, v.y, v.z);
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < rows.length - 1; k++) {
    const [a, c, d, e] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
    const part = B.bed && rows[k] >= 13 && zs[i] > -L + 0.06 && zs[i + 1] < B.backGlass - 0.04 ? Part.bed : Part.body;
    b.quad(a, c, d, e, part, rows[k], rows[k + 1]);
    b.quad(flip(e), flip(d), flip(c), flip(a), part, rows[k], rows[k + 1]);
  }
  for (const front of [true, false]) { // the last bit of nose and tail
    const r = rings[front ? rings.length - 1 : 0];
    for (let k = 0; k < rows.length - 1; k++) { const q = [r[k], r[k + 1], flip(r[k + 1]), flip(r[k])]; if (!front) q.reverse(); b.quad(q[0], q[1], q[2], q[3], Part.body, front ? rows[k] : rows[k], front ? rows[k + 1] : rows[k]); }
  }
  // ---- underneath: dark, so nothing shows through
  b.box(0, B.clearance + 0.13, 0, S.width - 0.5, 0.2, S.length - 0.6, Part.black);
  if (detail < 2) {
    const n = detail ? 5 : 10;
    for (const a of [axle, -axle]) for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const at = (k: number, x: number) => new Vector3(s * x, B.wheel + Math.sin((k / n) * Math.PI) * (arch + 0.004), a - Math.cos((k / n) * Math.PI) * (arch + 0.004)), o = W * 0.965, q = [at(i, o), at(i, o - 0.34), at(i + 1, o - 0.34), at(i + 1, o)];
      if (s < 0) q.reverse();
      b.quad(q[0], q[3], q[2], q[1], Part.black); // liner of the arch
      b.tri(s > 0 ? at(i, o - 0.34) : at(i + 1, o - 0.34), s > 0 ? at(i + 1, o - 0.34) : at(i, o - 0.34), new Vector3(s * (o - 0.34), B.wheel - 0.1, a), Part.black);
    }
    for (const s of [-1, 1]) { // mirrors on a stalk
      const y = curve(B.belt, B.cowl - 0.42) + 0.1, z = B.cowl - 0.5;
      b.box(s * (W + 0.075), y, z, 0.19, 0.125, 0.1, Part.paint, detail ? 0 : 0.032);
      b.box(s * (W + 0.08), y, z - 0.052, 0.15, 0.09, 0.012, Part.chrome);
      if (!detail) b.box(s * (W - 0.045), y - 0.055, z + 0.01, 0.12, 0.03, 0.05, Part.black, 0.008);
      if (!detail) for (const h of [(B.roofFront + B.roofBack) / 2 + 0.14, (B.roofFront + B.roofBack) / 2 - (B.bed ? 0.52 : 0.82)]) b.box(s * (W - 0.012), curve(B.belt, h) - 0.13, h, 0.035, 0.028, 0.17, Part.paint, 0.009);
    }
  }
  // ---- wheels: rounded tyre, rim lip, a barrel going in, spokes in front of a dark disc
  const n = [24, 12, 7][detail], R = B.wheel;
  for (const z of [axle, -axle]) for (const s of [-1, 1]) {
    b.spin = [R, z, z > 0 ? 1 : 2];
    const at = (x: number, r: number, a: number) => new Vector3(s * (W - 0.035 + x), R + Math.sin(a) * r, z + Math.cos(a) * r), step = (Math.PI * 2) / n;
    const lathe = (p: [number, number, Part][]) => { for (let k = 0; k < p.length - 1; k++) for (let i = 0; i < n; i++) {
      const q = [at(p[k][0], p[k][1], i * step), at(p[k][0], p[k][1], (i + 1) * step), at(p[k + 1][0], p[k + 1][1], (i + 1) * step), at(p[k + 1][0], p[k + 1][1], i * step)];
      if (s > 0) q.reverse();
      b.quad(q[0], q[1], q[2], q[3], p[k][2]);
    } };
    if (detail === 0) {
      lathe([[-0.215, R * 0.9, Part.tyre], [-0.2, R * 0.985, Part.tyre], [-0.17, R, Part.tyre], [-0.03, R, Part.tyre], [-0.008, R * 0.975, Part.tyre], [0.006, R * 0.87, Part.tyre], [-0.002, R * 0.72, Part.rim], [-0.008, R * 0.68, Part.rim], [-0.1, R * 0.64, Part.black], [-0.1, 0.001, Part.black]]);
      lathe([[-0.09, R * 0.44, Part.chrome], [-0.09, 0.05, Part.chrome]]);
      const count = 5 + (shape % 2) * 2;
      for (let i = 0; i < count; i++) { // spokes
        const a = (i / count) * Math.PI * 2, wide = 1.1 / count, pts = [at(-0.03, 0.045, a - 0.7), at(-0.03, 0.045, a + 0.7), at(-0.01, R * 0.69, a + wide * 0.42), at(-0.01, R * 0.69, a - wide * 0.42)], deep = pts.map((v) => v.clone().setX(v.x - s * 0.03));
        const f = (q: Vector3[]) => { if (s < 0) q.reverse(); b.quad(q[0], q[1], q[2], q[3], Part.rim); };
        f([...pts]); f([pts[0], pts[3], deep[3], deep[0]]); f([pts[1], deep[1], deep[2], pts[2]]);
      }
      lathe([[-0.045, 0.062, Part.rim], [-0.018, 0.05, Part.rim], [-0.014, 0.001, Part.rim]]);
    } else lathe(detail === 1 ? [[-0.2, R * 0.97, Part.tyre], [-0.02, R, Part.tyre], [0.004, R * 0.87, Part.tyre], [-0.004, R * 0.7, Part.rim], [-0.03, 0.001, Part.rim]] : [[-0.2, R, Part.tyre], [0, R, Part.tyre], [0, R * 0.7, Part.rim], [-0.02, 0.001, Part.rim]]);
    b.spin = [0, 0, 0];
  }
  return b.build();
}

const SHADES = 140;
const ROOM = [8, 44, 190], FAR = [24, 95, CAR_DRAWN], FLOATS = 16;
const PARS = /* glsl */`
attribute vec2 aPart;
attribute vec3 aWheel;
attribute vec4 iPlace, iBefore, iPose, iLook;
varying vec2 vPart;
varying vec3 vAt, vPaint, vHub;
varying vec2 vState;
mat3 turn(float yaw) { float s = sin(yaw), c = cos(yaw); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 nose(float a) { float s = sin(a), c = cos(a); return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c); }
mat3 bank(float a) { float s = sin(a), c = cos(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
`;
const SETUP = /* glsl */`
mat3 rest = nose(iPose.x) * bank(iPose.y), facing = turn(iPlace.w) * rest, own = mat3(1.0);
if (aWheel.z > 0.5) { own = nose(-iPose.z); if (aWheel.z < 1.5) own = turn(iPose.w) * own; }
`;
const PLACE = /* glsl */`
vec3 local = position;
if (aWheel.z > 0.5) { vec3 hub = vec3(sign(position.x) * 0.8, aWheel.x, aWheel.y); local = hub + own * (position - hub); }
vec3 transformed = iPlace.xyz + facing * local;
#define MOTION_POS (iBefore.xyz + turn(iBefore.w) * (rest * local))
`;
const PAINT = /* glsl */`
varying vec2 vPart;
varying vec3 vAt, vPaint, vHub;
varying vec2 vState;
uniform vec4 uGlass, uBody, uSize;
uniform vec2 uKind;
// how much of a pixel lies inside, for a distance that is negative inside
float in1(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0); }
float boxed(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float gap(float d, float wide) { return 1.0 - smoothstep(wide, wide + max(fwidth(d), 0.002), abs(d)); }
`;
/** Everything that is drawn on the body: windows, pillars, lamps, grille, plates, panel gaps, cladding. */
const SURFACE = /* glsl */`
if (vState.y < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vState.y) discard;
int part = int(vPart.x + 0.5);
float shine = 0.24, metal = 0.0;
vec3 glow = vec3(0.0);
diffuseColor.rgb = vPaint;
if (part == 0) {
  float z = vAt.z, y = vAt.y, x = abs(vAt.x), row = vPart.y, L = uSize.x, W = uSize.y;
  vec3 black = vec3(0.011);
  float grey = max(vPaint.r, max(vPaint.g, vPaint.b)) - min(vPaint.r, min(vPaint.g, vPaint.b));
  metal = grey < 0.03 && vPaint.r < 0.7 && vPaint.r > 0.03 ? 0.45 : 0.12; // silver and grey are metallic
  // ---- panel gaps
  float middle = 0.5 * (uGlass.y + uGlass.z), line = 0.0, low = step(1.5, row) * step(row, 9.6), hoodX = W * 0.76;
  float back = uKind.x > 0.5 ? uGlass.w - 0.02 : max(uGlass.w + 0.3, -uSize.z + uSize.w + 0.1) - max(0.0, y - 0.72) * 0.35;
  line = max(line, gap(z - (uGlass.x - 0.27), 0.0035) * low);
  line = max(line, gap(z - middle, 0.0035) * low);
  line = max(line, gap(z - back, 0.0035) * low * step(uSize.w + 0.33, y + step(-uSize.z + uSize.w + 0.06, z) * 9.0));
  line = max(line, gap(y - uBody.w - 0.11, 0.0035) * low * step(back, z) * step(z, uGlass.x - 0.27));
  float up = step(9.6, row);
  if (z > uGlass.x + 0.02) { line = max(line, gap(x - hoodX, 0.0035) * up * step(z, L - 0.24)); line = max(line, gap(z - (L - 0.24), 0.004) * up * step(x, hoodX)); }
  if (uKind.x < 0.5 && z < uGlass.w && row > 8.0) line = max(line, gap(x - W * 0.74, 0.0035));
  if (uKind.x > 0.5 && z < -L + 0.2) line = max(line, gap(x - W * 0.84, 0.004) * step(0.6, y));
  // ---- plastic along the bottom and round the arches
  float hub = min(length(vec2(z - uSize.z, y - uSize.w)), length(vec2(z + uSize.z, y - uSize.w)));
  float sill = uKind.y > 0.5 ? max(in1(y - uBody.w - 0.1), in1(hub - uSize.w - 0.105)) : in1(y - uBody.w - 0.035);
  float dull = sill * step(row, 8.5);
  // ---- nose
  float face = smoothstep(L - 0.62, L - 0.5, z);
  if (face > 0.0) {
    vec2 p = vec2(x, y);
    float lampD = boxed(p + vec2(0.0, (x - W * 0.75) * -0.12), vec2(W * 0.76, uBody.y), vec2(W * 0.23, 0.062), 0.035);
    float grille = in1(boxed(p, vec2(0.0, uBody.y - 0.045), vec2(W * 0.45, 0.085), 0.04)), intake = in1(boxed(p, vec2(0.0, uBody.w + 0.13), vec2(W * 0.66, 0.05), 0.035));
    float slats = 0.5 + 0.5 * sin(y * 210.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, black * (0.5 + slats), max(grille, intake) * face);
    dull = max(dull, max(grille, intake) * face);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45), gap(boxed(p, vec2(0.0, uBody.y - 0.045), vec2(W * 0.45, 0.085), 0.04), 0.006) * face);
    float lampM = in1(lampD) * face;
    if (lampM > 0.0) { // clear lens over a dark bowl, two reflectors, a light strip along the top
      float bowls = min(length(p - vec2(W * 0.68, uBody.y - 0.01)), length(p - vec2(W * 0.83, uBody.y + 0.005)));
      vec3 lens = mix(vec3(0.6, 0.63, 0.66), vec3(0.06), smoothstep(0.02, 0.046, bowls));
      float strip = in1(abs(lampD + 0.014) - 0.007) * step(uBody.y, y);
      diffuseColor.rgb = mix(diffuseColor.rgb, lens, lampM);
      glow += (vec3(0.9, 0.95, 1.0) * (strip * 1.5 + 0.35 * smoothstep(0.035, 0.0, bowls))) * lampM;
      shine = mix(shine, 0.05, lampM); metal *= 1.0 - lampM;
    }
    line *= 1.0 - max(lampM, grille * face);
  }
  // ---- tail
  float stern = 1.0 - smoothstep(-L + 0.34, -L + 0.46, z);
  if (stern > 0.0) {
    vec2 p = vec2(x, y);
    vec2 size = uKind.x > 0.5 ? vec2(W * 0.1, 0.15) : vec2(W * 0.26, 0.062);
    float d = boxed(p, vec2(uKind.x > 0.5 ? W * 0.93 : W * 0.78, uBody.z), size, 0.03), lampM = in1(d) * stern;
    if (lampM > 0.0) {
      float ring = in1(abs(d + 0.02) - 0.008), white = in1(boxed(p, vec2(W * 0.62, uBody.z - 0.02), vec2(0.05, 0.02), 0.01)) * (1.0 - uKind.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.004, 0.006), vec3(0.5), white), lampM);
      glow += (vec3(0.55, 0.012, 0.01) * ring + vec3(2.2, 0.05, 0.03) * vState.x * (0.35 + 0.65 * ring)) * lampM * (1.0 - white);
      shine = mix(shine, 0.08, lampM); metal *= 1.0 - lampM;
    }
    float under = in1(y - uBody.w - 0.19) * stern;
    diffuseColor.rgb = mix(diffuseColor.rgb, black, under); dull = max(dull, under);
    line *= 1.0 - lampM;
  }
  // ---- number plates, blank
  float ends = step(L - 0.1, abs(z));
  float plate = in1(boxed(vec2(x, y), vec2(0.0, z > 0.0 ? uBody.w + 0.25 : uBody.z - (uKind.x > 0.5 ? 0.32 : 0.14)), vec2(0.152, 0.075), 0.01)) * ends;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.62), plate); dull *= 1.0 - plate;
  diffuseColor.rgb = mix(diffuseColor.rgb, black, dull);
  diffuseColor.rgb *= 1.0 - 0.93 * clamp(line, 0.0, 1.0) * (1.0 - dull);
  shine = mix(shine, 0.65, max(dull, plate)); metal *= 1.0 - max(dull, plate);
  // ---- windows: distance to the edge of the opening, across the body in rows and along it in metres
  float t = clamp((row - 10.0) / 2.6, 0.0, 1.0);
  float ahead = mix(uGlass.x - 0.3, uGlass.y - 0.09, t), behind = mix(uGlass.w + (uKind.x > 0.5 ? 0.12 : 0.26), uGlass.z + (uKind.x > 0.5 ? 0.06 : 0.12), t);
  float side = max(max(z - ahead, behind - z), max(10.18 - row, row - 12.6) * 0.16);
  float screen = max(max(z - (uGlass.x - 0.015), uGlass.y + 0.02 - z), (13.05 - row) * 0.07);
  float rear = max(max(z - (uGlass.z - 0.03), uGlass.w + 0.05 - z), (13.05 - row) * 0.07);
  float glass = row > 12.95 ? min(screen, rear) : side;
  float posts = row < 12.95 ? max(gap(z - middle, 0.045), uKind.x < 0.5 && uGlass.z < -1.4 ? gap(z - (uGlass.z + 0.52), 0.035) : 0.0) : 0.0;
  float seal = in1(glass - 0.016), pane = in1(glass) * (1.0 - posts);
  diffuseColor.rgb = mix(diffuseColor.rgb, black, seal); metal *= 1.0 - seal; shine = mix(shine, 0.35, seal);
  if (pane > 0.0) { // the inside is dark: seat backs and headrests just show against it
    float seats = 0.0;
    if (row < 12.95) for (int i = 0; i < 2; i++) { float c = middle + 0.12 - float(i) * 0.92; seats = max(seats, in1(boxed(vec2(z, t), vec2(c, 0.36), vec2(0.075, 0.2), 0.06))); seats = max(seats, in1(boxed(vec2(z, t), vec2(c - 0.12, 0.0), vec2(0.09, 0.2), 0.05))); }
    vec3 inner = mix(vec3(0.006, 0.0075, 0.008), vec3(0.03, 0.029, 0.028), seats) + vec3(0.006) * t;
    diffuseColor.rgb = mix(diffuseColor.rgb, inner, pane);
    shine = mix(shine, 0.03, pane);
  }
} else if (part == 2) { diffuseColor.rgb = vec3(0.007); shine = 0.9; }
else if (part == 3) { // tyre: grooves round it, blocks across, rings on the wall
  vec3 r = vAt - vHub;
  float out1 = length(r.yz) / uSize.w, across = abs(abs(vAt.x) - uSize.y + 0.135), a = atan(r.y, r.z);
  float tread = smoothstep(0.97, 0.985, out1), groove = max(gap(across - 0.03, 0.005), gap(across - 0.078, 0.004)), sipe = step(0.6, fract(a * 11.0 + across * 9.0)) * step(0.045, across);
  diffuseColor.rgb = vec3(0.02) * mix(1.0 - 0.35 * gap(out1 - 0.8, 0.008) - 0.3 * gap(out1 - 0.93, 0.006), 1.0 - 0.85 * max(groove, sipe * 0.7), tread); shine = 0.88;
}
else if (part == 4) {
  diffuseColor.rgb = vec3(0.3, 0.31, 0.325); shine = 0.34; metal = 0.7;
  if (uKind.y > 1.5) { vec3 r = vAt - vHub; float q = length(r.yz) / uSize.w; float open = step(0.35, abs(fract(atan(r.y, r.z) * 0.7957747) - 0.5)) * step(q, 0.62) * step(0.2, q); diffuseColor.rgb *= 1.0 - 0.95 * open; metal *= 1.0 - open; }
}
else if (part == 5) { diffuseColor.rgb = vec3(0.55); shine = 0.12; metal = 0.9; }
else if (part == 6) { diffuseColor.rgb = vec3(0.018); shine = 0.75; }
`;

/** Draws all cars, driving and parked: one call per shape and level of detail. */
export class CarView {
  readonly group = new Group();
  private readonly sets: { geometry: InstancedBufferGeometry; data: Float32Array; buffer: InstancedInterleavedBuffer }[][];
  private readonly owned: { dispose(): void }[] = [];
  /** Triangles in each shape and level, for the budget. */
  readonly triangles: number[][] = [];
  drawn = 0;
  private readonly shade: { geometry: InstancedBufferGeometry; data: Float32Array; buffer: InstancedInterleavedBuffer };

  constructor() {
    this.group.name = 'cars';
    const paint = (i: number, flat: boolean) => {
      const material = new MeshStandardMaterial({ roughness: 0.3 }), S = SHAPES[i], B = bodies[i];
      const uniforms = {
        uGlass: { value: new Vector4(B.cowl, B.roofFront, B.roofBack, B.backGlass) }, uBody: { value: new Vector4(B.roof, B.lamp, B.tail, B.clearance) },
        uSize: { value: new Vector4(S.length / 2, S.width / 2, S.axle / 2, B.wheel) }, uKind: { value: { x: B.bed ? 1 : 0, y: (B.cladding ? 1 : 0) } }, uFlat: { value: flat ? 1 : 0 },
      };
      material.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`)
          .replace('#include <beginnormal_vertex>', `${SETUP}\nvec3 objectNormal = facing * own * normal;`)
          .replace('#include <begin_vertex>', `${PLACE}\nvPart = aPart; vAt = position; vHub = vec3(0.0, aWheel.xy); vec3 paint = floor(mod(vec3(iLook.x / 65536.0, iLook.x / 256.0, iLook.x), 256.0)) / 255.0; vPaint = pow(paint, vec3(2.2)); vState = iLook.yz;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PAINT}\nuniform float uFlat;`)
          .replace('#include <map_fragment>', SURFACE.replace('uKind.y > 1.5', 'uFlat > 0.5'))
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = shine;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
          // a sun baked into the sky reflection can be brighter than the texture can hold
          .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined(USE_ENVMAP) && defined(STANDARD)\nradiance = mix(min(radiance, vec3(6.0)), vec3(1.0), vec3(notEqual(radiance, radiance)));\n#endif')
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = glow;');
      };
      material.customProgramCacheKey = () => 'car';
      this.owned.push(material);
      return material;
    };
    const depth = new MeshDepthMaterial();
    depth.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', `${SETUP}\n${PLACE}`); };
    depth.customProgramCacheKey = () => 'car-shadow';
    this.owned.push(depth);
    this.sets = SHAPES.map((_, i) => { const near = paint(i, false), far = paint(i, true); return ([0, 1, 2] as const).map((k) => {
      const base = carBody(i, k), geometry = new InstancedBufferGeometry();
      (this.triangles[i] ??= [])[k] = base.index!.count / 3;
      for (const n of ['position', 'normal', 'aPart', 'aWheel']) geometry.setAttribute(n, base.getAttribute(n));
      geometry.setIndex(base.index);
      const data = new Float32Array(ROOM[k] * FLOATS), buffer = new InstancedInterleavedBuffer(data, FLOATS, 1);
      buffer.setUsage(DynamicDrawUsage);
      ['iPlace', 'iBefore', 'iPose', 'iLook'].forEach((n, j) => geometry.setAttribute(n, new InterleavedBufferAttribute(buffer, 4, j * 4)));
      geometry.instanceCount = 0;
      const mesh = new Mesh(geometry, k ? far : near);
      mesh.name = `car ${i} ${k}`;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      if (!k) { mesh.castShadow = true; mesh.customDepthMaterial = depth; }
      this.group.add(mesh);
      this.owned.push(geometry);
      return { geometry, data, buffer };
    }); });
    this.shade = this.shadow();
  }

  /** The dark patch under a car, where the sky hardly reaches. One call for all of them. */
  private shadow() {
    const base = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), geometry = new InstancedBufferGeometry(), data = new Float32Array(SHADES * 8), buffer = new InstancedInterleavedBuffer(data, 8, 1);
    for (const n of ['position', 'normal', 'uv']) geometry.setAttribute(n, base.getAttribute(n));
    geometry.setIndex(base.index);
    buffer.setUsage(DynamicDrawUsage);
    geometry.setAttribute('iPlace', new InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('iSize', new InterleavedBufferAttribute(buffer, 4, 4));
    geometry.instanceCount = 0;
    const material: Material = new MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iPlace, iSize;\nvarying vec2 vOn, vHalf;')
        .replace('#include <begin_vertex>', /* glsl */`
          vHalf = iSize.xy; vOn = position.xz * 2.0 * (iSize.xy + 0.45);
          float s = sin(iPlace.w), c = cos(iPlace.w);
          vec3 transformed = iPlace.xyz + vec3(vOn.x * c + vOn.y * s, 0.02 + vOn.y * tan(iSize.z) - vOn.x * tan(-iSize.w), vOn.y * c - vOn.x * s);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn, vHalf;')
        .replace('#include <map_fragment>', 'vec2 q = abs(vOn) - vHalf + 0.35; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.35; diffuseColor.a = 0.82 * smoothstep(0.42, -0.4, d);');
    };
    material.customProgramCacheKey = () => 'car-shade';
    const mesh = new Mesh(geometry, material);
    mesh.name = 'shade under cars';
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1;
    this.group.add(mesh);
    this.owned.push(geometry, material);
    return { geometry, data, buffer };
  }

  private put(c: Car, view: View) {
    const d = view.distance(c.x, c.z);
    if (d > CAR_DRAWN || !view.framed(c.x, c.y + 0.8, c.z, d < 40 ? 9 : 3)) return;
    const set = this.sets[c.shape];
    let k = d < FAR[0] ? 0 : d < FAR[1] ? 1 : 2;
    while (k < 2 && set[k].geometry.instanceCount >= ROOM[k]) k++;
    const l = set[k];
    if (l.geometry.instanceCount >= ROOM[k]) return;
    const a = l.data;
    let i = l.geometry.instanceCount++ * FLOATS;
    a[i++] = c.x; a[i++] = c.y; a[i++] = c.z; a[i++] = c.yaw;
    a[i++] = c.px; a[i++] = c.py; a[i++] = c.pz; a[i++] = c.pyaw;
    a[i++] = c.pitch; a[i++] = c.roll; a[i++] = c.wheel % (Math.PI * 2); a[i++] = c.steer;
    a[i++] = c.paint; a[i++] = c.brake; a[i++] = d > CAR_DRAWN - 40 ? (CAR_DRAWN - d) / 40 : 1; a[i] = 0;
    this.drawn++;
    const g = this.shade.geometry;
    if (d > 130 || g.instanceCount >= SHADES) return;
    const S = SHAPES[c.shape], q = this.shade.data;
    i = g.instanceCount++ * 8;
    q[i++] = c.x; q[i++] = c.y; q[i++] = c.z; q[i++] = c.yaw;
    q[i++] = S.width / 2; q[i++] = S.length / 2; q[i++] = c.pitch; q[i] = c.roll;
  }
  update(cars: readonly Car[], parked: readonly Car[], view: View) {
    for (const set of this.sets) for (const l of set) l.geometry.instanceCount = 0;
    this.drawn = this.shade.geometry.instanceCount = 0;
    for (const c of cars) if (c.alive) this.put(c, view);
    for (const c of parked) this.put(c, view);
    for (const set of this.sets) for (const l of set) if (l.geometry.instanceCount) l.buffer.needsUpdate = true;
    this.shade.buffer.needsUpdate = true;
  }
  dispose() { for (const o of this.owned) o.dispose(); this.group.removeFromParent(); }
}

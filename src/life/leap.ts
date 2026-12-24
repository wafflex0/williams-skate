import { Quaternion, Vector3 } from 'three';

/**
 * Jumping out of the skater's way. The library the students come from has no jump, so these motions are keyed
 * by hand here and solved for each body when the game loads: feet are placed first and the legs reach for them,
 * so a foot on the ground stays where it is.
 */
export const LEAPS = ['tuckL', 'tuckR', 'starL', 'starR', 'leapB', 'leapF', 'stepL', 'stepR', 'turnL', 'turnR', 'huff', 'flinch'] as const;
export type Leap = (typeof LEAPS)[number];
export const LEAP_FPS = 30;
/** Seconds of crouch before the feet leave the ground, and in the air, as drawn. The game stretches the second. */
export const CROUCH = 0.2, AIR = 0.42;
/** How long the landing and the stumble take after that, and how far the stumble carries, for a body of normal size. */
export const LANDING = 0.78, STUMBLE = 0.4;
export const STEP_TIME = 0.8, STEP_FAR = 0.85, TURN_TIME = 0.56;
const seconds: Record<Leap, number> = { tuckL: CROUCH + AIR + LANDING, tuckR: CROUCH + AIR + LANDING, starL: CROUCH + AIR + LANDING, starR: CROUCH + AIR + LANDING, leapB: CROUCH + AIR + LANDING, leapF: CROUCH + AIR + LANDING, stepL: STEP_TIME, stepR: STEP_TIME, turnL: TURN_TIME, turnR: TURN_TIME, huff: 1.5, flinch: 1.9 };
export const framesOf = (c: Leap) => Math.round(seconds[c] * LEAP_FPS) + 1;

const smooth = (t: number) => { const u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); };
/** How far the body has been carried since the landing, `t` seconds after it. */
export const stumbled = (t: number) => STUMBLE * smooth((t - 0.05) / 0.52);
/** The same for the quick side step. */
export const stepped = (t: number) => STEP_FAR * smooth((t - 0.04) / (STEP_TIME - 0.12));
/** Part of a turn that is done. */
export const turned = (u: number) => smooth(u * 1.05);

/** One pose. Metres, radians. x to the left, y up, z ahead; arms are directions: outward, up, ahead. */
interface Pose {
  /** Hips: aside, height as a part of standing height, ahead. */
  hips: [number, number, number];
  /** Forward pitch, lean to the left, twist to the left. */
  pelvis: [number, number, number];
  spine: [number, number, number];
  head: [number, number, number];
  armL: [number, number, number]; foreL: [number, number, number];
  armR: [number, number, number]; foreR: [number, number, number];
  /** Ankle: aside, above the ground, ahead, heel up. */
  footL: [number, number, number, number]; footR: [number, number, number, number];
  knees: [number, number];
}
type Key = [number, Partial<Pose>];
const FIELDS: [keyof Pose, number][] = [['hips', 3], ['pelvis', 3], ['spine', 3], ['head', 3], ['armL', 3], ['foreL', 3], ['armR', 3], ['foreR', 3], ['footL', 4], ['footR', 4], ['knees', 2]];
const WIDTH = 34;
const HANG: [number, number, number] = [0.2, -1, -0.02], DOWN: [number, number, number] = [0.1, -1, 0.3];
const STAND: Pose = { hips: [0, 0.985, 0], pelvis: [0, 0, 0], spine: [0.03, 0, 0], head: [0, 0, 0], armL: HANG, foreL: DOWN, armR: HANG, foreR: DOWN, footL: [0.12, 0, 0, 0], footR: [-0.12, 0, 0, 0], knees: [0.15, 0.15] };
const FIST: [number, number, number] = [0.25, 1, 0.35];

interface Track { t: number[]; v: number[][] }
function track(keys: Key[], mirror = false): Track {
  const out: Track = { t: [], v: [] };
  let p: Pose = STAND;
  for (const [t, k] of keys) {
    p = { ...p, ...k };
    let q = p;
    if (mirror) {
      const x = <V extends number[]>(a: V) => { const b = [...a] as V; b[0] = -b[0]; return b; };
      const r = ([a, b, c]: [number, number, number]): [number, number, number] => [a, -b, -c];
      q = { hips: x(p.hips), pelvis: r(p.pelvis), spine: r(p.spine), head: r(p.head), armL: p.armR, foreL: p.foreR, armR: p.armL, foreR: p.foreL, footL: x(p.footR), footR: x(p.footL), knees: [p.knees[1], p.knees[0]] };
    }
    out.t.push(t);
    out.v.push(FIELDS.flatMap(([f]) => q[f] as number[]));
  }
  return out;
}
/** Smooth between the keys and never past them, so what rests stays at rest. */
function at(tr: Track, t: number, out: number[]) {
  const n = tr.t.length;
  let i = 0;
  while (i < n - 2 && t > tr.t[i + 1]) i++;
  const h = tr.t[i + 1] - tr.t[i], u = Math.min(1, Math.max(0, (t - tr.t[i]) / h));
  const slope = (k: number, c: number) => (tr.v[k + 1][c] - tr.v[k][c]) / (tr.t[k + 1] - tr.t[k]);
  const tangent = (k: number, c: number) => {
    if (k === 0 || k === n - 1) return 0;
    const a = slope(k - 1, c), b = slope(k, c);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  for (let c = 0; c < WIDTH; c++) {
    const a = tr.v[i][c], b = tr.v[i + 1][c], u2 = u * u, u3 = u2 * u;
    out[c] = a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + h * ((u3 - 2 * u2 + u) * tangent(i, c) + (u3 - u2) * tangent(i + 1, c));
  }
}

const T = CROUCH + AIR; // touching down
/** To the left. After the landing everything is keyed where it is on the ground; the body's own travel is taken off later. */
const side = (star: boolean): Key[] => [
  [0, { hips: [0, 0.96, 0] }],
  // startled: shoulders up, hands fly up, knees give
  [0.09, { hips: [0, 0.88, -0.02], pelvis: [0.05, 0, 0], spine: [-0.08, -0.05, -0.1], head: [-0.05, -0.1, -0.3], armL: [0.9, -0.1, 0.45], foreL: [0.3, 1, 0.5], armR: [0.9, 0.05, 0.45], foreR: [0.3, 1, 0.4], footR: [-0.12, 0, 0, 0], footL: [0.12, 0, 0, 0] }],
  [0.15, { hips: [0.09, 0.8, 0], pelvis: [0.12, 0.12, 0], spine: [0.02, 0.12, -0.12], footR: [-0.12, 0, 0, 0.25], footL: [0.14, 0.04, 0, 0.3], knees: [0.35, 0.05] }],
  [CROUCH, { hips: [0.24, 0.96, 0], pelvis: [0.05, 0.2, 0], spine: [0, 0.1, -0.1], armL: [0.9, 0.55, 0.2], armR: [0.8, 0.75, 0.25], foreL: FIST, foreR: FIST, footR: [-0.12, 0, 0, 0.85], footL: [0.42, 0.16, 0.05, 0.4] }],
  star
    ? [CROUCH + AIR * 0.48, { hips: [0.12, 0.95, 0], pelvis: [0, 0, 0], spine: [-0.12, 0, -0.15], head: [-0.1, 0, -0.35], armL: [1, 0.62, -0.05], foreL: [0.75, 0.85, 0.1], armR: [1, 0.5, 0], foreR: [0.8, 0.8, 0.1], footL: [0.66, 0.25, 0.04, 0.6], footR: [-0.44, 0.27, -0.12, 0.75], knees: [0.7, 0.7] }]
    : [CROUCH + AIR * 0.48, { hips: [0.12, 0.95, 0], pelvis: [0.12, 0.04, 0], spine: [0.22, 0, -0.15], head: [-0.15, 0, -0.35], armL: [1, 0.35, 0.35], foreL: [0.2, 1, 0.45], armR: [1, 0.3, 0.35], foreR: [0.2, 1, 0.4], footL: [0.27, 0.46, -0.02, 0.35], footR: [0.0, 0.42, -0.16, 0.75], knees: [0.45, 0.35] }],
  [T, { hips: [-0.06, 0.93, -0.02], pelvis: [0.05, -0.04, 0], spine: [0.08, -0.05, -0.1], head: [0, 0, -0.35], armL: [1, 0.15, 0.25], foreL: [0.7, 0.6, 0.45], armR: [1, 0.35, 0.2], foreR: [0.7, 0.8, 0.3], footL: [0.2, 0, 0.04, 0.12], footR: [-0.17, 0, -0.03, 0.3], knees: [0.4, 0.4] }],
  [T + 0.13, { hips: [0.08, 0.72, -0.02], pelvis: [0.3, 0.1, 0], spine: [0.35, 0.08, 0], head: [-0.3, -0.05, -0.3], armL: [0.9, -0.55, 0.4], foreL: [0.6, -0.1, 0.9], armR: [1, -0.1, 0.1], foreR: [0.8, 0.3, 0.6], footL: [0.2, 0, 0.04, 0], footR: [-0.17, 0, -0.03, 0] }],
  // still carried on: the near foot catches the weight, then the other one follows
  [T + 0.25, { hips: [0.26, 0.86, 0], pelvis: [0.14, 0.2, 0], spine: [0.15, 0.1, 0.1], armL: [1, 0.2, 0], foreL: [0.9, 0.5, 0.3], armR: [1, 0.05, 0.3], foreR: [0.7, 0.4, 0.6], footL: [0.42, 0.12, 0.04, 0.25], footR: [-0.17, 0, -0.03, 0.2], knees: [0.4, 0.15] }],
  [T + 0.36, { hips: [0.4, 0.9, 0], pelvis: [0.08, 0.05, 0], spine: [0.1, -0.12, 0], head: [-0.05, 0, -0.3], armL: [0.9, -0.35, 0.2], foreL: [0.6, 0, 0.8], armR: [1, 0.35, 0.1], foreR: [0.7, 0.6, 0.3], footL: [0.6, 0, 0.03, 0], footR: [-0.17, 0, -0.03, 0.55], knees: [0.25, 0.15] }],
  [T + 0.48, { hips: [0.44, 0.95, 0], spine: [0.06, -0.04, 0], armL: [0.6, -0.9, 0.1], foreL: [0.4, -0.7, 0.5], armR: [0.8, -0.5, 0.1], foreR: [0.6, -0.1, 0.5], footL: [0.6, 0, 0.03, 0], footR: [0.1, 0.09, 0, 0.35] }],
  [T + 0.61, { hips: [0.42, 0.965, 0], pelvis: [0.02, 0, 0], armL: HANG, foreL: DOWN, armR: [0.4, -1, 0], foreR: [0.25, -0.9, 0.4], footR: [0.26, 0, 0, 0], footL: [0.56, 0, 0.02, 0] }],
  [T + LANDING, { ...STAND, hips: [0.41, 0.985, 0], footL: [0.56, 0, 0.02, 0], footR: [0.26, 0, 0, 0], head: [0, 0, 0] }],
];
/** Backward, d = -1, or ahead, d = 1. */
const along = (d: 1 | -1): Key[] => {
  const back = d < 0;
  return [
    [0, { hips: [0, 0.96, 0] }],
    [0.09, { hips: [0, 0.88, -0.03], pelvis: [0.05, 0, 0], spine: [-0.1, 0, 0], head: [-0.1, 0, 0], armL: [0.9, 0, 0.5], foreL: [0.2, 1, 0.5], armR: [0.9, 0.05, 0.5], foreR: [0.25, 1, 0.4] }],
    [0.15, { hips: [0, 0.79, 0.07 * d], pelvis: back ? [0.2, 0, 0] : [0.3, 0, 0], spine: back ? [0.15, 0, 0] : [0.25, 0, 0], armL: [0.8, -0.4, 0.5], armR: [0.8, -0.35, 0.5], foreL: [0.2, 0.6, 0.8], foreR: [0.2, 0.6, 0.8], footL: [0.12, 0, 0, 0.15], footR: [-0.12, 0, 0, 0.15] }],
    [CROUCH, { hips: [0, 0.97, 0.22 * d], pelvis: back ? [-0.22, 0, 0] : [0.25, 0, 0], spine: back ? [-0.12, 0, 0] : [0.05, 0, 0], armL: [0.7, 0.7, 0.6], armR: [0.75, 0.6, 0.6], foreL: FIST, foreR: FIST, footL: back ? [0.12, 0, 0, 0.55] : [0.12, 0, 0, 0.95], footR: back ? [-0.12, 0, 0, 0.5] : [-0.12, 0.2, 0.3, 0.2] }],
    back
      ? [CROUCH + AIR * 0.48, { hips: [0, 0.95, -0.1], pelvis: [0.12, 0, 0], spine: [0.25, 0, 0], head: [-0.2, 0, 0], armL: [0.8, 0.2, 0.8], foreL: [0.25, 0.8, 0.8], armR: [0.85, 0.35, 0.7], foreR: [0.25, 0.9, 0.6], footL: [0.17, 0.4, 0.14, -0.1], footR: [-0.17, 0.3, 0.24, -0.25], knees: [0.4, 0.4] }]
      : [CROUCH + AIR * 0.48, { hips: [0, 0.95, 0.1], pelvis: [0.1, 0, 0], spine: [-0.02, 0, 0], head: [-0.1, 0, 0], armL: [1, 0.5, -0.1], foreL: [0.6, 1, 0.2], armR: [1, 0.45, 0], foreR: [0.6, 1, 0.3], footL: [0.14, 0.38, -0.42, 1], footR: [-0.12, 0.33, 0.45, -0.1], knees: [0.4, 0.2] }],
    [T, { hips: [0, 0.93, -0.07 * d], pelvis: back ? [0.12, 0, 0] : [-0.02, 0, 0], spine: [0.15, 0, 0], head: [-0.1, 0, 0], armL: [1, 0.1, 0.5], foreL: [0.6, 0.5, 0.7], armR: [1, 0.3, 0.3], foreR: [0.6, 0.7, 0.5], footL: [0.16, 0, 0.06 * d, back ? 0.4 : 0], footR: [-0.16, 0, 0.16 * d, back ? 0.45 : 0], knees: [0.3, 0.3] }],
    [T + 0.13, { hips: [0, 0.72, 0.1 * d], pelvis: [0.35, 0, 0], spine: [0.35, 0, 0], head: [-0.4, 0, 0], armL: [0.9, -0.4, 0.6], foreL: [0.4, 0.1, 0.9], armR: [1, -0.1, 0.3], foreR: [0.7, 0.3, 0.7], footL: [0.16, 0, 0.06 * d, 0], footR: [-0.16, 0, 0.16 * d, 0] }],
    [T + 0.25, { hips: [0, 0.87, 0.28 * d], pelvis: back ? [-0.08, 0, 0] : [0.25, 0, 0], spine: [0.05, 0.1, 0], head: [-0.1, 0, 0], armL: [1, 0.35, -0.1], foreL: [0.9, 0.6, 0.2], armR: [0.9, 0.1, 0.6], foreR: [0.6, 0.5, 0.7], footL: [0.15, 0.1, 0.4 * d, back ? 0.35 : 0.1], footR: [-0.16, 0, 0.16 * d, back ? -0.1 : 0.45] }],
    [T + 0.36, { hips: [0, 0.91, 0.4 * d], pelvis: [0.05, 0, 0], spine: [0.06, -0.1, 0], armL: [0.9, -0.3, 0.5], foreL: [0.6, 0, 0.8], armR: [1, 0.3, 0], foreR: [0.8, 0.5, 0.2], footL: [0.15, 0, 0.6 * d, 0], footR: [-0.16, 0, 0.16 * d, back ? -0.05 : 0.65] }],
    [T + 0.48, { hips: [0, 0.95, 0.43 * d], spine: [0.05, 0, 0], armL: [0.5, -0.9, 0.2], foreL: [0.3, -0.7, 0.5], armR: [0.7, -0.5, 0.1], foreR: [0.5, -0.1, 0.5], footL: [0.15, 0, 0.6 * d, 0], footR: [-0.14, 0.08, 0.32 * d, 0.3] }],
    [T + 0.61, { hips: [0, 0.965, 0.41 * d], pelvis: [0.02, 0, 0], armL: HANG, foreL: DOWN, armR: [0.4, -1, 0], foreR: [0.25, -0.9, 0.4], footL: [0.14, 0, 0.5 * d, 0], footR: [-0.12, 0, 0.36 * d, 0] }],
    [T + LANDING, { ...STAND, hips: [0, 0.985, 0.41 * d], footL: [0.14, 0, 0.47 * d, 0], footR: [-0.12, 0, 0.36 * d, 0] }],
  ];
};
/** Two quick steps to the left. */
const step: Key[] = [
  [0, { hips: [0, 0.97, 0] }],
  [0.1, { hips: [0.08, 0.94, 0], pelvis: [0.03, -0.08, 0], spine: [-0.03, 0.05, -0.1], head: [0, 0, -0.35], armL: [0.55, -0.7, 0.35], foreL: [0.3, 0.2, 0.9], armR: [0.55, -0.7, 0.4], foreR: [0.25, 0.3, 0.9], footL: [0.22, 0.07, 0, 0.2] }],
  [0.24, { hips: [0.32, 0.93, 0], pelvis: [0.03, 0.04, 0], footL: [0.6, 0, 0, 0], footR: [-0.12, 0, 0, 0.35] }],
  [0.38, { hips: [0.52, 0.955, 0], footL: [0.6, 0, 0, 0], footR: [0.12, 0.08, 0.05, 0.3] }],
  [0.5, { hips: [0.68, 0.945, 0], pelvis: [0.03, -0.05, 0], armL: [0.45, -0.85, 0.25], foreL: [0.25, -0.3, 0.9], armR: [0.45, -0.85, 0.25], foreR: [0.25, -0.3, 0.9], footL: [0.6, 0, 0, 0.25], footR: [0.44, 0, 0.02, 0] }],
  [0.63, { hips: [0.8, 0.96, 0], pelvis: [0.02, 0, 0], footL: [0.82, 0.06, 0, 0.2], footR: [0.44, 0, 0.02, 0.1] }],
  [0.72, { hips: [0.84, 0.975, 0], footL: [0.97, 0, 0, 0], footR: [0.56, 0.05, 0.01, 0.25] }],
  [STEP_TIME, { ...STAND, hips: [0.85, 0.985, 0], footL: [0.97, 0, 0, 0], footR: [0.73, 0, 0, 0] }],
];
/** On the spot, to the left: left foot first. The feet are placed by `turned`. */
const turn: Key[] = [
  [0, { hips: [0, 0.98, 0] }],
  [0.14, { hips: [-0.04, 0.97, 0], spine: [0.03, 0, 0.18], head: [0, 0, 0.35], armL: [0.35, -1, 0.1], armR: [0.35, -1, 0.15], footL: [0.12, 0.07, 0, 0.2] }],
  [0.28, { hips: [0.0, 0.965, 0], footL: [0.12, 0, 0, 0], footR: [-0.12, 0, 0, 0.3] }],
  [0.42, { hips: [0.03, 0.97, 0], spine: [0.03, 0, 0.05], head: [0, 0, 0.15], footR: [-0.12, 0.07, 0, 0.25] }],
  [TURN_TIME, { ...STAND }],
];
/** Throws both arms up after him and lets them drop. */
const huff: Key[] = [
  [0, {}],
  [0.22, { hips: [0, 0.975, 0.02], spine: [0.1, 0, 0], head: [-0.05, 0, 0], armL: [0.5, -0.6, 0.6], foreL: [0.3, 0.1, 1], armR: [0.5, -0.6, 0.6], foreR: [0.3, 0.1, 1] }],
  [0.45, { hips: [0, 0.985, 0], spine: [-0.08, 0, 0], head: [-0.12, 0, 0], armL: [0.8, 0.35, 0.5], foreL: [0.55, 0.9, 0.35], armR: [0.8, 0.45, 0.45], foreR: [0.55, 0.9, 0.3] }],
  [0.62, { armL: [0.8, 0.2, 0.55], foreL: [0.6, 0.7, 0.55], armR: [0.8, 0.3, 0.5], foreR: [0.6, 0.75, 0.5] }],
  [0.78, { armL: [0.85, 0.38, 0.45], foreL: [0.6, 0.9, 0.3], armR: [0.85, 0.45, 0.4], foreR: [0.6, 0.9, 0.3], head: [-0.05, 0.08, 0] }],
  [1.05, { spine: [0.08, 0, 0], armL: [0.4, -1, 0.15], foreL: [0.2, -0.9, 0.5], armR: [0.4, -1, 0.15], foreR: [0.2, -0.9, 0.5], head: [0.05, -0.08, 0] }],
  [1.5, { ...STAND }],
];
/** On a bench: knees up, leaning back, hands in front. The hips stay on the seat. */
const flinch: Key[] = [
  [0, { ...STAND, hips: [0, 0, 0], footL: [0.1, 0, 0.42, 0], footR: [-0.1, 0, 0.42, 0] }],
  [0.2, { pelvis: [-0.28, 0, 0], spine: [0.0, 0, 0], head: [0.1, 0, 0], armL: [0.75, 0.1, 0.8], foreL: [-0.1, 0.9, 0.6], armR: [0.8, 0.15, 0.75], foreR: [-0.05, 1, 0.5], footL: [0.12, 0.42, 0.42, -0.2], footR: [-0.12, 0.5, 0.38, -0.25], knees: [0.35, 0.3] }],
  [0.75, { footL: [0.12, 0.46, 0.4, -0.25], footR: [-0.12, 0.44, 0.42, -0.15], armL: [0.75, 0.05, 0.8], foreL: [-0.1, 0.85, 0.7] }],
  [1.2, { pelvis: [-0.1, 0, 0], armL: [0.4, -0.7, 0.6], foreL: [0, 0, 1], armR: [0.4, -0.7, 0.6], foreR: [0, 0, 1], footL: [0.11, 0.05, 0.44, 0], footR: [-0.11, 0.12, 0.44, 0] }],
  [1.9, { ...STAND, hips: [0, 0, 0], footL: [0.1, 0, 0.42, 0], footR: [-0.1, 0, 0.42, 0] }],
];
const tracks: Record<Leap, Track> = {
  tuckL: track(side(false)), tuckR: track(side(false), true), starL: track(side(true)), starR: track(side(true), true), leapB: track(along(-1)), leapF: track(along(1)),
  stepL: track(step), stepR: track(step, true), turnL: track(turn), turnR: track(turn, true), huff: track(huff), flinch: track(flinch),
};
/** Where the clip's own travel goes: x and z. */
const way: Partial<Record<Leap, [number, number]>> = { tuckL: [1, 0], tuckR: [-1, 0], starL: [1, 0], starR: [-1, 0], leapB: [0, -1], leapF: [0, 1], stepL: [1, 0], stepR: [-1, 0] };

type Rest = readonly (readonly [number, number, number])[];
const c: number[] = new Array(WIDTH).fill(0);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q1 = new Quaternion(), q2 = new Quaternion(), a = new Vector3(), b = new Vector3(), d = new Vector3(), pole = new Vector3(), knee = new Vector3(), hip = new Vector3(), ankle = new Vector3();
/** Pitch, lean and twist as one turn. */
const bend = (out: Quaternion, i: number, part = 1) => out.setFromAxisAngle(Y, c[i + 2] * part).multiply(q2.setFromAxisAngle(Z, -c[i + 1] * part)).multiply(q2.setFromAxisAngle(X, c[i] * part));
const b1 = new Vector3(), b2 = new Vector3(), b3 = new Vector3(), a1 = new Vector3(), a2 = new Vector3(), a3 = new Vector3(), qa = new Quaternion(), qb = new Quaternion();
/** The turn that takes one direction to another and keeps `front` facing `to2`. */
function aim(out: Quaternion, from: Vector3, front: Vector3, to: Vector3, to2: Vector3) {
  // first the direction, then the roll about it
  a1.copy(from).normalize(); b1.copy(to).normalize();
  qa.setFromUnitVectors(a1, b1);
  a2.copy(front).applyQuaternion(qa); a2.addScaledVector(b1, -a2.dot(b1)).normalize();
  b2.copy(to2); b2.addScaledVector(b1, -b2.dot(b1)).normalize();
  const angle = Math.atan2(b3.copy(a3.crossVectors(a2, b2)).dot(b1), a2.dot(b2));
  return out.copy(qb.setFromAxisAngle(b1, angle).multiply(qa));
}

/**
 * The pose of one body at time `t`: turns of every bone from the rest pose, and the place of the hips.
 * Bones are in the order of the packed file. `seat` is where the hips are for the bench pose.
 */
export function pose(clip: Leap, t: number, rest: Rest, Q: Quaternion[], P: Vector3, seat?: Vector3) {
  at(tracks[clip], t, c);
  const w = way[clip], gone = w ? (clip.startsWith('step') ? stepped(t) : t > T ? stumbled(t - T) : 0) : 0, gx = w ? w[0] * gone : 0, gz = w ? w[1] * gone : 0;
  if (seat) P.copy(seat); else P.set(c[0] - gx, c[1] * rest[0][1], c[2] - gz);
  bend(Q[0], 3);
  for (let i = 1; i <= 3; i++) Q[i].copy(Q[i - 1]).multiply(bend(q1, 6, 1 / 3));
  Q[4].copy(Q[3]).multiply(bend(q1, 9, 0.4));
  Q[5].copy(Q[4]).multiply(bend(q1, 9, 0.6));
  for (const s of [0, 1]) {
    const sign = s ? -1 : 1, i = 6 + s * 4, k = 12 + s * 6;
    const upper = d.set(c[k] * sign, c[k + 1], c[k + 2]).normalize();
    // the shoulder blade follows a raised arm a little
    Q[i].copy(Q[3]).multiply(q1.setFromAxisAngle(Z, sign * 0.3 * Math.max(0, upper.y + 0.3)));
    a.set(rest[i + 2][0] - rest[i + 1][0], rest[i + 2][1] - rest[i + 1][1], rest[i + 2][2] - rest[i + 1][2]).normalize();
    b.copy(upper);
    q1.setFromUnitVectors(a, b);
    Q[i + 1].copy(Q[3]).multiply(q1);
    a.set(rest[i + 3][0] - rest[i + 2][0], rest[i + 3][1] - rest[i + 2][1], rest[i + 3][2] - rest[i + 2][2]).normalize().applyQuaternion(q1);
    b.set(c[k + 3] * sign, c[k + 4], c[k + 5]).normalize();
    Q[i + 2].copy(Q[3]).multiply(qb.setFromUnitVectors(a, b)).multiply(q1);
    Q[i + 3].copy(Q[i + 2]);
  }
  const lies = clip.startsWith('turn') ? (clip === 'turnL' ? 1 : -1) : 0;
  for (const s of [0, 1]) {
    const sign = s ? -1 : 1, i = 14 + s * 4, k = 24 + s * 4;
    const heel = c[k + 3], lift = Math.max(0, c[k + 1]);
    hip.set(rest[i][0] - rest[0][0], rest[i][1] - rest[0][1], rest[i][2] - rest[0][2]).applyQuaternion(Q[0]).add(P);
    // the heel comes up about the ball of the foot, which stays
    q1.setFromAxisAngle(X, heel);
    const r = rest[i + 2], toe = rest[i + 3];
    ankle.set(r[0] - toe[0], r[1] - toe[1], r[2] - toe[2]);
    if (heel > 0) ankle.applyQuaternion(q1);
    ankle.x += c[k] - gx + toe[0] - r[0]; ankle.y += toe[1] + lift; ankle.z += c[k + 2] - gz + toe[2];
    let yaw = sign * c[32 + s] * 0.35;
    if (lies) { // each foot turns while it is in the air: on the ground it lags or leads the body
      const first = (lies > 0) === (s === 0), u = smooth((t - (first ? 0.03 : 0.3)) / 0.23), off = lies * (u - turned(t / TURN_TIME)) * (Math.PI / 2);
      ankle.applyAxisAngle(Y, off);
      yaw += off;
    }
    const L1 = Math.hypot(rest[i + 1][0] - rest[i][0], rest[i + 1][1] - rest[i][1], rest[i + 1][2] - rest[i][2]), L2 = Math.hypot(r[0] - rest[i + 1][0], r[1] - rest[i + 1][1], r[2] - rest[i + 1][2]);
    d.subVectors(ankle, hip);
    const reach = Math.min(d.length(), (L1 + L2) * 0.998);
    d.normalize();
    pole.set(Math.sin(sign * c[32 + s] + yaw * 0.5), 0.02, Math.cos(sign * c[32 + s] + yaw * 0.5)).applyQuaternion(Q[0]);
    pole.addScaledVector(d, -pole.dot(d)).normalize();
    const f = (L1 * L1 - L2 * L2 + reach * reach) / (2 * reach), h = Math.sqrt(Math.max(0, L1 * L1 - f * f));
    knee.copy(hip).addScaledVector(d, f).addScaledVector(pole, h);
    ankle.copy(hip).addScaledVector(d, reach);
    a.set(rest[i + 1][0] - rest[i][0], rest[i + 1][1] - rest[i][1], rest[i + 1][2] - rest[i][2]);
    aim(Q[i], a, Z, b.subVectors(knee, hip), pole);
    a.set(r[0] - rest[i + 1][0], r[1] - rest[i + 1][1], r[2] - rest[i + 1][2]);
    aim(Q[i + 1], a, Z, b.subVectors(ankle, knee), pole);
    q2.setFromAxisAngle(Y, yaw);
    Q[i + 2].copy(q2).multiply(q1);
    Q[i + 3].copy(Q[i + 2]);
    if (heel > 0) Q[i + 3].copy(q2).slerp(Q[i + 2], Math.min(1, lift / 0.08)); // toes lie flat under a raised heel
  }
}

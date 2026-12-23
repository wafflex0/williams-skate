/**
 * The skater as a list of numbers. Every pose, clip and correction speaks this language, so they can be
 * mixed freely; body.ts turns the result into bones.
 *
 * Poses are written for a rider who rolls toward -z and faces +x: F is the leading side, B the trailing
 * side. Angles in radians, lengths in metres.
 *   h*   hips: across (toe side +), above the ankles on a flat deck, along (tail +)
 *   p*   pelvis: yaw (0 faces the toe side, + opens toward the travel), pitch (+ bows), roll
 *   c*   chest against the pelvis;  l*  where the head looks (not relative)
 *   arms: ab out, fl forward, el elbow bend, tw turns the bend inward
 *   s*   ball of the foot on the deck and which way the toes point
 *   b*   board: pitch (+ lifts the leading end), roll, extra height
 */
export const names = [
  'hx', 'hy', 'hz', 'pYaw', 'pPitch', 'pRoll', 'cYaw', 'cPitch', 'cRoll', 'lYaw', 'lPitch', 'lRoll',
  'abF', 'flF', 'elF', 'twF', 'abB', 'flB', 'elB', 'twB',
  'sxF', 'szF', 'syF', 'srF', 'sxB', 'szB', 'syB', 'srB',
  'bPitch', 'bRoll', 'bLift',
] as const;
export type Name = (typeof names)[number];
export const N = names.length;
export const C = Object.fromEntries(names.map((n, i) => [n, i])) as Record<Name, number>;

export type Channels = Float32Array;
export type Partial_ = Partial<Record<Name, number>>;

/** A full pose: `over` on top of `base`. */
export function pose(over: Partial_, base?: Channels): Channels {
  const p = new Float32Array(N);
  if (base) p.set(base);
  for (const k in over) p[C[k as Name]] = over[k as Name]!;
  return p;
}
/** Moves `a` a share `w` of the way to `b`. */
export function mix(a: Channels, b: Channels, w: number) {
  if (w <= 0) return;
  if (w > 1) w = 1;
  for (let i = 0; i < N; i++) a[i] += (b[i] - a[i]) * w;
}
export function add(a: Channels, b: Channels, w: number) {
  if (w === 0) return;
  for (let i = 0; i < N; i++) a[i] += b[i] * w;
}

const flipSign = ['hz', 'pYaw', 'pRoll', 'cYaw', 'cRoll', 'lYaw', 'lRoll', 'bPitch'].map((n) => C[n as Name]);
const pairs = [['abF', 'abB'], ['flF', 'flB'], ['elF', 'elB'], ['twF', 'twB'], ['sxF', 'sxB'], ['syF', 'syB']].map(([a, b]) => [C[a as Name], C[b as Name]]);
const swapFlip = [['szF', 'szB'], ['srF', 'srB']].map(([a, b]) => [C[a as Name], C[b as Name]]);
/** The same pose rolling tail first: front and back trade places, the feet stay where they are. */
export function reverse(p: Channels) {
  for (const i of flipSign) p[i] = -p[i];
  for (const [a, b] of pairs) { const t = p[a]; p[a] = p[b]; p[b] = t; }
  for (const [a, b] of swapFlip) { const t = p[a]; p[a] = -p[b]; p[b] = -t; }
}

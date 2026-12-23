import { C, N, pose, type Channels } from './channels';
import { pushChannels, pushClip, pushKeys } from './pushClip';

/**
 * Key poses. Rolling, crouching and turning started from the numbers measured in the same motion capture as
 * the push (see ASSETS.md) and were then adjusted by eye on contact sheets.
 */
export const ROLL = pose({
  hx: -0.015, hy: 0.665, hz: 0.0, pYaw: 0.22, pPitch: 0.14, pRoll: 0.02, cYaw: 0.28, cPitch: 0.13, cRoll: 0.02, lYaw: 1.15, lPitch: 0.06, lRoll: 0.06,
  abF: 0.27, flF: -0.04, elF: 0.72, twF: 0.12, abB: 0.23, flB: 0.06, elB: 0.85, twB: 0.35,
  sxF: 0.068, szF: -0.225, syF: 0, srF: 0.38, sxB: 0.075, szB: 0.24, syB: 0, srB: 0.06,
});
/** Standing about, nearly upright. */
export const TALL = pose({ hy: 0.725, hx: 0.015, pPitch: 0.06, cPitch: 0.10, pYaw: 0.35, cYaw: 0.30, elF: 0.38, elB: 0.45, abF: 0.13, abB: 0.12, flF: 0.02, flB: 0.02 }, ROLL);
/** Fast: low, folded over the front foot, arms in. */
export const FAST = pose({ hy: 0.57, hx: -0.04, hz: -0.03, pPitch: 0.36, cPitch: 0.32, pYaw: 0.42, cYaw: 0.25, lPitch: 0.0, abF: 0.32, flF: 0.12, elF: 0.95, abB: 0.36, flB: -0.12, elB: 1.0 }, ROLL);
/** Wind-up for an ollie: deep, chest over the knees, back foot on the tail, arms low. */
export const CROUCH = pose({
  hx: -0.075, hy: 0.40, hz: 0.045, pYaw: 0.34, pPitch: 0.40, pRoll: 0.05, cYaw: 0.06, cPitch: 0.44, cRoll: 0.02, lYaw: 1.05, lPitch: 0.22,
  abF: 0.30, flF: 0.22, elF: 0.62, twF: 0.2, abB: 0.52, flB: -0.35, elB: 0.75, twB: 0.1,
  szF: -0.10, srF: 0.22, sxF: 0.055, szB: 0.345, sxB: 0.05, srB: 0.02,
}, ROLL);
/** Legs and arms thrown up, weight off the board, tail on the ground. */
export const SNAP = pose({
  hx: -0.01, hy: 0.70, hz: 0.03, pYaw: 0.30, pPitch: 0.14, cYaw: 0.12, cPitch: 0.10, lPitch: 0.18,
  abF: 0.62, flF: 0.55, elF: 0.55, twF: 0.0, abB: 0.72, flB: 0.35, elB: 0.6, twB: 0.0,
}, CROUCH);
/** Top of the ollie: knees up, front foot forward, arms out and high. */
export const TUCK = pose({
  hx: -0.09, hy: 0.45, hz: 0.0, pYaw: 0.28, pPitch: 0.40, cYaw: 0.16, cPitch: 0.36, lYaw: 1.0, lPitch: 0.42,
  abF: 1.08, flF: 0.28, elF: 0.50, twF: -0.1, abB: 1.12, flB: 0.05, elB: 0.62, twB: -0.2,
  szF: -0.245, srF: 0.5, sxF: 0.06, szB: 0.29, srB: 0.05,
}, ROLL);
/** Legs reaching for the ground. */
export const REACH = pose({
  hx: -0.03, hy: 0.665, pPitch: 0.20, cPitch: 0.20, lPitch: 0.36, lYaw: 1.05,
  abF: 0.72, flF: 0.1, elF: 0.5, twF: 0, abB: 0.74, flB: 0.05, elB: 0.6, twB: 0, szB: 0.265,
}, ROLL);
/** Dropping off something without a pop. */
export const FLOAT = pose({ hy: 0.61, pPitch: 0.26, cPitch: 0.24, lPitch: 0.3, abF: 0.7, abB: 0.72, elF: 0.6, elB: 0.7, twF: 0, twB: 0 }, ROLL);
export const GRIND = pose({
  hx: -0.05, hy: 0.53, hz: 0.01, pYaw: 0.30, pPitch: 0.32, cYaw: 0.25, cPitch: 0.24, lPitch: 0.25,
  abF: 0.98, flF: 0.18, elF: 0.42, twF: -0.1, abB: 1.05, flB: -0.08, elB: 0.5, twB: -0.2,
}, ROLL);
/** Board across the rail, chest turned to look down it. */
export const SLIDE = pose({ hy: 0.50, hx: -0.06, pYaw: 0.05, cYaw: 0.0, szF: -0.26, szB: 0.27, pPitch: 0.36, cPitch: 0.26 }, GRIND);
/** Weight over the back wheels, front leg long. */
export const MANUAL = pose({
  hx: -0.05, hy: 0.585, hz: 0.175, pYaw: 0.38, pPitch: 0.22, cYaw: 0.28, cPitch: 0.16, lPitch: 0.12,
  abF: 0.92, flF: 0.42, elF: 0.42, twF: 0, abB: 0.98, flB: -0.32, elB: 0.48, twB: 0, szB: 0.31, szF: -0.215,
}, ROLL);
/** Back foot dragging on the ground beside the board. */
export const BRAKE = pose({
  hx: 0.045, hy: 0.62, hz: -0.03, pYaw: 0.95, pPitch: 0.10, cYaw: 0.12, cPitch: 0.10, lYaw: 1.35, lPitch: 0.12, srF: 0.8, sxF: 0.045,
  abF: 0.55, flF: 0.15, elF: 0.7, abB: 0.62, flB: -0.25, elB: 0.6, twB: 0,
}, ROLL);
/** Waiting with one foot on the ground. */
export const REST = pose({ hx: 0.07, hy: 0.70, hz: 0.02, pYaw: 0.80, pPitch: 0.03, pRoll: -0.05, cYaw: 0.05, cRoll: 0.06, lYaw: 1.0, srF: 0.75, sxF: 0.045 }, TALL);
export const INDY = pose({
  hx: -0.13, hy: 0.33, hz: 0.02, pYaw: 0.15, pPitch: 0.72, cYaw: -0.10, cPitch: 0.52, cRoll: -0.10, lYaw: 0.85, lPitch: 0.5,
  abF: 1.35, flF: -0.15, elF: 0.4, twF: -0.2, abB: 0.25, flB: 0.5, elB: 0.3, szF: -0.235, szB: 0.265,
}, TUCK);
export const MELON = pose({
  hx: 0.0, hy: 0.33, hz: 0.05, pYaw: 0.55, pPitch: 0.45, cYaw: 0.35, cPitch: 0.40, cRoll: 0.45, lYaw: 1.15, lPitch: 0.4,
  abF: 0.3, flF: -0.3, elF: 0.2, abB: 1.4, flB: 0.1, elB: 0.45, twB: -0.2, szF: -0.235, szB: 0.265,
}, TUCK);
/** Getting up: folded low over both feet. */
export const SQUAT = pose({ hx: -0.10, hy: 0.36, pPitch: 0.55, cPitch: 0.55, lPitch: 0.35, abF: 0.35, flF: 0.7, elF: 0.4, abB: 0.35, flB: 0.7, elB: 0.4 }, ROLL);

/** Corrections added in a carve, for a full lean toward the heels (chest open, hips sit back) or the toes. */
const change = (o: Parameters<typeof pose>[0]) => pose(o);
export const HEELSIDE = change({ hx: -0.015, hy: -0.045, pPitch: 0.17, cPitch: 0.11, pYaw: 0.08, cYaw: 0.22, abF: 0.36, flF: -0.18, abB: 0.42, flB: 0.45, elF: -0.1, twB: -0.2 });
export const TOESIDE = change({ hx: 0.02, hy: 0.015, pPitch: -0.10, cPitch: 0.02, lPitch: -0.08, pYaw: -0.10, cYaw: -0.24, abF: 0.30, flF: 0.38, abB: 0.42, flB: -0.35, elB: -0.1 });
/** Added in proportion to how far the legs are giving way: a hinge at hips, waist and arms. */
export const ABSORB = change({ hx: -0.20, pPitch: 1.25, cPitch: 1.15, lPitch: 0.5, abF: 1.1, abB: 1.2, flF: 0.9, flB: 0.5, elF: 0.4, elB: 0.4 });

const from = pushChannels.map((n) => (n === 'hYaw' ? C.lYaw : n === 'hPitch' ? C.lPitch : n === 'hRoll' ? C.lRoll : n === 'fYaw' ? C.srF : n in C ? C[n as keyof typeof C] : -1));
const FX = pushChannels.indexOf('fx');
/** Front ankle on the deck, which the capture is measured from. */
const ANKLE_X = -0.045, ANKLE_Z = -0.165;

/** Writes the push at `t` (0..1) into `p`; `foot` receives the pushing ankle, board space. */
export function samplePush(t: number, p: Channels, foot: { x: number; y: number; z: number }) {
  const w = pushChannels.length, at = Math.min(pushKeys - 1.0001, Math.max(0, t) * (pushKeys - 1));
  const k = Math.floor(at), f = at - k, f2 = f * f, f3 = f2 * f;
  const a = Math.max(0, k - 1) * w, b = k * w, c = Math.min(pushKeys - 1, k + 1) * w, d = Math.min(pushKeys - 1, k + 2) * w;
  // Catmull-Rom
  const wa = (-f3 + 2 * f2 - f) / 2, wb = (3 * f3 - 5 * f2 + 2) / 2, wc = (-3 * f3 + 4 * f2 + f) / 2, wd = (f3 - f2) / 2;
  const v = (i: number) => pushClip[a + i] * wa + pushClip[b + i] * wb + pushClip[c + i] * wc + pushClip[d + i] * wd;
  for (let i = 0; i < w; i++) if (from[i] >= 0) p[from[i]] = v(i);
  p[C.hx] += ANKLE_X;
  p[C.hz] += ANKLE_Z;
  // the front foot turns on the spot
  p[C.sxF] = ANKLE_X + 0.134 * Math.cos(p[C.srF]);
  p[C.szF] = ANKLE_Z - 0.134 * Math.sin(p[C.srF]);
  foot.x = v(FX) + ANKLE_X; foot.y = v(FX + 1); foot.z = v(FX + 2) + ANKLE_Z;
}
export const blank = () => new Float32Array(N);

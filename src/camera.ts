import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Physics } from './physics';
import type { Skater } from './skater';

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const { clamp, damp } = MathUtils;
const TURN = Math.PI * 2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const look = new Vector3(), back = new Vector3(), side = new Vector3(), from = new Vector3();

/** How the view is set up. Metres, radians, degrees for the lens (its height, as three.js wants it). */
export const lens = {
  /** A moderate lens: distances and buildings keep their true proportions. About 74 degrees wide on a laptop screen. */
  fov: 46, fovSpeed: 0.55, fovSpeedMax: 6, fovBoost: 5,
  distance: 4.1, distanceSpeed: 0.12, distanceSpeedMax: 1.3,
  /** The point the view turns round, above the board, and how far above it the middle of the picture is. */
  pivot: 1.0, above: 0.25,
  /** Angle above that point: the camera then stands at the height of a grown-up's eyes. */
  tilt: 0.165, tiltLow: -0.12, tiltHigh: 1.3,
  zoomNear: 0.45, zoomFar: 2.6, nearest: 1.7, farthest: 13,
  /** Seconds of riding without a touch before the view goes back behind him. */
  patience: 2.5,
};

/** Follows travel direction rather than the board, so spins do not swing the view. The player can turn it round him. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(lens.fov, 1, 0.08, 5000);
  heading = 0;
  /** The player's choices, 1 is normal. */
  distance = 1;
  lookSpeed = 1;
  invert = false;
  private headingV = 0;
  private target = new Vector3();
  private dist = 4;
  /** Slope of the ground under the view, smoothed: it tips with a hill instead of burying itself in it. */
  private slope = 0;
  /** Looks into a curve before the skater gets there. */
  private lead = 0;
  private speed = 0;
  private lift = 0;
  private rise = 0;
  /** What the player has turned, tilted and zoomed: where it is, and where it is going. */
  private orbit = 0; private orbitTo = 0;
  private tilt = 0; private tiltTo = 0;
  private zoom = 1; private zoomTo = 1;
  private untouched = 0;
  private pace = 24;

  constructor(private physics: Physics) {}

  /** Which way the picture faces, in the same terms as `heading`. */
  get facing() { return this.heading + this.orbit; }

  snap(s: Skater) {
    this.heading = s.dir === 1 ? s.yaw : s.yaw + Math.PI;
    this.headingV = this.lead = this.lift = this.rise = 0;
    this.orbit = this.orbitTo = this.tilt = this.tiltTo = 0;
    this.speed = s.speed;
    this.target.copy(s.pos);
    this.slope = this.groundSlope(s);
    this.dist = lens.farthest;
    this.update(s, s.pos, 0);
  }

  /** The player turns the view: radians to the left, radians upward, and a factor for the distance. */
  turn(left: number, higher: number, zoom = 1) {
    if (!left && !higher && zoom === 1) return;
    const k = this.lookSpeed * (this.invert ? -1 : 1);
    if (this.untouched > lens.patience) { this.orbitTo = this.orbit; this.tiltTo = this.tilt; } // catch it on its way back
    this.orbitTo += left * k;
    this.tiltTo = clamp(this.tiltTo + higher * k, lens.tiltLow - lens.tilt, lens.tiltHigh - lens.tilt); // no winding up beyond the ends
    this.zoomTo = clamp(this.zoomTo * zoom, lens.zoomNear, lens.zoomFar);
    this.untouched = 0;
    this.pace = 24;
  }

  /** Back to the normal view behind him. */
  recentre() {
    this.orbit = wrap(this.orbit);
    this.orbitTo = this.tiltTo = 0;
    this.zoomTo = 1;
    this.untouched = 0;
    this.pace = 7;
  }

  private groundSlope(s: Skater) {
    const along = -s.up.x * Math.sin(this.facing) - s.up.z * Math.cos(this.facing);
    return clamp(-along / Math.max(s.up.y, 0.5), -0.22, 0.22);
  }

  /** The player's own view: follows the fingers closely, and drifts back once he rides on and leaves it alone. */
  private settle(s: Skater, dt: number) {
    if (s.speed > 0.9 && s.mode !== 'bail') this.untouched += dt; else this.untouched = 0;
    const late = this.untouched - lens.patience;
    if (late > 0) {
      if (Math.abs(this.orbitTo) > Math.PI) { const t = Math.round(this.orbitTo / TURN) * TURN; this.orbitTo -= t; this.orbit -= t; } // the short way round
      const rate = 1.9 * Math.min(1, late / 0.9);
      this.orbitTo = damp(this.orbitTo, 0, rate, dt);
      this.tiltTo = damp(this.tiltTo, 0, rate, dt);
    }
    this.orbit = damp(this.orbit, this.orbitTo, this.pace, dt);
    this.tilt = damp(this.tilt, this.tiltTo, this.pace, dt);
    this.zoom = damp(this.zoom, this.zoomTo, Math.min(this.pace, 14), dt);
  }

  update(s: Skater, focus: Vector3, dt: number) {
    const flat = Math.hypot(s.vel.x, s.vel.z), down = s.mode === 'bail';
    let want = s.dir === 1 ? s.yaw : s.yaw + Math.PI;
    if (flat > 0.8 || s.mode === 'air') want = flat > 0.3 ? Math.atan2(-s.vel.x, -s.vel.z) : this.heading;
    // A soft spring: swings after him without a hard start or stop. On a quarter pipe it eases round instead of whipping.
    if (down) this.headingV = damp(this.headingV, 0, 6, dt);
    else {
      const w = 5.2;
      this.headingV += (w * w * wrap(want - this.heading) - 2 * w * this.headingV) * Math.min(dt, 1 / 30);
      this.headingV = clamp(this.headingV, -2.6, 2.6);
    }
    this.heading += this.headingV * dt;
    this.settle(s, dt);
    this.lead = damp(this.lead, s.mode === 'ground' ? clamp(s.turnRate * 0.13, -0.24, 0.24) : 0, 3.2, dt);
    this.speed = damp(this.speed, s.speed, 2.5, dt);

    this.target.x = damp(this.target.x, focus.x, 20, dt);
    this.target.z = damp(this.target.z, focus.z, 20, dt);
    this.target.y = damp(this.target.y, focus.y, s.mode === 'air' ? 4.5 : 9, dt); // stays low, so that a jump looks like one
    if (s.mode === 'ground') this.slope = damp(this.slope, this.groundSlope(s), 2 + 4 * Math.min(1, Math.abs(this.orbit)), dt);

    const facing = this.facing, tilt = clamp(lens.tilt + this.tilt - this.slope, lens.tiltLow - 0.22, lens.tiltHigh);
    look.copy(this.target).addScaledVector(UP, lens.pivot);
    back.set(Math.sin(facing) * Math.cos(tilt), Math.sin(tilt), Math.cos(facing) * Math.cos(tilt));
    side.set(Math.cos(facing), 0, -Math.sin(facing));
    const full = clamp((lens.distance + Math.min(lens.distanceSpeedMax, this.speed * lens.distanceSpeed)) * this.distance * this.zoom, lens.nearest, lens.farthest);
    let allowed = full;
    // One ray for each edge of the view and one for the middle, so that no corner cuts in.
    for (let i = -1; i <= 1; i++) {
      from.copy(look).addScaledVector(side, i * 0.16);
      const hit = this.physics.ray(from, back, full + 0.3);
      if (hit) allowed = Math.min(allowed, Math.max(Math.min(0.25, hit.dist * 0.5), hit.dist - clamp(0.12 / Math.max(0.01, -hit.normal.dot(back)), 0.3, 1.2)));
    }
    this.dist = allowed < this.dist ? allowed : damp(this.dist, allowed, 3, dt);
    const at = this.camera.position.copy(look).addScaledVector(back, this.dist);
    // Pushed right up to him by a wall: look over his shoulder instead of through him.
    const tight = Math.max(0, lens.nearest - this.dist) * Math.cos(tilt);
    this.rise = dt ? damp(this.rise, tight, 12, dt) : tight;
    const roof = this.physics.ray(at, UP, this.rise + 0.7), head = roof ? Math.max(0, roof.dist - 0.1) : Infinity;
    const up = Math.min(this.rise, head);
    at.y += up;
    // and never under a bump behind him
    const reach = Math.min(0.6, head - up), g = this.physics.ray(from.copy(at).setY(at.y + reach), DOWN, reach + 0.45);
    const low = g && g.normal.y > 0.4 ? Math.max(0, g.point.y + 0.42 - at.y) : 0;
    this.lift = low > this.lift ? low : damp(this.lift, low, 3, dt);
    at.y += this.lift;

    look.addScaledVector(UP, lens.above - this.rise * 0.45).addScaledVector(side, -Math.sin(this.lead) * this.dist * Math.max(0, Math.cos(this.orbit))); // the skater under the horizon
    this.camera.lookAt(look);
    const fov = lens.fov + Math.min(lens.fovSpeedMax, this.speed * lens.fovSpeed) + (s.boosting ? lens.fovBoost : 0);
    this.camera.fov = dt ? damp(this.camera.fov, fov, 3, dt) : fov;
    this.camera.updateProjectionMatrix();
  }
}

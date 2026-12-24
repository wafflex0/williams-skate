import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Physics } from './physics';
import type { Skater } from './skater';

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const { clamp, damp } = MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const look = new Vector3(), back = new Vector3(), side = new Vector3(), from = new Vector3();

/** Follows travel direction rather than the board, so spins do not swing the view. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(58, 1, 0.08, 5000);
  heading = 0;
  /** The player's choice, 1 is normal. */
  distance = 1;
  private headingV = 0;
  private target = new Vector3();
  private dist = 3.5;
  /** Slope of the ground ahead, smoothed: the view tips with a hill instead of burying itself in it. */
  private slope = 0;
  /** Looks into a curve before the skater gets there. */
  private lead = 0;
  private speed = 0;
  private lift = 0;

  constructor(private physics: Physics) {}

  snap(s: Skater) {
    this.heading = s.dir === 1 ? s.yaw : s.yaw + Math.PI;
    this.headingV = this.lead = this.lift = 0;
    this.speed = s.speed;
    this.target.copy(s.pos);
    this.slope = this.groundSlope(s);
    this.update(s, s.pos, 0);
  }

  private groundSlope(s: Skater) {
    const along = -s.up.x * Math.sin(this.heading) - s.up.z * Math.cos(this.heading);
    return clamp(-along / Math.max(s.up.y, 0.5), -0.22, 0.22);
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
    this.lead = damp(this.lead, s.mode === 'ground' ? clamp(s.turnRate * 0.13, -0.24, 0.24) : 0, 3.2, dt);
    this.speed = damp(this.speed, s.speed, 2.5, dt);

    this.target.x = damp(this.target.x, focus.x, 20, dt);
    this.target.z = damp(this.target.z, focus.z, 20, dt);
    this.target.y = damp(this.target.y, focus.y, s.mode === 'air' ? 4.5 : 9, dt); // stays low, so that a jump looks like one
    if (s.mode === 'ground') this.slope = damp(this.slope, this.groundSlope(s), 2, dt);

    look.copy(this.target).addScaledVector(UP, 0.95);
    back.set(Math.sin(this.heading), 0.115 - this.slope, Math.cos(this.heading)).normalize();
    side.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
    const full = (3.25 + Math.min(1.5, this.speed * 0.13)) * this.distance;
    let allowed = full;
    // One ray for each edge of the view and one for the middle, so that no corner cuts in.
    for (let i = -1; i <= 1; i++) {
      from.copy(look).addScaledVector(side, i * 0.16);
      const hit = this.physics.ray(from, back, full + 0.3);
      if (hit) allowed = Math.min(allowed, Math.max(0.6, hit.dist - 0.3));
    }
    this.dist = allowed < this.dist ? allowed : damp(this.dist, allowed, 3, dt);
    const at = this.camera.position.copy(look).addScaledVector(back, this.dist);
    // and never under a bump behind him
    const g = this.physics.ray(from.copy(at).setY(at.y + 0.6), DOWN, 1.05);
    const low = g && g.normal.y > 0.4 ? Math.max(0, g.point.y + 0.42 - at.y) : 0;
    this.lift = low > this.lift ? low : damp(this.lift, low, 3, dt);
    at.y += this.lift;

    look.addScaledVector(UP, 0.20).addScaledVector(side, -Math.sin(this.lead) * this.dist); // a low camera with the skater under the horizon
    this.camera.lookAt(look);
    const fov = 55 + Math.min(14, this.speed * 1.25) + (s.boosting ? 7 : 0);
    this.camera.fov = dt ? damp(this.camera.fov, fov, 3, dt) : fov;
    this.camera.updateProjectionMatrix();
  }
}

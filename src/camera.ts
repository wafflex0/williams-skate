import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Physics } from './physics';
import type { Skater } from './skater';

const UP = new Vector3(0, 1, 0);

/** Follows travel direction rather than the board, so spins do not swing the view. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(58, 1, 0.08, 5000);
  heading = 0;
  /** The player's choice, 1 is normal. */
  distance = 1;
  private target = new Vector3();
  private dist = 4;
  /** Slope of the ground ahead, smoothed: the view tips with a hill instead of burying itself in it. */
  private slope = 0;

  constructor(private physics: Physics) {}

  snap(s: Skater) {
    this.heading = s.yaw;
    this.target.copy(s.pos);
    this.slope = this.groundSlope(s);
    this.update(s, s.pos, 0);
  }

  private groundSlope(s: Skater) {
    const along = -s.up.x * Math.sin(this.heading) - s.up.z * Math.cos(this.heading);
    return MathUtils.clamp(-along / Math.max(s.up.y, 0.5), -0.22, 0.22);
  }

  update(s: Skater, focus: Vector3, dt: number) {
    const flat = Math.hypot(s.vel.x, s.vel.z);
    let want = s.dir === 1 ? s.yaw : s.yaw + Math.PI;
    if (flat > 0.8 || s.mode === 'air') want = flat > 0.3 ? Math.atan2(-s.vel.x, -s.vel.z) : this.heading;
    // On a quarter pipe the skater comes straight back; ease round instead of whipping.
    const diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    if (s.mode !== 'bail') this.heading += MathUtils.clamp(diff * (1 - Math.exp(-4 * dt)), -3 * dt, 3 * dt);

    this.target.x = MathUtils.damp(this.target.x, focus.x, 18, dt);
    this.target.z = MathUtils.damp(this.target.z, focus.z, 18, dt);
    this.target.y = MathUtils.damp(this.target.y, focus.y, s.mode === 'air' ? 5 : 9, dt);

    if (s.mode === 'ground') this.slope = MathUtils.damp(this.slope, this.groundSlope(s), 2, dt);
    const look = this.target.clone().addScaledVector(UP, 1.0);
    const back = new Vector3(Math.sin(this.heading), 0.17 - this.slope, Math.cos(this.heading)).normalize();
    const full = (3.7 + Math.min(1.3, s.speed * 0.13)) * this.distance;
    const hit = this.physics.ray(look, back, full + 0.25);
    const allowed = hit ? Math.max(0.7, hit.dist - 0.25) : full;
    this.dist = allowed < this.dist ? allowed : MathUtils.damp(this.dist, allowed, 4, dt);
    this.camera.position.copy(look).addScaledVector(back, this.dist);
    this.camera.lookAt(look.addScaledVector(UP, 0.32)); // a low camera with the skater under the horizon
    const fov = 55 + Math.min(17, s.speed * 1.6);
    this.camera.fov = dt ? MathUtils.damp(this.camera.fov, fov, 3, dt) : fov;
    this.camera.updateProjectionMatrix();
  }
}

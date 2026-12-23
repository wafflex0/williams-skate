import { Frustum, Matrix4, type PerspectiveCamera, Sphere } from 'three';
import type { Blocks } from './paths';

/** What the player can see. Life only comes and goes where this says no. */
export class View {
  ex = 0; ey = 0; ez = 0;
  private readonly frustum = new Frustum();
  private readonly m = new Matrix4();
  private readonly ball = new Sphere();
  constructor(private readonly blocks: Blocks | null) {}

  look(camera: PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const e = camera.matrixWorld.elements;
    this.ex = e[12]; this.ey = e[13]; this.ez = e[14];
  }
  distance(x: number, z: number) { return Math.hypot(x - this.ex, z - this.ez); }
  /** In the picture, whether or not something stands in front. */
  framed(x: number, y: number, z: number, radius: number): boolean {
    this.ball.center.set(x, y, z);
    this.ball.radius = radius;
    return this.frustum.intersectsSphere(this.ball);
  }
  /** Could be seen now or within a moment: close by, or in a slightly wider picture with no building in front. */
  exposed(x: number, y: number, z: number): boolean {
    const d = this.distance(x, z);
    if (d < 25) return true;
    return this.framed(x, y + 1, z, 3 + d * 0.12) && !(this.blocks?.hides(this.ex, this.ey, this.ez, x, y + 1.9, z) ?? false);
  }
}

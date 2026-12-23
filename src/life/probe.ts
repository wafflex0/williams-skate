import { Vector3 } from 'three';
import type { Physics } from '../physics';
import type { CampusGround } from '../world/ground';

/** What the walking graph asks the solid world. */
export function probes(ground: CampusGround, physics: Physics) {
  const at = new Vector3(), way = new Vector3(), down = new Vector3(0, -1, 0);
  /** Height to walk on: stairs and other solid ground above the grid. */
  const heightAt = (x: number, z: number) => {
    const y = ground.heightAt(x, z);
    return physics.ray(at.set(x, y + 1.4, z), down, 1.5)?.point.y ?? y;
  };
  /** A garden or retaining wall between two points of a path. Steps do not count. */
  const walled = (x0: number, z0: number, x1: number, z1: number) => {
    const y0 = heightAt(x0, z0) + 0.75;
    way.set(x1 - x0, heightAt(x1, z1) + 0.75 - y0, z1 - z0);
    const l = way.length();
    if (l < 0.01) return false;
    const hit = physics.ray(at.set(x0, y0, z0), way.divideScalar(l), l);
    return !!hit && hit.normal.y < 0.5 && hit.surface !== 'stairs';
  };
  return { heightAt, walled };
}

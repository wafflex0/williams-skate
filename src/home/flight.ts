import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Places } from './places';

/** A slow circle in the air around a place. */
export interface Orbit { at: Vector3; radius: number; height: number; from: number; turn: number; fov: number; /** Share of the radius the place sits to the right of the middle, clear of the title. */ aside: number }

/** Flights of the home screen: building, compass bearing the camera starts from, degrees flown, closeness. */
const shots: [string, number, number, number][] = [
  ['Thompson Memorial Chapel', 205, 34, 0.95], ['Chapin Hall', 150, -30, 1], ['Griffin Hall', 250, 32, 1.05], ['Hopkins Hall', 140, 30, 1],
  ['Hopper Science Center', 60, -28, 1], ['Mission Park', 200, 30, 1],
];
export const SHOT_SECONDS = 11;

export function orbitOf(places: Places, x: number, z: number, size = 12, tall = 4): Orbit {
  const y = places.level.ground.heightAt(x, z);
  return { at: new Vector3(x, y + tall * 0.45, z), radius: 22 + size * 1.25, height: Math.max(13, tall * 0.9 + 9 + size * 0.22), from: 200, turn: 360, fov: 46, aside: 0 };
}
export function flights(places: Places): Orbit[] {
  return shots.flatMap(([name, from, turn, k]) => {
    const b = places.named.find((q) => q.name === name);
    if (!b) return [];
    const size = Math.sqrt(b.area), y = places.level.ground.heightAt(b.x, b.z);
    return [{ at: new Vector3(b.x, y + b.height * 0.5, b.z), radius: (34 + size * 1.35) * k, height: 9 + b.height * 0.45, from, turn, fov: 44, aside: 0.24 }];
  });
}
/** `t` from 0 to 1 along the flight. Bearing 0 is north, 90 east. */
export function fly(camera: PerspectiveCamera, places: Places, o: Orbit, t: number, aspect: number) {
  const a = MathUtils.degToRad(o.from + o.turn * t), x = o.at.x + Math.sin(a) * o.radius, z = o.at.z - Math.cos(a) * o.radius;
  const y = Math.max(o.at.y + o.height, places.level.ground.heightAt(x, z) + 9);
  camera.position.set(x, y, z);
  camera.aspect = aspect;
  // An upright phone sees a narrow slice, so look wider
  camera.fov = aspect < 1.4 ? MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(o.fov / 2)) * Math.min(1.7, 1.4 / aspect))) : o.fov;
  const k = o.radius * (aspect < 1.2 ? 0 : o.aside);
  camera.lookAt(o.at.x + Math.cos(a) * k, o.at.y, o.at.z + Math.sin(a) * k);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

import { Vector3, type InstancedMesh, type MeshStandardMaterial, type PerspectiveCamera, type Scene } from 'three';
import type { Level } from '../level';
import type { Physics } from '../physics';
import type { Skater } from '../skater';
import type { CampusLevel } from '../world/campus';
import { benchMesh } from './benchModel';
import { CarView } from './carModel';
import { stalls } from './parking';
import { Blocks, walkGraph } from './paths';
import { PeopleView } from './people';
import { roadGraph } from './roads';
import { benchesFor, Students } from './students';
import { SHAPES, Traffic } from './traffic';
import map from './traffic.json';
import { View } from './view';

export interface LifeOptions {
  camera: PerspectiveCamera;
  physics: Physics;
  /** Called after the skater had to be moved out of a car: put the camera behind them. */
  moved?(): void;
}
export interface Life {
  /** Once per picture, after the camera has moved and before drawing. */
  update(dt: number, skater: Skater): void;
  dispose(): void;
  /** Who and what is about, for sound and the map: `students.people`, `traffic.cars`, `traffic.horn`. */
  readonly students: Students;
  readonly traffic: Traffic;
  readonly drawn: { readonly students: number; readonly cars: number };
}

const isCampus = (l: Level): l is CampusLevel => 'campus' in l;

/**
 * Students and cars. Resolves when every model and texture is loaded; the scene's first draw then
 * compiles their shaders, so call this before `level.warm`. Null in the test park.
 */
export async function createLife(level: Level, scene: Scene, o: LifeOptions): Promise<Life | null> {
  if (!isCampus(level)) return null;
  const { campus, ground } = level, { camera, physics } = o;
  const blocks = new Blocks(campus, ground), at = new Vector3(), down = new Vector3(0, -1, 0);
  const heightAt = (x: number, z: number) => { // stairs and other solid ground above the grid
    const y = ground.heightAt(x, z);
    return physics.ray(at.set(x, y + 1.4, z), down, 1.5)?.point.y ?? y;
  };
  const walks = walkGraph(campus, ground, level.posts ?? [], blocks, heightAt);
  const benches = benchesFor(walks, ground, blocks, level.posts ?? [], map.benches as [number, number][], (x, z) => Math.hypot(x + 80, z - 20) < 420);
  const students = new Students(walks, ground, blocks, benches);
  const traffic = new Traffic(roadGraph(campus, ground, walks), ground, stalls(campus, ground, blocks, walks));
  students.mayCross = (c) => traffic.clear(c);
  students.carAt = (x, y, z) => traffic.covering(x, y, z, true) !== null;
  const people = await PeopleView.load(), cars = new CarView(), seats: InstancedMesh = benchMesh(benches);
  scene.add(people.group, cars.group, seats);
  const view = new View(blocks);
  let fallen = false;

  /** Getting up inside a car would be a shame: step to the side of it. */
  const standClear = (k: Skater) => {
    const c = traffic.covering(k.pos.x, k.pos.y, k.pos.z);
    if (!c) return;
    const half = SHAPES[c.shape].width / 2;
    for (const off of [half + 1, -half - 1, half + 2.5, -half - 2.5]) {
      const x = c.x + Math.cos(c.yaw) * off, z = c.z - Math.sin(c.yaw) * off;
      if (blocks.solid(x, z, 0.6) || traffic.covering(x, ground.heightAt(x, z), z)) continue;
      const y = heightAt(x, z);
      k.place(at.set(x, y, z), c.yaw + Math.PI);
      o.moved?.();
      return;
    }
  };

  return {
    students, traffic,
    drawn: { get students() { return people.drawn; }, get cars() { return cars.drawn; } },
    update(dt, k) {
      if (fallen && k.mode !== 'bail') standClear(k);
      fallen = k.mode === 'bail';
      view.look(camera);
      if (dt > 0) {
        students.update(dt, k, view);
        traffic.update(dt, k, students.people, view);
      }
      people.update(students.people, view);
      cars.update(traffic.cars, traffic.parked, view);
    },
    dispose() {
      people.dispose(); cars.dispose();
      seats.removeFromParent(); seats.geometry.dispose(); (seats.material as MeshStandardMaterial).dispose(); seats.dispose();
    },
  };
}

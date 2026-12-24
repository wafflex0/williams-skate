import { Vector3, type PerspectiveCamera, type Scene } from 'three';
import type { Level } from '../level';
import type { Physics } from '../physics';
import type { Skater } from '../skater';
import type { CampusLevel } from '../world/campus';
import { CarView } from './carModel';
import { stalls } from './parking';
import { Blocks, walkGraph } from './paths';
import { PeopleView } from './people';
import { probes } from './probe';
import { roadGraph } from './roads';
import { Students, type Bench } from './students';
import { SHAPES, Traffic } from './traffic';
import { View } from './view';

export interface LifeOptions {
  camera: PerspectiveCamera;
  physics: Physics;
  /** Benches to sit on; whoever dresses the scene draws them. */
  benches?: Bench[];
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
  const blocks = new Blocks(campus, ground), at = new Vector3(), { heightAt, walled } = probes(ground, physics);
  const walks = walkGraph(campus, ground, level.posts ?? [], blocks, heightAt, walled);
  const students = new Students(walks, ground, blocks, o.benches ?? []);
  const traffic = new Traffic(roadGraph(campus, ground, walks), ground, stalls(campus, ground, blocks, walks));
  students.mayCross = (c) => traffic.clear(c);
  students.carAt = (x, y, z) => traffic.covering(x, y, z, true) !== null;
  // Nobody jumps onto a parked car, or in front of one that is on its way.
  students.carNear = (x, z) => {
    for (const c of traffic.parked) if (Math.abs(c.x - x) < 4 && Math.abs(c.z - z) < 4) { const q = SHAPES[c.shape], s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (Math.abs((x - c.x) * s + (z - c.z) * k) < q.length / 2 + 0.4 && Math.abs((x - c.x) * k - (z - c.z) * s) < q.width / 2 + 0.4) return true; }
    for (const c of traffic.cars) if (c.alive && Math.abs(c.x - x) < 40 && Math.abs(c.z - z) < 40) {
      const q = SHAPES[c.shape], s = Math.sin(c.yaw), k = Math.cos(c.yaw), ahead = (x - c.x) * s + (z - c.z) * k;
      if (ahead > -q.length / 2 - 0.4 && ahead < q.length / 2 + 0.6 + c.v * 3 && Math.abs((x - c.x) * k - (z - c.z) * s) < q.width / 2 + 0.5) return true;
    }
    return false;
  };
  const people = await PeopleView.load(), cars = new CarView();
  scene.add(people.group, cars.group);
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
    },
  };
}

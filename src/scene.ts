import * as THREE from 'three';
import { buildCampus } from './campus/scene';
import type { Level } from './level';
import type { CampusLevel } from './world/campus';
import { surface } from './art/materials';
import { bevelBox, buildPark } from './art/parkMesh';
import { Planting, type Zone } from './art/planting';
import { Scatter, type Ground } from './art/scatter';
import { buildSky, type SkyRig } from './art/sky';
import { Props } from './art/props';
import { canopy, Forest, type TreeKind, type TreeSpec } from './art/trees';

export interface World {
  scene: THREE.Scene;
  sky: SkyRig;
  /** Call once per frame before drawing. */
  frame(focus: THREE.Vector3, camera: THREE.PerspectiveCamera, time?: number): void;
  /** Camera route of the benchmark, eye height, about 100 m. */
  tour: [number, number, number][];
  /** Things the benchmark hides one by one to time them. */
  layers: [string, THREE.Object3D][];
  /** Where one can sit. */
  benches?: { x: number; y: number; z: number; yaw: number }[];
  /** What the last frame call did, for the hitch log. */
  busy(): string;
}

const PATH: [number, number] = [26.2, 29.0]; // the walk through the lawn
const FIELD_Y = -0.15; // lawn around the walled park

export function buildScene(renderer: THREE.WebGLRenderer, level: Level): World {
  return 'campus' in level ? buildCampus(renderer, level as CampusLevel) : buildParkScene(renderer);
}

/** The test park in its surroundings. The look itself lives in src/art/. */
function buildParkScene(renderer: THREE.WebGLRenderer): World {
  const scene = new THREE.Scene();
  const sky = buildSky(scene, renderer, { hillBase: FIELD_Y });
  scene.add(buildPark());

  const lawn = surface('grass', { litter: 0.12 });
  const field = new THREE.Mesh(new THREE.RingGeometry(0.1, 760, 96, 8).rotateX(-Math.PI / 2), lawn);
  field.position.y = FIELD_Y;
  field.receiveShadow = true;
  scene.add(field);

  // ---- dressing: furniture, a field wall and planting along the lawn; nothing where one skates
  const props = new Props();
  for (const z of [-34, -20, -6, 8, 22, 36]) props.place('lamp', { x: 23.2, y: 0, z });
  for (const z of [-27, -13, 15, 29]) props.place('bench', { x: 23.4, y: 0, z, yaw: -Math.PI / 2 });
  props.place('bin', { x: 23.3, y: 0, z: -11 }); props.place('bin', { x: 23.3, y: 0, z: 17 });
  props.place('bikeRack', { x: 24.4, y: 0, z: 1, yaw: Math.PI / 2 }); props.place('bikeRack', { x: 24.4, y: 0, z: 4.2, yaw: Math.PI / 2 });
  props.wall([{ x: 33.2, y: 0, z: -38 }, { x: 32.2, y: 0, z: -22 }, { x: 33.1, y: 0, z: -8 }, { x: 32.4, y: 0, z: 12 }, { x: 33.2, y: 0, z: 38 }], 0.75);
  scene.add(props.build());

  // A planted walk down the lawn, as on the campus: arching maples, long grass, beds and a hedge.
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(PATH[1] - PATH[0], 78).rotateX(-Math.PI / 2).translate((PATH[0] + PATH[1]) / 2, 0.012, 0), surface('asphalt', { litter: 0.14 }));
  walk.receiveShadow = true;
  scene.add(walk);
  const curb = surface('concrete', { joints: [9, 1.2], tint: 0xf0ebdf });
  for (const x of PATH) { const c = new THREE.Mesh(bevelBox(x - 0.07, x + 0.07, -0.05, 0.02, -39, 39, 0.005), curb); c.receiveShadow = true; scene.add(c); }
  const strip = (x0: number, x1: number, z0: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const zones: Zone[] = [
    { kind: 'verge', outline: strip(PATH[1] + 0.25, 30.4, -39, 39) },
    { kind: 'foundation', outline: strip(30.4, 32.3, -39, 39), shade: 0.5 },
    { kind: 'verge', outline: strip(25.0, PATH[0] - 0.25, -39, -4) }, { kind: 'verge', outline: strip(25.0, PATH[0] - 0.25, 9, 39) },
    { kind: 'bed', outline: strip(24.3, 25.0, -30, -14) }, { kind: 'bed', outline: strip(24.3, 25.0, 18, 32) },
    { kind: 'hedge', outline: strip(23.7, 24.3, -12, -5), height: 0.8 },
    { kind: 'foundation', outline: strip(-33.6, -31, -40, 40) }, { kind: 'foundation', outline: strip(-30, 34, -43.4, -41) },
  ];
  const planting = new Planting(zones, (x, z) => (x > -30.5 && x < 34.5 && Math.abs(z) < 40.5 ? 0 : FIELD_Y));
  scene.add(planting.group);

  const trees = [...parkTrees(), ...planting.shrubs];
  const forest = new Forest(renderer, trees);
  scene.add(forest.group);

  const under = canopy(trees);
  const ground = (x: number, z: number): Ground | null => {
    if (x > PATH[0] - 0.1 && x < PATH[1] + 0.1 && Math.abs(z) < 39) return { y: 0.012, grass: 0, leaves: 0.05 + 0.3 * Math.exp(-Math.min(x - PATH[0], PATH[1] - x) * 3) };
    if (x > 22.2 && x < 33.9 && Math.abs(z) < 39.9) {
      return { y: 0, grass: 1, leaves: 0.04 + under(x, z) * 0.4, verge: x > 32 ? 0.5 : 0 };
    }
    if (x > -30.5 && x < 34.5 && Math.abs(z) < 40.5) {
      if (Math.abs(x) < 14 && z > 4 || (Math.abs(x) < 10 && z < -26)) return null;
      // leaves blow up against the walls and the curb
      const wall = Math.min(x + 30, 40 - z, z + 40, Math.abs(x - 21.6));
      return { y: 0, grass: 0, leaves: 0.012 + 0.35 * Math.exp(-wall * 1.6) + under(x, z) * 0.35 };
    }
    {
      const edge = Math.max(-30.5 - x, x - 34.5, Math.abs(z) - 40.5);
      return { y: FIELD_Y, grass: 1, leaves: 0.05 + under(x, z) * 0.5, verge: Math.max(0, 1 - edge * 0.3) };
    }
  };
  const scatter = new Scatter(planting.over(ground));
  scene.add(scatter.group);

  return {
    scene,
    sky,
    tour: [[27.6, 1.7, 34], [27.6, 1.7, 14], [27.6, 1.7, -8], [26, 1.8, -24], [16, 2, -30], [4, 2.2, -22], [-10, 2, -6], [-4, 2, 4]],
    layers: [['grass, leaves and flowers', scatter.group], ['planting', planting.group], ['trees and bushes', forest.group]],
    busy: () => (scatter.planted > 1200 ? `planted ${scatter.planted} grass cells` : ''),
    frame(focus, camera, time) {
      sky.follow(focus, camera);
      planting.update(camera, time);
      forest.update(camera, time);
      scatter.update(camera, time, focus);
    },
  };
}

/** Campus-lawn planting: specimen trees near the walls, denser woods beyond. */
function parkTrees(): TreeSpec[] {
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: TreeSpec[] = [
    
    { x: -35.5, y: FIELD_Y, z: 22, height: 16, kind: 'oak' }, { x: -36, y: FIELD_Y, z: -2, height: 14, kind: 'maple' }, { x: -35, y: FIELD_Y, z: -24, height: 17, kind: 'elm' },
    { x: -17, y: FIELD_Y, z: -46, height: 16, kind: 'maple' }, { x: 3, y: FIELD_Y, z: -48, height: 18, kind: 'maple' }, { x: 20, y: FIELD_Y, z: -46.5, height: 12, kind: 'birch' }, { x: 24, y: FIELD_Y, z: -48, height: 13.5, kind: 'birch' },
    { x: -8, y: FIELD_Y, z: 47, height: 16, kind: 'oak' }, { x: 14, y: FIELD_Y, z: 48, height: 14, kind: 'maple' },
  ];
  // the walk: two staggered rows that meet overhead
  for (let i = 0; i < 7; i++) {
    out.push({ x: 30.6 + rnd() * 0.5, y: 0, z: 36 - i * 11.5 + rnd(), kind: 'street', height: 10.5 + rnd() * 2 });
    out.push({ x: 24.5 - rnd() * 0.4, y: 0, z: 30.5 - i * 11.5 + rnd(), kind: 'street', height: 9.5 + rnd() * 2 });
  }
  const kinds: TreeKind[] = ['maple', 'maple', 'maple', 'oak', 'oak', 'elm', 'birch', 'conifer', 'conifer'];
  const tooClose = (x: number, z: number, r: number) => out.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < r * r);
  for (let tries = 0; tries < 9000 && out.length < 760; tries++) {
    const a = rnd() * Math.PI * 2, d = 62 + rnd() ** 0.8 * 300;
    const x = 2 + Math.cos(a) * d, z = Math.sin(a) * d;
    // open lawns between, thickening into woods
    const grove = Math.sin(x * 0.021 + 1) * Math.cos(z * 0.024) + Math.sin((x + z) * 0.011) * 0.6;
    if (grove < 0.75 - d * 0.0045 || tooClose(x, z, d > 170 ? 5.5 : 8)) continue;
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    out.push({ x, y: FIELD_Y - 0.05, z, kind, height: (kind === 'conifer' ? 13 : kind === 'birch' ? 9 : 11) + rnd() * 9 });
  }
  return out;
}

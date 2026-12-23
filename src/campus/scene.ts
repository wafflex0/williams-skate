import * as THREE from 'three';
import { Planting } from '../art/planting';
import { Scatter } from '../art/scatter';
import { buildSky } from '../art/sky';
import { Forest } from '../art/trees';
import type { World } from '../scene';
import type { CampusLevel } from '../world/campus';
import { Cover } from './cover';
import { Furniture } from './furniture';
import { campusTrees } from './trees';
import { plantingZones } from './zones';

/** The campus dressed for a sunny October afternoon: the mapped world, plus sky, trees, grass and planting. */
export function buildCampus(renderer: THREE.WebGLRenderer, level: CampusLevel): World {
  const scene = new THREE.Scene();
  const sky = buildSky(scene, renderer, { hills: false }); // the hills are the real ones
  (scene.fog as THREE.FogExp2).density = 0.0009;
  scene.add(level.scenery!);

  const cover = new Cover(level);
  const planting = new Planting(plantingZones(level, cover), (x, z) => level.ground.heightAt(x, z));
  const forest = new Forest(renderer, [...campusTrees(level), ...planting.shrubs]);
  const scatter = new Scatter(cover.at);
  const furniture = new Furniture(level, cover);
  scene.add(planting.group, forest.group, scatter.group, furniture.group);

  return {
    scene,
    sky,
    // through Hopkins Hall Drive and past the chapel
    tour: ([[34, 72], [39, 46], [45, 20], [53, -8], [58, -20]] as const).map(([x, z]) => [x, level.ground.heightAt(x, z) + 1.7, z]),
    layers: [['grass, leaves and flowers', scatter.group], ['planting', planting.group], ['trees and bushes', forest.group], ['furniture', furniture.group]],
    busy: () => (scatter.planted > 1200 ? `planted ${scatter.planted} grass cells` : ''),
    frame(focus, camera, time) {
      sky.follow(focus, camera);
      planting.update(camera, time);
      forest.update(camera, time);
      furniture.update(camera);
      scatter.update(camera, time, focus);
    },
  };
}

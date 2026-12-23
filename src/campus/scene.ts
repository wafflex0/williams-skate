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
    dressing: [planting.group, forest.group, scatter.group, furniture.group],
    frame(focus, camera, time) {
      sky.follow(focus, camera);
      planting.update(camera, time);
      forest.update(camera, time);
      furniture.update(camera);
      scatter.update(camera, time, focus);
    },
  };
}

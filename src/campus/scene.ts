import * as THREE from 'three';
import { bakeFarShadows } from '../art/farShadow';
import { Planting, type Zone } from '../art/planting';
import { Scatter } from '../art/scatter';
import { buildSky } from '../art/sky';
import { Forest } from '../art/trees';
import { HEDGE } from '../world/planting';
import type { World } from '../scene';
import type { CampusLevel } from '../world/campus';
import { Cover } from './cover';
import { Furniture } from './furniture';
import { clearShrubs, roomFor } from './clearance';

/** Ground that gets far shadows: the campus and Spring Street, opposite corners. */
const CORE: [number, number, number][] = [[-720, 0, -860], [520, 0, 680]];

/** The campus dressed for a sunny October afternoon: the mapped world, plus sky, trees, grass and planting. */
export function buildCampus(renderer: THREE.WebGLRenderer, level: CampusLevel): World {
  const scene = new THREE.Scene();
  const sky = buildSky(scene, renderer, { hills: false }); // the hills are the real ones
  (scene.fog as THREE.FogExp2).density = 0.0009;
  scene.add(level.scenery!);
  const shells: THREE.BufferGeometry[] = [];
  level.scenery!.traverse((o) => { if (o.name === 'caster') shells.push((o as THREE.Mesh).geometry); });
  const h = level.ground.heights.reduce((a, y) => (y > -140 ? Math.max(a, y) : a), -140);
  bakeFarShadows(renderer, new THREE.Box3(new THREE.Vector3(...CORE[0]).setY(-30), new THREE.Vector3(...CORE[1]).setY(Math.min(40, h))), shells,
    level.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, radius: Math.max(1, t.crown), height: t.height, cone: t.kind === 'conifer' })));

  const cover = new Cover(level);
  // Fallen leaves lie on the lawns under the trees, painted into the ground itself
  level.scenery!.traverse((o) => {
    if (o.name !== 'grass') return;
    const g = (o as THREE.Mesh).geometry, p = g.getAttribute('position'), leaves = new Uint8Array(p.count * 2);
    for (let i = 0; i < p.count; i++) leaves[i * 2 + 1] = 255 * cover.leavesAt(p.getX(i), p.getZ(i));
    g.setAttribute('aBlend', new THREE.BufferAttribute(leaves, 2, true));
  });
  // Bushes, beds, ferns and hedges in the areas set aside for them; the long grass comes with `cover`
  const zones = Object.values(level.planting?.tiles ?? {}).flatMap((t) => t.areas.map((a): Zone => ({ kind: a.class, outline: a.p, height: HEDGE, shade: 0.35 })));
  const planting = new Planting(zones, (x, z) => level.ground.heightAt(x, z), (x, z, r) => roomFor(level.hard, x, z, r));
  const forest = new Forest(renderer, [...level.treeModels, ...clearShrubs(planting.shrubs, level.hard)]);
  const scatter = new Scatter(cover.at);
  const furniture = new Furniture(level, cover);
  scene.add(planting.group, forest.group, scatter.group, furniture.group);

  return {
    scene,
    sky,
    benches: furniture.benches,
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

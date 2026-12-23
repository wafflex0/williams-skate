import * as THREE from 'three';
import { surface } from './art/materials';
import { buildPark } from './art/parkMesh';
import { Scatter, type Ground } from './art/scatter';
import { buildSky, type SkyRig } from './art/sky';
import { crownRadius, Forest, type TreeKind, type TreeSpec } from './art/trees';

export interface World {
  scene: THREE.Scene;
  sky: SkyRig;
  /** Call once per frame before drawing. */
  frame(focus: THREE.Vector3, camera: THREE.PerspectiveCamera, time?: number): void;
}

const FIELD_Y = -0.15; // lawn around the walled park

/** The test park in its surroundings. The look itself lives in src/art/. */
export function buildScene(renderer: THREE.WebGLRenderer): World {
  const scene = new THREE.Scene();
  const sky = buildSky(scene, renderer, { hillBase: FIELD_Y });
  scene.add(buildPark());

  const lawn = surface('grass', { litter: 0.34 });
  const field = new THREE.Mesh(new THREE.RingGeometry(0.1, 760, 96, 8).rotateX(-Math.PI / 2), lawn);
  field.position.y = FIELD_Y;
  field.receiveShadow = true;
  scene.add(field);

  const trees = parkTrees();
  const forest = new Forest(renderer, trees);
  scene.add(forest.group);

  const near = trees.filter((t) => Math.hypot(t.x, t.z) < 90);
  const under = (x: number, z: number) => {
    let k = 0;
    for (const t of near) k = Math.max(k, 1 - Math.hypot(t.x - x, t.z - z) / (crownRadius(t.kind ?? 'maple', t.height) * 1.8));
    return t0(k);
  };
  const t0 = (k: number) => Math.max(0, k);
  const ground = (x: number, z: number): Ground | null => {
    if (x > 22.2 && x < 33.9 && Math.abs(z) < 39.9) return { y: 0, grass: 1, leaves: 0.10 + under(x, z) * 0.9 };
    if (x > -30.5 && x < 34.5 && Math.abs(z) < 40.5) {
      if (Math.abs(x) < 14 && z > 4 || (Math.abs(x) < 10 && z < -26)) return null;
      // leaves blow up against the walls and the curb
      const wall = Math.min(x + 30, 40 - z, z + 40, Math.abs(x - 21.6));
      return { y: 0, grass: 0, leaves: 0.012 + 0.35 * Math.exp(-wall * 1.6) + under(x, z) * 0.35 };
    }
    return { y: FIELD_Y, grass: 1, leaves: 0.10 + under(x, z) * 0.9 };
  };
  const scatter = new Scatter(ground);
  scene.add(scatter.group);

  return {
    scene,
    sky,
    frame(focus, camera, time) {
      sky.follow(focus, camera);
      forest.update(camera, time);
      scatter.update(camera, time);
    },
  };
}

/** Campus-lawn planting: specimen trees near the walls, denser woods beyond. */
function parkTrees(): TreeSpec[] {
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: TreeSpec[] = [
    { x: 38.5, y: FIELD_Y, z: 14, height: 15, kind: 'maple' }, { x: 39.5, y: FIELD_Y, z: -7, height: 17, kind: 'maple' }, { x: 38, y: FIELD_Y, z: -26, height: 13, kind: 'elm' },
    { x: -35.5, y: FIELD_Y, z: 22, height: 16, kind: 'oak' }, { x: -36, y: FIELD_Y, z: -2, height: 14, kind: 'maple' }, { x: -35, y: FIELD_Y, z: -24, height: 17, kind: 'elm' },
    { x: -17, y: FIELD_Y, z: -46, height: 16, kind: 'maple' }, { x: 3, y: FIELD_Y, z: -48, height: 18, kind: 'maple' }, { x: 20, y: FIELD_Y, z: -46.5, height: 12, kind: 'birch' }, { x: 24, y: FIELD_Y, z: -48, height: 13.5, kind: 'birch' },
    { x: -8, y: FIELD_Y, z: 47, height: 16, kind: 'oak' }, { x: 14, y: FIELD_Y, z: 48, height: 14, kind: 'maple' },
  ];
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

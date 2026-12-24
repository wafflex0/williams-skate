import { Vector3 } from 'three';
import type { Post } from '../level';
import { MeshBuilder } from './geometry';
import type { CampusGround } from './ground';

/**
 * REAL THINGS IN THEIR REAL PLACES, in game metres (x east, z south).
 * Evidence: "photo" is the MassGIS aerial photo of spring 2025 at 15 cm, "lidar" the USGS flight of spring 2024.
 * Places from the photo are good to about 0.3 m. The flagpole belongs to the model of Chapin Hall; the marble blocks beside it are in tools/raw/ortho_edits.json.
 */

/** Photo and lidar (heights 0.5 to 1.8 m): "Eyes" by Louise Bourgeois on the lawn north of Lawrence Hall, stone eyes one can sit on. Middle, diameter, facing. The shape is our own, much simplified. */
export const EYES: [x: number, z: number, size: number, facing: number][] = [
  [71.6, 113.5, 1.0, 1.0], [73.6, 116.2, 1.0, 1.0], [66.7, 126.6, 1.9, 1.8], [68.0, 128.6, 1.9, 1.8], [83.6, 134.5, 1.3, 3.0], [85.9, 136.1, 1.4, 3.0], [86.8, 117.0, 1.2, 3.8],
];
/** Lidar, and a pole's shadow in the photo at the same place: lamp posts and other posts of that size. The last three from the photo alone. Height in metres. */
export const LAMPS: [x: number, z: number, height: number][] = [
  [-152.5, 210.4, 3.6], [-148.6, 220.8, 4.5], [-162.0, 247.8, 3.8], [-296.1, -320.1, 3.5], [-250.1, 279.9, 3.7], [-306.5, 426.8, 3.9], [-9.3, 57.6, 5.1], [-185.0, 242.2, 3.7], [-155.4, 195.7, 3.8],
  [-290.9, -55.7, 3.9], [-165.4, -158.2, 3.8], [-179.0, -161.0, 3.6], [-271.7, 158.8, 3.9], [-152.8, 235.1, 4.2], [-166.5, 251.1, 4.5], [-143.1, 241.4, 3.9], [-66.4, 219.8, 4.9], [-170.7, 270.8, 4.3],
  [21.2, 437.6, 4.6], [-151.4, 191.8, 4.9], [-150.0, 227.5, 4.5], [-16.5, 66.8, 5.0], [-137.8, 174.2, 3.4], [-248.5, 197.6, 3.6], [-12.4, 424.5, 4.8], [-141.6, 397.1, 4.3], [180.9, 467.3, 4.7],
  [-131.7, 182.2, 3.3], [216.9, 478.6, 4.5], [-151.6, 205.3, 4.2], [228.6, 422.3, 3.6], [-263.3, 244.7, 3.5], [-248.1, -179.2, 4.0], [-54.2, 427.3, 4.5], [-145.2, 190.4, 4.4],
  [-42.5, -145.3, 4.0], [-49.7, -118.3, 4.0], [-53.8, -102.0, 4.0],
];

/** The stone eyes to draw, and round stones to stop at. */
export function objects(g: CampusGround): { stone: MeshBuilder; posts: Post[] } {
  const stone = new MeshBuilder(), posts: Post[] = [];
  for (const [x, z, size, facing] of EYES) {
    if (!g.has(x, z)) continue;
    const R = size / 2, y = g.heightAt(x, z) + R * 0.72, tilt = 0.45;
    const d = new Vector3(Math.sin(facing) * Math.cos(tilt), Math.sin(tilt), Math.cos(facing) * Math.cos(tilt)), u = new Vector3(Math.cos(facing), 0, -Math.sin(facing)), v = new Vector3().crossVectors(d, u);
    // Turned about the line of sight: ball, a groove round the iris, a raised pupil. Radius and distance along the line, in radii.
    const outline: [number, number, number][] = [[0, 1.06, 0.08], [0.2, 1.04, 0.08], [0.22, 0.92, 0.08], [0.46, 0.88, 0.42], [0.48, 0.78, 0.1], [0.55, 0.835, 0.2]];
    for (let i = 1; i <= 9; i++) { const a = 0.58 + (i / 9) * (Math.PI - 0.58); outline.push([Math.sin(a), Math.cos(a), 0.2]); }
    const N = 20, at = (r: number, h: number, s: number) => new Vector3(x, y, z).addScaledVector(d, h * R).addScaledVector(u, Math.cos((s / N) * 6.2832) * r * R).addScaledVector(v, Math.sin((s / N) * 6.2832) * r * R);
    for (let i = 1; i < outline.length; i++) {
      const [r0, h0, c] = outline[i - 1], [r1, h1] = outline[i];
      stone.tint = [c, c, c * 1.05];
      for (let s = 0; s < N; s++) {
        const p = [at(r0, h0, s), at(r1, h1, s), at(r1, h1, s + 1), at(r0, h0, s + 1)];
        const turn = (h0 - h1), rise = r1 - r0, l = Math.hypot(turn, rise) || 1, n = (e: number) => new Vector3().addScaledVector(d, rise / l).addScaledVector(u, (Math.cos((e / N) * 6.2832) * turn) / l).addScaledVector(v, (Math.sin((e / N) * 6.2832) * turn) / l);
        const ids = p.map((q, j) => { const m = n(j === 0 || j === 1 ? s : s + 1); return stone.vertex(q.x, q.y, q.z, m.x, m.y, m.z, (s / N) * 3, i * 0.2); });
        const out = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).dot(n(s + 0.5)) >= 0 && r0 > 0 || r0 === 0 && p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).dot(d) >= 0;
        stone.indices.push(...(out ? [ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]] : [ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]]));
      }
    }
    posts.push({ x, y: g.heightAt(x, z) - 0.3, z, radius: R * 0.92, height: size * 0.8 + 0.3 });
  }
  return { stone, posts };
}

import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Bench } from './students';

/** Plain slatted benches, all in one call. They face +z. */
export function benchMesh(benches: readonly Bench[]): InstancedMesh {
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, tilt = 0) => new BoxGeometry(w, h, l).rotateX(tilt).translate(x, y, z);
  const parts = [
    ...[-0.17, -0.055, 0.06, 0.175].map((z) => box(1.7, 0.035, 0.095, 0, 0.435, z)),
    ...[0.58, 0.7, 0.82].map((y, i) => box(1.7, 0.09, 0.03, 0, y, -0.25 - i * 0.028, -0.22)),
    ...[-0.7, 0.7].flatMap((x) => [box(0.05, 0.43, 0.05, x, 0.215, 0.17), box(0.05, 0.9, 0.05, x, 0.43, -0.26, -0.13), box(0.05, 0.04, 0.46, x, 0.4, -0.03)]),
  ];
  const mesh = new InstancedMesh(mergeGeometries(parts)!, new MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.8 }), Math.max(1, benches.length));
  mesh.count = benches.length;
  const q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), m = new Matrix4();
  benches.forEach((b, i) => mesh.setMatrixAt(i, m.compose(new Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), one)));
  mesh.computeBoundingSphere();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'benches';
  return mesh;
}

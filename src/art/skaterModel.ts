import * as THREE from 'three';
import { loadBinary, loadTexture } from './assets';
import { packed } from './packed';

/**
 * The visible human: a skinned mesh whose bones all have an identity rest rotation
 * (left = +x, up = +y, front = +z), driven directly from the joint positions that
 * rider.ts animates. Bone lengths always stay the model's own: limbs are solved
 * again here, so nothing stretches, not even in a crash.
 */
interface BoneInfo { name: string; parent: number; rest: [number, number, number] }
interface Header { v: number; body: number; head: number; min: number[]; max: number[]; bones: BoneInfo[] }

let data: { head: Header; geo: THREE.BufferGeometry; mats: THREE.Material[] };

export async function loadSkater() {
  const [bin, bc, bn, hc, hn] = await Promise.all([
    loadBinary('skater.bin'), loadTexture('skater_body.webp', true), loadTexture('skater_body_n.jpg', false),
    loadTexture('skater_head.webp', true), loadTexture('skater_head_n.jpg', false),
  ]);
  const len = new DataView(bin).getUint32(0, true);
  const head: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, len)));
  let at = 4 + len;
  const V = head.v;
  const q = new Uint16Array(bin, at, V * 4); at += V * 8;
  const uv = new Uint16Array(bin, at, V * 2); at += V * 4;
  const n = new Int8Array(bin, at, V * 4); at += V * 4;
  const si = new Uint8Array(bin, at, V * 4); at += V * 4;
  const sw = new Uint8Array(bin, at, V * 4); at += V * 4;
  const idx = new Uint16Array(bin, at, head.body + head.head);
  const p = new Float32Array(V * 3), nn = new Float32Array(V * 3);
  for (let i = 0; i < V; i++) for (let c = 0; c < 3; c++) {
    p[i * 3 + c] = head.min[c] + (q[i * 4 + c] / 65535) * (head.max[c] - head.min[c]);
    nn[i * 3 + c] = n[i * 4 + c] / 127;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.addGroup(0, head.body, 0);
  geo.addGroup(head.body, head.head, 1);
  data = { head, geo, mats: [packed(bc, bn, { normalScale: new THREE.Vector2(1.3, 1.3) }, { fuzz: 0.5 }), packed(hc, hn, { normalScale: new THREE.Vector2(0.9, 0.9) }, { skin: true })] };
}

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const Y = new V3(0, 1, 0);

/** Rotation that carries the frame (d0, near s0) onto (d1, near s1). */
function turn(d0: THREE.Vector3, s0: THREE.Vector3, d1: THREE.Vector3, s1: THREE.Vector3): THREE.Quaternion {
  const frame = (d: THREE.Vector3, s: THREE.Vector3) => {
    const x = d.clone().normalize();
    const z = x.clone().cross(s).normalize();
    return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z);
  };
  return new Q().setFromRotationMatrix(frame(d1, s1).multiply(frame(d0, s0).transpose()));
}
/** Rotation with x as left and y near up. */
export function facing(left: THREE.Vector3, up: THREE.Vector3): THREE.Quaternion {
  const x = left.clone().normalize();
  const z = x.clone().cross(up).normalize();
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
}

export interface SkaterPose {
  hip: THREE.Vector3; hipL: THREE.Vector3; hipR: THREE.Vector3; chest: THREE.Vector3; neck: THREE.Vector3; head: THREE.Vector3;
  shL: THREE.Vector3; shR: THREE.Vector3; elL: THREE.Vector3; elR: THREE.Vector3; haL: THREE.Vector3; haR: THREE.Vector3;
  kneeL: THREE.Vector3; kneeR: THREE.Vector3; footL: THREE.Vector3; footR: THREE.Vector3;
}
export interface SkaterStyle {
  /** Shoe rotations; null lets the foot follow the shin (crash). */
  feet: { L: THREE.Quaternion; R: THREE.Quaternion } | null;
  toes?: { L: number; R: number };
  look: THREE.Quaternion | null;
  curl: number;                                  // 0 open hand, 1 fist
  reach?: { L?: boolean; R?: boolean };          // hand must land exactly on its target (grabs)
}

export class SkaterModel {
  readonly group = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private rest: THREE.Vector3[];
  private id: Record<string, number> = {};

  constructor() {
    const { head, geo, mats } = data;
    this.rest = head.bones.map((b) => new V3(...b.rest));
    this.bones = head.bones.map((b, i) => { this.id[b.name] = i; const o = new THREE.Bone(); o.name = b.name; o.position.copy(this.rest[i]); this.group.add(o); return o; });
    this.mesh = new THREE.SkinnedMesh(geo, mats);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
    const skeleton = new THREE.Skeleton(this.bones, this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z)));
    this.mesh.bind(skeleton, new THREE.Matrix4());
  }

  /** Place a bone rigidly on another one, then give it its own rotation. */
  private hang(name: string, parent: string, q: THREE.Quaternion) {
    const i = this.id[name], p = this.id[parent];
    const b = this.bones[i], a = this.bones[p];
    b.position.copy(this.rest[i]).sub(this.rest[p]).applyQuaternion(a.quaternion).add(a.position);
    b.quaternion.copy(q);
    return b;
  }
  private limb(upper: string, lower: string, end: string, parent: string, target: THREE.Vector3, pole: THREE.Vector3, restPole: THREE.Vector3) {
    const [iu, il, ie] = [this.id[upper], this.id[lower], this.id[end]];
    const u = this.hang(upper, parent, this.bones[this.id[parent]].quaternion);
    const a = u.position;
    const d1 = this.rest[il].clone().sub(this.rest[iu]), d2 = this.rest[ie].clone().sub(this.rest[il]);
    const l1 = d1.length(), l2 = d2.length();
    const dir = target.clone().sub(a);
    const len = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.997);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (side.lengthSq() < 1e-6) side.set(0.1, 0, 1).addScaledVector(dir, -dir.z);
    side.normalize();
    const joint = a.clone().addScaledVector(dir, x).addScaledVector(side, h);
    const tip = a.clone().addScaledVector(dir, len);
    u.quaternion.copy(turn(d1, restPole, joint.clone().sub(a), side));
    const lo = this.bones[il];
    lo.position.copy(joint);
    lo.quaternion.copy(turn(d2, restPole, tip.clone().sub(joint), side));
    this.bones[ie].position.copy(tip);
    return lo;
  }

  apply(P: SkaterPose, st: SkaterStyle) {
    const B = (n: string) => this.bones[this.id[n]];
    // ---- trunk: hips and shoulders set the two ends, the spine shares the bend
    const spine = P.neck.clone().sub(P.hip).normalize();
    const hipLeft = P.hipL.clone().sub(P.hipR);
    const qHip = facing(hipLeft, Y.clone().lerp(spine, st.look ? 0.55 : 1).normalize());
    const qChest = facing(P.shL.clone().sub(P.shR), spine);
    const pelvis = B('Pelvis');
    pelvis.position.copy(P.hipL).add(P.hipR).multiplyScalar(0.5);
    pelvis.quaternion.copy(qHip);
    this.hang('Spine', 'Pelvis', qHip.clone().slerp(qChest, 0.3));
    this.hang('Spine1', 'Spine', qHip.clone().slerp(qChest, 0.7));
    this.hang('Spine2', 'Spine1', qChest);
    const qHead = st.look ?? facing(P.shL.clone().sub(P.shR), P.head.clone().sub(P.neck));
    const qNeck = qChest.clone().slerp(qHead, 0.4);
    this.hang('Neck', 'Spine2', qNeck);
    this.hang('Head', 'Neck', qChest.clone().slerp(qHead, 0.92));

    for (const s of ['L', 'R'] as const) {
      const sign = s === 'L' ? 1 : -1;
      // ---- arms
      const sh = P[`sh${s}`], ha = P[`ha${s}`], el = P[`el${s}`];
      const lift = THREE.MathUtils.clamp((ha.y - sh.y + 0.25) * 0.5, 0, 0.3);
      const qc = qChest.clone().multiply(new Q().setFromAxisAngle(new V3(0, 0, 1), sign * lift));
      const clav = this.hang(`${s}_Clavicle`, 'Spine2', qc);
      const shoulder = this.rest[this.id[`${s}_UpperArm`]].clone().sub(this.rest[this.id[`${s}_Clavicle`]]).applyQuaternion(qc).add(clav.position);
      const target = st.reach?.[s] ? ha.clone() : ha.clone().sub(sh).add(shoulder);
      const pole = el.clone().sub(sh.clone().lerp(ha, 0.5));
      const fore = this.limb(`${s}_UpperArm`, `${s}_Forearm`, `${s}_Hand`, `${s}_Clavicle`, target, pole, new V3(sign * 0.25, 0, -1));
      const hand = B(`${s}_Hand`);
      hand.quaternion.copy(fore.quaternion);
      this.fingers(s, st.curl);
      // ---- legs
      const foot = P[`foot${s}`], knee = P[`knee${s}`], hj = P[`hip${s}`];
      const kp = knee.clone().sub(hj.clone().lerp(foot, 0.5));
      const calf = this.limb(`${s}_Thigh`, `${s}_Calf`, `${s}_Foot`, 'Pelvis', foot, kp, new V3(sign * 0.08, 0, 1));
      const qf = st.feet?.[s] ?? calf.quaternion;
      B(`${s}_Foot`).quaternion.copy(qf);
      this.hang(`${s}_Toe0`, `${s}_Foot`, qf.clone().multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), -(st.toes?.[s] ?? 0))));
    }
  }

  private fingers(s: 'L' | 'R', curl: number) {
    const R = (n: string) => this.rest[this.id[`${s}_${n}`]];
    const sign = s === 'L' ? 1 : -1;
    const across = R('Finger1').clone().sub(R('Finger4')).normalize();
    // Curl toward the palm, which faces the body in the rest pose.
    const way = across.clone().cross(R('Finger21').clone().sub(R('Finger2'))).x * sign < 0 ? 1 : -1;
    for (let f = 0; f < 5; f++) {
      const thumb = f === 0;
      const axis = across.clone().multiplyScalar(way);
      let q = this.bones[this.id[`${s}_Hand`]].quaternion.clone();
      let parent = `${s}_Hand`;
      for (const part of ['', '1', '2']) {
        const bend = thumb ? 0.12 + curl * 0.25 : (part === '' ? 0.18 : 0.30) + curl * (part === '' ? 0.7 : 0.9) + (f - 1) * 0.05;
        q = q.clone().multiply(new Q().setFromAxisAngle(axis, bend));
        const name = `${s}_Finger${f}${part}`;
        this.hang(name, parent, q);
        parent = name;
      }
    }
  }
}

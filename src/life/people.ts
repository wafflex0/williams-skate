import {
  BufferAttribute, BufferGeometry, DataTexture, DataUtils, DoubleSide, DynamicDrawUsage, Group, HalfFloatType, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, Mesh, MeshDepthMaterial, MeshStandardMaterial, Quaternion, RGBAFormat, Vector2, Vector3, type Material, type Texture,
} from 'three';
import { loadPacked, loadPicture } from './assets';
import { CLIPS, PEOPLE_DRAWN, type Clip, type Person } from './students';
import type { View } from './view';

interface ClipInfo { name: Clip; first: number; count: number; fps: number; speed: number; loop: boolean }
interface LodInfo { v: number; i: number; q: number; n: number; uv: number; si: number; sw: number; ix: number }
interface Header { bones: [string, number][]; clips: ClipInfo[]; frames: number; clipsAt: number; bodies: { name: string; height: number; rest: [number, number, number][]; lods: LodInfo[] }[] }

/** Average brightness of each recolourable part, so a new colour comes out as asked. Printed by tools/life/tex.py. */
const looks: Record<string, { top: number; bottom: number; hair: number; skin: [number, number, number] }> = {
  female_17: { top: 0.286, bottom: 0.3, hair: 0.229, skin: [0.83, 0.63, 0.53] },
  female_08: { top: 0.225, bottom: 0.0535, hair: 0.0264, skin: [0.83, 0.63, 0.53] },
  female_12: { top: 0.018, bottom: 0.0294, hair: 0.0465, skin: [0.82, 0.61, 0.52] },
  male_04: { top: 0.0327, bottom: 0.0312, hair: 0.03, skin: [0.58, 0.38, 0.26] },
  male_06: { top: 0.0944, bottom: 0.0211, hair: 0.0515, skin: [0.74, 0.53, 0.43] },
  male_12: { top: 0.0689, bottom: 0.165, hair: 0.0132, skin: [0.43, 0.28, 0.22] },
  male_16: { top: 0.123, bottom: 0.129, hair: 0.307, skin: [0.81, 0.6, 0.48] },
};
/** How many of each body fit in each level of detail, and where each level ends, in metres from the eye. */
const ROOM = [7, 18, 40], FAR = [17, 55, PEOPLE_DRAWN];
const FLOATS = 28, HEAD = 5;

const VERTEX_PARS = /* glsl */`
attribute vec4 skinIndex, skinWeight, iPlace, iBefore, iAnim, iShape, iColour, iMore, iWas;
uniform highp sampler2D tBones;
uniform vec3 uHead;
varying vec3 vTop, vBottom, vSkin, vHair;
varying vec2 vKeep;
mat4 boneAt(float bone, float row) {
  int x = int(bone) * 3, y = int(row);
  return transpose(mat4(texelFetch(tBones, ivec2(x, y), 0), texelFetch(tBones, ivec2(x + 1, y), 0), texelFetch(tBones, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0)));
}
mat4 poseAt(float row) {
  return boneAt(skinIndex.x, row) * skinWeight.x + boneAt(skinIndex.y, row) * skinWeight.y + boneAt(skinIndex.z, row) * skinWeight.z + boneAt(skinIndex.w, row) * skinWeight.w;
}
vec3 unpack(float c) { vec3 k = floor(mod(vec3(c / 65536.0, c / 256.0, c), 256.0)) / 255.0; return pow(k, vec3(2.2)); }
mat3 turn(float yaw) { float s = sin(yaw), c = cos(yaw); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 tilt(vec2 a) { float s = sin(a.x), c = cos(a.x), t = sin(a.y), d = cos(a.y); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c) * mat3(d, t, 0.0, -t, d, 0.0, 0.0, 0.0, 1.0); }
`;
const VERTEX_POSE = /* glsl */`
mat4 pose = poseAt(iAnim.x) * (1.0 - iAnim.z) + poseAt(iAnim.y) * iAnim.z;
float ofHead = dot(vec4(equal(skinIndex, vec4(${HEAD}.0))), skinWeight);
mat3 look = turn(iAnim.w * ofHead), body = tilt(iShape.zw);
mat3 facing = turn(iPlace.w) * body;
`;
const VERTEX_PLACE = /* glsl */`
bool isBag = uv.x > 0.95 && uv.y < 0.06;
vec3 local = (pose * vec4(position, 1.0)).xyz;
if (ofHead > 0.0) { vec3 neck = (boneAt(${HEAD}.0, iAnim.x) * vec4(uHead, 1.0)).xyz; local = neck + look * (local - neck); }
if (isBag && iMore.x < 0.0) local = vec3(0.0, 1.0, 0.0);
local *= vec3(iShape.y, iShape.x, iShape.y);
vec3 transformed = iPlace.xyz + facing * local;
// Where this point was in the last picture: limbs swing much faster than the body moves.
vec3 was = ((poseAt(iWas.x) * (1.0 - iWas.z) + poseAt(iWas.y) * iWas.z) * vec4(position, 1.0)).xyz;
if (ofHead > 0.0) { vec3 neck = (boneAt(${HEAD}.0, iWas.x) * vec4(uHead, 1.0)).xyz; was = neck + turn(iWas.w * ofHead) * (was - neck); }
was = iBefore.xyz + turn(iBefore.w) * (body * (was * vec3(iShape.y, iShape.x, iShape.y)));
#define MOTION_POS was
`;
const FRAGMENT_PARS = /* glsl */`
varying vec3 vTop, vBottom, vSkin, vHair;
varying vec2 vKeep;
uniform sampler2D tParts;
uniform vec3 uBright;
uniform vec3 uSkin;
`;
const FRAGMENT_COLOUR = /* glsl */`
if (vKeep.y < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vKeep.y) discard;
{
  vec3 part = texture2D(tParts, vMapUv).rgb, was = diffuseColor.rgb;
  float light = dot(was, vec3(0.2126, 0.7152, 0.0722));
  if (vMapUv.x > 0.95 && vMapUv.y < 0.06) diffuseColor.rgb = vTop;
  else {
    bool face = vMapUv.y < 0.3333;
    diffuseColor.rgb = mix(diffuseColor.rgb, was * vSkin / uSkin, part.b);
    if (face) diffuseColor.rgb = mix(diffuseColor.rgb, vHair * clamp(light / uBright.z, 0.15, 2.6), part.r * (1.0 - part.b));
    else {
      if (vKeep.x > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vTop * clamp(light / uBright.x, 0.2, 2.2), part.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, vBottom * clamp(light / uBright.y, 0.25, 2.2), part.g);
    }
  }
}
`;

/** Draws every student: one call per body and level of detail, all posed on the graphics card. */
export class PeopleView {
  readonly group = new Group();
  private readonly sets: { mesh: Mesh<InstancedBufferGeometry>; data: Float32Array; buffer: InstancedInterleavedBuffer; room: number }[][] = [];
  private readonly clips: Record<Clip, ClipInfo>;
  private readonly frames: number;
  private readonly owned: { dispose(): void }[] = [];
  private frame = 0;
  /** Drawn in the last frame. */
  drawn = 0;

  static async load(): Promise<PeopleView> {
    const names = Object.keys(looks);
    const [bin, ...pictures] = await Promise.all([loadPacked('people.bin.gz'), ...names.flatMap((n) => [loadPicture(`${n}.webp`, true), loadPicture(`${n}_n.webp`, false), loadPicture(`${n}_m.webp`, false)])]);
    return new PeopleView(bin, names, pictures);
  }

  private constructor(bin: ArrayBuffer, names: string[], pictures: Texture[]) {
    const len = new DataView(bin).getUint32(0, true), at = 4 + len;
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, len))) as Header;
    this.frames = head.frames;
    this.clips = Object.fromEntries(head.clips.map((c) => [c.name, c])) as Record<Clip, ClipInfo>;
    for (const c of CLIPS) if (!this.clips[c]) throw new Error(`Missing motion ${c}`);
    const bones = this.boneTexture(head, new Int16Array(bin, at + head.clipsAt, head.frames * (head.bones.length * 4 + 4)));
    this.group.name = 'students';
    head.bodies.forEach((b, i) => {
      const [map, normalMap, parts] = pictures.slice(i * 3, i * 3 + 3), look = looks[names[i]];
      const uniforms = {
        tBones: { value: bones }, uHead: { value: new Vector3(...b.rest[HEAD]) }, tParts: { value: parts },
        uBright: { value: new Vector3(look.top, look.bottom, look.hair) }, uSkin: { value: new Vector3(...look.skin.map((c) => c ** 2.2)) },
      };
      const material = new MeshStandardMaterial({ map, normalMap, normalScale: new Vector2(0.9, 0.9), roughness: 0.86, alphaTest: 0.45, side: DoubleSide });
      material.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
          .replace('#include <beginnormal_vertex>', `${VERTEX_POSE}\nvec3 objectNormal = facing * look * (mat3(pose) * normal);`)
          .replace('#include <begin_vertex>', `${VERTEX_PLACE}\nbool bagged = isBag; vTop = unpack(bagged ? max(iMore.x, 0.0) : max(iColour.x, 0.0)); vBottom = unpack(iColour.y); vSkin = unpack(iColour.z); vHair = unpack(iColour.w); vKeep = vec2(iColour.x < 0.0 ? 0.0 : 1.0, iMore.y);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`).replace('#include <map_fragment>', `#include <map_fragment>\n${FRAGMENT_COLOUR}`);
      };
      material.customProgramCacheKey = () => 'student';
      const depth = new MeshDepthMaterial({ side: DoubleSide });
      depth.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`).replace('#include <begin_vertex>', `${VERTEX_POSE}\n${VERTEX_PLACE}`);
      };
      depth.customProgramCacheKey = () => 'student-shadow';
      this.owned.push(material, depth, map, normalMap, parts);
      this.sets.push(b.lods.map((l, k) => this.level(bin, at, l, ROOM[k], material, k < 2 ? depth : null, `student ${i} ${k}`)));
    });
    this.owned.push(bones);
  }

  /** Bone matrices of every frame for every body, three texels each, feet on the ground. */
  private boneTexture(head: Header, q: Int16Array): DataTexture {
    const B = head.bones.length, step = B * 4 + 4, F = head.frames, W = B * 3;
    const out = new Uint16Array(W * F * head.bodies.length * 4), half = DataUtils.toHalfFloat;
    const Q = head.bones.map(() => new Quaternion()), P = head.bones.map(() => new Vector3()), o = new Vector3();
    const id = (n: string) => head.bones.findIndex((b) => b[0] === n);
    const feet = [id('L_Foot'), id('R_Foot'), id('L_Toe0'), id('R_Toe0')];
    const sit = head.clips.filter((c) => c.name.startsWith('sit'));
    head.bodies.forEach((body, n) => {
      const rest = body.rest;
      for (let f = 0; f < F; f++) {
        const a = f * step;
        for (let b = 0; b < B; b++) {
          const i = a + 4 + b * 4;
          Q[b].set(q[i] / 32767, q[i + 1] / 32767, q[i + 2] / 32767, q[i + 3] / 32767).normalize();
          const p = head.bones[b][1];
          if (p < 0) P[b].set(q[a] / 8192, q[a + 1] / 8192, q[a + 2] / 8192);
          else P[b].set(rest[b][0] - rest[p][0], rest[b][1] - rest[p][1], rest[b][2] - rest[p][2]).applyQuaternion(Q[p]).add(P[p]);
        }
        let drop = Infinity;
        for (const j of feet) drop = Math.min(drop, P[j].y - rest[j][1]);
        const seated = sit.some((c) => f >= c.first && f < c.first + c.count);
        const sx = seated ? P[0].x : 0, sz = seated ? P[0].z : 0; // sit with the hips over the seat
        for (let b = 0; b < B; b++) {
          const { x, y, z, w } = Q[b], r = rest[b];
          const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
          o.set(P[b].x - sx, P[b].y - drop, P[b].z - sz);
          const t = [o.x - m[0] * r[0] - m[1] * r[1] - m[2] * r[2], o.y - m[3] * r[0] - m[4] * r[1] - m[5] * r[2], o.z - m[6] * r[0] - m[7] * r[1] - m[8] * r[2]];
          const d = ((n * F + f) * W + b * 3) * 4;
          for (let k = 0; k < 3; k++) { for (let c = 0; c < 3; c++) out[d + k * 4 + c] = half(m[k * 3 + c]); out[d + k * 4 + 3] = half(t[k]); }
        }
      }
    });
    const t = new DataTexture(out, W, F * head.bodies.length, RGBAFormat, HalfFloatType);
    t.needsUpdate = true;
    return t;
  }

  private level(bin: ArrayBuffer, at: number, l: LodInfo, room: number, material: Material, depth: Material | null, name: string) {
    const g = new InstancedBufferGeometry(), q = new Uint16Array(bin, at + l.q, l.v * 4), p = new Float32Array(l.v * 3);
    for (let i = 0; i < l.v; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = (q[i * 4 + k] / 65535) * 3.2 - 1.2;
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, at + l.n, l.v * 4), 4, true));
    g.setAttribute('uv', new BufferAttribute(new Uint16Array(bin, at + l.uv, l.v * 2), 2, true));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bin, at + l.si, l.v * 4), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(bin, at + l.sw, l.v * 4), 4, true));
    g.setIndex(new BufferAttribute(new Uint16Array(bin, at + l.ix, l.i), 1));
    const data = new Float32Array(room * FLOATS), buffer = new InstancedInterleavedBuffer(data, FLOATS, 1);
    buffer.setUsage(DynamicDrawUsage);
    ['iPlace', 'iBefore', 'iAnim', 'iShape', 'iColour', 'iMore', 'iWas'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.instanceCount = 0;
    const mesh = new Mesh(g, material);
    mesh.name = name;
    mesh.frustumCulled = false; // each person is checked in update()
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    if (depth) { mesh.castShadow = true; mesh.customDepthMaterial = depth; }
    this.group.add(mesh);
    this.owned.push(g as BufferGeometry);
    return { mesh, data, buffer, room };
  }

  private row(c: Clip, time: number, body: number): number {
    const k = this.clips[c], n = k.count - 1, f = time * k.fps;
    return body * this.frames + k.first + (k.loop ? f - Math.floor(f / n) * n : Math.min(f, n - 0.001));
  }

  update(people: readonly Person[], view: View) {
    this.frame++;
    for (const set of this.sets) for (const l of set) l.mesh.geometry.instanceCount = 0;
    this.drawn = 0;
    for (const p of people) {
      if (!p.alive) continue;
      const d = view.distance(p.x, p.z);
      if (d > PEOPLE_DRAWN || !view.framed(p.x, p.y + 0.9, p.z, d < 25 ? 6 : 1.2)) continue; // someone just outside may still throw a shadow
      const set = this.sets[p.body];
      let k = d < FAR[0] ? 0 : d < FAR[1] ? 1 : 2;
      while (k < 2 && set[k].mesh.geometry.instanceCount >= ROOM[k]) k++;
      const l = set[k], g = l.mesh.geometry;
      if (g.instanceCount >= l.room) continue;
      const a = l.data;
      let i = g.instanceCount++ * FLOATS;
      a[i++] = p.x; a[i++] = p.y + p.hop; a[i++] = p.z; a[i++] = p.yaw;
      a[i++] = p.px; a[i++] = p.py + p.hop; a[i++] = p.pz; a[i++] = p.pyaw;
      const row = this.row(p.clip, p.time, p.body), whole = Math.floor(row);
      if (p.fade < 1) { a[i++] = Math.floor(this.row(p.old, p.oldTime, p.body)); a[i++] = whole; a[i++] = p.fade * p.fade * (3 - 2 * p.fade); }
      else { a[i++] = whole; a[i++] = whole + 1; a[i++] = row - whole; }
      a[i++] = p.head;
      const now = i - 4;
      a[i++] = p.scale; a[i++] = p.scale * p.girth; a[i++] = p.tiltX; a[i++] = p.tiltZ;
      a[i++] = p.top; a[i++] = p.bottom; a[i++] = p.skin; a[i++] = p.hair;
      a[i++] = p.doing === 'sit' ? -1 : p.bag; // the bag is off on a bench
      a[i++] = d > PEOPLE_DRAWN - 25 ? (PEOPLE_DRAWN - d) / 25 : 1; i += 2;
      const known = p.seen === this.frame - 1;
      for (let k = 0; k < 4; k++) { a[i++] = known ? p.was[k] : a[now + k]; p.was[k] = a[now + k]; }
      p.seen = this.frame;
      this.drawn++;
    }
    for (const set of this.sets) for (const l of set) if (l.mesh.geometry.instanceCount) l.buffer.needsUpdate = true;
  }

  dispose() { for (const o of this.owned) o.dispose(); this.group.removeFromParent(); }
}

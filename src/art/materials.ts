import * as THREE from 'three';
import { loadTexture } from './assets';
import { sunDirection } from './sun';

/**
 * PBR SURFACES, SIZED IN METRES
 * =============================
 *
 *   await loadMaterials();                  // once, before the first surface()
 *   const mat = surface('brick');           // any mesh, no UVs needed
 *   const roof = surface('slate');          // courses follow the roof slope
 *   const path = surface('concrete', { joints: [1.5, 1.5] });
 *   const pane = glass();
 *
 * Every call returns a shared, cached THREE.MeshStandardMaterial: equal arguments
 * give the same object, so hundreds of buildings can be merged or instanced under
 * one material. Works with Mesh, InstancedMesh and BatchedMesh. Do not modify a
 * returned material; ask for another one with different options.
 *
 * KINDS
 *   asphalt concrete paving(brick underfoot) brick(red brick wall) stone(pale ashlar)
 *   roughstone(grey rock-faced blocks)
 *   clapboard(white painted) slate shingle wood(plywood) grass leaves dirt metal bark
 *
 * MAPS  every kind has colour, tangent normal, roughness and ambient occlusion; metal has a
 *   metallic mask instead of occlusion (oxide and grime are not metallic). Files are packed:
 *   {kind}.webp = colour + occlusion (or metallic) in alpha, {kind}_n.jpg = normal x, y, roughness.
 *   Asphalt also gets cracks, crazing and square-cut repairs from cracks.webp.
 *
 * TEXTURE COORDINATES
 *   uv: 'world' (default) - worked out in the shader from world position and normal.
 *       Walls at any angle get level courses, floors use world x/z, and slate and
 *       shingle run down the slope. Give the geometry correct normals (flat normals
 *       on buildings, smooth ones on terrain). Nothing else is required.
 *   uv: 'mesh' - uses the uv attribute, which must be in METRES. For curved or moving things.
 *
 * OPTIONS (SurfaceOptions)
 *   tint        multiplies the colour, e.g. tint: 0xd8d0c0. Instance colours also work.
 *   vertexColors use the geometry's `color` attribute (multiplies; handy for baked shade)
 *   grey        0..1 takes the colour out of the photo before tinting (grey brick, weathered wood)
 *   scale       size multiplier for the pattern, default 1
 *   joints      [x, y] spacing in metres of cut joints (slabs, plywood sheets)
 *   screws      true draws screws along the joints (plywood)
 *   damp        0..1, puddled damp patches on level ground; they are smooth, so they reflect
 *   litter      0..1, how much of the ground is under fallen leaves (grass, dirt, asphalt...)
 *   blend       true reads a vec2 attribute `aBlend` per vertex on grass:
 *               x = bare dirt 0..1, y = fallen leaves 0..1. Use it for terrain.
 *   metalness   0..1 share of bare metal shine for 'metal', default 1; painted cladding about 0.3
 *   side, offset  THREE.Side, and polygonOffset units for ground laid over ground
 *
 * Tiling is broken up two ways: the soft grounds (asphalt, concrete, grass, leaves,
 * dirt) are sampled twice at shifting offsets, and everything gets slow brightness and
 * roughness drift from a noise texture.
 */
export type MaterialKind = 'asphalt' | 'concrete' | 'paving' | 'brick' | 'stone' | 'clapboard' | 'slate' | 'shingle'
  | 'roughstone' | 'wood' | 'grass' | 'leaves' | 'dirt' | 'metal' | 'bark';

export interface SurfaceOptions {
  uv?: 'world' | 'mesh';
  tint?: THREE.ColorRepresentation;
  grey?: number;
  vertexColors?: boolean;
  scale?: number;
  joints?: [number, number];
  screws?: boolean;
  litter?: number;
  blend?: boolean;
  side?: THREE.Side;
  offset?: number;
  damp?: number;
  metalness?: number;
  /** Turns the pattern on level ground, radians: 0.26 puts it square to a street that runs 15 degrees west of south. */
  turn?: number;
  /** Asphalt only: long cracks along the street filled with tar, instead of square repairs. Needs `turn`. */
  tar?: boolean;
}

interface Spec { cracks?: boolean; size: number; bump: number; macro: number; soft?: boolean; roof?: boolean; metal?: number; rough?: number }
const specs: Record<MaterialKind, Spec> = {
  asphalt: { size: 1.9, bump: 1.6, macro: 0.12, soft: true, rough: 0.96, cracks: true },
  concrete: { size: 2.0, bump: 0.7, macro: 0.26, soft: true },
  paving: { size: 1.9, bump: 1.0, macro: 0.26 },
  brick: { size: 1.15, bump: 1.0, macro: 0.24 },
  stone: { size: 1.7, bump: 0.8, macro: 0.18 },
  clapboard: { size: 0.95, bump: 1.0, macro: 0.08 },
  roughstone: { size: 2.6, bump: 1.2, macro: 0.2 },
  slate: { size: 2.2, bump: 1.0, macro: 0.24, roof: true },
  shingle: { size: 4.6, bump: 1.2, macro: 0.22, roof: true },
  wood: { size: 1.22, bump: 0.35, macro: 0.2, rough: 0.92 },
  grass: { size: 2.5, bump: 0.9, macro: 0.10, soft: true },
  leaves: { size: 1.3, bump: 1.0, macro: 0.3, soft: true },
  dirt: { size: 2.4, bump: 0.9, macro: 0.3, soft: true },
  metal: { size: 0.8, bump: 0.25, macro: 0.12, metal: 1 },
  bark: { size: 1.2, bump: 1.3, macro: 0.2 },
};

/**
 * Lawn colour at a world position, shared by surface('grass') and the grass blades so
 * one runs into the other: living greens, with faint mower stripes. Needs tNoise.
 */
export const LAWN_GLSL = /* glsl */`
vec3 lawnColour(vec2 p) {
  vec4 a = textureLod(tNoise, p / 37.0, 0.0), b = textureLod(tNoise, p / 6.3 + 0.4, 0.0);
  vec3 g = mix(vec3(0.058, 0.128, 0.026), vec3(0.142, 0.222, 0.046), clamp(a.r * 0.75 + b.g * 0.5 - 0.12, 0.0, 1.0));
  g *= 1.0 + 0.09 * smoothstep(-0.25, 0.25, sin(dot(p, vec2(0.34, 0.94)) * 2.6));
  return g;
}`;

const maps = new Map<MaterialKind, { color: THREE.Texture; nra: THREE.Texture }>();
let noise: THREE.DataTexture | null = null;
let crackMap: THREE.Texture;

/** Loads all surfaces, or only the kinds named (plus leaves and dirt, which others mix in). */
export async function loadMaterials(kinds: MaterialKind[] = Object.keys(specs) as MaterialKind[]) {
  crackMap = await loadTexture('cracks.webp', false);
  await Promise.all([...new Set<MaterialKind>([...kinds, 'leaves', 'dirt'])].map(async (k) => {
    if (maps.has(k)) return;
    const [color, nra] = await Promise.all([loadTexture(`${k}.webp`, true), loadTexture(`${k}_n.jpg`, false)]);
    maps.set(k, { color, nra });
  }));
}

/** True once the pictures are in; tests run without them. */
export const materialsReady = () => maps.size > 0;

/** Small tileable RGBA texture of four independent soft noises. */
export function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const N = 256;
  let seed = 9001;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(N * N * 4);
  for (let c = 0; c < 4; c++) for (let oct = 0, cells = 6, amp = 1; oct < 5; oct++, cells *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
      out[(y * N + x) * 4 + c] += amp * ((at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty);
    }
  }
  const bytes = new Uint8Array(out.length);
  for (let c = 0; c < 4; c++) {
    let lo = 1e9, hi = -1e9;
    for (let i = c; i < out.length; i += 4) { lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
    for (let i = c; i < out.length; i += 4) bytes[i] = Math.round(((out[i] - lo) / (hi - lo)) * 255);
  }
  noise = new THREE.DataTexture(bytes, N, N, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.magFilter = THREE.LinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

const VERT_HEAD = /* glsl */`
varying vec3 vArtPos;
varying vec3 vArtN;
varying vec2 vArtUv;
#ifdef ART_BLEND
attribute vec2 aBlend;
varying vec2 vBlend;
#endif
`;
const VERT = /* glsl */`
#include <project_vertex>
{
  vec4 aw = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    aw = batchingMatrix * aw;
  #endif
  #ifdef USE_INSTANCING
    aw = instanceMatrix * aw;
  #endif
  vArtPos = (modelMatrix * aw).xyz;
  vArtN = inverseTransformDirection(transformedNormal, viewMatrix);
  #ifdef FLIP_SIDED
    vArtN = -vArtN;
  #endif
  vArtUv = uv;
  #ifdef ART_BLEND
    vBlend = aBlend;
  #endif
}
`;
const FRAG_HEAD = /* glsl */`
uniform float uGrey;
varying vec3 vArtPos;
varying vec3 vArtN;
varying vec2 vArtUv;
#ifdef ART_BLEND
varying vec2 vBlend;
#endif
uniform sampler2D tCol, tNra, tNoise;
uniform vec4 uArt;    // 1/size, bump, macro, roughness factor
#ifdef ART_JOINTS
uniform vec2 uJoints;
#endif
#ifdef ART_LITTER
uniform sampler2D tLeafCol, tLeafNra, tDirtCol;
uniform float uLitter;
#endif
#ifdef ART_CRACKS
uniform sampler2D tCrack;
#endif
#ifdef ART_TURN
uniform vec2 uTurn;
#endif
#ifdef ART_DAMP
uniform float uDamp;
#endif
#ifdef ART_GRASS
uniform vec3 uSunDir;
${LAWN_GLSL}
#endif
float artHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
#ifdef ART_SOFT
// After Inigo Quilez, "texture repetition": blend two shifted copies chosen by slow noise.
void artSample(sampler2D c, sampler2D n, vec2 uv, float k, out vec4 col, out vec3 nra) {
  float l = k * 9.0, i = floor(l), f = fract(l);
  vec2 oa = sin(vec2(3.0, 7.0) * i), ob = sin(vec2(3.0, 7.0) * (i + 1.0));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec4 ca = textureGrad(c, uv + oa, dx, dy), cb = textureGrad(c, uv + ob, dx, dy);
  float w = smoothstep(0.25, 0.75, f - 0.35 * dot(ca.rgb - cb.rgb, vec3(1.0)));
  col = mix(ca, cb, w);
  nra = mix(textureGrad(n, uv + oa, dx, dy).rgb, textureGrad(n, uv + ob, dx, dy).rgb, w);
}
#else
void artSample(sampler2D c, sampler2D n, vec2 uv, float k, out vec4 col, out vec3 nra) {
  col = texture2D(c, uv);
  nra = texture2D(n, uv).rgb;
}
#endif
`;
const FRAG_MAP = /* glsl */`
  vec3 aN = normalize(vArtN) * faceDirection, aT, aB;
  vec2 aM; // metres on the surface
  #ifdef ART_MESH_UV
    aM = vArtUv;
    {
      vec3 q0 = dFdx(vArtPos), q1 = dFdy(vArtPos);
      vec2 s0 = dFdx(aM), s1 = dFdy(aM);
      vec3 g1 = cross(q1, aN), g0 = cross(aN, q0);
      aT = g1 * s0.x + g0 * s1.x;
      aB = g1 * s0.y + g0 * s1.y;
      float m = max(dot(aT, aT), dot(aB, aB));
      float inv = m > 0.0 ? inversesqrt(m) : 0.0;
      aT *= inv; aB *= inv;
    }
  #else
    #ifdef ART_ROOF
    if (abs(aN.y) > 0.995) {
    #else
    if (abs(aN.y) > 0.45) {
    #endif
      aM = vec2(vArtPos.x, -vArtPos.z); aT = vec3(1.0, 0.0, 0.0); aB = vec3(0.0, 0.0, -1.0);
      #ifdef ART_TURN
        aM = vec2(aM.x * uTurn.x - aM.y * uTurn.y, aM.x * uTurn.y + aM.y * uTurn.x); aT = vec3(uTurn.x, 0.0, uTurn.y); aB = vec3(uTurn.y, 0.0, -uTurn.x); // x across the street, y up it
      #endif
    } else {
      aT = normalize(vec3(aN.z, 0.0, -aN.x));
      aB = cross(aN, aT);
      aM = vec2(dot(vArtPos, aT), dot(vArtPos, aB));
    }
  #endif
  vec4 nA = texture2D(tNoise, aM / 41.0), nB = texture2D(tNoise, aM / 6.7 + 0.37);
  vec4 aTex; vec3 aNra;
  artSample(tCol, tNra, aM * uArt.x, mix(nA.b, nB.b, 0.35), aTex, aNra);
  vec3 aCol = aTex.rgb; float aAo = aTex.a, aMetal = 1.0;
  #ifdef ART_METAL
    aMetal = aTex.a; aAo = 1.0;
  #endif
  float aDrift = (nA.r - 0.5) + (nB.r - 0.5) * 0.7;
  float aRoughAdd = (nB.g - 0.5) * 0.22;
  #ifdef ART_GRASS
    // The photo gives the detail, the shared lawn colour gives the hue.
    float aL = dot(aCol, vec3(0.25, 0.65, 0.10)) / 0.155;
    aCol = lawnColour(vArtPos.xz) * mix(1.0, 0.80 + 0.35 * nA.a, smoothstep(40.0, 120.0, length(vViewPosition))) * mix(1.0, aL, exp(-length(vViewPosition) / 60.0) * 0.8) * 0.98;
  #endif
  #ifdef ART_GREY
    aCol = mix(aCol, vec3(dot(aCol, vec3(0.4, 0.5, 0.1))) * 1.8, uGrey);
  #endif
  aCol *= 1.0 + aDrift * uArt.z * vec3(1.0, 1.0, 0.94);
  #ifdef ART_TAR
  {
    // Bleached grey, a little darker where wheels and oil have been; thin cracks, and long wandering ones sealed with tar.
    vec3 k = texture2D(tCrack, aM / 8.0).rgb;
    float thin = k.r * 0.75 * smoothstep(0.35, 0.6, nA.r + 0.12);
    float fw = max(max(fwidth(aM.x), fwidth(aM.y)), 1e-4), tar = 0.0;
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      float bend = (texture2D(tNoise, vec2(aM.y / 23.0 + n * 0.37, n * 0.219 + 0.1)).r - 0.5) * 2.2 + (texture2D(tNoise, vec2(aM.y / 4.1, n * 0.41 + 0.05)).g - 0.5) * 0.35;
      float on = smoothstep(0.44, 0.5, texture2D(tNoise, vec2(aM.y / 90.0 + n * 0.23, n * 0.31)).b), wide = 0.016 + 0.02 * texture2D(tNoise, vec2(aM.y / 1.3, n * 0.17)).a;
      float c = abs(fract((aM.x + bend) / 13.0 - n * 0.2) - 0.5) * 13.0;
      tar = max(tar, on * (1.0 - smoothstep(wide, wide + fw, c)) * min(1.0, wide * 2.5 / fw));
    }
    {
      float bend = (texture2D(tNoise, vec2(aM.x / 9.0, floor(aM.y / 7.0) * 0.37)).r - 0.5) * 1.6 + (texture2D(tNoise, vec2(aM.x / 1.7, 0.6)).g - 0.5) * 0.25, id = floor(aM.y / 7.0);
      float c = abs(aM.y - (id + 0.5) * 7.0 + bend), on = step(0.35, artHash(vec2(id, 3.0))) * smoothstep(0.38, 0.46, texture2D(tNoise, vec2(aM.x / 19.0 + id * 0.31, 0.77)).b);
      tar = max(tar, on * (1.0 - smoothstep(0.018, 0.018 + fw, c)) * min(1.0, 0.045 / fw));
    }
    aCol = mix(aCol, vec3(dot(aCol, vec3(0.35, 0.5, 0.15))), 0.75) * vec3(1.42, 1.42, 1.42);
    aCol *= mix(0.90, 1.14, smoothstep(0.3, 0.7, nA.g * 0.6 + nB.b * 0.4));
    aCol *= 1.0 - 0.65 * thin; aAo *= 1.0 - 0.5 * thin;
    aCol = mix(aCol, vec3(0.034, 0.034, 0.037), tar * 0.88);
    aNra.rg = mix(aNra.rg, vec2(0.5), tar * 0.8);
    aRoughAdd -= tar * 0.3;
  }
  #elif defined(ART_CRACKS)
  {
    vec3 k = texture2D(tCrack, aM / 8.0).rgb;
    float repair = k.b * step(0.58, nA.b);
    float gap = max(k.r * smoothstep(0.25, 0.5, nA.r + 0.1), k.g * 0.7 * smoothstep(0.45, 0.65, nB.g * 0.4 + nA.b * 0.6));
    aCol *= mix(vec3(1.0), vec3(0.62, 0.62, 0.65), smoothstep(0.1, 0.4, repair)) * (1.0 + 0.10 * step(0.7, repair));
    // sun-bleached and stained areas, tyre-polished lanes
    aCol *= mix(vec3(1.00, 0.94, 0.85), vec3(1.26, 1.18, 1.05), smoothstep(0.3, 0.7, nA.g * 0.55 + nB.b * 0.45));
    aCol *= 1.0 - 0.80 * gap; aAo *= 1.0 - 0.75 * gap;
    aNra.rg = mix(aNra.rg, vec2(0.5) - clamp(vec2(dFdx(gap), -dFdy(gap)) * 0.9, -0.35, 0.35), min(1.0, gap * 1.5));
    aRoughAdd += gap * 0.25;
  }
  #endif
  #ifdef ART_JOINTS
  {
    vec2 cell = aM / uJoints, fr = fract(cell);
    vec2 d = min(fr, 1.0 - fr) * uJoints;
    vec2 fw = max(fwidth(aM), vec2(1e-4));
    float dl = min(d.x, d.y);
    float line = 1.0 - smoothstep(0.0025, 0.0035 + max(fw.x, fw.y), dl);
    line *= min(1.0, 0.012 / max(fw.x, fw.y));
    aCol *= mix(1.0, 0.36, line);
    aCol *= 0.94 + 0.12 * artHash(floor(cell));
    aCol *= 1.0 - 0.16 * exp(-dl * 28.0) * nB.r;
    #ifdef ART_SCREWS
      vec2 sp = vec2(d.x < d.y ? d.x - 0.03 : fract(aM.x / 0.305) * 0.305 - 0.15, d.x < d.y ? fract(aM.y / 0.305) * 0.305 - 0.15 : d.y - 0.03);
      float screw = 1.0 - smoothstep(0.0035, 0.0045 + max(fw.x, fw.y), length(sp));
      aCol = mix(aCol, vec3(0.05, 0.045, 0.04), screw * 0.85);
    #endif
  }
  #endif
  #ifdef ART_LITTER
  {
    vec4 lt; vec3 ln;
    artSample(tLeafCol, tLeafNra, aM * 0.77, nB.b, lt, ln);
    vec3 lc = lt.rgb;
    float cover = uLitter, dirt = 0.0;
    #ifdef ART_BLEND
      cover = clamp(cover + vBlend.y, 0.0, 1.0); dirt = vBlend.x;
    #endif
    if (dirt > 0.0) {
      vec3 dc = texture2D(tDirtCol, aM * 0.42).rgb;
      float dm = smoothstep(0.35, 0.65, dirt + (nB.r - 0.5) * 0.7 + (aNra.b - 0.6) * 0.4);
      aCol = mix(aCol, dc, dm);
    }
    // Leaves gather in drifts; bright leaves lie on top, so they appear first.
    float h = dot(lc, vec3(0.8, 0.6, 0.2));
    float drift = nB.a * 0.62 + texture2D(tNoise, aM / 1.9).g * 0.38;
    float m = smoothstep(0.0, 0.09, h * 0.42 + drift * 0.75 + cover * 1.25 - 1.02);
    m *= step(0.001, cover);
    aCol = mix(aCol, lc * 1.1, m);
    aNra = mix(aNra, ln, m); aAo = mix(aAo, lt.a, m);
  }
  #endif
  #ifdef ART_DAMP
  float aWet = smoothstep(0.0, 0.07, uDamp - 1.0 + nA.a * 0.62 + nB.r * 0.38 + (1.0 - aAo) * 0.15) * smoothstep(0.8, 0.98, aN.y);
  aCol *= 1.0 - 0.55 * aWet;
  #else
  const float aWet = 0.0;
  #endif
  diffuseColor.rgb *= aCol;
`;
const FRAG_ROUGH = /* glsl */`
  float roughnessFactor = mix(clamp(aNra.b * uArt.w + aRoughAdd, 0.08, 1.0), 0.13, aWet * 0.95);
`;
const FRAG_NORMAL = /* glsl */`
{
  vec2 b = (aNra.rg * 2.0 - 1.0) * uArt.y * (1.0 - aWet * 0.85);
  normal = normalize((viewMatrix * vec4(normalize(aN + aT * b.x + aB * b.y), 0.0)).xyz);
}
`;

// Crevices lose skylight fully and a little of the sun.
const FRAG_AO = /* glsl */`
  reflectedLight.indirectDiffuse *= aAo;
  reflectedLight.indirectSpecular *= aAo;
  reflectedLight.directDiffuse *= mix(1.0, aAo, 0.45);
  reflectedLight.directSpecular *= aAo;
  #ifdef ART_DAMP
    reflectedLight.directSpecular *= 1.0 - 0.97 * aWet; reflectedLight.indirectSpecular *= 1.0 - 0.6 * aWet;     // the sun itself never glares out of a puddle
  #endif
  #ifdef ART_CRACKS
    reflectedLight.directSpecular *= 0.6;
  #endif
  #ifdef ART_GRASS
  { // the same light through the leaves that the blades have
    float gAgainst = max(0.0, dot(-geometryViewDir, normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)));
    reflectedLight.directDiffuse *= 1.0 + vec3(1.30, 1.15, 0.50) * 0.55 * (0.30 + 1.2 * gAgainst * gAgainst);
    reflectedLight.directSpecular *= 0.15; reflectedLight.indirectSpecular *= 0.2;
  }
  #endif
`;

const cache = new Map<string, THREE.MeshStandardMaterial>();

export function surface(kind: MaterialKind, o: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const key = kind + JSON.stringify(o, Object.keys(o).sort());
  const old = cache.get(key);
  if (old) return old;
  const map = maps.get(kind);
  if (!map) throw new Error(`Call loadMaterials() before surface('${kind}')`);
  const s = specs[kind];
  const m = new THREE.MeshStandardMaterial({
    color: o.tint ?? 0xffffff, metalness: s.metal ? o.metalness ?? s.metal : 0, roughness: 1,
    vertexColors: o.vertexColors ?? false, side: o.side ?? THREE.FrontSide,
  });
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = o.offset; }
  m.name = kind;
  const d: Record<string, string> = {};
  const uniforms: Record<string, THREE.IUniform> = {
    tCol: { value: map.color }, tNra: { value: map.nra }, tNoise: { value: noiseTexture() },
    uArt: { value: new THREE.Vector4(1 / (s.size * (o.scale ?? 1)), s.bump, s.macro, s.rough ?? 1) },
  };
  if (o.uv === 'mesh') d.ART_MESH_UV = '';
  if (s.soft) d.ART_SOFT = '';
  if (s.roof) d.ART_ROOF = '';
  if (kind === 'grass') { Object.assign(d, { ART_GRASS: '', MATTE: '' }); uniforms.uSunDir = { value: sunDirection }; }
  if (s.metal) d.ART_METAL = '';
  if (s.cracks) { d.ART_CRACKS = ''; uniforms.tCrack = { value: crackMap }; }
  if (o.turn) { d.ART_TURN = ''; uniforms.uTurn = { value: new THREE.Vector2(Math.cos(o.turn), Math.sin(o.turn)) }; }
  if (o.tar) d.ART_TAR = '';
  if (o.damp) { d.ART_DAMP = ''; uniforms.uDamp = { value: o.damp }; }
  if (o.joints) { d.ART_JOINTS = ''; uniforms.uJoints = { value: new THREE.Vector2(...o.joints) }; }
  if (o.grey) { d.ART_GREY = ''; uniforms.uGrey = { value: o.grey }; }
  if (o.screws) d.ART_SCREWS = '';
  if (o.blend) d.ART_BLEND = '';
  if (o.litter !== undefined || o.blend) {
    d.ART_LITTER = '';
    Object.assign(uniforms, { tLeafCol: { value: maps.get('leaves')!.color }, tLeafNra: { value: maps.get('leaves')!.nra }, tDirtCol: { value: maps.get('dirt')!.color }, uLitter: { value: o.litter ?? 0 } });
  }
  m.defines = { ...m.defines, ...d };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <project_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;\n${FRAG_MAP}`)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * aMetal;')
      .replace('#include <aomap_fragment>', FRAG_AO)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection.*;/, ''))
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL);
  };
  m.customProgramCacheKey = () => `art:${Object.keys(d).join()}`;
  cache.set(key, m);
  return m;
}

/**
 * Ready mixtures for campus buildings: finish('limestone') and so on. Same rules as surface():
 * shared, cached, world-scaled, no UVs needed.
 *   redBrick greyBrick   brick walls            limestone          pale carved stone, ashlar joints
 *   roughStone           grey rock-faced blocks boardConcrete      cast concrete with board marks
 *   precast              smooth panels          metalPanel         satin panels with shadow gaps
 *   zinc                 grey standing seam     copper             green standing seam, roof or wall
 *   timber               warm vertical boards   timberDark         weathered boards
 *   clapboard            white painted          slateRoof shingleRoof redTile
 *   granite              steps, curbs, bases    trim               painted window and door trim
 *   curtainWall          dark reflecting glass  window             ordinary panes
 */
const finishes = {
  redBrick: () => surface('brick'),
  greyBrick: () => surface('brick', { grey: 0.88, tint: 0xf4f1ea }),
  limestone: () => surface('stone', { tint: 0xfff6e4, joints: [0.9, 0.42] }),
  roughStone: () => surface('roughstone'),
  boardConcrete: () => surface('concrete', { joints: [2.4, 0.15], tint: 0xf4f0e6 }),
  precast: () => surface('concrete', { joints: [3, 1.5], tint: 0xfaf5ea }),
  metalPanel: () => surface('metal', { joints: [1.2, 2.4], tint: 0xb9bcbe }),
  zinc: () => surface('metal', { joints: [0.45, 60], tint: 0x767c82 }),
  copper: () => surface('concrete', { joints: [0.5, 60], tint: 0xb0e2cd }),
  timber: () => surface('wood', { joints: [0.14, 3.6], tint: 0xf0cda4 }),
  timberDark: () => surface('wood', { joints: [0.14, 3.6], tint: 0xb5a592, grey: 0.6 }),
  clapboard: () => surface('clapboard'),
  slateRoof: () => surface('slate'),
  shingleRoof: () => surface('shingle'),
  redTile: () => surface('slate', { grey: 1, tint: 0xe0705a, scale: 0.7 }),
  granite: () => surface('concrete', { grey: 0.7, tint: 0xd9d8d4, joints: [1.8, 90] }),
  trim: () => surface('concrete', { grey: 0.6, tint: 0xffffff, scale: 2 }),
  curtainWall: () => glass(0x0d1317),
  window: () => glass(),
};
export type Finish = keyof typeof finishes;
export const finishNames = Object.keys(finishes) as Finish[];
export const finish = (name: Finish): THREE.MeshStandardMaterial => finishes[name]();

/** Two sheets of glass with coatings throw back about three times what one bare surface does. */
const PANES = '#include <lights_fragment_end>\nif (roughnessFactor < 0.3) reflectedLight.indirectSpecular *= 3.4;';

/**
 * Panes of an ordinary window in one quad: sash bars, a room behind, and blinds let down to different heights.
 * UVs in metres from the middle of the window. 100 added to u gives six panes over six, 200 three lights under a transom, 300 none.
 */
export function sashWindow(): THREE.MeshStandardMaterial {
  const key = 'sash', old = cache.get(key);
  if (old) return old;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <project_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArtPos, vArtN; varying vec2 vArtUv; uniform sampler2D tNoise; float sashBar;`)
      .replace('#include <map_fragment>', `{
        float panes = floor(vArtUv.x / 100.0 + 0.5);
        vec2 wUv = vec2(vArtUv.x - panes * 100.0, vArtUv.y);
        vec2 e = abs(wUv), fw = max(fwidth(vArtUv), vec2(1e-4));
        if (panes > 2.5) e = vec2(9.0);
        else if (panes > 1.5) e = vec2(abs(e.x - 0.28), abs(wUv.y - 0.28));
        else if (panes > 0.5) e = vec2(abs(e.x - 0.17), min(e.y, abs(e.y - 0.42) + 0.008));
        float line = max(1.0 - smoothstep(0.018, 0.018 + fw.x, e.x), 1.0 - smoothstep(0.026, 0.026 + fw.y, e.y));
        sashBar = line * min(1.0, 0.03 / max(fw.x, fw.y));
        vec3 mid = vArtPos + normalize(vec3(vArtN.z, 0.0, -vArtN.x)) * wUv.x; mid.y -= wUv.y;   // same for the whole window
        float r = fract(sin(dot(floor(mid * 2.0 + 0.25), vec3(12.9, 78.2, 37.7))) * 43758.5453);
        float blind = smoothstep(0.0, fw.y + 0.01, vArtUv.y - (0.85 - r * 1.5)) * step(0.35, r);
        vec3 room = mix(vec3(0.012, 0.014, 0.016), vec3(0.030, 0.026, 0.020), r);
        diffuseColor.rgb = mix(mix(room, vec3(0.20, 0.19, 0.165), blind), vec3(0.42, 0.40, 0.36), sashBar);
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.75, sashBar);')
      .replace('#include <normal_fragment_maps>', `{
        vec4 w = texture2D(tNoise, vec2(vArtPos.x + vArtPos.z, vArtPos.y) / 9.0);
        normal = normalize(normal + (w.xyz - 0.5) * 0.05);
      }`)
      .replace('#include <lights_fragment_end>', PANES);
  };
  m.customProgramCacheKey = () => 'art:sash';
  cache.set(key, m);
  return m;
}

/** Window glass: dark room behind, sky reflection in front, each pane very slightly out of true. */
/** With `vertexColors` the panes take their tint from the geometry instead. */
export function glass(tint: THREE.ColorRepresentation = 0x1a2024, vertexColors = false): THREE.MeshStandardMaterial {
  const key = `glass${vertexColors}${new THREE.Color(tint).getHexString()}`;
  const old = cache.get(key);
  if (old) return old;
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.06, metalness: 0, vertexColors });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <project_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArtPos;\nuniform sampler2D tNoise;')
      .replace('#include <normal_fragment_maps>', `{
        vec4 w = texture2D(tNoise, vec2(vArtPos.x + vArtPos.z, vArtPos.y) / 9.0);
        normal = normalize(normal + (w.xyz - 0.5) * 0.05);
      }`)
      .replace('#include <lights_fragment_end>', PANES);
  };
  m.customProgramCacheKey = () => 'art:glass';
  cache.set(key, m);
  return m;
}

/**
 * Shop window in one quad: a lit room behind it with goods near the glass, found by following the view ray into the room.
 * UVs in metres: along the wall, and up from the shop floor. Whole hundreds added to the first pick another shop.
 */
export function shopWindow(): THREE.MeshStandardMaterial {
  const key = 'shop', old = cache.get(key);
  if (old) return old;
  const m = new THREE.MeshStandardMaterial({ color: 0x0b0d0e, roughness: 0.05 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <project_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArtPos, vArtN; varying vec2 vArtUv; uniform sampler2D tNoise;
        float shopHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 shopRoom(vec2 at, vec3 ray) {
          float shop = floor(at.x / 100.0 + 0.5), h = shopHash(vec2(shop, 3.0));
          at.x -= shop * 100.0;
          vec3 light = mix(vec3(1.0, 0.78, 0.52), vec3(1.0, 0.92, 0.80), h);
          // Goods on a low stand just behind the glass
          vec2 p = at + ray.xy / ray.z * 0.45;
          float slot = floor(p.x / 0.8), r = shopHash(vec2(slot, shop)), q = shopHash(vec2(shop, slot + 9.0));
          float across = abs(fract(p.x / 0.8) - 0.5) * 0.8, tall = 0.75 + r * 0.85, wide = 0.13 + q * 0.17;
          wide *= p.y > tall - 0.25 ? 0.55 : 1.0;
          vec3 goods = mix(vec3(0.42, 0.30, 0.20), mix(vec3(0.20, 0.24, 0.30), vec3(0.50, 0.46, 0.40), r), q);
          if (p.y < 0.55) return vec3(0.10, 0.075, 0.055);
          if (r > 0.25 && p.y < tall && across < wide) return goods * (0.10 + 0.13 * smoothstep(0.4, 1.7, p.y));
          // The room: 6 m wide, 5 m deep, 3 m high
          float side = ray.x > 0.0 ? 6.0 : 0.0, x = mod(at.x, 6.0);
          vec3 span = vec3((side - x) / (abs(ray.x) < 1e-3 ? 1e-3 : ray.x), ((ray.y > 0.0 ? 3.0 : 0.0) - at.y) / (abs(ray.y) < 1e-3 ? 1e-3 : ray.y), 5.0 / ray.z);
          span = max(span, vec3(0.0));
          float t = min(span.x, min(span.y, span.z));
          vec3 hit = vec3(x, at.y, 0.0) + ray * t;
          float fall = 0.35 + 0.65 * smoothstep(0.0, 3.0, hit.y);
          if (t == span.y) {
            if (ray.y < 0.0) return vec3(0.075, 0.050, 0.034);
            vec2 g = abs(fract(vec2(hit.x / 2.0, hit.z / 1.7)) - 0.5);
            return light * mix(0.07, 1.3, step(g.x, 0.16) * step(g.y, 0.07));
          }
          vec2 s = t == span.z ? hit.xy : hit.zy;
          // Shelves with things on them, up to the height of a door
          float row = fract(s.y / 0.42), cell = shopHash(floor(vec2(s.x / 0.23, s.y / 0.42)) + shop), item = step(0.1, row) * step(row, 0.45 + cell * 0.5) * step(s.y, 2.1);
          vec3 wall = mix(vec3(0.15, 0.13, 0.10) * (s.y < 2.1 ? 0.45 : 1.0), mix(vec3(0.20, 0.13, 0.08), vec3(0.16, 0.17, 0.17), fract(cell * 7.0)) * (0.4 + cell), item);
          return wall * light * fall * (t == span.z ? 1.0 : 0.75);
        }`)
      .replace('#include <normal_fragment_maps>', `{
        vec4 w = texture2D(tNoise, vec2(vArtPos.x + vArtPos.z, vArtPos.y) / 9.0);
        normal = normalize(normal + (w.xyz - 0.5) * 0.03);
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 d = normalize(vArtPos - cameraPosition), n = normalize(vec3(vArtN.x, 0.0, vArtN.z));
        totalEmissiveRadiance += shopRoom(vArtUv, vec3(dot(d, vec3(n.z, 0.0, -n.x)), d.y, max(0.04, -dot(d, n)))) * 0.7;
      }`)
      // The far side of the street stands in the way of the low sky
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 n = normalize(vArtN); reflectedLight.indirectSpecular *= mix(0.3, 3.0, smoothstep(0.1, 0.55, reflect(normalize(vArtPos - cameraPosition), n).y)); }`);
  };
  m.customProgramCacheKey = () => 'art:shop';
  cache.set(key, m);
  return m;
}

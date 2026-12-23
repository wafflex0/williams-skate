import * as THREE from 'three';

/**
 * Makes every built-in three.js material (Standard, Physical, Lambert, Phong, Basic)
 * also write what the post effects need, without touching the materials themselves:
 *
 *   attachment 0  rgb light, a = share of it that is direct sun (opaque things only)
 *   attachment 1  rg motion since the last frame in screen units, b = mirror strength
 *   attachment 2  rg view normal (octahedral), b = roughness; exactly 1 marks foliage, which
 *                 carries its own shade at the roots and skips screen-space occlusion
 *
 * Static things need nothing. For things that move (skater, board, cars, people) call
 * trackMotion(object) once after building them. A shader that moves vertices itself
 * defines MOTION_POS as last frame's local position (see trees.ts). Things drawn with
 * a custom ShaderMaterial include GBUFFER_OUT and write all three outputs.
 */
export const viewProj = new Float32Array(16), prevViewProj = new Float32Array(16);
/** x: changes every frame while temporal anti-aliasing runs, so dithering averages out. */
export const noiseSeed = new Float32Array(4);
/** Uniforms a custom ShaderMaterial needs next to GBUFFER_OUT. */
export const motionUniforms = { uViewProj: { value: viewProj }, uPrevViewProj: { value: prevViewProj }, uNoise: { value: noiseSeed } };

const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
chunk.motion_pars_vertex = /* glsl */`
uniform mat4 uViewProj, uPrevViewProj;
varying highp vec4 vClipNow, vClipOld;
#ifdef MOTION_OBJECT
uniform mat4 uPrevModel;
#ifdef USE_SKINNING
uniform highp sampler2D tPrevBones;
mat4 prevBone(float i) {
  int size = textureSize(tPrevBones, 0).x, j = int(i) * 4, x = j % size, y = j / size;
  return mat4(texelFetch(tPrevBones, ivec2(x, y), 0), texelFetch(tPrevBones, ivec2(x + 1, y), 0), texelFetch(tPrevBones, ivec2(x + 2, y), 0), texelFetch(tPrevBones, ivec2(x + 3, y), 0));
}
#endif
#endif
`;
chunk.motion_vertex = /* glsl */`
{
  vec4 mNow = vec4(transformed, 1.0);
  #ifdef MOTION_POS
    vec4 mOld = vec4(MOTION_POS, 1.0);
  #else
    vec4 mOld = mNow;
  #endif
  #ifdef USE_BATCHING
    mNow = batchingMatrix * mNow; mOld = batchingMatrix * mOld;
  #endif
  #ifdef USE_INSTANCING
    mNow = instanceMatrix * mNow; mOld = instanceMatrix * mOld;
  #endif
  mNow = modelMatrix * mNow;
  #ifdef MOTION_OBJECT
    #ifdef USE_SKINNING
      vec4 sv = bindMatrix * vec4(position, 1.0); // bone matrices already hold the world position
      mOld = prevBone(skinIndex.x) * sv * skinWeight.x + prevBone(skinIndex.y) * sv * skinWeight.y + prevBone(skinIndex.z) * sv * skinWeight.z + prevBone(skinIndex.w) * sv * skinWeight.w;
    #else
      mOld = uPrevModel * mOld;
    #endif
  #else
    mOld = modelMatrix * mOld;
  #endif
  vClipNow = uViewProj * mNow;
  vClipOld = uPrevViewProj * mOld;
}
`;
/** Declarations and packing for custom shaders. */
export const GBUFFER_OUT = /* glsl */`
layout(location = 1) out highp vec4 gMotion;
layout(location = 2) out highp vec4 gSurface;
uniform vec4 uNoise;
varying highp vec4 vClipNow, vClipOld;
vec2 gOct(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}
void gWrite(vec3 n, float rough, float mirror, float alpha) {
  gMotion = vec4((vClipNow.xy / vClipNow.w - vClipOld.xy / vClipOld.w) * 0.5, mirror, alpha);
  gSurface = vec4(gOct(n), rough, alpha);
}
`;
chunk.gbuffer_pars_fragment = GBUFFER_OUT;
chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy )', 'interleavedGradientNoise( gl_FragCoord.xy + uNoise.x * 5.588238 )');
chunk.gbuffer_fragment = /* glsl */`
{
  float gA = gl_FragColor.a;
  #if defined(STANDARD)
    float gMirror = 0.0;
    #ifndef MATTE
    if (material.roughness < 0.6) {
      vec3 gE = EnvironmentBRDF(normal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
      gMirror = max(gE.r, max(gE.g, gE.b)) * smoothstep(0.6, 0.42, material.roughness);
    }
    #endif
    const vec3 gL = vec3(0.3, 0.6, 0.1);
    #ifdef OPAQUE
      gl_FragColor.a = clamp(dot(reflectedLight.directDiffuse + reflectedLight.directSpecular, gL) / max(1e-4, dot(outgoingLight, gL)), 0.0, 1.0);
    #endif
    #ifdef FOLIAGE
      gWrite(normal, 1.0, 0.0, gA);
    #else
      gWrite(normal, min(material.roughness, 0.98), gMirror, gA);
    #endif
  #else
    #ifdef OPAQUE
      gl_FragColor.a = 0.5;
    #endif
    #ifdef LAMBERT
      gWrite(normal, 1.0, 0.0, gA);
    #else
      gWrite(vec3(0.0, 0.0, 1.0), 1.0, 0.0, gA);
    #endif
  #endif
}
`;
for (const id of ['basic', 'lambert', 'phong', 'standard', 'physical'] as const) {
  const s = THREE.ShaderLib[id];
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <motion_pars_vertex>\n#include <common>').replace('#include <project_vertex>', '#include <project_vertex>\n#include <motion_vertex>');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <gbuffer_pars_fragment>\n#include <common>').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n#include <gbuffer_fragment>');
  // Typed arrays survive three's uniform cloning by reference, so one write reaches every material.
  Object.assign(s.uniforms, motionUniforms);
}

interface Tracked { mesh: THREE.Mesh; prev: THREE.Matrix4; bones?: THREE.DataTexture }
const tracked: Tracked[] = [];

/** Gives each moving mesh under `root` its own memory of where it was last frame. */
export function trackMotion(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const t: Tracked = { mesh, prev: mesh.matrixWorld.clone() };
    const extra: Record<string, THREE.IUniform> = { uPrevModel: { value: t.prev } };
    const skeleton = (mesh as THREE.SkinnedMesh).skeleton as THREE.Skeleton | undefined;
    if (skeleton) {
      if (!skeleton.boneTexture) skeleton.computeBoneTexture();
      const b = skeleton.boneTexture!;
      t.bones = new THREE.DataTexture(new Float32Array(b.image.data as Float32Array), b.image.width, b.image.height, THREE.RGBAFormat, THREE.FloatType);
      t.bones.needsUpdate = true;
      extra.tPrevBones = { value: t.bones };
    }
    const own = (m: THREE.Material) => {
      const c = m.clone(), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      c.defines = { ...(m as THREE.MeshStandardMaterial).defines, MOTION_OBJECT: '' };
      c.onBeforeCompile = (sh, r) => { before.call(c, sh, r); Object.assign(sh.uniforms, extra); };
      c.customProgramCacheKey = () => `${key}:moving`;
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    tracked.push(t);
  });
}
/** Called by the pipeline after each frame. */
export function rememberMotion() {
  for (const t of tracked) {
    t.prev.copy(t.mesh.matrixWorld);
    if (t.bones) {
      (t.bones.image.data as Float32Array).set((t.mesh as THREE.SkinnedMesh).skeleton.boneMatrices as Float32Array);
      t.bones.needsUpdate = true;
    }
  }
}

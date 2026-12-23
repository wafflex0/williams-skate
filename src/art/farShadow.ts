import * as THREE from 'three';
import { sunDirection } from './sun';

/**
 * SUN SHADOWS BEYOND THE MOVING SHADOW MAP
 * ========================================
 * The sun never moves, so the shade of buildings and tree crowns over a whole site is drawn once,
 * while loading, into one wide depth map. Every lit material fades from the sharp shadow map round
 * the skater to this one at its rim. It costs one texture lookup, and nothing while playing.
 *
 *   bakeFarShadows(renderer, box, buildings, crowns);   // once, or with no box for none
 *   aimFarShadows(sun);                                 // after the sun light has moved
 */
const matrix = new THREE.Matrix4(), M = new THREE.Matrix4();
const fromNear = new Float32Array(16); // takes a place in the near shadow map to its place in the far one
const target = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
const map = target.depthTexture!;
map.compareFunction = THREE.LessEqualCompare;
map.minFilter = map.magFilter = THREE.LinearFilter;
map.clone = () => map as never; // every material shares this one

const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
chunk.shadowmap_pars_fragment += /* glsl */`
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform highp sampler2DShadow tFarShadow; uniform mat4 uFarShadow;
float sunShadow(sampler2DShadow near, vec2 size, float intensity, float bias, float radius, vec4 at) {
  vec2 e = min(at.xy, 1.0 - at.xy);
  float k = at.z < 1.0 ? smoothstep(0.0, 0.10, min(e.x, e.y)) : 0.0;
  float s = k > 0.0 ? getShadow(near, size, intensity, bias, radius, at) : 1.0;
  if (k >= 1.0) return s;
  vec3 f = (uFarShadow * vec4(at.xyz, 1.0)).xyz;
  float w = all(greaterThan(f, vec3(0.0))) && all(lessThan(f, vec3(1.0))) ? texture(tFarShadow, f) : 1.0;
  return mix(w, s, k);
}
#endif
`;
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace('getShadow( directionalShadowMap[ i ]', 'sunShadow( directionalShadowMap[ i ]');
for (const id of ['lambert', 'phong', 'standard', 'physical'] as const) Object.assign(THREE.ShaderLib[id].uniforms, { tFarShadow: { value: map }, uFarShadow: { value: fromNear } });

export interface Crown { x: number; y: number; z: number; radius: number; height: number; cone: boolean }

export function bakeFarShadows(renderer: THREE.WebGLRenderer, box?: THREE.Box3, solids: THREE.BufferGeometry[] = [], crowns: Crown[] = []) {
  const cam = new THREE.OrthographicCamera(), scene = new THREE.Scene();
  if (box) {
    const mid = box.getCenter(new THREE.Vector3());
    cam.position.copy(mid).addScaledVector(sunDirection, 2000);
    cam.lookAt(mid);
    cam.updateMatrixWorld();
    const seen = box.clone().applyMatrix4(cam.matrixWorldInverse);
    Object.assign(cam, { left: seen.min.x, right: seen.max.x, bottom: seen.min.y, top: seen.max.y, near: -seen.max.z - 100, far: -seen.min.z + 100 });
    cam.updateProjectionMatrix();
    target.setSize(4096, 2048);
    // Back faces, so that a sunlit wall never shades itself
    const solid = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
    for (const g of solids) scene.add(new THREE.Mesh(g, solid));
    // Crowns let some light through
    const leafy = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 vP; void main() { if (fract(sin(dot(floor(vP * 1.1), vec3(12.99, 78.23, 37.7))) * 43758.5) < 0.3) discard; gl_FragColor = vec4(1.0); }',
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const cone of [false, true]) {
      const list = crowns.filter((c) => c.cone === cone);
      const mesh = new THREE.InstancedMesh(cone ? new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0) : new THREE.IcosahedronGeometry(1, 1), leafy, Math.max(1, list.length));
      list.forEach((c, i) => mesh.setMatrixAt(i, cone
        ? m.compose(new THREE.Vector3(c.x, c.y + c.height * 0.1, c.z), q, new THREE.Vector3(c.radius, c.height * 0.9, c.radius))
        : m.compose(new THREE.Vector3(c.x, c.y + c.height * 0.62, c.z), q, new THREE.Vector3(c.radius, c.height * 0.38, c.radius))));
      mesh.count = list.length;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    const slack = -1.5 / (cam.far - cam.near); // metres of grace, about one texel on a slope
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 + slack, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  } else matrix.makeTranslation(9, 9, 9); // everything outside: no far shade
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.clear();
  if (box) renderer.render(scene, cam);
  renderer.setRenderTarget(old);
  scene.traverse((o) => { if (o instanceof THREE.InstancedMesh) { o.geometry.dispose(); o.dispose(); } });
}

export function aimFarShadows(sun: THREE.DirectionalLight) {
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  sun.shadow.updateMatrices(sun);
  M.copy(sun.shadow.matrix).invert().premultiply(matrix).toArray(fromNear);
}

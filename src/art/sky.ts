import * as THREE from 'three';
import { loadBinary, loadTexture } from './assets';
import { GBUFFER_OUT, motionUniforms } from './gbuffer';
import { noiseTexture } from './materials';
import { quality } from './quality';

/**
 * Fall afternoon light: photographed sky, image-based light from the same sky,
 * one shadowed sun that follows the player, haze, and wooded hills on the horizon.
 */
const SUN_ELEVATION = 36, SUN_AZIMUTH = 34; // degrees; azimuth matches the sun in the photo
const el = THREE.MathUtils.degToRad(SUN_ELEVATION), az = THREE.MathUtils.degToRad(SUN_AZIMUTH);
/** Unit vector toward the sun. */
export const sunDirection = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
export const sunColor = new THREE.Color(1.0, 0.87, 0.70);
export const hazeColor = new THREE.Color(0.56, 0.65, 0.76);
const SUN_POWER = 10.5;

let skyMap: THREE.Texture, envData: Uint16Array;
export async function loadSky() {
  const [t, b] = await Promise.all([loadTexture('sky.jpg', true), loadBinary('sky.bin')]);
  t.wrapT = THREE.ClampToEdgeWrapping;
  skyMap = t;
  envData = new Uint16Array(b);
}

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  /** The open sky as a cube, for the pipeline's reflections. */
  reflection: THREE.CubeTexture;
  /** Call every frame with the point of interest (the skater) and the camera. */
  follow(p: THREE.Vector3, camera: THREE.Camera): void;
}

export interface SkyOptions {
  /** Distant hills; pass false if real terrain reaches the horizon. */
  hills?: boolean;
  hillBase?: number; // y of the valley floor
}

export function buildSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, o: SkyOptions = {}): SkyRig {
  const group = new THREE.Group();

  // ---- light from the sky; lower half is sunlit grass and paving bouncing back up
  const W = 256, H = 128;
  const px = new Uint16Array(envData);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let y = H / 2; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, k = Math.min(1, (y - H / 2) / 6);
    px[i] = toHalf(0.34 - 0.10 * k); px[i + 1] = toHalf(0.36 - 0.12 * k); px[i + 2] = toHalf(0.36 - 0.20 * k); px[i + 3] = toHalf(1);
  }
  // Rows arrive top first; data textures run bottom up.
  const flipped = new Uint16Array(px.length);
  for (let y = 0; y < H; y++) flipped.set(px.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4);
  const equi = new THREE.DataTexture(flipped, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  equi.mapping = THREE.EquirectangularReflectionMapping;
  equi.minFilter = equi.magFilter = THREE.LinearFilter;
  equi.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(equi).texture;
  scene.environmentIntensity = 0.95;
  const cube = new THREE.WebGLCubeRenderTarget(128);
  equi.minFilter = THREE.LinearMipmapLinearFilter;
  equi.generateMipmaps = true;
  cube.fromEquirectangularTexture(renderer, equi);
  equi.dispose();

  // ---- visible sky
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...motionUniforms, tSky: { value: skyMap }, uHaze: { value: hazeColor }, uSun: { value: sunDirection } },
    vertexShader: `varying vec3 vDir; varying highp vec4 vClipNow, vClipOld; uniform mat4 uViewProj, uPrevViewProj;
      void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww;
        vClipNow = uViewProj * vec4(position, 0.0); vClipOld = uPrevViewProj * vec4(position, 0.0); }`,
    fragmentShader: `${GBUFFER_OUT} uniform sampler2D tSky; uniform vec3 uHaze, uSun; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float e = max(0.0, asin(clamp(d.y, -1.0, 1.0)) / 1.5707963);
        e = 1.0 - pow(1.0 - e, 1.49);                       // the photo's sun stood higher; lower the whole sky to match ours
        float u = atan(d.z, d.x) / 6.2831853 + 0.5;
        float v = 1.0 - (0.5 - e * 0.5) * 2048.0 / 1100.0;  // the image stops just under the horizon
        vec2 dx = vec2(dFdx(u), dFdx(v)), dy = vec2(dFdy(u), dFdy(v));
        dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
        vec3 c = textureGrad(tSky, vec2(u, v), dx, dy).rgb;
        float l = dot(c, vec3(0.3, 0.6, 0.1));
        c = mix(vec3(l), c, 0.74) * vec3(1.02, 1.06, 0.97);
        c *= 1.75 + 0.9 * l;                                // clouds were clipped by the photo's own tone curve
        c += vec3(1.0, 0.8, 0.55) * pow(max(0.0, dot(d, uSun)), 12.0) * 0.22;
        c = mix(uHaze * 1.35, c, smoothstep(0.0, 0.16, d.y));
        gl_FragColor = vec4(c, 0.5);
        gWrite(vec3(0.0, 0.0, 1.0), 1.0, 0.0, 1.0);
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = 1000; // after opaque things, so hidden sky costs nothing
  dome.name = 'sky';
  group.add(dome);
  scene.fog = new THREE.FogExp2(hazeColor.clone().multiplyScalar(1.15), 0.0011);

  // ---- sun
  const sun = new THREE.DirectionalLight(sunColor, SUN_POWER);
  sun.castShadow = true;
  const shape = () => {
    const q = quality.now, c = sun.shadow.camera;
    c.left = c.bottom = -q.shadowRadius; c.right = c.top = q.shadowRadius;
    c.near = 1; c.far = 160;
    c.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== q.shadowSize) { sun.shadow.map?.dispose(); sun.shadow.map = null; }
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    sun.shadow.radius = 2.4;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.028;
  };
  shape();
  quality.onChange(shape);
  group.add(sun, sun.target);
  if (o.hills !== false) group.add(hills(o.hillBase ?? 0));
  scene.add(group);

  // Move the shadow window in whole shadow texels, in light space, so edges never crawl.
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDirection).normalize();
  const up = new THREE.Vector3().crossVectors(sunDirection, right);
  const look = new THREE.Vector3(), c = new THREE.Vector3();
  const follow = (p: THREE.Vector3, camera: THREE.Camera) => {
    const q = quality.now;
    camera.getWorldDirection(look).setY(0).normalize();
    c.copy(p).addScaledVector(look, q.shadowRadius * 0.45);
    const texel = (2 * q.shadowRadius) / q.shadowSize;
    const r = Math.round(c.dot(right) / texel) * texel, u = Math.round(c.dot(up) / texel) * texel, d = Math.round(c.dot(sunDirection));
    c.set(0, 0, 0).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(sunDirection, d);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(sunDirection, 80);
  };
  return { group, sun, follow, reflection: cube.texture };
}

/** Three ridges of fall forest, 700 m to 3 km away, in the manner of the Berkshires. */
function hills(base: number): THREE.Group {
  const g = new THREE.Group();
  let seed = 77;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...motionUniforms, tNoise: { value: noiseTexture() }, uSun: { value: sunDirection }, uSunCol: { value: sunColor }, uHaze: { value: hazeColor } },
    vertexShader: `varying highp vec4 vClipNow, vClipOld; uniform mat4 uViewProj, uPrevViewProj; varying vec3 vP; varying vec3 vN; varying float vDist;
      void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vec4 m = viewMatrix * vec4(vP, 1.0); vDist = length(m.xyz); gl_Position = projectionMatrix * m; vClipNow = uViewProj * vec4(vP, 1.0); vClipOld = uPrevViewProj * vec4(vP, 1.0); }`,
    fragmentShader: `${GBUFFER_OUT} uniform sampler2D tNoise; uniform vec3 uSun, uSunCol, uHaze; varying vec3 vP; varying vec3 vN; varying float vDist;
      vec4 n(vec2 p) { return texture2D(tNoise, p); }
      void main() {
        vec2 p = vP.xz * mat2(0.8, 0.6, -0.6, 0.8);
        vec4 a = n(p / 2600.0), b = n(p / 610.0 + 0.3), c = n(p / 170.0), d = n(p / 74.0);
        // whole stands lean to one species, single crowns differ
        float t = a.r * 0.22 + b.g * 0.25 + c.b * 0.38 + d.r * 0.42;
        d = smoothstep(0.25, 0.75, d); c = smoothstep(0.2, 0.8, c);
        vec3 col = vec3(0.045, 0.058, 0.022);
        col = mix(col, vec3(0.110, 0.088, 0.026), smoothstep(0.50, 0.66, t));
        col = mix(col, vec3(0.150, 0.066, 0.020), smoothstep(0.68, 0.82, t));
        col = mix(col, vec3(0.120, 0.034, 0.018), smoothstep(0.84, 0.96, t));
        col = mix(col, vec3(0.018, 0.033, 0.020), smoothstep(0.48, 0.60, b.a * 0.4 + c.g * 0.3 + d.b * 0.3) * 0.8);
        vec3 N = normalize(vN + (vec3(c.r, 0.5, c.a) - 0.5) * 0.9 + (vec3(d.g, 0.5, d.b) - 0.5) * 2.4);
        float crown = 0.30 + 0.95 * d.a;
        vec3 light = uSunCol * 3.3 * max(0.0, dot(N, uSun)) + vec3(0.42, 0.50, 0.66) * (0.6 + 0.4 * N.y);
        col *= light * crown;
        float f = 1.0 - exp(-pow(vDist * 0.00050, 1.1));
        gl_FragColor = vec4(mix(col, uHaze * 1.2, f), 0.5);
        gWrite(vec3(0.0, 0.0, 1.0), 1.0, 0.0, 1.0);
      }`,
  });
  const ridges: [number, number, number][] = [[640, 46, 4], [1300, 120, 3], [2300, 265, 2]];
  for (const [radius, height, freq] of ridges) {
    const SEG = 720, ROWS = 10;
    const waves = Array.from({ length: 7 }, (_, i) => ({ f: Math.round(freq * 1.75 ** i), a: 0.40 ** i, p: rnd() * 7 }));
    const crest = (t: number) => {
      let h = 0, n = 0;
      for (const w of waves) { h += w.a * Math.sin(t * w.f + w.p); n += w.a; }
      return height * (0.62 + 0.5 * (h / n) * 1.5);
    };
    const pos: number[] = [], idx: number[] = [];
    for (let r = 0; r <= ROWS; r++) for (let s = 0; s <= SEG; s++) {
      const t = (s / SEG) * Math.PI * 2, k = r / ROWS;
      const spur = 1 + 0.06 * Math.sin(t * freq * 7 + radius) * Math.sin(k * Math.PI);
      const R = radius * (0.74 + 0.36 * k) * spur;
      const treeTop = r === ROWS ? 5 * Math.sin(s * 12.9898 + radius) * Math.cos(s * 4.1) : 0;
      const y = crest(t) * (k * k * (3 - 2 * k)) + treeTop;
      pos.push(Math.cos(t) * R, base - 2 + y, Math.sin(t) * R);
    }
    for (let r = 0; r < ROWS; r++) for (let s = 0; s < SEG; s++) {
      const a = r * (SEG + 1) + s, b = a + SEG + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.name = 'hills';
    g.add(m);
  }
  return g;
}

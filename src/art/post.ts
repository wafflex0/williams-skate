import * as THREE from 'three';
import { quality } from './quality';

/**
 * The picture after the scene is drawn: ambient occlusion from depth, a little
 * bloom, filmic tone curve and a restrained fall grade.
 */
const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class View {
  private scene!: THREE.WebGLRenderTarget;
  private aoRT!: THREE.WebGLRenderTarget;
  private blooms: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh;
  private stage = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private ao: THREE.ShaderMaterial;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;
  private size = new THREE.Vector2();
  /** Draw calls and triangles of the last scene pass, shadows included. */
  stats = { calls: 0, triangles: 0 };

  constructor(private renderer: THREE.WebGLRenderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.info.autoReset = false;
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending });
    this.ao = mat(AO, { tDepth: { value: null }, uProj: { value: new THREE.Vector4() }, uClip: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uN: { value: 8 } });
    this.down = mat(DOWN, { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = mat(UP, { tMap: { value: null }, uPx: { value: new THREE.Vector2() } }, THREE.CustomBlending);
    this.up.blendSrc = THREE.OneFactor; this.up.blendDst = THREE.OneFactor;
    this.final = mat(FINAL, {
      tMap: { value: null }, tAo: { value: null }, tBloom: { value: null }, tDepth: { value: null }, uClip: { value: new THREE.Vector2() },
      uAoPx: { value: new THREE.Vector2() }, uUseAo: { value: 0 }, uBloom: { value: 0 }, uExposure: { value: 0.80 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ao);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.make();
    quality.onChange(() => this.make());
  }

  private make() {
    for (const t of [this.scene, this.aoRT, ...this.blooms]) t?.dispose();
    const q = quality.now;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.aoRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, format: THREE.RGBAFormat });
    this.blooms = q.bloom ? Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })) : [];
    if (this.size.x) this.resize(this.size.x, this.size.y);
  }

  /** CSS pixels. */
  resize(w: number, h: number) {
    this.size.set(w, h);
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, quality.now.pixelRatio));
    r.setSize(w, h, false);
    const pw = r.domElement.width, ph = r.domElement.height;
    this.scene.setSize(pw, ph);
    this.aoRT.setSize(Math.ceil(pw / 2), Math.ceil(ph / 2));
    this.blooms.forEach((b, i) => b.setSize(Math.max(2, pw >> (i + 1)), Math.max(2, ph >> (i + 1))));
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.stage, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer, q = quality.now;
    r.info.reset();
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.stats = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    const auto = r.autoClear, shadows = r.shadowMap.autoUpdate;
    r.autoClear = false;
    r.shadowMap.autoUpdate = false;
    const e = camera.projectionMatrix.elements;
    if (q.ao) {
      const u = this.ao.uniforms;
      u.tDepth.value = this.scene.depthTexture;
      u.uProj.value.set(1 / e[0], 1 / e[5], e[0], e[5]);
      u.uClip.value.set(camera.near, camera.far);
      u.uPx.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
      if (this.ao.defines.AO_SAMPLES !== q.ao) { this.ao.defines.AO_SAMPLES = q.ao; this.ao.needsUpdate = true; }
      this.pass(this.ao, this.aoRT);
    }
    if (q.bloom) {
      let from: THREE.WebGLRenderTarget = this.scene;
      for (const b of this.blooms) {
        this.down.uniforms.tMap.value = from.texture;
        this.down.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
        this.down.uniforms.uFirst.value = from === this.scene ? 1 : 0;
        this.pass(this.down, b);
        from = b;
      }
      for (let i = this.blooms.length - 1; i > 0; i--) {
        this.up.uniforms.tMap.value = this.blooms[i].texture;
        this.up.uniforms.uPx.value.set(1 / this.blooms[i].width, 1 / this.blooms[i].height);
        this.pass(this.up, this.blooms[i - 1]);
      }
    }
    const u = this.final.uniforms;
    u.tMap.value = this.scene.texture;
    u.tAo.value = this.aoRT.texture;
    u.tDepth.value = this.scene.depthTexture;
    u.uClip.value.set(camera.near, camera.far);
    u.uAoPx.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
    u.uUseAo.value = q.ao ? 1 : 0;
    u.tBloom.value = q.bloom ? this.blooms[0].texture : null;
    u.uBloom.value = q.bloom ? 0.035 : 0;
    this.pass(this.final, null);
    r.autoClear = auto;
    r.shadowMap.autoUpdate = shadows;
  }
}

const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uClip;
float viewZ(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
`;
const AO = /* glsl */`
varying vec2 vUv; uniform vec4 uProj; uniform vec2 uPx;
${DEPTH}
vec3 at(vec2 uv) { float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * uProj.xy * z, -z); }
void main() {
  vec3 p = at(vUv);
  if (-p.z > 90.0) { gl_FragColor = vec4(1.0); return; }
  vec3 l = at(vUv - vec2(uPx.x, 0.0)), r = at(vUv + vec2(uPx.x, 0.0)), b = at(vUv - vec2(0.0, uPx.y)), t = at(vUv + vec2(0.0, uPx.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p;
  vec3 n = normalize(cross(dx, dy));
  const float R = 0.55;
  float rad = min(0.16, R * uProj.w / -p.z * 0.5);
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float k = (float(i) + 0.5) / float(AO_SAMPLES), a = spin + float(i) * 2.39996;
    vec2 o = vec2(cos(a), sin(a)) * rad * sqrt(k) * vec2(uProj.z / uProj.w, 1.0);
    vec3 v = at(vUv + o) - p;
    float d2 = dot(v, v);
    occ += max(0.0, dot(v, n) / sqrt(d2 + 1e-5) - 0.10 - 0.004 * -p.z) * smoothstep(R * R * 2.2, 0.0, d2);
  }
  occ = clamp(1.0 - occ * 2.1 / float(AO_SAMPLES), 0.0, 1.0);
  occ = mix(occ, 1.0, smoothstep(50.0, 90.0, -p.z));
  gl_FragColor = vec4(occ, 0.0, 0.0, 1.0);
}`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = min(texture2D(tMap, vUv + o * uPx).rgb, vec3(12.0)); return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
void main() {
  vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125
    + (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx;
void main() {
  vec3 c = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tMap, vUv + vec2(x, y) * uPx).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
  gl_FragColor = vec4(c * 0.85, 1.0);
}`;
const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap, tAo, tBloom; uniform vec2 uAoPx; uniform float uUseAo, uBloom, uExposure;
${DEPTH}
float ao() {
  float z = viewZ(vUv), sum = 0.0, w = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 q = vUv + (vec2(x, y) - 0.5) * uAoPx;
    float k = exp(-abs(viewZ(q) - z) * 14.0 / (0.2 + z * 0.12)) + 1e-4;
    sum += texture2D(tAo, q).r * k; w += k;
  }
  return sum / w;
}
// Filmic curve fitted by Stephen Hill (ACES RRT + ODT); keeps highlights from clipping.
vec3 filmic(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  if (uUseAo > 0.5) {
    float a = ao(), l = dot(c, vec3(0.3, 0.6, 0.1));
    c *= mix(vec3(a), vec3(1.0), smoothstep(0.35, 1.6, l) * 0.45);  // strong sun fills contact shade
  }
  if (uBloom > 0.0) c = mix(c, texture2D(tBloom, vUv).rgb * 0.36, uBloom);
  c = filmic(c * uExposure);
  // Grade: warm lights, slightly cool shadows, gentle toe, a touch less colour.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 0.96);
  c *= mix(vec3(0.97, 0.99, 1.05), vec3(1.025, 1.0, 0.955), smoothstep(0.05, 0.6, l));
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.32;
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

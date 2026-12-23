import * as THREE from 'three';
import { noiseSeed, prevViewProj, rememberMotion, viewProj } from './gbuffer';
import { gradeTexture } from './grade';
import { hazeColor, sunColor, sunDirection } from './sky';
import { quality } from './quality';

/**
 * THE RENDER PIPELINE, shared by every level
 * ==========================================
 *
 *   const view = new Pipeline(renderer);
 *   view.sun = skyRig.sun;                         // haze and contact shadows follow this light
 *   view.sky = skyRig.reflection;                  // cube of the open sky, the last-resort reflection
 *   view.addProbe(scene, centre, boxMin, boxMax);  // optional; once the level is built
 *   view.resize(w, h);
 *   view.render(scene, camera, dt);                // every frame
 *   view.cut();                                    // after a respawn or a camera jump
 *
 * Plain WebGL 2 (see README, "Picture"). Order of passes:
 *   shadow map -> scene (light, motion, surface) -> occlusion + contact shadow (half size)
 *   -> haze (quarter or half) -> reflections (half) -> compose -> temporal AA
 *   -> motion blur -> bloom -> tone curve + 3D LUT + sharpen, straight to the canvas.
 * The HUD is ordinary HTML above the canvas, so no effect touches it.
 */
interface Probe { cube: THREE.CubeTexture; at: THREE.Vector3; min: THREE.Vector3; max: THREE.Vector3 }
const HALTON = [[0.5, 0.333], [0.25, 0.667], [0.75, 0.111], [0.125, 0.444], [0.625, 0.778], [0.375, 0.222], [0.875, 0.556], [0.0625, 0.889]];

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Camera facts every pass may use. */
const COMMON = /* glsl */`
precision highp float; precision highp sampler2DShadow; precision highp sampler3D;
varying vec2 vUv;
uniform sampler2D tDepth, tSurface, tMotion;
uniform vec2 uClip, uRes, uJit; uniform vec4 uProj; uniform mat4 uViewInv, uProjMat; uniform vec3 uEye, uSunV; uniform float uFrame;
float viewZ(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
vec3 viewAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0 + uJit) * uProj.xy * z, -z); }
vec3 viewPos(vec2 uv) { return viewAt(uv, viewZ(uv)); }
vec2 screen(vec3 p) { vec4 c = uProjMat * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
vec3 oct(vec2 e) { e = e * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
float ign(vec2 p) { p += 5.588238 * mod(uFrame, 64.0); return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

export class Pipeline {
  sun: THREE.DirectionalLight | null = null;
  sky: THREE.CubeTexture | null = null;
  /** Scene pass only, shadows included. */
  stats = { calls: 0, triangles: 0 };
  scale = 1;
  private probes: Probe[] = [];
  private scene!: THREE.WebGLRenderTarget;
  private occ!: THREE.WebGLRenderTarget;
  private haze!: THREE.WebGLRenderTarget;
  private refl!: THREE.WebGLRenderTarget;
  private work!: THREE.WebGLRenderTarget;     // composed picture
  private hist: THREE.WebGLRenderTarget[] = [];
  private blur!: THREE.WebGLRenderTarget;
  private blooms: THREE.WebGLRenderTarget[] = [];
  private m: Record<'occ' | 'haze' | 'refl' | 'compose' | 'taa' | 'blur' | 'down' | 'up' | 'final' | 'copy', THREE.ShaderMaterial>;
  private quad: THREE.Mesh;
  private sunView = new THREE.Vector4();
  private stage = new THREE.Scene();
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private css = new THREE.Vector2(2, 2);
  private size = new THREE.Vector2(2, 2);     // pixels actually shaded
  private frame = 0;
  private fresh = true;
  private lastEye = new THREE.Vector3();
  private lastLook = new THREE.Vector3();
  private shared: Record<string, THREE.IUniform>;
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  private noCube = new THREE.CubeTexture(Array.from({ length: 6 }, () => new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)) as never);

  constructor(private renderer: THREE.WebGLRenderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.info.autoReset = false;
    this.black.needsUpdate = true;
    this.noCube.needsUpdate = true;
    const u = (value: unknown = null) => ({ value });
    this.shared = {
      tDepth: u(), tSurface: u(), tMotion: u(), uClip: u(new THREE.Vector2()), uRes: u(new THREE.Vector2()), uJit: u(new THREE.Vector2()), uProj: u(new THREE.Vector4()),
      uViewInv: u(new THREE.Matrix4()), uProjMat: u(new THREE.Matrix4()), uEye: u(new THREE.Vector3()), uSunV: u(new THREE.Vector3()), uFrame: u(0),
    };
    const mat = (body: string, own: Record<string, THREE.IUniform> = {}, defines: Record<string, unknown> = {}) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMMON + body, uniforms: { ...this.shared, ...own }, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.m = {
      occ: mat(OCC, {}, { RAYS: 0, STEPS: 0 }),
      haze: mat(HAZE, { tShadow: u(), uShadow: u(new THREE.Matrix4()), uSunW: u(sunDirection) }, { STEPS: 1 }),
      refl: mat(REFL, { tScene: u() }, { STEPS: 1 }),
      compose: mat(COMPOSE, {
        tScene: u(), tOcc: u(), tHaze: u(), tRefl: u(), tSky: u(), tProbe0: u(), tProbe1: u(), uHalf: u(new THREE.Vector2()), uHazeRes: u(new THREE.Vector2()),
        uAt: u([new THREE.Vector3(), new THREE.Vector3()]), uMin: u([new THREE.Vector3(), new THREE.Vector3()]), uMax: u([new THREE.Vector3(), new THREE.Vector3()]),
        uSunCol: u(sunColor), uHazeCol: u(hazeColor),
      }, { PROBES: 0 }),
      taa: mat(TAA, { tNow: u(), tHist: u(), uKeep: u(0) }),
      blur: mat(BLUR, { tNow: u(), uShutter: u(0) }, { SAMPLES: 1 }),
      down: mat(DOWN, { tNow: u(), uPx: u(new THREE.Vector2()), uFirst: u(0) }),
      up: mat(UP, { tNow: u(), uPx: u(new THREE.Vector2()) }),
      final: mat(FINAL, { tNow: u(), tBloom: u(), tLut: u(gradeTexture()), uBloom: u(0), uExposure: u(0.9), uSunAt: u(this.sunView) }),
      copy: mat('uniform sampler2D tNow; void main() { gl_FragColor = texture2D(tNow, vUv); }', { tNow: u() }),
    };
    this.m.final.vertexShader = GLARE_VERT;
    this.m.up.blending = THREE.CustomBlending;
    this.m.up.blendSrc = this.m.up.blendDst = THREE.OneFactor;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m.copy);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.configure();
    quality.onChange(() => { this.scale = 1; this.configure(); });
  }

  private configure() {
    const q = quality.now;
    const def = (m: THREE.ShaderMaterial, d: Record<string, unknown>) => { m.defines = d; m.needsUpdate = true; };
    def(this.m.occ, { RAYS: q.ao, STEPS: q.contact });
    def(this.m.haze, { STEPS: Math.max(1, q.haze) });
    def(this.m.refl, { STEPS: Math.max(1, q.ssr) });
    def(this.m.blur, { SAMPLES: Math.max(1, q.motionBlur) });
    def(this.m.compose, { PROBES: q.probes ? Math.min(2, this.probes.length) : 0, ...(q.ao || q.contact ? { OCC: '' } : {}), ...(q.haze ? { HAZE: '' } : {}), ...(q.ssr ? { REFL: '' } : {}), ...(q.ssr || q.probes ? { MIRROR: '' } : {}) });
    def(this.m.final, { ...(q.lut ? { LUT: '' } : {}), ...(q.bloom ? { BLOOM: '' } : {}), ...(q.taa ? { SHARPEN: '' } : { EDGES: '' }) });
    this.allocate();
  }

  /** CSS pixels. */
  resize(w: number, h: number) { this.css.set(Math.max(2, w), Math.max(2, h)); this.allocate(); }

  private allocate() {
    const r = this.renderer, q = quality.now;
    const want = this.css.x * this.css.y * Math.min(devicePixelRatio, 2) ** 2;
    const ratio = Math.min(devicePixelRatio, 2) * Math.min(1, Math.sqrt(q.maxPixels / want));
    r.setPixelRatio(ratio);
    r.setSize(this.css.x, this.css.y, false);
    const W = Math.max(2, Math.round(r.domElement.width * this.scale)), H = Math.max(2, Math.round(r.domElement.height * this.scale));
    const old = this.hist;
    for (const t of [this.scene, this.occ, this.haze, this.refl, this.work, this.blur, ...this.blooms]) t?.dispose();
    this.size.set(W, H);
    const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    const make = (d: number, o: THREE.RenderTargetOptions = half) => new THREE.WebGLRenderTarget(Math.max(2, Math.ceil(W / d)), Math.max(2, Math.ceil(H / d)), o);
    // Only the light target is needed when nothing reads the others.
    const full = q.taa || q.motionBlur || q.ao || q.contact || q.ssr || q.probes;
    this.scene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, count: full ? 3 : 1, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    for (const t of this.scene.textures.slice(1)) t.minFilter = t.magFilter = THREE.NearestFilter;
    if (full) this.scene.textures[2].type = THREE.UnsignedByteType;
    const on = (use: unknown, d: number, o?: THREE.RenderTargetOptions) => (use ? make(d, o) : make(1e6, o));
    this.occ = on(q.ao || q.contact, 2, { depthBuffer: false });
    this.haze = on(q.haze, q.hazeScale);
    this.refl = on(q.ssr, 2);
    this.work = make(1);
    this.blur = on(q.motionBlur, 1);
    this.blooms = q.bloom ? [2, 4, 8, 16, 32].map((d) => make(d)) : [];
    this.hist = q.taa ? [make(1), make(1)] : [];
    if (old.length && this.hist.length && !this.fresh) { // keep the past when only the resolution moved
      this.m.copy.uniforms.tNow.value = old[0].texture;
      this.pass(this.m.copy, this.hist[0]);
    } else this.fresh = true;
    old.forEach((t) => t.dispose());
  }

  /** Forget the past: the next frame is unrelated to the last one. */
  cut() { this.fresh = true; }

  /** Photograph the surroundings once, for reflections inside the box. Hide moving things first. */
  addProbe(scene: THREE.Scene, at: THREE.Vector3, min: THREE.Vector3, max: THREE.Vector3) {
    const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(0.1, 3000, cube);
    cam.position.copy(at);
    cam.update(this.renderer, scene);
    this.probes.push({ cube: cube.texture, at: at.clone(), min: min.clone(), max: max.clone() });
    this.renderer.setRenderTarget(null);
    this.configure();
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.stage, this.flat);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt = 1 / 60) {
    const r = this.renderer, q = quality.now, W = this.size.x, H = this.size.y;
    camera.updateMatrixWorld();
    const look = camera.getWorldDirection(new THREE.Vector3());
    if (camera.position.distanceTo(this.lastEye) > 2.5 || look.dot(this.lastLook) < 0.8) this.fresh = true;
    this.lastEye.copy(camera.position);
    this.lastLook.copy(look);

    // ---- motion is measured with the steady camera, the picture is drawn with a jittered one
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(viewProj);
    if (this.fresh) { prevViewProj.set(viewProj); rememberMotion(); }
    const e = camera.projectionMatrix.elements;
    const j = HALTON[this.frame % 8], jx = q.taa ? ((j[0] - 0.5) * 2) / W : 0, jy = q.taa ? ((j[1] - 0.5) * 2) / H : 0;
    e[8] += jx; e[9] += jy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const s = this.shared;
    s.uProj.value.set(1 / e[0], 1 / e[5], e[0], e[5]);
    s.uJit.value.set(jx, jy);
    s.uClip.value.set(camera.near, camera.far);
    s.uRes.value.set(W, H);
    s.uProjMat.value.copy(camera.projectionMatrix);
    s.uViewInv.value.copy(camera.matrixWorld);
    s.uEye.value.copy(camera.position);
    s.uSunV.value.copy(sunDirection).transformDirection(camera.matrixWorldInverse);
    {
      const v = s.uSunV.value as THREE.Vector3; // where the sun disc is on the screen
      this.sunView.set((-v.x / v.z / s.uProj.value.x) * 0.5 + 0.5, (-v.y / v.z / s.uProj.value.y) * 0.5 + 0.5, v.z < -0.05 ? 1 : 0, W / H);
    }
    s.uFrame.value = q.taa ? this.frame : 0;
    noiseSeed[0] = q.taa ? this.frame % 64 : 0;
    s.tDepth.value = this.scene.depthTexture;
    s.tMotion.value = this.scene.textures[1] ?? this.black;
    s.tSurface.value = this.scene.textures[2] ?? this.black;

    r.info.reset();
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.stats = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    const auto = r.autoClear;
    r.autoClear = false;

    const lit = this.scene.textures[0];
    if (q.ao || q.contact) this.pass(this.m.occ, this.occ);
    const shadow = this.sun?.shadow;
    if (q.haze && shadow?.map?.depthTexture) {
      this.m.haze.uniforms.tShadow.value = shadow.map.depthTexture;
      this.m.haze.uniforms.uShadow.value = shadow.matrix;
      this.pass(this.m.haze, this.haze);
    }
    if (q.ssr) { this.m.refl.uniforms.tScene.value = lit; this.pass(this.m.refl, this.refl); }

    const c = this.m.compose.uniforms;
    c.tScene.value = lit; c.tOcc.value = this.occ.texture; c.tHaze.value = this.haze.texture; c.tRefl.value = this.refl.texture;
    c.tSky.value = this.sky ?? this.noCube;
    c.uHalf.value.set(1 / this.occ.width, 1 / this.occ.height);
    c.uHazeRes.value.set(1 / this.haze.width, 1 / this.haze.height);
    if (q.probes && this.probes.length) {
      const mid = camera.position;
      const near = [...this.probes].sort((a, b) => a.at.distanceToSquared(mid) - b.at.distanceToSquared(mid));
      [0, 1].forEach((i) => {
        const p = near[Math.min(i, near.length - 1)];
        c[`tProbe${i}`].value = p.cube; c.uAt.value[i].copy(p.at); c.uMin.value[i].copy(p.min); c.uMax.value[i].copy(p.max);
      });
    }
    this.pass(this.m.compose, this.work);

    let out = this.work;
    if (q.taa) {
      const t = this.m.taa.uniforms;
      t.tNow.value = out.texture; t.tHist.value = this.hist[0].texture; t.uKeep.value = this.fresh ? 0 : 1;
      this.pass(this.m.taa, this.hist[1]);
      this.hist.reverse();
      out = this.hist[0];
    }
    if (q.motionBlur && !this.fresh && dt > 0) {
      const b = this.m.blur.uniforms;
      b.tNow.value = out.texture;
      b.uShutter.value = 0.45 * Math.min(1.5, (1 / 60) / Math.max(dt, 1 / 240)); // same trail length at any frame rate
      this.pass(this.m.blur, this.blur);
      out = this.blur;
    }
    if (q.bloom) {
      let from = out;
      const d = this.m.down.uniforms, up = this.m.up.uniforms;
      this.blooms.forEach((b, i) => {
        d.tNow.value = from.texture; d.uPx.value.set(1 / from.width, 1 / from.height); d.uFirst.value = i ? 0 : 1;
        this.pass(this.m.down, b);
        from = b;
      });
      for (let i = this.blooms.length - 1; i > 0; i--) {
        up.tNow.value = this.blooms[i].texture; up.uPx.value.set(1 / this.blooms[i].width, 1 / this.blooms[i].height);
        this.pass(this.m.up, this.blooms[i - 1]);
      }
    }
    const f = this.m.final.uniforms;
    f.tNow.value = out.texture;
    f.tBloom.value = q.bloom ? this.blooms[0].texture : this.black;
    f.uBloom.value = q.bloom ? 0.045 : 0;
    this.pass(this.m.final, null);

    r.autoClear = auto;
    e[8] -= jx; e[9] -= jy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    prevViewProj.set(viewProj);
    rememberMotion();
    this.fresh = false;
    this.frame++;
  }

  // ---- automatic resolution

  private slow = 0;
  private quick = 0;
  private wait = 0;
  private hold = 4;
  /** Feed real frame times; changes the shading resolution in small steps. */
  tune(seconds: number) {
    if (!quality.now.autoScale || seconds > 0.25) return;
    this.wait += seconds;
    this.slow = this.slow * 0.95 + (seconds > 1 / 52 ? 0.05 : 0);
    this.quick = this.quick * 0.97 + (seconds < 1 / 57 ? 0.03 : 0);
    if (this.wait > 1.2 && this.slow > 0.6 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale - 0.1); this.hold = Math.min(60, this.hold * 2);
    } else if (this.wait > this.hold && this.quick > 0.85 && this.scale < 1) this.scale = Math.min(1, this.scale + 0.05);
    else return;
    this.wait = this.slow = this.quick = 0;
    this.allocate();
  }

  /** Size of the shaded picture. */
  get pixels() { return { width: this.size.x, height: this.size.y }; }

  /** For the readout and the report. */
  describe() {
    const seen = new Map<string, number>();
    const bytes = (t: THREE.Texture) => (t.type === THREE.HalfFloatType ? 8 : 4);
    const add = (n: string, t: THREE.WebGLRenderTarget) => { if (t.width > 2) for (const [i, x] of t.textures.entries()) seen.set(`${n}${t.textures.length > 1 ? i : ''} ${t.width}x${t.height} ${x.type === THREE.HalfFloatType ? 'RGBA16F' : 'RGBA8'}`, t.width * t.height * bytes(x)); };
    add('scene', this.scene); seen.set(`depth ${this.scene.width}x${this.scene.height}`, this.scene.width * this.scene.height * 4);
    add('occlusion', this.occ); add('haze', this.haze); add('reflections', this.refl); add('composed', this.work);
    this.hist.forEach((h, i) => add(`history-${i}-`, h)); add('blur', this.blur); this.blooms.forEach((b) => add('bloom', b));
    const s = quality.now.shadowSize;
    seen.set(`shadow ${s}x${s} (colour + depth)`, s * s * 8);
    return { targets: [...seen.keys()], megabytes: Math.round([...seen.values()].reduce((a, b) => a + b, 0) / 1e5) / 10 };
  }
}

// ------------------------------------------------------------------ shaders

const OCC = /* glsl */`
void main() {
  float z = viewZ(vUv);
  if (z > 90.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewAt(vUv, z), n = oct(textureLod(tSurface, vUv, 0.0).rg);
  float rnd = ign(gl_FragCoord.xy), occ = 1.0, sun = 1.0;
  #if RAYS > 0
  {
    // Horizon-style occlusion on a rotating spiral
    const float R = 0.6;
    float rad = min(0.18, R * uProj.w / z * 0.5), sum = 0.0;
    float spin = rnd * 6.2831853, jitter = fract(rnd * 7.31 + 0.5);
    for (int i = 0; i < RAYS; i++) {
      float k = (float(i) + jitter) / float(RAYS), a = spin + float(i) * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * rad * k * vec2(uProj.z / uProj.w, 1.0);
      vec3 v = viewPos(vUv + o) - p;
      float d2 = dot(v, v), c = dot(v, n) / sqrt(d2 + 1e-5);
      sum += max(0.0, c - 0.09 - 0.0025 * z) * smoothstep(R * R * 1.8, 0.0, d2);
    }
    occ = clamp(1.0 - sum * 1.9 / float(RAYS), 0.0, 1.0);
    occ = mix(occ, 1.0, smoothstep(50.0, 90.0, z));
  }
  #endif
  #if STEPS > 0
  if (z < 30.0) {
    // Short march toward the sun: catches wheels, shoes, leaves, rail feet the shadow map misses
    float len = clamp(z * 0.045, 0.10, 0.5);
    vec3 d = uSunV * len / float(STEPS), q = p + n * (0.004 + z * 0.0016) + d * (0.2 + rnd * 0.8);
    float thick = 0.03 + len * 0.22;
    for (int i = 0; i < STEPS; i++) {
      vec2 s = screen(q);
      if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) break;
      float gap = -q.z - viewZ(s);
      if (gap > 0.002 + z * 0.0008 && gap < thick) { sun = float(i) / float(STEPS) * 0.6; break; }
      q += d;
    }
    sun = mix(sun, 1.0, smoothstep(20.0, 30.0, z));
  }
  #endif
  gl_FragColor = vec4(occ, sun, 0.0, 1.0);
}`;

const HAZE = /* glsl */`
uniform sampler2DShadow tShadow; uniform mat4 uShadow; uniform vec3 uSunW;
void main() {
  float z = min(viewZ(vUv), 90.0);
  vec3 v = viewAt(vUv, z);
  float far = length(v), reach = min(far, 65.0);
  vec3 dir = mat3(uViewInv) * (v / far);
  float t0 = ign(gl_FragCoord.xy), lit = 0.0, depth = 0.0;
  for (int i = 0; i < STEPS; i++) {
    // samples crowd toward the camera, where shafts are read
    float a = (float(i) + t0) / float(STEPS), t = a * a * reach, w = 2.0 * a * reach / float(STEPS);
    vec3 p = uEye + dir * t;
    float density = exp(-max(0.0, p.y - uEye.y + 0.8) / 14.0);
    vec4 s = uShadow * vec4(p, 1.0);
    vec2 e = min(s.xy, 1.0 - s.xy);
    float near = smoothstep(4.0, 45.0, t);
    float open = min(e.x, e.y) > 0.0 && s.z < 1.0 ? texture(tShadow, vec3(s.xy, s.z - 0.0008)) : 1.0;
    lit += open * density * w * mix(0.45, 1.0, near); depth += density * w * near;
  }
  float c = dot(dir, uSunW), g = 0.62;
  float phase = 0.25 + 0.75 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.28;
  gl_FragColor = vec4(lit * phase, depth, 0.0, 1.0);
}`;

const REFL = /* glsl */`
uniform sampler2D tScene;
void main() {
  gl_FragColor = vec4(0.0);
  float mirror = textureLod(tMotion, vUv, 0.0).b;
  float z = viewZ(vUv);
  if (mirror < 0.012 || z > 70.0) return;
  vec4 surf = textureLod(tSurface, vUv, 0.0);
  vec3 p = viewAt(vUv, z), n = oct(surf.rg), v = normalize(p);
  float rnd = ign(gl_FragCoord.xy);
  vec3 r = reflect(v, n);
  r = normalize(r + (vec3(fract(rnd * 13.7), fract(rnd * 31.1), fract(rnd * 57.3)) - 0.5) * surf.b * surf.b * 0.7);
  if (dot(r, n) < 0.02) return;
  float t = 0.03 + z * 0.004, dt = 0.05 + z * 0.012, last = 0.0;
  t += dt * rnd;
  for (int i = 0; i < STEPS; i++) {
    vec3 q = p + r * t;
    if (q.z > -0.06) return;
    vec2 s = screen(q);
    if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return;
    float gap = -q.z - viewZ(s);
    if (gap > 0.0 && gap < 0.12 + dt * 1.6) {
      float lo = last, hi = t;
      for (int k = 0; k < 4; k++) { float m = 0.5 * (lo + hi); vec3 w = p + r * m; if (-w.z > viewZ(screen(w))) hi = m; else lo = m; }
      s = screen(p + r * hi);
      vec2 e = smoothstep(vec2(0.0), vec2(0.12), min(s, 1.0 - s));
      vec3 c = min(textureLod(tScene, s, 0.0).rgb, vec3(8.0));
      float ok = e.x * e.y * (1.0 - smoothstep(0.75, 1.0, float(i) / float(STEPS))) * smoothstep(0.6, 0.35, surf.b);
      gl_FragColor = vec4(c, ok);
      return;
    }
    last = t; dt *= 1.28; t += dt;
  }
}`;

const COMPOSE = /* glsl */`
uniform sampler2D tScene, tOcc, tHaze, tRefl; uniform samplerCube tSky, tProbe0, tProbe1; uniform vec2 uHalf, uHazeRes;
uniform vec3 uAt[2], uMin[2], uMax[2], uSunCol, uHazeCol;
vec4 soft(sampler2D t, vec2 px, float z) {
  // depth-aware 4x4: hides the half-size grid and the rotating noise
  vec4 sum = vec4(0.0); float w = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 q = vUv + (vec2(x, y) - 0.5) * px;
    float k = exp(-abs(viewZ(q) - z) * 14.0 / (0.2 + z * 0.12)) + 1e-4;
    sum += textureLod(t, q, 0.0) * k; w += k;
  }
  return sum / w;
}
vec3 probe(samplerCube c, int i, vec3 p, vec3 r, float lod, inout float w) {
  vec3 e = min(p - uMin[i], uMax[i] - p);
  w = clamp(min(e.x, min(e.y, e.z)) / 1.5 + 0.35, 0.0, 1.0);
  if (w <= 0.0) return vec3(0.0);
  vec3 a = (uMax[i] - p) / r, b = (uMin[i] - p) / r, f = max(a, b);
  vec3 q = p + r * max(0.0, min(f.x, min(f.y, f.z))) - uAt[i];
  // the box has no lid: rays that leave upward see the sky itself
  if (r.y > 0.0 && f.y < min(f.x, f.z)) q = r;
  return textureLod(c, q, lod).rgb;
}
void main() {
  vec4 s = textureLod(tScene, vUv, 0.0);
  vec3 c = max(s.rgb, vec3(0.0));
  if (!(c.r + c.g + c.b < 1e5)) c = vec3(0.0);         // NaN or runaway pixels stop here
  float z = viewZ(vUv), ao = 1.0;
  #ifdef OCC
  if (z < 90.0 && textureLod(tSurface, vUv, 0.0).b < 0.995) {
    vec4 o = soft(tOcc, uHalf, z);
    ao = o.r;
    c *= (1.0 - s.a * (1.0 - o.g) * 0.9) * mix(ao, 1.0, s.a * 0.8);
  }
  #endif
  #ifdef MIRROR
  float mirror = textureLod(tMotion, vUv, 0.0).b;
  if (mirror > 0.012 && z < 400.0) {
    vec4 surf = textureLod(tSurface, vUv, 0.0);
    vec3 vp = viewAt(vUv, z), n = oct(surf.rg);
    vec3 r = normalize(mat3(uViewInv) * reflect(normalize(vp), n)), p = (uViewInv * vec4(vp, 1.0)).xyz;
    float lod = surf.b * 6.5;
    vec3 had = textureLod(tSky, r, max(0.0, lod - 1.0)).rgb, now = had; // what the material already added
    #if PROBES > 1
    { float w; vec3 b = probe(tProbe1, 1, p, r, lod, w); now = mix(now, b, w); }
    #endif
    #if PROBES > 0
    { float w; vec3 b = probe(tProbe0, 0, p, r, lod, w); now = mix(now, b, w); }
    #endif
    #ifdef REFL
    { vec4 q = soft(tRefl, uHalf, z); now = mix(now, q.rgb / max(q.a, 1e-3), clamp(q.a, 0.0, 1.0)); }
    #endif
    c = max(c * 0.15, c + (now - had) * mirror * ao);
  }
  #endif
  #ifdef HAZE
  {
    vec4 h = soft(tHaze, uHazeRes, min(z, 90.0));
    c *= exp(-h.g * 0.0007);
    c += uSunCol * 0.0040 * h.r + uHazeCol * 0.0004 * h.g;
  }
  #endif
  gl_FragColor = vec4(min(c, vec3(60.0)), 1.0);
}`;

const TAA = /* glsl */`
uniform sampler2D tNow, tHist; uniform float uKeep;
vec3 to(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 from(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 stretch(vec3 c) { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b))); }
vec3 past(vec2 uv) { // sharp history: Catmull-Rom in 5 taps
  vec2 p = uv * uRes, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / uRes, t3 = (c + 2.0) / uRes, t12 = (c + w2 / w12) / uRes;
  vec4 s = vec4(0.0);
  s += vec4(squash(textureLod(tHist, vec2(t12.x, t0.y), 0.0).rgb), 1.0) * w12.x * w0.y;
  s += vec4(squash(textureLod(tHist, vec2(t0.x, t12.y), 0.0).rgb), 1.0) * w0.x * w12.y;
  s += vec4(squash(textureLod(tHist, t12, 0.0).rgb), 1.0) * w12.x * w12.y;
  s += vec4(squash(textureLod(tHist, vec2(t3.x, t12.y), 0.0).rgb), 1.0) * w3.x * w12.y;
  s += vec4(squash(textureLod(tHist, vec2(t12.x, t3.y), 0.0).rgb), 1.0) * w12.x * w3.y;
  return max(s.rgb / s.w, vec3(0.0));
}
void main() {
  vec3 now = squash(textureLod(tNow, vUv, 0.0).rgb);
  if (uKeep < 0.5) { gl_FragColor = vec4(stretch(now), 1.0); return; }
  vec2 px = 1.0 / uRes, best = vUv;
  float near = 1.0;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e3), hi = vec3(-1e3);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 q = vUv + vec2(x, y) * px;
    float d = textureLod(tDepth, q, 0.0).r;
    if (d < near) { near = d; best = q; }                // edges move with whatever is in front
    vec3 c = to(squash(textureLod(tNow, q, 0.0).rgb));
    m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
  }
  m1 /= 9.0; m2 = sqrt(max(vec3(0.0), m2 / 9.0 - m1 * m1));
  vec2 mv = textureLod(tMotion, best, 0.0).rg, old = vUv - mv;
  if (old.x < 0.0 || old.x > 1.0 || old.y < 0.0 || old.y > 1.0) { gl_FragColor = vec4(stretch(now), 1.0); return; }
  float speed = length(mv * uRes);
  float g = mix(1.35, 0.85, clamp(speed / 12.0, 0.0, 1.0));
  vec3 a = max(lo, m1 - g * m2), b = min(hi, m1 + g * m2);
  vec3 h = to(past(old)), mid = 0.5 * (a + b), ext = 0.5 * (b - a) + 1e-4, off = (h - mid) / ext;
  float k = max(abs(off.x), max(abs(off.y), abs(off.z)));
  if (k > 1.0) h = mid + (h - mid) / k;                 // pull stale colour into what is here now
  float keep = mix(0.92, 0.80, clamp(speed / 20.0, 0.0, 1.0));
  keep = mix(keep, 0.72, smoothstep(1.5, 5.0, k));
  vec3 c = mix(now, max(vec3(0.0), from(h)), keep);
  gl_FragColor = vec4(stretch(min(c, vec3(0.985))), 1.0);
}`;

const BLUR = /* glsl */`
uniform sampler2D tNow; uniform float uShutter;
void main() {
  // follow the fastest neighbour a little way, so trails leave the edges of moving things
  vec2 mv = textureLod(tMotion, vUv, 0.0).rg; vec2 px = 1.0 / uRes;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? (i == 0 ? 1.0 : -1.0) : 0.0, i < 2 ? 0.0 : (i == 2 ? 1.0 : -1.0)) * 5.0 * px;
    vec2 n = textureLod(tMotion, vUv + o, 0.0).rg;
    if (dot(n * uRes, n * uRes) > dot(mv * uRes, mv * uRes) * 1.5 + 4.0) mv = n;
  }
  mv *= uShutter;
  vec3 c = textureLod(tNow, vUv, 0.0).rgb;
  float len = length(mv * uRes);
  if (len < 0.75) { gl_FragColor = vec4(c, 1.0); return; }
  float cap = uRes.y * 0.022;                            // never longer than about 2% of the picture
  mv *= min(1.0, cap / len);
  float z = viewZ(vUv), w = 1.0, r = ign(gl_FragCoord.xy);
  for (int i = 0; i < SAMPLES; i++) {
    vec2 q = vUv + mv * ((float(i) + r) / float(SAMPLES) - 0.5);
    float zq = viewZ(q);
    vec2 mq = textureLod(tMotion, q, 0.0).rg * uRes * uShutter;
    // the near skater never smears over the background unless it is itself moving that fast
    float k = zq < z - 0.25 ? clamp(length(mq) / max(1.0, len) , 0.0, 1.0) : 1.0;
    if (zq < z - 0.25 && length(mq) < 1.0) k = 0.0;
    c += textureLod(tNow, q, 0.0).rgb * k; w += k;
  }
  gl_FragColor = vec4(c / w, 1.0);
}`;

const DOWN = /* glsl */`
uniform sampler2D tNow; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = min(textureLod(tNow, vUv + o * uPx, 0.0).rgb, vec3(12.0)); return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
void main() {
  gl_FragColor = vec4(s(vec2(0.0)) * 0.25 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125
    + (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625, 1.0);
}`;
const UP = /* glsl */`
uniform sampler2D tNow; uniform vec2 uPx;
void main() {
  vec3 c = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += textureLod(tNow, vUv + vec2(x, y) * uPx, 0.0).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
  gl_FragColor = vec4(c * 0.85, 1.0);
}`;

// Whether the sun disc is in sight is worked out once for the frame, from the depth around it.
const GLARE_VERT = /* glsl */`
varying vec2 vUv; varying float vSun; uniform highp sampler2D tDepth; uniform vec4 uSunAt;
void main() {
  vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0);
  float seen = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.4, r = sqrt(float(i) + 0.5) * 0.005;
    vec2 p = uSunAt.xy + vec2(cos(a) / uSunAt.w, sin(a)) * r;
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) seen += step(0.99999, textureLod(tDepth, p, 0.0).r) / 16.0;
  }
  vSun = seen * uSunAt.z;
}`;

const FINAL = /* glsl */`
uniform sampler2D tNow, tBloom; uniform sampler3D tLut; uniform float uBloom, uExposure; uniform vec4 uSunAt; varying float vSun;
// Light scattered in the lens when the sun is in the picture: a warm pool and thin uneven rays.
vec3 glare(vec2 d) {
  if (vSun <= 0.001) return vec3(0.0);
  float r = length(d), a = atan(d.y, d.x);
  float rays = pow(abs(sin(a * 3.0 + 0.4)), 60.0) + 0.6 * pow(abs(sin(a * 4.0 + 1.3)), 90.0) + 0.35 * pow(abs(sin(a * 7.0 + 0.2)), 40.0);
  float pool = 0.040 / (0.045 + r * r * 5.0) * exp(-r * 2.2);
  return vSun * (vec3(1.0, 0.83, 0.58) * pool * 0.34 + vec3(1.0, 0.90, 0.72) * rays * 0.35 * exp(-r * 9.0));
}
// Filmic curve fitted by Stephen Hill (ACES RRT + ODT); keeps highlights from clipping.
vec3 filmic(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  c = clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 at(vec2 o) { return filmic(textureLod(tNow, vUv + o / uRes, 0.0).rgb * uExposure); }
void main() {
  vec3 raw = textureLod(tNow, vUv, 0.0).rgb;
  #ifdef BLOOM
    raw = mix(raw, textureLod(tBloom, vUv, 0.0).rgb * 0.36, uBloom);
  #endif
  raw += glare(vec2((vUv.x - uSunAt.x) * uSunAt.w, vUv.y - uSunAt.y));
  vec3 c = filmic(raw * uExposure);
  #ifdef SHARPEN
  { // give back the crispness temporal filtering takes, without ringing
    vec3 a = at(vec2(0.0, -1.0)), b = at(vec2(0.0, 1.0)), d = at(vec2(-1.0, 0.0)), e = at(vec2(1.0, 0.0));
    vec3 lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e)));
    vec3 room = clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-3)), 0.0, 1.0);
    vec3 w = sqrt(room) * -0.13;
    c = clamp((c + (a + b + d + e) * w) / (1.0 + 4.0 * w), 0.0, 1.0);
  }
  #endif
  #ifdef EDGES
  { // small FXAA-style filter for the low preset
    float n = luma(at(vec2(-1.0, -1.0))), m = luma(at(vec2(1.0, -1.0))), o = luma(at(vec2(-1.0, 1.0))), p = luma(at(vec2(1.0, 1.0))), q = luma(c);
    float lo = min(q, min(min(n, m), min(o, p))), hi = max(q, max(max(n, m), max(o, p)));
    if (hi - lo > max(0.04, hi * 0.12)) {
      vec2 d = vec2(-((n + m) - (o + p)), (n + o) - (m + p));
      d = clamp(d / (min(abs(d.x), abs(d.y)) + max((n + m + o + p) * 0.03, 0.008)), -6.0, 6.0);
      vec3 a = 0.5 * (at(d * -0.1667) + at(d * 0.1667)), b = a * 0.5 + 0.25 * (at(d * -0.5) + at(d * 0.5));
      float l = luma(b);
      c = l < lo || l > hi ? a : b;
    }
  }
  #endif
  #ifdef LUT
    c = texture(tLut, c * (31.0 / 32.0) + 0.5 / 32.0).rgb;
  #endif
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.20;
  c += (ign(gl_FragCoord.xy) - 0.5) / 255.0;            // hides banding in the sky
  gl_FragColor = vec4(c, 1.0);
}`;

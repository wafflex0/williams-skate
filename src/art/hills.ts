import * as THREE from 'three';
import { GBUFFER_OUT, motionUniforms } from './gbuffer';
import { noiseTexture } from './materials';
import { hazeColor, sunColor, sunDirection } from './sun';

/** Wooded hillsides seen from afar: stands of fall trees with their own light and distance haze. Needs normals only. */
export function hillMaterial(side: THREE.Side = THREE.FrontSide) {
  return new THREE.ShaderMaterial({
    side,
    uniforms: { ...motionUniforms, tNoise: { value: noiseTexture() }, uSun: { value: sunDirection }, uSunCol: { value: sunColor }, uHaze: { value: hazeColor } },
    vertexShader: `varying highp vec4 vClipNow, vClipOld; uniform mat4 uViewProj, uPrevViewProj; varying vec3 vP, vO; varying vec3 vN; varying float vDist;
      void main() { vO = position; vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vec4 m = viewMatrix * vec4(vP, 1.0); vDist = length(m.xyz); gl_Position = projectionMatrix * m; vClipNow = uViewProj * vec4(vP, 1.0); vClipOld = uPrevViewProj * vec4(vP, 1.0); }`,
    fragmentShader: `${GBUFFER_OUT} uniform sampler2D tNoise; uniform vec3 uSun, uSunCol, uHaze; varying vec3 vP, vO; varying vec3 vN; varying float vDist;
      vec4 n(vec2 p) { return texture2D(tNoise, p); }
      void main() {
        vec2 p = vO.xz * mat2(0.8, 0.6, -0.6, 0.8);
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
        vec3 light = uSunCol * 5.5 * max(0.0, dot(N, uSun)) + vec3(0.80, 0.98, 1.30) * (0.6 + 0.4 * N.y);
        col *= light * crown;
        float f = 1.0 - exp(-pow(vDist * 0.00062, 1.05));
        gl_FragColor = vec4(mix(col, uHaze * vec3(0.95, 1.12, 1.30), f * 0.92), 0.5);
        gWrite(vec3(0.0, 0.0, 1.0), 1.0, 0.0, 1.0);
      }`,
  });
}

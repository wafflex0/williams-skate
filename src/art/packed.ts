import * as THREE from 'three';
import { sunDirection } from './sun';

/**
 * Standard material for a colour map plus a packed data map
 * (red/green = normal x/y, blue = roughness), using the mesh's own UVs.
 */
export function packed(map: THREE.Texture, nra: THREE.Texture, o: THREE.MeshStandardMaterialParameters = {}, extra: { fuzz?: number; skin?: boolean } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, ...o, map, normalMap: nra, roughnessMap: nra });
  const z = 'mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));';
  m.defines = { ...m.defines, ...(extra.skin ? { MATTE: '' } : {}) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSunW = { value: sunDirection };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunW;\n#define uSunV normalize((viewMatrix * vec4(uSunW, 0.0)).xyz)');
    if (extra.skin) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.74, 0.70, 0.68);');
    else sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.88)); // very dark cloth reads as black in shade');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', `${z}\nmapN.xy *= normalScale;`))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(roughnessMap, vRoughnessMapUv).b;')
      .replace('#include <aomap_fragment>', /* glsl */`
        ${extra.fuzz ? `{ // cloth fibres catch light at the rim
          float rim = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * rim * ${extra.fuzz.toFixed(2)};
        }` : ''}
        ${extra.skin ? `{ // light bleeding through skin: red creeps past the edge of the shadow
          float n0 = dot(normal, uSunV), soft = smoothstep(-0.45, 0.45, n0) - clamp(n0, 0.0, 1.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.30, 0.16) * max(0.0, soft) * 1.3;
          reflectedLight.indirectDiffuse *= vec3(1.12, 0.98, 0.93);
        }` : ''}
        { // keep the skater readable: open shade, and a thin edge of sun when lit from behind
          reflectedLight.indirectDiffuse *= ${extra.skin ? '0.72' : '1.2'};
          float edge = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 4.0) * max(0.0, dot(normal, uSunV) + 0.35);
          reflectedLight.directDiffuse += (diffuseColor.rgb * 0.7 + 0.05) * vec3(1.0, 0.84, 0.62) * edge * ${extra.skin ? '1.6' : '4.0'};
        }`);
  };
  m.customProgramCacheKey = () => `packed:${extra.fuzz ?? 0}:${extra.skin ?? false}`;
  return m;
}

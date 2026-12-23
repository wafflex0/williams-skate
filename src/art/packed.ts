import * as THREE from 'three';

/**
 * Standard material for a colour map plus a packed data map
 * (red/green = normal x/y, blue = roughness), using the mesh's own UVs.
 */
export function packed(map: THREE.Texture, nra: THREE.Texture, o: THREE.MeshStandardMaterialParameters = {}, extra: { fuzz?: number; skin?: boolean } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, ...o, map, normalMap: nra, roughnessMap: nra });
  const z = 'mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));';
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', `${z}\nmapN.xy *= normalScale;`))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(roughnessMap, vRoughnessMapUv).b;')
      .replace('#include <aomap_fragment>', /* glsl */`
        ${extra.fuzz ? `{ // cloth fibres catch light at the rim
          float rim = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * rim * ${extra.fuzz.toFixed(2)};
        }` : ''}
        ${extra.skin ? 'reflectedLight.indirectDiffuse *= vec3(1.10, 0.98, 0.94);' : ''}`);
  };
  m.customProgramCacheKey = () => `packed:${extra.fuzz ?? 0}:${extra.skin ?? false}`;
  return m;
}

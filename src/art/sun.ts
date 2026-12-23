import * as THREE from 'three';

/** Where the sun stands and the colours of the afternoon. Everything lit reads these. */
// Mid October, about half past three: the sun stands in the south-west, as it does in Williamstown.
const SUN_ELEVATION = 25, SUN_AZIMUTH = 134; // degrees; azimuth from +x (east) toward +z (south)
const PHOTO_ELEVATION = 48, PHOTO_AZIMUTH = 34; // where the sun stands in the photographed sky
export const TURN = THREE.MathUtils.degToRad(PHOTO_AZIMUTH - SUN_AZIMUTH);
export const LOWER = Math.log(1 - PHOTO_ELEVATION / 90) / Math.log(1 - SUN_ELEVATION / 90); // squeezes the photo so its sun lands on ours
const el = THREE.MathUtils.degToRad(SUN_ELEVATION), az = THREE.MathUtils.degToRad(SUN_AZIMUTH);
/** Unit vector toward the sun. */
export const sunDirection = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
export const sunColor = new THREE.Color(1.0, 0.86, 0.66);
export const hazeColor = new THREE.Color(0.52, 0.66, 0.86);

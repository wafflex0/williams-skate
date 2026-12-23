import { onLoadProgress } from './assets';
import { loadMaterials } from './materials';
import { loadPlanting } from './planting';
import { loadScatter } from './scatter';
import { loadSkater } from './skaterModel';
import { loadSky } from './sky';
import { loadTrees } from './trees';

/** Loads every picture and model the game needs. Progress runs 0..1. */
export async function loadArt(progress: (fraction: number) => void) {
  onLoadProgress(progress);
  await Promise.all([loadSky(), loadMaterials(), loadTrees(), loadScatter(), loadPlanting(), loadSkater()]);
}

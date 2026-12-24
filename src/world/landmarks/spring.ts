import { springEast } from './spring-east';
import { springWest } from './spring-west';
import type { Landmark } from './types';

/** Shops and houses that face Spring Street, north to south, west side first. */
export const spring: Landmark[] = [...springWest, ...springEast];

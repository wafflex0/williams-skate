import { Mesh, ShapeUtils, Vector2 } from 'three';
import type { TriMesh } from '../level';
import type { World } from './data';
import { MeshBuilder } from './geometry';
import type { CampusGround } from './ground';
import { worldMaterial } from './materials';
import type { Tree } from './trees';

export type PlantClass = 'verge' | 'foundation' | 'bed' | 'hedge';
/** 1 matters most (beside the main paths), 3 least: drop from 3 upwards on slower machines. */
export type Rank = 1 | 2 | 3;
export interface PlantArea { class: PlantClass; rank: Rank; p: [number, number][] }
export interface PlantTile { areas: PlantArea[]; trees: (Omit<Tree, 'crown'> & { rank: Rank })[] }
/** Invented for the look of the game; nothing in it is mapped. */
export interface PlantingData { artistic: true; note: string; classes: PlantClass[]; tiles: Record<string, PlantTile> }
/** Extra trees beyond the real ones. */
export type ExtraTree = Tree & { rank: Rank; artistic: true };

export const extraTrees = (d: PlantingData): ExtraTree[] => Object.values(d.tiles).flatMap((t) => t.trees.map((q) => ({ ...q, crown: q.height * 0.36, artistic: true as const })));

const HEDGE = 0.95;
/** Hedges are the one kind of planting you cannot ride through. */
export function hedges(world: World, g: CampusGround): { mesh: Mesh; solid: TriMesh } | null {
  const b = new MeshBuilder();
  for (const t of Object.values(world.planting?.tiles ?? {})) for (const a of t.areas) {
    if (a.class !== 'hedge') continue;
    const ring = a.p.map((p) => new Vector2(...p));
    if (ShapeUtils.area(ring) < 0) ring.reverse();
    const top = (p: Vector2) => g.heightAt(p.x, p.y) + HEDGE;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], l = p.distanceTo(q) || 1, nx = (q.y - p.y) / l, nz = -(q.x - p.x) / l;
      const k = b.vertex(p.x, top(p) - HEDGE - 0.3, p.y, nx, 0, nz, 0, 0);
      b.vertex(q.x, top(q) - HEDGE - 0.3, q.y, nx, 0, nz, l, 0);
      b.vertex(q.x, top(q), q.y, nx, 0, nz, l, HEDGE);
      b.vertex(p.x, top(p), p.y, nx, 0, nz, 0, HEDGE);
      b.indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
    });
    const first = b.positions.length / 3;
    for (const p of ring) b.vertex(p.x, top(p), p.y, 0, 1, 0, p.x, p.y);
    for (const [x, y, z] of ShapeUtils.triangulateShape(ring, [])) b.indices.push(first + x, first + z, first + y);
  }
  if (b.empty) return null;
  const mesh = new Mesh(b.build(), worldMaterial('leaf'));
  mesh.name = 'hedge';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return { mesh, solid: { positions: new Float32Array(b.positions), indices: new Uint32Array(b.indices), surface: 'wood' } };
}

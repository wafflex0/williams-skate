// @ts-expect-error the project has no Node types
import { readFile } from 'node:fs/promises';
import { loadCampus, type CampusLevel } from '../../src/world/campus';

let level: Promise<CampusLevel> | null = null;
/** The real campus, read from disk. */
export const campus = () => (level ??= loadCampus(async (name) => {
  const b = await readFile(new URL(`../../src/world/data/${name}`, import.meta.url)) as Uint8Array;
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}));

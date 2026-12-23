import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadCampus, type CampusLevel } from '../../src/world/campus';

let level: Promise<CampusLevel> | null = null;
/** The real campus, read from disk. */
export const campus = () => (level ??= loadCampus(async (name) => {
  const b = await readFile(join(__dirname, '../../src/world/data', name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}));

import { Color } from 'three';
import { crownRadius, type TreeKind, type TreeSpec } from '../art/trees';
import type { CampusGround } from '../world/ground';
import type { ExtraTree } from '../world/planting';
import type { Tree } from '../world/trees';
import { patch } from './cover';

const greens = [0x4f7a2a, 0x5d8530, 0x6f8c34, 0x86963a];
/** The honey locusts beside the arcade on Spring Street. */
const GROVE = [-29.5, 159.5, 14];
const golds = [0xd9a520, 0xe0ac22, 0xc9a42a, 0xb9a030, 0xd8981c];
const broad: [TreeKind, number][] = [['maple', 0.46], ['oak', 0.24], ['elm', 0.16], ['birch', 0.14]];

/**
 * Every mapped tree as a model, and the extra ones planted along paths and streets. Place, height, crown width and leaf or needle are measured; the species is
 * the one of ours whose shape comes closest, with some chance in it, and the colour is an October guess.
 */
export function campusTrees(ground: CampusGround, trees: (Tree | ExtraTree)[]): TreeSpec[] {
  const paved = (x: number, z: number) => { let n = 0; for (let a = 0; a < 8; a++) if (!ground.isGreenExact(x + Math.cos(a * 0.785) * 4, z + Math.sin(a * 0.785) * 4)) n++; return n; };
  return trees.map((t): TreeSpec => {
    const h = Math.abs(Math.sin(t.x * 91.7 + t.z * 47.3) * 9731.7) % 1, h2 = (h * 97.13) % 1;
    const at = { x: t.x, y: t.y, z: t.z, height: Math.min(28, t.height) };
    // Hemlock, spruce and pine: dark and a little blue
    if (t.kind === 'conifer') return { ...at, kind: 'conifer', color: new Color(0.34 + h * 0.12, 0.46 + h2 * 0.1, 0.46 + h * 0.12) };
    if ('look' in t && t.look) return { ...at, kind: t.look === 'locust' ? 'elm' : 'raised', color: golds[Math.floor(h * golds.length)] }; // honey locusts, gold and half turned
    if (Math.hypot(t.x - GROVE[0], t.z - GROVE[1]) < GROVE[2]) return { ...at, kind: 'elm', color: golds[Math.floor(h * golds.length)] };
    if ('artistic' in t) return { ...at, kind: 'street' };
    let kind: TreeKind = 'maple', best = -1;
    broad.forEach(([k, share], i) => {
      const fit = share * (0.4 + ((h * (i + 3) * 17.7) % 1)) * Math.exp(-3 * Math.abs(Math.log(crownRadius(k, at.height) / Math.max(1, t.crown))));
      if (fit > best) { best = fit; kind = k; }
    });
    // Trees beside a street or path arch over it.
    if (at.height > 8 && t.crown > at.height * 0.3 && paved(t.x, t.z) > 1) kind = 'street';
    // Whole groups turn late, and some trees everywhere are still green.
    const late = h2 < 0.10 + 0.3 * patch(t.x, t.z, 160, 4) ** 2;
    return late ? { ...at, kind, color: greens[Math.floor(h * 4)] } : { ...at, kind };
  });
}

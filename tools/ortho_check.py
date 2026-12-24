"""Compares the game's ground with the 2025 aerial photo, metre by metre inside the campus boundary: paved or green?

  ORTHO=folder/with/jp2/tiles python tools/ortho_check.py [data folder] [--min 90]

Skipped: deep shade, tree crowns, within 2 m of buildings, water, artificial turf and painted courts (both
bright in near infrared or full of rubber), dead leaves and mulch, and anything the
photo leaves in doubt. Prints the agreement and the largest places that differ; with --min it fails below that percentage.
"""
import gzip
import json
import os
import struct
import sys

import numpy as np
from scipy import ndimage as nd
from shapely.geometry import Polygon

import ortho
import ortho_edits
from common import CACHE, E0, N0, OUT


def tiles(folder):
    """The game's half-metre surface kinds, on the photo's grid."""
    C = json.load(gzip.open(os.path.join(folder, 'campus.json.gz')))
    out, T = np.full((ortho.H, ortho.W), 255, 'u1'), C['tile']
    for tx, tz in C['tiles']:
        b = gzip.open(os.path.join(folder, f'tile_{tx}_{tz}.bin.gz')).read()
        n = struct.unpack('<I', b[:4])[0]
        t, at, size = json.loads(b[4:4 + n])['s']
        s = np.kron(np.frombuffer(b, 'u1', size, 4 + n + at).reshape(T * 2, T * 2), np.ones((2, 2), 'u1'))
        r, c = int((tz * T - ortho.Z0) / ortho.R), int((tx * T - ortho.X0) / ortho.R)
        r0, c0, r1, c1 = max(0, r), max(0, c), min(ortho.H, r + T * 4), min(ortho.W, c + T * 4)
        if r1 > r0 and c1 > c0:
            out[r0:r1, c0:c1] = s[r0 - r:r1 - r, c0 - c:c1 - c]
    return C, out


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else OUT
    C, kinds = tiles(folder)
    q = np.load(os.path.join(CACHE, 'grids.npz'))
    e = ortho.evidence({k: q[k] for k in ('dsm', 'ground', 'inten')}, ortho.photo(), 0, 0, ortho.H, ortho.W)
    utm = lambda rings: [Polygon([(E0 + x, N0 - z) for x, z in r]).buffer(0) for r in rings]
    B = json.load(open(os.path.join(CACHE, 'buildings.json')))['buildings']
    solid = ortho.burn([Polygon([(E0 + x, N0 - z) for x, z in b['outline']]).buffer(2) for b in B]) > 0
    turf = ortho.burn([ortho_edits.shape(x) for x in ortho_edits.read('ortho_edits.json').get('edits', []) if 'artificial turf' in x['note'] or x.get('kind') in ('court', 'courtInner')]) > 0
    use = (ortho.burn(utm(C['boundary'])) > 0) & ~solid & ~turf & (kinds != 255) & (kinds != 5) & (kinds != 10)
    use &= (e['light'] > 62) & ~nd.binary_dilation(e['tall'] > 2, iterations=3)
    use &= ~((e['warm'] > 14) & (e['dry'] > -.09) & (e['light'] < 150) & (e['red'] < 45))    # leaves, mulch, worn lawn
    paved, green = nd.uniform_filter(e['dry'], 3) < -.02, nd.uniform_filter(e['dry'], 3) > .05
    use &= paved | green
    game = ~np.isin(kinds, (0, 5, 10))
    grid = np.zeros_like(use)
    grid[2::4, 2::4] = True
    m = use & grid
    good = (paved == game) & m
    print(f'{m.sum()} points one metre apart; agreement {100 * good.sum() / m.sum():.2f} %')
    print(f'  paved in the photo and in the game {100 * (good & paved).sum() / (m & paved).sum():.2f} %, green in both {100 * (good & green).sum() / (m & green).sum():.2f} %')
    wrong = nd.binary_opening(use & (paved != game), iterations=1)
    lab, n = nd.label(wrong)
    size = np.bincount(lab.ravel()) * ortho.R ** 2
    size[0] = 0
    print('largest places that differ (x, z, square metres):')
    for i in np.argsort(-size)[:15]:
        r, c = np.argwhere(lab == i).mean(0)
        print(f'  {ortho.X0 + c * ortho.R:.0f}, {ortho.Z0 + r * ortho.R:.0f}  {size[i]:.0f}  {"paved" if paved[lab == i].any() else "green"} in the photo only')
    if '--min' in sys.argv and 100 * good.sum() / m.sum() < float(sys.argv[sys.argv.index('--min') + 1]):
        sys.exit('below the limit')


if __name__ == '__main__':
    main()

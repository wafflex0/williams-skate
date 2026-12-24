"""Roof colours from the 2025 aerial photograph.

  ORTHO=/folder/with/jp2 python tools/roofcolour.py    # once: joins the MassGIS tiles into cache/ortho.npy

buildings.py then measures every roof part and keeps the result in raw/roof_colours.json, so the map can be
rebuilt without the photograph (2025 aerial photo, 15 cm, credit MassGIS). Only colours are kept, no pictures.
"""
import colorsys
import glob
import json
import os

import numpy as np
import shapely

from common import CACHE, E0, E1, HERE, N0, N1, S0, W0

STEP = 0.2
SURVEY = os.path.join(HERE, 'raw', 'roof_colours.json')
PHOTO = os.path.join(CACHE, 'ortho.npy')


def join(folder):
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.merge import merge
    out = np.zeros((round((N1 - S0) / STEP), round((E1 - W0) / STEP), 3), 'u1')
    tiles = [rasterio.open(f) for f in glob.glob(os.path.join(folder, '**', '*.jp2'), recursive=True)]
    for y in range(S0, N1, 292):
        for x in range(W0, E1, 260):
            b = (x, y, x + 260, min(N1, y + 292))
            near = [t for t in tiles if t.bounds.left < b[2] and t.bounds.right > b[0] and t.bounds.bottom < b[3] and t.bounds.top > b[1]]
            if near:
                a, _ = merge(near, bounds=b, res=STEP, indexes=[1, 2, 3], resampling=Resampling.average)
                r, c = round((N1 - b[3]) / STEP), round((x - W0) / STEP)
                out[r:r + a.shape[1], c:c + a.shape[2]] = np.moveaxis(a, 0, 2)
    np.save(PHOTO, out)


def material(rgb, flat):
    """The photograph's colour as a roof one could buy: (kind, sRGB)."""
    r, g, b = (float(v) for v in rgb)
    light, sat = max(r, g, b), (max(r, g, b) - min(r, g, b)) / max(1, max(r, g, b))
    if flat and light > 185:
        return 'membrane', (222, 221, 214)  # burnt out in the photograph
    if light > 205:
        return 'metal', (205, 206, 203)
    if g > r * 1.10 and g > b * 1.02:
        return 'copper', (r * .9, g * .95, b * .92)
    if r > g * 1.6 and r > 95:
        return 'red', (r, g, b)
    # Grey and brown roofs: keep the hue, but not the blue of the sky or the noise of a small sample.
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    c = colorsys.hsv_to_rgb(h, min(s, .30) * (.8 if .5 < h < .75 else 1), min(max(v * .86, .19), .64))
    return ('membrane' if flat and light > 150 else 'tar' if flat else 'shingle'), tuple(q * 255 for q in c)


class Roofs:
    def __init__(self):
        self.photo = np.load(PHOTO, mmap_mode='r') if os.path.exists(PHOTO) else None
        self.known = {} if self.photo is not None or not os.path.exists(SURVEY) else json.load(open(SURVEY))['roofs']
        self.out = {}

    def part(self, wid, poly, flat):
        """{'c': '#rrggbb', 'm': kind} of one roof part, or {} if it cannot be seen."""
        x, y = poly.centroid.x, poly.centroid.y
        if self.photo is None:
            far = lambda k: (k[0] - x + E0) ** 2 + (N0 - k[1] - y) ** 2
            near = min(self.known.get(wid, []), key=far, default=None)
            return dict(c=near[2], m=near[3]) if near and far(near) < 9 else {}
        for d in (-1.3, -.7, -.3):  # tall roofs lean a metre or so in the photograph
            q = poly.buffer(d)
            if q.area > 6:
                break
        if q.is_empty:
            return {}
        b = q.bounds
        r0, c0 = int((N1 - b[3]) / STEP), int((b[0] - W0) / STEP)
        r, c = np.mgrid[r0:int((N1 - b[1]) / STEP) + 1, c0:int((b[2] - W0) / STEP) + 1]
        m = shapely.contains_xy(q, W0 + (c + .5) * STEP, N1 - (r + .5) * STEP)
        if m.sum() < 12:
            return {}
        px = np.asarray(self.photo[r0:r0 + m.shape[0], c0:c0 + m.shape[1]])
        if r0 < 0 or c0 < 0 or px.shape[:2] != m.shape:
            return {}
        px = px[m].astype('f4')
        light = px.max(1)
        lo, hi = np.percentile(light, [45, 90])  # the sunlit half, without glare and white pipes
        kind, rgb = material(np.median(px[(light >= lo) & (light <= hi)], 0), flat)
        hexa = '#%02x%02x%02x' % tuple(int(min(255, max(0, v))) for v in rgb)
        self.out.setdefault(wid, []).append([round(x - E0, 1), round(N0 - y, 1), hexa, kind])
        return dict(c=hexa, m=kind)

    def save(self):
        if self.photo is not None:
            with open(SURVEY, 'w') as f:
                f.write('{"about":"x, z, colour and kind of every roof part, measured by roofcolour.py in the 2025 aerial photograph (MassGIS)","roofs":{\n')
                f.write(',\n'.join(f'"{k}":' + json.dumps(v, separators=(',', ':')) for k, v in self.out.items()) + '\n}}\n')


if __name__ == '__main__':
    join(os.environ['ORTHO'])

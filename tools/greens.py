"""What kind of green each square metre is, for the 3D grass: mapped areas first, then what the lidar shows."""
import os

import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely.geometry import Polygon

from common import CACHE, N1, W0

GREENS = ['lawn', 'rough', 'sportsField', 'gardenBed', 'woodland']


def classify(osm, dem2, houses, paved):
    """1 m grid over the raster window."""
    g = np.load(os.path.join(CACHE, 'grids.npz'))
    h = np.clip(g['dsm'] - dem2, 0, 50)
    H, W = h.shape[0] // 2, h.shape[1] // 2
    tf = from_origin(W0, N1, 1, 1)
    burn = lambda gs: features.rasterize([(q, 1) for q in gs if not q.is_empty], (H, W), transform=tf, dtype='uint8').astype(bool) if len(gs) else np.zeros((H, W), bool)
    half = lambda a: a.reshape(H, 2, W, 2).mean((1, 3))
    solid = burn([b.buffer(1) for b in houses])
    pave = burn(paved)
    canopy = half(((h > 3) & (h < 45)).astype('f4')) * ~solid
    # Tall grass and brush: first returns 0.25 to 2.5 m above bare ground, over an area too large to be a hedge.
    brush = half(((h > .25) & (h < 2.5)).astype('f4')) * ~solid * ~pave
    free = nd.uniform_filter((~solid & ~pave).astype('f4'), 25)
    wide = lambda a, n: nd.uniform_filter(a, n) / np.maximum(nd.uniform_filter((~solid & ~pave).astype('f4'), n), .3)
    out = np.zeros((H, W), 'u1')
    rough = nd.binary_opening((wide(brush, 11) > .5) & (free > .5), iterations=3)
    wood = nd.binary_opening((wide(canopy, 25) > .62) & (free > .75), iterations=6)
    poly = lambda f: [Polygon(p).buffer(0) for p, t, _ in osm.ways.values() if len(p) > 3 and f(t)]
    mown = burn(poly(lambda t: t.get('landuse') in ('cemetery', 'recreation_ground') or t.get('golf') in ('fairway', 'green', 'tee')))
    size = lambda m, n: nd.binary_dilation(m) & np.isin(nd.label(m)[0], np.where(np.bincount(nd.label(m)[0].ravel()) >= n)[0][1:])
    out[size(rough, 250) & ~mown] = 1
    out[size(wood, 900)] = 4
    out[burn(poly(lambda t: t.get('leisure') == 'garden' or t.get('landuse') == 'flowerbed'))] = 3
    out[burn(poly(lambda t: (t.get('leisure') == 'pitch' and t.get('sport') not in ('tennis', 'basketball', 'skateboard')) or t.get('golf') == 'green'))] = 2
    return out

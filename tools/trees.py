"""Real tree positions: peaks in the lidar canopy, away from buildings and pavement."""
import os

import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd

from common import CACHE, N1, W0


def find(area, buildings, pavement, dem2):
    """Rows of x, y, height, crown radius, conifer(0/1). Conifer is a guess from how little laser light got through."""
    g = np.load(os.path.join(CACHE, 'grids.npz'))
    h = g['dsm'] - dem2
    tf = from_origin(W0, N1, .5, .5)
    burn = lambda s: features.rasterize([(q, 1) for q in s if not q.is_empty], h.shape, transform=tf, dtype='uint8').astype(bool)
    built = burn([b.buffer(1.0) for b in buildings])
    h = np.where(built | (h > 45), 0, h)
    s = nd.gaussian_filter(h, 1.2)
    peaks = np.zeros(h.shape, bool)
    # Taller trees have wider crowns, so they claim a wider neighbourhood.
    for lo, hi, r in ((3, 7, 3), (7, 13, 5), (13, 20, 7), (20, 45, 9)):
        disk = np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r
        peaks |= (s == nd.maximum_filter(s, footprint=disk)) & (h >= lo) & (h < hi)
    r, c = np.where(peaks)
    x, y = W0 + (c + .5) / 2, N1 - (r + .5) / 2
    keep = shapely.contains_xy(area, x, y)
    r, c, x, y = r[keep], c[keep], x[keep], y[keep]
    top = nd.maximum_filter(h, size=3)[r, c]
    # Lamp posts and wires: a real crown covers some ground.
    wide = nd.uniform_filter((h > 2.0).astype('f4'), 5)[r, c]
    through = nd.uniform_filter(g['low'].astype('f4'), 7)[r, c] / np.maximum(nd.uniform_filter(g['hits'].astype('f4'), 7)[r, c], 1e-3)
    ok = (wide > .5) & (top > 3)
    # A trunk standing in a road or path is lidar offset, not a real tree.
    ok &= ~shapely.contains_xy(pavement.buffer(.5), x, y)
    x, y, top, through = x[ok], y[ok], top[ok], through[ok]
    crown = np.clip(1.1 + top * .16, 1.4, 5.5)
    return np.stack([x, y, top, crown, (through < .12).astype(float)], 1)

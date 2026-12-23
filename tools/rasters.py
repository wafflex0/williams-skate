"""Turn both point clouds into 0.5 m grids plus the points that lie on buildings.

The 2024 flight covers x 646500-648000, y 4729500-4731000 here (nearly all of the campus); the
2015 flight fills in around it. Intensities are rescaled so asphalt and grass match.
"""
import gzip
import json
import os

import laspy
import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely.geometry import LineString, Polygon, shape

from common import CACHE, E1, N1, OSM, RAW, S0, W0, Raster, to_utm

RES = 0.5
W, H = int((E1 - W0) / RES), int((N1 - S0) / RES)
NEW = (646500, 4729500, 648000, 4731000)
DARK = 14500


def massgis():
    j = json.load(gzip.open(os.path.join(RAW, 'massgis_structures.geojson.gz')))
    out = []
    for f in j['features']:
        g = shapely.transform(shape(f['geometry']), lambda a: np.stack(to_utm.transform(a[:, 0], a[:, 1]), 1))
        out += [(f['properties'], p) for p in getattr(g, 'geoms', [g])]
    return out


class Grids:
    def __init__(self):
        f = lambda v: np.full(W * H, v, 'f4')
        self.dsm, self.solid, self.ground = f(-1e9), f(-1e9), f(1e9)
        self.n, self.s = np.zeros(W * H, 'f4'), np.zeros(W * H, 'f8')
        self.hits, self.low = np.zeros(W * H, 'u4'), np.zeros(W * H, 'u4')
        self.keep = []

    def add(self, x, y, z, inten, cls, ret, num, houses, dem):
        m = (cls != 7) & (cls != 18) & (x >= W0) & (x < E1) & (y >= S0) & (y < N1)
        x, y, z, inten, cls, ret, num = (a[m] for a in (x, y, z, inten, cls, ret, num))
        i = ((N1 - y) / RES).astype(int).clip(0, H - 1) * W + ((x - W0) / RES).astype(int).clip(0, W - 1)
        first, one, gr = ret == 1, num == 1, cls == 2
        np.maximum.at(self.dsm, i[first], z[first])
        np.maximum.at(self.solid, i[one], z[one])
        np.minimum.at(self.ground, i[gr], z[gr])
        g = gr & one
        self.n += np.bincount(i[g], minlength=W * H)
        self.s += np.bincount(i[g], weights=inten[g], minlength=W * H)
        self.hits += np.bincount(i, minlength=W * H).astype('u4')
        self.low += np.bincount(i[gr], minlength=W * H).astype('u4')
        b = houses.ravel()[i] & ((one & (cls != 2)) | (cls == 6))
        x, y, z = x[b], y[b], z[b]
        b = z - dem.sample(x, y) > 1.6
        self.keep.append(np.stack([x[b] - W0, y[b] - S0, z[b]], 1).astype('f4'))

    def done(self, roads, grass):
        def fill(a, bad):
            a = a.reshape(H, W)
            i = nd.distance_transform_edt(a == np.float32(bad), return_distances=False, return_indices=True)
            return a[tuple(i)]
        blur = lambda a: nd.gaussian_filter(a.reshape(H, W).astype('f4'), 0.8)
        n = blur(self.n)
        v = np.where(n > 0.05, blur(self.s) / np.maximum(n, 1e-3), np.nan)
        a, b = np.nanmedian(v[roads]), np.nanmedian(v[grass])
        print('asphalt, grass intensity', a, b)
        v = 7550 + (v - a) * 13200 / (b - a)
        return dict(dsm=fill(self.dsm, -1e9), solid=fill(self.solid, -1e9), ground=fill(self.ground, 1e9),
                    inten=v.astype('f4'), hits=self.hits.reshape(H, W), low=self.low.reshape(H, W))


def main():
    osm = OSM()
    dem = Raster(np.load(os.path.join(CACHE, 'dem.npy')), 1)
    tf = from_origin(W0, N1, RES, RES)
    burn = lambda gs: features.rasterize([(g, 1) for g in gs], (H, W), transform=tf, dtype='uint8').astype(bool)
    foot = [Polygon(p).buffer(4) for p, t, _ in osm.ways.values() if 'building' in t and len(p) > 3]
    houses = burn(foot + [p.buffer(4) for _, p in massgis()])
    roads = burn([LineString(p).buffer(1.2) for p, t, _ in osm.ways.values() if t.get('highway') in ('residential', 'tertiary', 'secondary') and len(p) > 1])
    grass = burn([Polygon(p).buffer(-3) for p, t, _ in osm.ways.values() if len(p) > 3 and (t.get('landuse') == 'grass' or t.get('leisure') == 'park')])

    z = np.load(os.path.join(CACHE, 'points2015.npz'))
    p, c = z['p'], z['c']
    old = Grids()
    old.add(p[:, 0].astype('f8') + W0, p[:, 1].astype('f8') + S0, p[:, 2], p[:, 3], c[:, 0], c[:, 1], c[:, 2], houses, dem)
    old_pts = old.keep
    old = old.done(roads, grass)
    del p, c, z
    new = Grids()
    with laspy.open(os.path.join(CACHE, 'campus2024.laz')) as f:
        print(f.header.point_count, f.header.mins, f.header.maxs)
        for q in f.chunk_iterator(8_000_000):
            new.add(np.asarray(q.x), np.asarray(q.y), np.asarray(q.z, 'f4'), np.asarray(q.intensity, 'f4'), np.asarray(q.classification),
                    np.asarray(q.return_number), np.asarray(q.number_of_returns), houses, dem)
    new_pts = new.keep
    x0, x1 = int((NEW[0] - W0) / RES), int((NEW[2] - W0) / RES)
    y0 = int((N1 - NEW[3]) / RES)
    m = np.zeros((H, W), bool)
    m[y0:, x0:x1] = True
    new = new.done(roads & m, grass & m)
    out = {k: np.where(m, new[k], old[k]) for k in old}
    # Keep the 2015 surface as well, to report what changed between the flights.
    np.savez(os.path.join(CACHE, 'grids.npz'), dark=np.float32(DARK), old_solid=old['solid'], is_new=m, **out)
    a, b = np.concatenate(old_pts), np.concatenate(new_pts)
    X, Y = a[:, 0] + W0, a[:, 1] + S0
    a = a[~((X >= NEW[0]) & (X < NEW[2]) & (Y >= NEW[1]) & (Y < NEW[3]))]
    np.savez(os.path.join(CACHE, 'roofpoints.npz'), p=np.concatenate([a, b]), n2015=len(a))
    print('roof points', len(a), len(b))


if __name__ == '__main__':
    main()

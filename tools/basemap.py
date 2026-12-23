"""Curbs, islands, walks and courts from the college's Campus Basemap Template -> raw/basemap_surfaces.json.gz

The template is an owner-supplied PDF, undated and about 2010 to 2013, used here for a private game. It is
not in the repository; this script reads its line work (BASEMAP_LINES, a JSON of polylines) and keeps only
closed cells whose surface the 2024 lidar still confirms. If the game is ever shared, delete the output
file and run build.py: everything falls back to OpenStreetMap and lidar alone.
"""
import gzip
import json
import os
import sys

import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

from common import CACHE, DATUM, E0, N0, N1, RAW, W0, to_utm

FILE = os.path.join(RAW, 'basemap_surfaces.json.gz')


def load():
    """{kind: [polygon]} in UTM, or None when the layer has been removed."""
    if not os.path.exists(FILE):
        return None
    j = json.load(gzip.open(FILE))
    un = lambda r: [(E0 + x, N0 - z) for x, z in r]
    return {k: [Polygon(un(p[0]), [un(h) for h in p[1:]]).buffer(0) for p in v] for k, v in j['cells'].items()}


def main():
    src = json.load(open(os.environ['BASEMAP_LINES']))
    lon0, lat0 = src['origin_lonlat']
    kx, ky = 111320 * np.cos(np.radians(lat0)) * 1.00224, 111078.
    lines, houses = [], []
    for l in src['lines']:
        a = np.array(l['pts'])
        a = np.stack(to_utm.transform(lon0 + a[:, 0] / kx, lat0 + a[:, 1] / ky), 1) + DATUM
        a = a[np.r_[True, np.hypot(*np.diff(a, axis=0).T) > 1e-3]]
        if len(a) < 2:
            continue
        (houses if l['colour'] != 'black' and l['width'] in (1.3, 1.59) else lines).append(a)
    # Fine alignment to the lidar-aligned building outlines.
    B = json.load(open(os.path.join(CACHE, 'buildings.json')))['buildings']
    ref = np.concatenate([shapely.get_coordinates(Polygon(np.array(b['outline']) * [1, -1] + [E0, N0]).exterior.segmentize(.5)) for b in B if b['campus']])
    pts = np.concatenate([shapely.get_coordinates(LineString(a).segmentize(.5)) for a in houses if len(a) > 1])
    tree, M = cKDTree(ref), np.array([[1, 0], [0, 1], [0, 0]], 'f8')
    c = pts.mean(0)
    one = lambda p: np.column_stack([p - c, np.ones(len(p))])
    first = tree.query(pts)[0]
    M[2] = c
    for r in [4] * 5 + [2.5] * 10 + [1.5] * 10:
        q = one(pts) @ M
        d, i = tree.query(q)
        m = d < r
        M = np.linalg.lstsq(one(pts[m]), ref[i[m]], rcond=None)[0]
    d = tree.query(one(pts) @ M)[0]
    print('moved', (M[2] - c).round(2), 'scale', np.sqrt(abs(np.linalg.det(M[:2]))).round(5), 'median distance to buildings', np.median(first[first < 5]).round(2), '->', np.median(d[d < 5]).round(2))
    lines = [LineString(one(a) @ M) for a in lines if len(a) > 1]
    houses = [LineString(one(a) @ M) for a in houses if len(a) > 1]
    lines = [l for l in lines if l.length > .02]
    # Join line ends that nearly meet, so curbs close.
    every = lines + houses
    ends = np.array([p for l in every for p in (l.coords[0], l.coords[-1])])
    t = STRtree(every)
    joins = []
    used = cKDTree(ends)
    lonely = [k for k, n in enumerate(used.query_ball_point(ends, .02)) if len(n) == 1]
    for k in lonely:
        p = shapely.Point(ends[k])
        for j in t.query(p.buffer(1.6)):
            if j != k // 2 and .001 < every[j].distance(p) < 1.6:
                q = shapely.ops.nearest_points(every[j], p)[0]
                v = np.array(q.coords[0]) - ends[k]
                joins.append(LineString([ends[k], ends[k] + v * 1.02]))
    net = unary_union([shapely.set_precision(g, .01) for g in every + joins])
    cells = [p for p in polygonize(net) if p.area > .6]
    print('lines', len(lines), 'joined ends', len(joins), 'cells', len(cells), round(sum(p.area for p in cells)))

    g = np.load(os.path.join(CACHE, 'grids.npz'))
    inten, new = np.nan_to_num(g['inten'], nan=17000), g['is_new']
    built = STRtree([Polygon(np.array(b['outline']) * [1, -1] + [E0, N0]).buffer(0) for b in B])
    out = {'asphalt': [], 'concrete': [], 'grass': []}
    if '--debug' in sys.argv:
        np.save(os.path.join(CACHE, 'cells.npy'), np.array([p.wkb for p in cells], dtype=object), allow_pickle=True)
    skip = 0
    for p in cells:
        if p.area > 30000:
            continue
        core = p.buffer(-.6) if p.buffer(-.6).area > 1 else p.buffer(-.25)
        core = p if core.is_empty else core
        x0, y0, x1, y1 = p.bounds
        r0, c0 = int((N1 - y1) * 2) - 1, int((x0 - W0) * 2) - 1
        r1, c1 = int((N1 - y0) * 2) + 2, int((x1 - W0) * 2) + 2
        if r0 < 0 or c0 < 0 or r1 > inten.shape[0] or c1 > inten.shape[1]:
            continue
        if sum(built.geometries[i].intersection(p).area for i in built.query(p)) > .3 * p.area:
            continue
        m = features.rasterize([(core, 1)], (r1 - r0, c1 - c0), transform=from_origin(W0 + c0 / 2, N1 - r0 / 2, .5, .5), dtype='uint8', all_touched=core.area < 6).astype(bool)
        v = inten[r0:r1, c0:c1][m]
        if len(v) < 3 or not new[r0:r1, c0:c1].all():
            continue
        lo, med, hi = np.percentile(v, (20, 50, 80))
        thin = 2 * p.area / p.length  # about the width of a strip
        if med < 11500 and hi < 14500:
            out['asphalt'].append(p)
        elif med < 17200 and lo > 9500 and hi < 18800 and thin < 5:
            out['concrete'].append(p)
        elif med > 16500 and lo > 14500:
            out['grass'].append(p)
        else:
            skip += 1
    print({k: (len(v), round(sum(p.area for p in v))) for k, v in out.items()}, 'not confirmed', skip)
    res = {}
    for k, v in out.items():
        if k == 'grass':
            v = [p for p in v if p.area < 4000]
        else:
            v = [q for q in getattr(unary_union([p.buffer(.01) for p in v]), 'geoms', []) if q.area > 2]
        loc = lambda r: [[round(x - E0, 2), round(N0 - y, 2)] for x, y in r.coords[:-1]]
        v = [p.simplify(.03) for p in v]
        res[k] = [[loc(p.exterior)] + [loc(h) for h in p.interiors if Polygon(h).area > .3] for p in v if p.geom_type == 'Polygon']
    head = {'source': 'Williams College Campus Basemap Template (PDF supplied by the owner; undated, about 2010 to 2013)',
            'rights': 'Copyright status unknown. For the private version of this game only. Delete this file and rebuild before sharing the game.',
            'method': 'tools/basemap.py: cells of the line work that 2024 lidar intensity still confirms; local metres [x, z]', 'cells': res}
    with open(FILE, 'wb') as f, gzip.GzipFile('', 'wb', 9, fileobj=f, mtime=0) as z:
        z.write(json.dumps(head, separators=(',', ':')).encode())
    print(os.path.getsize(FILE))


if __name__ == '__main__':
    main()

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

from common import CACHE, DATUM, E0, N0, N1, OSM, RAW, W0, to_utm

FILE = os.path.join(RAW, 'basemap_surfaces.json.gz')


def load():
    """{kind: [polygon]} in UTM, or None when the layer has been removed."""
    if not os.path.exists(FILE):
        return None
    j = json.load(gzip.open(FILE))
    un = lambda r: [(E0 + x, N0 - z) for x, z in r]
    lay = {k: [Polygon(un(p[0]), [un(h) for h in p[1:]]).buffer(0) for p in v] for k, v in j['cells'].items()}
    return {**lay, 'curbs': [LineString(un(l)) for l in j['curbs']], 'fieldLines': [LineString(un(l)) for l in j['fieldLines']]}


def aligned():
    """All drawn lines and building outlines, fitted to the lidar-aligned buildings. Also the buildings and line styles."""
    src = json.load(open(os.environ['BASEMAP_LINES']))
    lon0, lat0 = src['origin_lonlat']
    kx, ky = 111320 * np.cos(np.radians(lat0)) * 1.00224, 111078.
    lines, houses, kinds = [], [], []
    for l in src['lines']:
        a = np.array(l['pts'])
        a = np.stack(to_utm.transform(lon0 + a[:, 0] / kx, lat0 + a[:, 1] / ky), 1) + DATUM
        a = a[np.r_[True, np.hypot(*np.diff(a, axis=0).T) > 1e-3]]
        if len(a) < 2:
            continue
        (houses if l['colour'] != 'black' and l['width'] in (1.3, 1.59) else lines).append(a)
        if l['colour'] == 'black' or l['width'] not in (1.3, 1.59):
            kinds.append((l['colour'], l['width']))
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
    lines = [LineString(one(a) @ M) for a in lines]
    houses = [LineString(one(a) @ M) for a in houses if len(a) > 1]
    return lines, houses, kinds, B


def closing(every):
    """Short links that join line ends which nearly meet, so drawn shapes close."""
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
    return joins


def main():
    lines, houses, kinds, B = aligned()
    every = lines + houses
    joins = closing(every)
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
        elif lo > 9000 and thin < 5 and (med < 17200 and hi < 18800 or med < 19000 and thin < 3.5 and p.area > 15):
            out['concrete'].append(p)
        elif med > (19500 if thin < 3.5 else 17500) and lo > 14500:
            out['grass'].append(p)
        else:
            skip += 1
    print({k: (len(v), round(sum(p.area for p in v))) for k, v in out.items()}, 'not confirmed', skip)
    # Walks and roads run on past the edge of the drawing, so they rarely close. Their edges are the lawns' edges:
    # take the gaps between confirmed lawns, and keep each 8 m piece that the lidar sees as paved.
    green = unary_union(out['grass'])
    solid = unary_union([b.buffer(.3) for b in built.geometries])
    gaps = green.buffer(3.2, quad_segs=3).buffer(-3.2, quad_segs=3).difference(green).difference(unary_union(out['asphalt'] + out['concrete'])).difference(solid)
    gaps = gaps.buffer(-.4, quad_segs=2).buffer(.4, quad_segs=2)
    n = [0, 0]
    x0, y0, x1, y1 = gaps.bounds
    for bx in np.arange(x0, x1, 8):
        col = shapely.clip_by_rect(gaps, bx, y0, bx + 8, y1)
        for by in np.arange(y0, y1, 8):
            piece = shapely.clip_by_rect(col, bx, by, bx + 8, by + 8)
            for p in getattr(piece, 'geoms', [piece]):
                if p.geom_type != 'Polygon' or p.area < .4:
                    continue
                q = p.buffer(-.3) if p.buffer(-.3).area > .3 else p
                b = q.bounds
                r0, c0 = int((N1 - b[3]) * 2), int((b[0] - W0) * 2)
                r1, c1 = int((N1 - b[1]) * 2) + 1, int((b[2] - W0) * 2) + 1
                m = features.rasterize([(q, 1)], (r1 - r0, c1 - c0), transform=from_origin(W0 + c0 / 2, N1 - r0 / 2, .5, .5), dtype='uint8', all_touched=True).astype(bool)
                v = np.median(inten[r0:r1, c0:c1][m]) if m.any() else 3e4
                n[int(v < 18800)] += 1
                if v < 18800:
                    out['asphalt' if v < 11500 else 'concrete'].append(p)
    print('strips between lawns: kept', n[1], 'dropped', n[0])

    # Curb lines, and the thin lines painted on courts and fields. Drawn lines, so no surface check applies;
    # build.py keeps curbs only where its own pavement still ends within reach of one.
    flat = lambda gs: [[[round(x - E0, 2), round(N0 - y, 2)] for x, y in l.coords] for l in gs]
    merge = lambda gs: [l.simplify(.03) for l in getattr(shapely.line_merge(unary_union(gs)), 'geoms', []) if l.length > 1]
    curbs = merge([l for l, k in zip(lines, kinds) if k == ('black', 1.01)])
    marks = merge([l for l, k in zip(lines, kinds) if k == ('grey', .36)])
    pitch = unary_union([Polygon(p).buffer(3) for p, t, _ in OSM().ways.values() if len(p) > 3 and t.get('leisure') in ('pitch', 'track')])
    marks = [q for l in marks for q in getattr(l.intersection(pitch), 'geoms', [l.intersection(pitch)]) if q.geom_type == 'LineString' and q.length > 1.5]
    print('curb lines', len(curbs), round(sum(l.length for l in curbs)), 'm; field lines', len(marks), round(sum(l.length for l in marks)), 'm')
    res = {}
    for k, v in out.items():
        if k == 'grass':
            v = list(v)
        else:
            v = [q for q in getattr(unary_union([p.buffer(.02, join_style='mitre') for p in v]), 'geoms', []) if q.area > 2]
        loc = lambda r: [[round(x - E0, 2), round(N0 - y, 2)] for x, y in r.coords[:-1]]
        v = [p.simplify(.03) for p in v]
        res[k] = [[loc(p.exterior)] + [loc(h) for h in p.interiors if Polygon(h).area > .3] for p in v if p.geom_type == 'Polygon']
    head = {'source': 'Williams College Campus Basemap Template (PDF supplied by the owner; undated, about 2010 to 2013)',
            'rights': 'Copyright status unknown. For the private version of this game only. Delete this file and rebuild before sharing the game.',
            'method': 'tools/basemap.py: cells of the line work that 2024 lidar intensity still confirms; local metres [x, z]', 'cells': res,
            'curbs': flat(curbs), 'fieldLines': flat(marks)}
    with open(FILE, 'wb') as f, gzip.GzipFile('', 'wb', 9, fileobj=f, mtime=0) as z:
        z.write(json.dumps(head, separators=(',', ':')).encode())
    print(os.path.getsize(FILE))


if __name__ == '__main__':
    main()

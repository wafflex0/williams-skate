"""Raw data -> src/world/data. See docs/MAP_REPORT.md.

  python tools/fetch.py && python tools/rasters.py && python tools/buildings.py && python tools/build.py
"""
import collections
import gzip
import json
import os
import struct
import time

import mapbox_earcut as earcut
import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

import greens
import surfaces
import trees
from common import CACHE, CELL, DATUM, E0, E1, H0, N0, N1, OSM, OUT, RAW, S0, TILE, W0, Raster, to_ll

KINDS = surfaces.KINDS
CUT = 255
N = TILE // CELL
Q = 65535 / TILE


def tile_box(tx, tz):
    return box(E0 + tx * TILE, N0 - (tz + 1) * TILE, E0 + (tx + 1) * TILE, N0 - tz * TILE)


def smooth_terrain(dem, pavement):
    """Take out lidar noise that would rattle a board; keep the hills."""
    tf = from_origin(W0, N1, 1, 1)
    m = features.rasterize([(p, 1) for p in pavement], dem.shape, transform=tf, dtype='uint8').astype('f4')
    base = nd.gaussian_filter(dem, 1.0)
    # On pavement, average along the pavement only, so banks beside a road do not bend it.
    s = 2.5
    road = nd.gaussian_filter(dem * m, s) / np.maximum(nd.gaussian_filter(m, s), 1e-3)
    w = np.clip(nd.gaussian_filter(m, 1.0) * 1.6 - .3, 0, 1)
    return nd.gaussian_filter(base * (1 - w) + road * w, .7).astype('f4'), m


def cut_tile(tx, tz, polys):
    """Cells wholly one surface become a code; cells on an edge become exact triangles.

    Each terrain cell is two flat triangles split from its north-east to south-west corner,
    as in Rapier's height field, and every surface triangle lies inside one of them. The visible
    ground is therefore exactly the ground you roll on, with no step where a path meets grass.
    """
    tb = tile_box(tx, tz)
    x0, y1 = tb.bounds[0], tb.bounds[3]
    clip = {k: shapely.clip_by_rect(polys[k], *tb.bounds).buffer(0) for k in range(1, len(KINDS)) if k in polys}
    clip = {k: g for k, g in clip.items() if not g.is_empty}
    cx, cy = np.meshgrid(x0 + (np.arange(N) + .5) * CELL, y1 - (np.arange(N) + .5) * CELL)
    code = np.zeros((N, N), 'u1')
    edge = np.zeros((N, N), bool)
    cells = shapely.box(cx - CELL / 2, cy - CELL / 2, cx + CELL / 2, cy + CELL / 2)
    for k, g in clip.items():
        shapely.prepare(g)
        code[shapely.contains_xy(g, cx, cy)] = k
        line = g.boundary
        shapely.prepare(line)
        edge |= shapely.intersects(line, cells)
    # Tile borders are clip edges, not surface edges, but cutting there is harmless.
    code[edge] = CUT
    tris = {k: [] for k in range(len(KINDS))}
    for bz in range(0, N, 8):
        for bx in range(0, N, 8):
            sub = edge[bz:bz + 8, bx:bx + 8]
            if not sub.any():
                continue
            bb = (x0 + bx * CELL, y1 - (bz + 8) * CELL, x0 + (bx + 8) * CELL, y1 - bz * CELL)
            local = {k: shapely.clip_by_rect(g, *bb) for k, g in clip.items()}
            local = {k: g.buffer(0) for k, g in local.items() if not g.is_empty}
            local[0] = box(*bb).difference(unary_union(list(local.values()))) if local else box(*bb)
            r, c = np.where(sub)
            X, Y = bb[0] + c * CELL, bb[3] - r * CELL
            halves = []
            for x, y in zip(X, Y):
                nw, ne, sw, se = (x, y), (x + CELL, y), (x, y - CELL), (x + CELL, y - CELL)
                halves += [Polygon([nw, sw, ne]), Polygon([ne, sw, se])]
            halves = np.array(halves)
            for k, g in local.items():
                if g.is_empty:
                    continue
                for piece in shapely.intersection(halves, g):
                    for p in surfaces.polygons(piece):
                        if p.area < 2e-3:
                            continue
                        rings = [np.array(p.exterior.coords[:-1])] + [np.array(i.coords[:-1]) for i in p.interiors]
                        v = np.concatenate(rings)
                        t = earcut.triangulate_float64(v, np.cumsum([len(a) for a in rings]).astype('u4'))
                        a = v[t].reshape(-1, 3, 2)
                        a = np.stack([a[:, :, 0] - x0, y1 - a[:, :, 1]], 2)
                        area = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
                        a[area > 0] = a[area > 0][:, ::-1]  # face up in a frame where z points south
                        tris[k].append(a[np.abs(area) > 1e-4])
    meshes = {}
    for k, a in tris.items():
        if a:
            q = np.rint(np.concatenate(a).reshape(-1, 2) * Q).clip(0, 65535).astype('u2')
            v, idx = np.unique(q, axis=0, return_inverse=True)
            idx = idx.reshape(-1, 3)
            idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
            meshes[k] = (v, idx)
    # Half-metre surface codes for the wheels.
    fx, fy = np.meshgrid(x0 + (np.arange(TILE * 2) + .5) / 2, y1 - (np.arange(TILE * 2) + .5) / 2)
    fine = np.zeros((TILE * 2, TILE * 2), 'u1')
    for k, g in clip.items():
        fine[shapely.contains_xy(g, fx, fy)] = k
    return code, meshes, fine


def pack(sections):
    """[u32 header length][json header][sections, each padded to 4 bytes]"""
    head, body, at = {}, [], 0
    for name, a in sections.items():
        raw = a.tobytes()
        head[name] = [a.dtype.str[1:], at, a.size]
        raw += b'\0' * (-len(raw) % 4)
        body.append(raw)
        at += len(raw)
    h = json.dumps(head, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    return struct.pack('<I', len(h)) + h + b''.join(body)


def write(name, data):
    path = os.path.join(OUT, name)
    with open(path, 'wb') as f, gzip.GzipFile('', 'wb', 9, fileobj=f, mtime=0) as z:
        z.write(data)
    return os.path.getsize(path)


def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith('.bin.gz') or f == 'campus.json.gz':
            os.unlink(os.path.join(OUT, f))
    osm = OSM()
    campus = osm.boundary
    near = campus.buffer(60)
    tiles = [(tx, tz) for tx in range(-6, 8) for tz in range(-8, 8) if tile_box(tx, tz).intersects(near) and box(W0, S0, E1, N1).contains(tile_box(tx, tz))]
    area = unary_union([tile_box(*t) for t in tiles])
    print(len(tiles), 'tiles', area.bounds, area.area / 1e4, 'ha')

    B = json.load(open(os.path.join(CACHE, 'buildings.json')))
    builds = [b for b in B['buildings'] if area.contains(shapely.Point(E0 + b['x'], N0 - b['z']))]
    foot = [Polygon([(E0 + x, N0 - z) for x, z in b['outline']]).buffer(0) for b in builds]
    polys, ways, steps, stats = surfaces.build(osm, area, foot)
    print(stats, {k: round(sum(p.area for p in v)) for k, v in polys.items()}, round(time.time() - t0))
    dem = np.load(os.path.join(CACHE, 'dem.npy'))
    pave = [p for k in ('asphalt', 'concrete', 'brickPaving') for p in polys.get(k, [])]
    ground, mask = smooth_terrain(dem, pave)
    d = ground - dem
    err = {'all_rmse': float(np.sqrt((d ** 2).mean())), 'paved_rmse': float(np.sqrt((d[mask > 0] ** 2).mean())), 'paved_p99': float(np.percentile(np.abs(d[mask > 0]), 99)), 'max': float(np.abs(d).max())}
    print('terrain change', err)
    R = Raster(ground, 1)
    by_kind = {KINDS.index(k): shapely.MultiPolygon(v) for k, v in polys.items() if v}
    tr = trees.find(area, foot, unary_union(pave), np.kron(dem, np.ones((2, 2), 'f4')))
    ty = R.sample(tr[:, 0], tr[:, 1])
    print('trees', len(tr), 'conifer', int(tr[:, 4].sum()))

    green = greens.classify(osm, np.kron(dem, np.ones((2, 2), 'f4')), foot, [p for v in polys.values() for p in v])
    print('greens', dict(zip(greens.GREENS, np.bincount(green.ravel(), minlength=5))))
    size = {}
    manifest = []
    for tx, tz in tiles:
        tb = tile_box(tx, tz).bounds
        gx, gy = np.meshgrid(tb[0] + np.arange(N + 1) * CELL, tb[3] - np.arange(N + 1) * CELL)
        h = np.rint((R.sample(gx, gy) - H0) * 256)
        assert np.abs(h).max() < 32767
        h = h.astype('i2')
        code, meshes, fine = cut_tile(tx, tz, by_kind)
        sec = {'h': np.diff(h, axis=1, prepend=0).astype('i2'), 'c': code, 's': fine}
        r0, c0 = int(N1 - tb[3]), int(tb[0] - W0)
        sec['g'] = green[r0:r0 + TILE, c0:c0 + TILE]
        for k, (v, i) in meshes.items():
            o = np.lexsort((v[:, 0], v[:, 1] // 512))  # neighbours in space are neighbours in the file, which compresses
            back = np.empty_like(o)
            back[o] = np.arange(len(o))
            v, i = v[o], back[i]
            i = i[np.argsort(i.min(1), kind='stable')]
            sec[f'v{k}'] = np.diff(v.astype('i4'), axis=0, prepend=0).astype('i2')
            sec[f'i{k}'] = np.diff(i.ravel().astype('i4'), prepend=0).astype('i4')
        m = (tr[:, 0] >= tb[0]) & (tr[:, 0] < tb[2]) & (tr[:, 1] >= tb[1]) & (tr[:, 1] < tb[3])
        a = tr[m]
        sec['t'] = np.stack([(a[:, 0] - tb[0]) * 100, (tb[3] - a[:, 1]) * 100, (ty[m] - H0) * 100, a[:, 2] * 100, a[:, 3] * 100, a[:, 4]], 1).astype('i2') if len(a) else np.zeros((0, 6), 'i2')
        name = f'tile_{tx}_{tz}.bin.gz'
        size[name] = write(name, pack(sec))
        manifest.append([tx, tz])
    print('tiles', round(sum(size.values()) / 1e6, 2), 'MB', round(time.time() - t0))

    # Surroundings: a coarse skirt out to the hills.
    far = np.load(os.path.join(CACHE, 'far.npy'))
    fh = np.rint((far - H0) * 16).astype('i2')
    size['far.bin.gz'] = write('far.bin.gz', pack({'h': np.diff(fh, axis=1, prepend=0).astype('i2')}))

    out = []
    for b in builds:
        b = dict(b)
        b['tile'] = [int(np.floor(b['x'] / TILE)), int(np.floor(b['z'] / TILE))]
        b.pop('outline')
        out.append(b)
    loc = lambda c: [[round(x - E0, 2), round(N0 - y, 2)] for x, y in c]
    keep = [w for w in ways if LineString(w['line']).intersects(near)]
    barriers = []
    for wid, (p, t, _) in osm.ways.items():
        if t.get('barrier') in ('wall', 'retaining_wall', 'fence') and len(p) > 1 and LineString(p).intersects(area):
            barriers.append({'id': wid, 'kind': t['barrier'], 'height': t.get('height'), 'line': loc(p)})
    campus_out = {
        'origin': {'crs': 'EPSG:26918', 'E': E0, 'N': N0, 'height': H0, 'lonlat': [round(v, 6) for v in to_ll.transform(E0 - DATUM[0], N0 - DATUM[1])]},
        'tile': TILE, 'cell': CELL, 'kinds': KINDS, 'greens': greens.GREENS, 'tiles': manifest,
        'far': {'cell': 32, 'cols': far.shape[1], 'rows': far.shape[0], 'x': 644096 - E0 + 16, 'z': N0 - 4733504 + 16},
        'boundary': [loc(p.exterior.coords[:-1]) for p in getattr(campus, 'geoms', [campus])],
        'buildings': out,
        'ways': [{'id': w['id'], 'c': w['class'], 'n': w['name'], 'k': KINDS.index(w['kind']), 'w': round(w['half'] * 2, 1), 'm': int(w['measured']), 'p': [[round(x, 1), round(z, 1)] for x, z in loc(w['line'])]} for w in keep],
        'steps': [{'id': i, 'p': loc(p), 'w': round(h * 2, 1)} for i, p, h in steps],
        'barriers': barriers,
        'terrain': {k: round(v, 3) for k, v in err.items()},
        'stats': stats,
    }
    size['campus.json.gz'] = write('campus.json.gz', json.dumps(campus_out, separators=(',', ':')).encode())
    json.dump({'log': B['log'], 'stats': stats, 'terrain': err, 'tiles': len(tiles)}, open(os.path.join(CACHE, 'log.json'), 'w'), indent=1)
    print('campus.json', size['campus.json.gz'], 'total MB', round(sum(size.values()) / 1e6, 2), 'seconds', round(time.time() - t0))
    print(collections.Counter(b['heightSource'] for b in out), sum(b['campus'] for b in out))


if __name__ == '__main__':
    main()

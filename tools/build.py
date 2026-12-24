"""Raw data -> src/world/data. See docs/MAP_REPORT.md.

  python tools/fetch.py && python tools/rasters.py && python tools/buildings.py && python tools/build.py
"""
import collections
import gzip
import json
import os
import struct
import time

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

import basemap
import greens
import ortho_edits
import planting
import stairs
import surfaces
import trees
from common import CACHE, CELL, DATUM, E0, E1, H0, N0, N1, OSM, OUT, RAW, S0, TILE, W0, Raster, to_ll
from ground import Ground

KINDS = surfaces.KINDS
CUT = 255     # a surface edge crosses this square; 254 if it is also in 1 m cells
FINE = 128   # added to a square's kind when it needs its four 1 m cells
SQ = 2       # metres; ground is drawn in squares of this size where that loses nothing
N = TILE // SQ


def tile_box(tx, tz):
    return box(E0 + tx * TILE, N0 - (tz + 1) * TILE, E0 + (tx + 1) * TILE, N0 - tz * TILE)


def cut_tile(tx, tz, polys, flat):
    """Cells wholly one surface become a code; cells on an edge become exact triangles.

    `flat` says which 2 m squares are flat enough to be one terrain cell; the others are four 1 m cells.
    Each terrain cell is two flat triangles split from its north-east to south-west corner,
    as in Rapier's height field, and every surface triangle lies inside one of them. The visible
    ground is therefore exactly the ground you roll on, with no step where a path meets grass.
    All surfaces are cut together on one 1/128 m grid, so neighbours share their vertices and no
    daylight shows between them.
    """
    tb = tile_box(tx, tz)
    x0, y1 = tb.bounds[0], tb.bounds[3]
    clip = {k: shapely.clip_by_rect(polys[k], *tb.bounds) for k in range(1, len(KINDS)) if k in polys}
    # From here on, z points south, as in the game.
    clip = {k: shapely.transform(g, lambda a: np.stack([a[:, 0] - x0, y1 - a[:, 1]], 1)).buffer(0) for k, g in clip.items() if not g.is_empty}
    cx, cz = np.meshgrid((np.arange(N) + .5) * SQ, (np.arange(N) + .5) * SQ)
    code = np.zeros((N, N), 'u1')
    edge = np.zeros((N, N), bool)
    cells = shapely.box(cx - SQ / 2, cz - SQ / 2, cx + SQ / 2, cz + SQ / 2)
    for k, g in clip.items():
        shapely.prepare(g)
        code[shapely.contains_xy(g, cx, cz)] = k
        line = g.boundary
        shapely.prepare(line)
        edge |= shapely.intersects(line, cells)
    code[~flat] |= FINE
    code[edge] = np.where(flat[edge], CUT, CUT - 1)
    tris = {k: [] for k in range(len(KINDS))}
    for bz in range(0, N, 8):
        for bx in range(0, N, 8):
            sub = edge[bz:bz + 8, bx:bx + 8]
            if not sub.any():
                continue
            X0, Z0 = bx * SQ, bz * SQ
            bb = (X0, Z0, X0 + 8 * SQ, Z0 + 8 * SQ)
            local = {k: shapely.clip_by_rect(g, *bb) for k, g in clip.items()}
            local = {k: g for k, g in local.items() if not g.is_empty}
            r, c = np.where(sub)
            X, Z = X0 + c * SQ, Z0 + r * SQ
            grid = [LineString([(x + SQ, z), (x, z), (x, z + SQ), (x + SQ, z + SQ), (x + SQ, z), (x, z + SQ)]) for x, z in zip(X, Z)]
            half = [LineString(q) for x, z in zip(X[~flat[bz + r, bx + c]], Z[~flat[bz + r, bx + c]]) for q in
                    (((x + 1, z), (x + 1, z + 2)), ((x, z + 1), (x + 2, z + 1)), ((x + 1, z), (x, z + 1)), ((x + 2, z + 1), (x + 1, z + 2)))]
            net = shapely.union_all(np.array(grid + half + [g.boundary for g in local.values()], dtype=object), grid_size=1 / 128)
            faces = np.array(shapely.get_parts(shapely.polygonize([net])), dtype=object)
            p = shapely.get_coordinates(shapely.point_on_surface(faces))
            ci, ri = ((p[:, 0] - X0) // SQ).astype(int).clip(0, 7), ((p[:, 1] - Z0) // SQ).astype(int).clip(0, 7)
            kind = np.zeros(len(faces), int)
            for k, g in local.items():
                shapely.prepare(g)
                kind[shapely.contains_xy(g, p[:, 0], p[:, 1])] = k
            use = sub[ri, ci]
            for f, k in zip(faces[use], kind[use]):
                a = shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(f))).reshape(-1, 4, 2)[:, :3]
                area = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
                a[area > 0] = a[area > 0][:, ::-1]
                tris[k].append(a[area != 0])
    meshes = {}
    for k, a in tris.items():
        if a:
            q = np.rint(np.concatenate(a).reshape(-1, 2) * 128).astype('u2')
            v, idx = np.unique(q, axis=0, return_inverse=True)
            meshes[k] = (v, idx.reshape(-1, 3))
    # Half-metre surface codes for the wheels.
    fx, fy = np.meshgrid((np.arange(TILE * 2) + .5) / 2, (np.arange(TILE * 2) + .5) / 2)
    fine = np.zeros((TILE * 2, TILE * 2), 'u1')
    for k, g in clip.items():
        fine[shapely.contains_xy(g, fx, fy)] = k
    return code, meshes, fine


def accuracy(G, dem, area, foot):
    """Height of the game ground minus the lidar ground at every raster cell centre in the tiles, away from buildings."""
    from rasterio import features
    from ground import TF
    r, c = np.mgrid[0:dem.shape[0], 0:dem.shape[1]]
    x, y = W0 + c + .5, N1 - r - .5
    burn = lambda g: features.rasterize([(p, 1) for p in g], dem.shape, transform=TF, dtype='uint8').astype(bool) if g else np.zeros(dem.shape, bool)
    use = burn([area]) & ~burn(surfaces.polygons(G.flights)) & ~burn([f.buffer(1) for f in foot])
    high = G.by_wall & ~burn(surfaces.polygons(G.low_side))
    game = np.where(high, G.interp(G.top, x, y), G.interp(G.base, x, y))
    d = np.abs(game - dem)
    slope = np.hypot(*np.gradient(dem))
    out = {}
    for k, m in {'all': use, 'pavement': use & G.mask, 'lawn': use & ~G.mask & (slope < .15), 'steep': use & ~G.mask & (slope >= .15), 'atWallsAndSteps': use & G.broken}.items():
        v = d[m]
        out[k] = {'n': int(m.sum()), 'median': round(float(np.median(v)), 3), 'p95': round(float(np.percentile(v, 95)), 3), 'max': round(float(v.max()), 2), 'mean': round(float((game - dem)[m].mean()), 4)}
        print('  ground against lidar', k, out[k])
    return out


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
        if f.endswith('.bin.gz') or f.endswith('.json.gz'):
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
    before = stats.pop('before')
    print(stats, {k: round(sum(p.area for p in v)) for k, v in polys.items()}, round(time.time() - t0))
    dem = np.load(os.path.join(CACHE, 'dem.npy'))
    pave = [p for k in ('asphalt', 'concrete', 'brickPaving', 'curb', 'track', 'court', 'courtInner') for p in polys.get(k, [])]
    breaks = stairs.load()
    inside = lambda q: all(area.buffer(-4).contains(shapely.Point(E0 + x, N0 - z)) for x, z in q)
    gone = {s['id'] for s in ortho_edits.read('ortho_edits.json').get('noSteps', [])}
    flights = [s for s in breaks['steps'] if s['id'] not in gone and inside([s['a'], s['b']])]
    walls = [w for w in breaks['walls'] if inside(w['p'])]
    G = Ground(dem, pave, [(LineString(w['line']), w['half']) for w in ways if len(w['line']) > 1], flights, walls)
    green = greens.classify(osm, np.kron(dem, np.ones((2, 2), 'f4')), foot, [p for v in polys.values() for p in v])
    print('greens', dict(zip(greens.GREENS, np.bincount(green.ravel(), minlength=5))))
    wild = np.isin(green, [greens.GREENS.index('woodland'), greens.GREENS.index('rough')])
    at = lambda t: (int(N1 - N0 + t[1] * TILE), int(E0 + t[0] * TILE - W0))
    flat = {t: G.flatten(*at(t), TILE, wild) for t in tiles}
    for t in tiles:
        G.settle(flat[t], *at(t))
    G.finish()
    print('ground', round(time.time() - t0), 'one-cell squares', round(np.mean([f.mean() for f in flat.values()]), 2))
    err = accuracy(G, dem, area, foot)
    by_kind = {KINDS.index(k): shapely.MultiPolygon(v) for k, v in polys.items() if v}
    # Trees are sought beside the paving of the older sources: the game itself moves or trims those that stand in the way of the new.
    tr = trees.find(area, foot, before, np.kron(dem, np.ones((2, 2), 'f4')))
    ty = G.interp(G.low, tr[:, 0], tr[:, 1])
    print('trees', len(tr), 'conifer', int(tr[:, 4].sum()))

    size = {}
    manifest, cover = [], {}
    for tx, tz in tiles:
        tb = tile_box(tx, tz).bounds
        r0, c0 = at((tx, tz))
        h = np.rint((G.low[r0:r0 + TILE + 1, c0:c0 + TILE + 1] - H0) * 256)
        assert np.abs(h).max() < 32767
        h = h.astype('i2')
        code, meshes, fine = cut_tile(tx, tz, by_kind, flat[tx, tz])
        sec = {'h': np.diff(h, axis=1, prepend=0).astype('i2'), 'c': code, 's': fine}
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
        mesh, faces = G.cover(tb, by_kind)
        if mesh:
            put = lambda p: [round(float(p[0]) - E0, 3), round(float(p[2]) - H0, 3), round(N0 - float(p[1]), 3)]
            cover[f'{tx},{tz}'] = {'kinds': {k: {'v': [q for p in v for q in put(p)], 'i': i.ravel().tolist()} for k, (v, i) in mesh.items()}, 'faces': [[q for p in f for q in put(p)] for f in faces]}
    print('tiles', round(sum(size.values()) / 1e6, 2), 'MB', round(time.time() - t0))

    size['breaks.json.gz'] = write('breaks.json.gz', json.dumps({'cover': cover, 'walls': walls, 'uncertain': breaks['uncertain']}, separators=(',', ':')).encode())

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
    # Walks that the photo shows to be gone, or somewhere else, are no longer walks; the ones drawn from it are.
    firm = shapely.STRtree([p for k, v in polys.items() if k not in ('water', 'mulch') for p in v])
    def paved(w):
        l = LineString(w['line'])
        return sum(firm.geometries[i].intersection(l).length for i in firm.query(l)) > .55 * l.length
    keep = [w for w in ways if LineString(w['line']).intersects(near) and (w['class'] not in surfaces.WALK or paved(w))]
    print('walks dropped', sum(LineString(w['line']).intersects(near) for w in ways) - len(keep))
    for i, e in enumerate(ortho_edits.read('ortho_edits.json').get('edits', [])):
        if e['op'] == 'add' and e.get('kind') in ('asphalt', 'concrete') and 'line' in e and e['w'] < 3.5:
            line = np.array([(E0 + x, N0 - z) for x, z in e['line']])
            if LineString(line).length > 15:
                keep.append({'id': f'photo{i}', 'class': 'footway', 'name': None, 'kind': e['kind'], 'half': e['w'] / 2, 'measured': True, 'line': line})
    barriers = []
    for wid, (p, t, _) in osm.ways.items():
        if t.get('barrier') in ('wall', 'retaining_wall', 'fence') and len(p) > 1 and LineString(p).intersects(area):
            barriers.append({'id': wid, 'kind': t['barrier'], 'height': t.get('height'), 'line': loc(p)})
    # Painted lines: road centres and crossings from OSM, courts and fields from the college plan.
    marks = []
    road = by_kind[1].buffer(.1)
    hand, fitted = ortho_edits.read('ortho_edits.json'), ortho_edits.read('ortho_marks.json')
    # Crossings, bays, stop lines and centre lines as painted in the 2025 photo; OpenStreetMap only fills in where the photo was not read.
    marks += [{'kind': 'crossing', 'style': c['style'], 'width': c['w'], 'line': c['line']} for c in hand.get('crossings', [])]
    seen = unary_union([LineString([(E0 + x, N0 - z) for x, z in c['line']]).buffer(12) for c in hand.get('crossings', [])])
    centres = [[(E0 + x, N0 - z) for x, z in l] for l in fitted.get('centres', [])]
    marks += [{'kind': 'centre', 'width': .1, 'line': loc(q.coords)} for l in centres for q in surfaces.lines(LineString(l).intersection(area.intersection(road)).difference(seen.buffer(-9))) if q.length > 2]
    for wid, (p, t, _) in osm.ways.items():
        if len(p) < 2 or not LineString(p).intersects(area):
            continue
        l = LineString(p)
        if t.get('footway') == 'crossing' and t.get('crossing') not in ('unmarked', 'no') and (not hand or not campus.buffer(10).contains(l) and not l.intersects(seen)):
            marks += [{'kind': 'crossing', 'width': 2.4, 'line': loc(q.coords)} for q in surfaces.lines(l.intersection(road)) if 2.5 < q.length < 25]
        elif not centres and t.get('highway') in ('primary', 'secondary', 'tertiary', 'trunk'):
            marks += [{'kind': 'centre', 'width': .1, 'line': loc(q.coords)} for q in surfaces.lines(l.intersection(area)) if q.length > 4]
    asphalt = by_kind[1]
    marks += [{'kind': 'bay', 'width': .1, 'line': l} for r in fitted.get('bays', []) for l in r['lines'] if LineString([(E0 + x, N0 - z) for x, z in l]).intersection(asphalt).length > 3]
    marks += [{'kind': 'bay', 'width': .4, 'line': l} for l in hand.get('stopLines', [])]
    marks += [{'kind': 'field', 'width': .06, 'line': l} for l in hand.get('courtLines', [])]
    drawn = unary_union([p.buffer(1) for k in ('court', 'courtInner') for p in polys.get(k, [])])
    plan = basemap.load()
    if plan:
        marks += [{'kind': 'field', 'width': .08, 'line': loc(q.coords)} for l in plan['fieldLines'] for q in surfaces.lines(l.intersection(area).difference(drawn)) if q.length > 1]
    print('painted lines', collections.Counter(m['kind'] for m in marks))
    # Raised islands: small lawns with road or parking all round them.
    islands = []
    for h in [Polygon(r) for p in unary_union([by_kind[1], by_kind.get(6, Polygon())]).buffer(.02).geoms for r in p.interiors]:
        g = h.buffer(-.02)
        if 3 < g.area < 900 and g.buffer(-.6).area > 1 and not any(g.intersects(f) for f in foot) and not g.intersects(by_kind[2]):
            islands.append(g.simplify(.08))
    print('islands', len(islands))
    plants = planting.make(osm, {**polys, 'gravel': [p for k in ('gravel', 'track', 'court', 'courtInner') for p in polys.get(k, [])]}, builds, foot, islands, flights, walls, tr, lambda x, y: G.interp(G.base, x, y) - H0, area, campus)
    size['planting.json.gz'] = write('planting.json.gz', json.dumps(plants, separators=(',', ':')).encode())
    print('planted', round(time.time() - t0))
    campus_out = {
        'origin': {'crs': 'EPSG:26918', 'E': E0, 'N': N0, 'height': H0, 'lonlat': [round(v, 6) for v in to_ll.transform(E0 - DATUM[0], N0 - DATUM[1])]},
        'tile': TILE, 'cell': CELL, 'square': SQ, 'kinds': KINDS, 'greens': greens.GREENS, 'tiles': manifest,
        'far': {'cell': 32, 'cols': far.shape[1], 'rows': far.shape[0], 'x': 644096 - E0 + 16, 'z': N0 - 4733504 + 16},
        'boundary': [loc(p.exterior.coords[:-1]) for p in getattr(campus, 'geoms', [campus])],
        'buildings': out,
        'ways': [{'id': w['id'], 'c': w['class'], 'n': w['name'], 'k': KINDS.index(w['kind']), 'w': round(w['half'] * 2, 1), 'm': int(w['measured']), 'p': [[round(x, 1), round(z, 1)] for x, z in loc(w['line'])]} for w in keep],
        'steps': [{**s, 'p': [s['a'], s['b']]} for s in flights],
        'barriers': barriers,
        'marks': marks,
        'blocks': hand.get('blocks', []),
        'islands': [loc(g.exterior.coords[:-1]) for g in islands],
        'terrain': err,
        'stats': stats,
    }
    size['campus.json.gz'] = write('campus.json.gz', json.dumps(campus_out, separators=(',', ':')).encode())
    json.dump({'log': B['log'], 'stats': stats, 'terrain': err, 'tiles': len(tiles)}, open(os.path.join(CACHE, 'log.json'), 'w'), indent=1)
    print('campus.json', size['campus.json.gz'], 'total MB', round(sum(size.values()) / 1e6, 2), 'seconds', round(time.time() - t0))
    print(collections.Counter(b['heightSource'] for b in out), sum(b['campus'] for b in out))


if __name__ == '__main__':
    main()

"""Footprints + lidar -> named buildings with heights and simple roofs."""
import hashlib
import json
import os
import pickle
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely import affinity
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

from common import CACHE, E0, E1, H0, HERE, N0, N1, OSM, S0, W0, Raster, to_utm
from rasters import NEW, massgis
from roofs import fit_building, lowest

TALL = 2.2


def roof_label(parts):
    q, pl = max(parts, key=lambda a: a[0].area)
    s = [p for p in pl if np.hypot(p[0], p[1]) > 0.08]
    if not s:
        return 'flat'
    if len(s) == 1:
        return 'shed'
    axes = {round(np.degrees(np.arctan2(p[1], p[0]))) % 180 // 45 for p in s}
    if len(s) < len(pl):
        return 'mansard'
    return 'hipped' if len(s) >= 3 and len({round(np.degrees(np.arctan2(p[1], p[0])) / 20) % 9 for p in s}) > 1 else ('gabled' if len(s) == 2 else 'curved')


def align(poly, tall, dem_shape):
    """Slide a footprint up to 5 m to sit on the lidar roof. Returns (dx, dy, before, after)."""
    b = poly.bounds
    pad = 8
    c0, c1 = int((b[0] - pad - W0) * 2), int((b[2] + pad - W0) * 2)
    r0, r1 = int((N1 - b[3] - pad) * 2), int((N1 - b[1] + pad) * 2)
    if c0 < 0 or r0 < 0 or c1 > tall.shape[1] or r1 > tall.shape[0]:
        return 0, 0, None, None
    win = tall[r0:r1, c0:c1].astype('f4')
    tf = from_origin(W0 + c0 / 2, N1 - r0 / 2, .5, .5)
    burn = lambda g: features.rasterize([(g, 1)], win.shape, transform=tf, dtype='uint8').astype('f4')
    inside = burn(poly)
    ring = burn(poly.buffer(1.5)) - inside
    if inside.sum() < 8:
        return 0, 0, None, None
    score, frac = {}, {}
    for i in range(-10, 11):
        for j in range(-10, 11):
            a = win[max(0, -i):win.shape[0] - max(0, i), max(0, -j):win.shape[1] - max(0, j)]
            cut = lambda m: m[max(0, i):m.shape[0] - max(0, -i), max(0, j):m.shape[1] - max(0, -j)]
            # footprint moved by (-j, +i) half metres east, north
            f = (a * cut(inside)).sum() / inside.sum()
            frac[i, j] = f
            score[i, j] = f - (a * cut(ring)).sum() / ring.sum() - 0.004 * np.hypot(i, j)
    k = max(score, key=score.get)
    if score[k] - score[0, 0] < 0.05 or np.hypot(*k) < 2 or frac[k] < 0.5:
        return 0, 0, frac[0, 0], frac[0, 0]
    return -k[1] / 2, k[0] / 2, frac[0, 0], frac[k]


def spikes(poly, parts, x, y, z):
    """Things standing on the roof (chimneys, cupolas, domes): [x, y, width, top], tallest first."""
    if not len(x):
        return []
    roof = np.full(len(x), -1e9)
    for p, pl in parts:
        m = shapely.contains_xy(p.buffer(.3), x, y)
        roof[m] = np.maximum(roof[m], lowest(pl, x[m] - p.centroid.x, y[m] - p.centroid.y))
    up = (z > roof + 1.0) & (roof > -1e8)
    b = poly.bounds
    g = np.zeros((int((b[3] - b[1]) * 2) + 3, int((b[2] - b[0]) * 2) + 3), 'i4')
    i, j = ((y - b[1]) * 2).astype(int) + 1, ((x - b[0]) * 2).astype(int) + 1
    np.add.at(g, (i[up], j[up]), 1)
    lab, n = nd.label(nd.binary_dilation(g > 0, np.ones((3, 3))))
    out = []
    own = lab[i, j]
    for k in range(1, n + 1):
        m = up & (own == k)
        if m.sum() < 3:
            continue
        w = max(np.ptp(x[m]), np.ptp(y[m]))
        rise = float((z[m] - roof[m]).max())
        if w < 9 and rise > .5 * w:
            c = m & (z > z[m].max() - max(1, rise * .5))
            out.append([float(np.median(x[c])), float(np.median(y[c])), float(max(.7, w)), float(np.percentile(z[m], 98)), rise])
    return sorted(out, key=lambda a: -a[3])[:12]


def work(job):
    poly, x, y, z = job
    key = hashlib.md5(poly.wkb + z.tobytes() + open(os.path.join(HERE, 'roofs.py'), 'rb').read()).hexdigest()
    path = os.path.join(CACHE, 'fits', key)
    if os.path.exists(path):
        fit = pickle.load(open(path, 'rb'))
    else:
        fit = fitted(poly, x, y, z)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        pickle.dump(fit, open(path, 'wb'))
    return (*fit, spikes(poly, fit[0], x, y, z))


def fitted(poly, x, y, z):
    try:
        return fit_building(poly, x, y, z)
    except Exception as e:  # keep the building even if the roof fit fails
        return [(poly, [(0, 0, float(np.percentile(z, 60)))])], None, f'{e}'


def build(area, osm=None):
    osm = osm or OSM()
    ident = json.load(open(os.path.join(HERE, 'campus_buildings.json')))
    g = np.load(os.path.join(CACHE, 'grids.npz'))
    dem = Raster(np.load(os.path.join(CACHE, 'dem.npy')), 1)
    dem2 = np.kron(dem.a, np.ones((2, 2), 'f4'))
    tall = (g['solid'] - dem2) > TALL
    old_tall = (g['old_solid'] - dem2) > TALL
    pts = np.load(os.path.join(CACHE, 'roofpoints.npz'))
    p = pts['p'].astype('f8')
    X, Y, Z = p[:, 0] + W0, p[:, 1] + S0, p[:, 2]
    new = np.arange(len(X)) >= pts['n2015']
    order = np.argsort(X)
    X, Y, Z, new = X[order], Y[order], Z[order], new[order]
    campus = osm.campus
    state = massgis()
    tree = STRtree([q for _, q in state])

    todo, log = [], {'removed': [], 'moved': [], 'massgis_only': [], 'osm_only': [], 'gone': []}
    replaced = {r for m in ident['massgis'].values() for r in m.get('replaces', [])}
    for wid, (c, t, _) in osm.ways.items():
        if 'building' not in t or len(c) < 4:
            continue
        q = Polygon(c).buffer(0)
        if not q.centroid.within(area) or q.area < 9:
            continue
        if t['building'].startswith('demolished') or wid in replaced:
            log['removed'].append({'id': wid, 'name': t.get('name'), 'why': ident['removed'].get(wid, 'tagged demolished in OSM')})
            continue
        todo.append(dict(id=wid, poly=q, tags=t, foot='OpenStreetMap'))
    for rid, (members, t) in osm.rels.items():
        if t.get('building') and t.get('type') == 'multipolygon':
            q = osm.multipolygon(rid)
            if not q.is_empty and q.centroid.within(area):
                todo.append(dict(id='r' + rid, poly=max(getattr(q, 'geoms', [q]), key=lambda a: a.area), tags=t, foot='OpenStreetMap'))
    osm_tree = STRtree([b['poly'] for b in todo])
    known = list(todo)
    for key, m in ident['massgis'].items():
        at = Point(*to_utm.transform(*m['at']))
        i = min(range(len(state)), key=lambda k: (state[k][1].distance(at), state[k][1].area))
        q = state[i][1]
        print(key, 'outline', round(q.area), 'm2', state[i][0]['SOURCEDATE'], 'distance', round(q.distance(at), 1))
        cut = q
        for b in known:
            if b['poly'].intersects(q):
                cut = cut.difference(b['poly'].buffer(.1))
        q = max(getattr(cut, 'geoms', [cut]), key=lambda a: a.area)
        todo.append(dict(id=key, poly=q, tags={}, foot=f"MassGIS {state[i][0]['SOURCEDATE'] // 100}", ident=m, fixed=True))
        known.append(todo[-1])
    known_tree = STRtree([b['poly'] for b in known])
    for a, q in state:
        if q.centroid.within(area) and q.area > 25 and not len(known_tree.query(q, predicate='intersects')):
            b = q.bounds
            s = np.s_[int((N1 - b[3]) * 2):int((N1 - b[1]) * 2) + 1, int((b[0] - W0) * 2):int((b[2] - W0) * 2) + 1]
            mask = features.rasterize([(q, 1)], tall[s].shape, transform=from_origin(W0 + s[1].start / 2, N1 - s[0].start / 2, .5, .5), dtype='uint8').astype(bool)
            f = tall[s][mask].mean() if mask.any() else 0
            rec = {'id': a['STRUCT_ID'], 'date': a['SOURCEDATE'], 'area': round(q.area), 'x': round(q.centroid.x - E0), 'z': round(N0 - q.centroid.y), 'lidar': round(float(f), 2), 'campus': bool(campus.intersects(q))}
            log['massgis_only'].append(rec)
            if f > 0.5:
                rec['used'] = True
                todo.append(dict(id='m' + a['STRUCT_ID'], poly=q, tags={}, foot=f"MassGIS {a['SOURCEDATE'] // 100}"))

    jobs = []
    for b in todo:
        q = b['poly']
        on_campus = bool(campus.buffer(2).contains(q.centroid))
        if not b.get('fixed'):
            dx, dy, f0, f1 = align(q, tall, None)
            if dx or dy:
                q = b['poly'] = affinity.translate(q, dx, dy)
                log['moved'].append({'id': b['id'], 'dx': dx, 'dy': dy, 'lidar_before': round(float(f0), 2), 'lidar_after': round(float(f1), 2)})
        else:
            f1 = align(q, tall, None)[2]
        in_state = len(tree.query(q, predicate='intersects')) > 0
        cc = q.centroid
        flown = NEW[0] < cc.x < NEW[2] and NEW[1] < cc.y < NEW[3]
        if b['foot'] == 'OpenStreetMap' and flown and not in_state and f1 is not None and f1 < 0.15:
            # In OSM only: nothing stood here in the 2024 flight and the state layer has no outline either.
            f = features.rasterize([(q, 1)], old_tall.shape, transform=from_origin(W0, N1, .5, .5), dtype='uint8').astype(bool)
            log['gone'].append({'id': b['id'], 'name': b['tags'].get('name'), 'address': (b['tags'].get('addr:housenumber', '') + ' ' + b['tags'].get('addr:street', '')).strip(),
                                'area': round(q.area), 'campus': on_campus, 'stood_2015': bool(old_tall[f].mean() > .4), 'x': round(cc.x - E0), 'z': round(N0 - cc.y)})
            continue
        if b['foot'] == 'OpenStreetMap' and q.area > 40 and not len(tree.query(q, predicate='intersects')):
            log['osm_only'].append({'id': b['id'], 'name': b['tags'].get('name'), 'area': round(q.area), 'lidar': None if f1 is None else round(float(f1), 2), 'campus': on_campus})
        lo, hi = np.searchsorted(X, q.bounds[0]), np.searchsorted(X, q.bounds[2])
        m = (Y[lo:hi] > q.bounds[1]) & (Y[lo:hi] < q.bounds[3])
        x, y, z, n = (a[lo:hi][m] for a in (X, Y, Z, new))
        inner = q.buffer(-.35)
        m = shapely.contains_xy(inner if inner.area > q.area * .4 else q, x, y)
        x, y, z = x[m], y[m], z[m]
        if len(z) > 20000:
            s = np.random.default_rng(1).permutation(len(z))[:20000]
            x, y, z = x[s], y[s], z[s]
        b.update(campus=on_campus, cover=f1, n=len(z), src='lidar 2024' if m.any() and n[m].mean() > .5 else 'lidar 2015')
        good = f1 is not None and f1 > 0.5 and len(z) >= max(8, q.area * .3)
        jobs.append((b, (q, x, y, z) if good else None))
    with ProcessPoolExecutor(3) as ex:
        fits = iter(list(ex.map(work, [j for _, j in jobs if j], chunksize=4)))
    out = []
    for b, j in jobs:
        q, t = b['poly'], b['tags']
        edge = shapely.get_coordinates(q.exterior.segmentize(2))
        gz = dem.sample(edge[:, 0], edge[:, 1])
        ground = float(np.median(gz))
        who = ident['buildings'].get(b['id']) or b.get('ident') or {}
        err = ok = None
        tops_ = []
        if j:
            parts, err, ok, tops_ = next(fits)
            src = b['src']
        else:
            pub = {'wcma-new': (12.8, 'published (42 ft, https://www.fastepp.com/portfolio/williams-college-museum-of-art/)')}.get(b['id'])
            if t.get('height'):
                h, src = float(t['height'].split()[0]), 'osm height'
            elif t.get('building:levels'):
                h, src = float(t['building:levels']) * 3.3 + .8, 'osm levels'
            elif pub:
                h, src = pub
            else:
                # No survey and no published height. The recreation centre is one big sports hall, so guess taller.
                h, src = (2.8 if q.area < 45 else 10 if b['id'] == 'mrc' else 6.5), 'estimate'
            parts = [(q, [(0, 0, ground + h)])]
        # Parts at ground level are porches or errors in the outline; keep them only as low blocks.
        clean = []
        for part, pl in parts:
            part = part.simplify(.05)
            if part.is_empty or part.area < 1.5:
                continue
            c = part.centroid
            cc = shapely.get_coordinates(part.exterior)
            top = lowest(pl, cc[:, 0] - c.x, cc[:, 1] - c.y)
            if max(top.max(), pl[0][2] if len(pl) == 1 else -1e9) < ground + 1.2:
                continue
            clean.append((part, pl))
        parts = clean or [(q, [(0, 0, ground + 3)])]
        tops = np.array([lowest(pl, *(shapely.get_coordinates(part.segmentize(1.5)) - [part.centroid.x, part.centroid.y]).T).max() for part, pl in parts])
        areas = np.array([part.area for part, _ in parts])
        cz = np.concatenate([[min(k[2] for k in pl)] for _, pl in parts])
        rec = {
            'id': b['id'], 'name': who.get('name') or t.get('name'), 'nameEvidence': who.get('nameEvidence') or ('OpenStreetMap name tag' if t.get('name') else ('college map label' if who else None)),
            'address': (t.get('addr:housenumber', '') + ' ' + t.get('addr:street', '')).strip() or None,
            'campus': b['campus'], 'footprint': b['foot'], 'area': round(q.area, 1),
            'height': round(float(max(tops.max(), cz.max()) - ground), 1), 'top': round(float(max([tops.max(), cz.max()] + [k[3] for k in tops_]) - ground), 1), 'mainHeight': round(float(cz[np.argmax(areas)] - ground), 1), 'heightSource': src,
            'fitError': None if err is None else round(err, 2), 'fitShare': ok if ok is None or isinstance(ok, str) else round(ok, 2),
            'roof': roof_label(parts), 'ground': round(ground - H0, 2), 'base': round(float(gz.min()) - H0, 2),
            'wall': who.get('wall') or ('clapboard' if q.area < 420 else 'brickWall'), 'wallEvidence': who.get('wallEvidence'),
            'x': round(q.centroid.x - E0, 1), 'z': round(N0 - q.centroid.y, 1),
            'look': who.get('look'),
            'spikes': [[round(a - E0, 1), round(N0 - c, 1), round(w, 1), round(t_ - H0, 1), round(r_, 1)] for a, c, w, t_, r_ in tops_],
            'outline': [[round(a - E0, 2), round(N0 - c, 2)] for a, c in q.exterior.coords[:-1]],
            'parts': [],
        }
        for part, pl in parts:
            c = part.centroid
            rec['parts'].append({
                'o': [round(c.x - E0, 2), round(N0 - c.y, 2)],
                'p': [[round(a - E0, 2), round(N0 - k, 2)] for a, k in part.exterior.coords[:-1]],
                'h': [[round(gx, 3), round(-gy, 3), round(k - H0, 2)] for gx, gy, k in pl]})
        out.append(rec)
    return out, log


if __name__ == '__main__':
    import time
    from shapely.geometry import box
    t = time.time()
    out, log = build(box(W0 + 16, S0 + 16, E1 - 16, N1 - 16))
    json.dump({'buildings': out, 'log': log}, open(os.path.join(CACHE, 'buildings.json'), 'w'))
    import collections
    print(len(out), sum(b['campus'] for b in out), collections.Counter(b['heightSource'] for b in out), collections.Counter(b['roof'] for b in out), round(time.time() - t))
    print({k: len(v) for k, v in log.items()})
    for b in out:
        if b['campus'] and (b['heightSource'] == 'estimate' or (b['fitShare'] or 1) < .55):
            print(b['id'], b['name'], b['address'], b['area'], b['height'], b['heightSource'], b['fitError'], b['fitShare'], len(b['parts']))
    for k in ('removed', 'gone', 'moved', 'massgis_only', 'osm_only'):
        print(k, [r for r in log[k] if r.get('campus', True)][:40])

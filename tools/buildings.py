"""Footprints + lidar -> named buildings with heights and simple roofs."""
import hashlib
import json
import glob
import os
import pickle
import re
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
from roofcolour import Roofs
from roofs import axis_angle, fit_building, lowest

TALL = 2.2
# Buildings with a hand-made model: their outline and roof parts stay as the models were built on them.
HANDMADE = {m for f in glob.glob(os.path.join(HERE, '..', 'src', 'world', 'landmarks', '*.ts')) for m in re.findall(r"osmId: '([^']+)'", open(f).read())}
HANDMADE |= {'214111018', '214110807', '214110800', '214111192', '214110942'}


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


def fit_edges(q, h, others):
    """Move single edges of a footprint in or out to where the lidar roof really ends.

    Looks across each edge at points two metres apart. An edge moves only if most of them agree and the roof goes on
    level, so a tree beside the wall does not count. `h` is height above ground on the half-metre raster."""
    p = shapely.geometry.polygon.orient(q.simplify(.1), 1)
    c = np.array(p.exterior.coords)[:-1]
    d = np.roll(c, -1, 0) - c
    l = np.hypot(*d.T)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / l[:, None]
    move = np.zeros(len(c))
    at = lambda pts: h[((N1 - pts[..., 1]) * 2).astype(int).clip(0, h.shape[0] - 1), ((pts[..., 0] - W0) * 2).astype(int).clip(0, h.shape[1] - 1)]
    steps = np.arange(-4, 6.1, .5)
    for i in np.flatnonzero(l > 5):
        t = np.arange(1.2, l[i] - 1.1, 1.0)
        pts = (c[i] + d[i] * (t / l[i])[:, None])[:, None] + steps[None, :, None] * n[i]
        line = at(pts)
        z0 = 8  # steps[8] is the edge as mapped
        edge = np.median(line[:, z0 - 3:z0], 1)  # the roof just inside the edge
        ends = np.zeros(len(t))
        for k, r in enumerate(line):
            if edge[k] > TALL:
                j = z0
                while j < len(steps) and r[j] > TALL and abs(r[j] - edge[k]) < 1.1:
                    j += 1
                ends[k] = steps[j - 1] + .25 if j > z0 else 0
            else:
                j = z0
                while j > 0 and r[j] < TALL:
                    j -= 1
                ends[k] = steps[j] + .25
        m = np.median(ends)
        if (np.abs(ends - m) <= .6).mean() > .65 and (.9 <= m <= 5.2 or -3.8 <= m <= -1.2):
            move[i] = m
    if not move.any():
        return q, 0
    a = c + n * move[:, None]
    out = []
    for i in range(len(c)):
        j = i - 1
        x = d[j][0] * d[i][1] - d[j][1] * d[i][0]
        if abs(x) < .15 * l[i] * l[j]:
            out += [c[i] + n[j] * move[j], c[i] + n[i] * move[i]] if move[i] != move[j] else [a[i]]
        else:
            w = a[i] - a[j]
            out.append(a[j] + d[j] * ((w[0] * d[i][1] - w[1] * d[i][0]) / x))
    g = Polygon(out)
    if not g.is_valid or not .75 < g.area / q.area < 1.5 or not q.buffer(8).contains(g):
        return q, 0
    for o in others:
        if o is not q and o.intersects(g):
            g = g.difference(o.buffer(.05))
    return (g, float(np.abs(move).max())) if g.geom_type == 'Polygon' and not g.interiors else (q, 0)


def wings(todo, h):
    """Add to a footprint the level roof beside it that no outline covers: additions newer than the map data."""
    tf = from_origin(W0, N1, .5, .5)
    own = features.rasterize([(b['poly'].buffer(.3), i + 1) for i, b in enumerate(todo)], h.shape, transform=tf, dtype='int32')
    bend = np.maximum(np.abs(nd.convolve1d(h, [1, -2, 1], axis=0)), np.abs(nd.convolve1d(h, [1, -2, 1], axis=1)))
    smooth = nd.uniform_filter((bend < .35).astype('f4'), 3) > .6  # roofs are, tree crowns are not
    lab, _ = nd.label(nd.binary_opening((h > 2.4) & smooth & (own == 0), np.ones((3, 3))))
    near = nd.grey_dilation(own, size=(5, 5))
    log = []
    for i, s in enumerate(nd.find_objects(lab), 1):
        a = lab[s] == i
        by = near[s][a]
        by = by[by > 0]
        if a.sum() < 14 * 4 or len(by) < 12:
            continue
        b = todo[np.bincount(by).argmax() - 1]
        if b['id'] in HANDMADE or b.get('fixed') or b.get('late'):
            continue
        r, c = np.nonzero(a)
        x, y = W0 + (s[1].start + c + .5) / 2, N1 - (s[0].start + r + .5) / 2
        t = axis_angle(b['poly'])
        u, v = x * np.cos(t) + y * np.sin(t), y * np.cos(t) - x * np.sin(t)
        (u0, u1), (v0, v1) = np.percentile(u, [2, 98]), np.percentile(v, [2, 98])
        u0, u1, v0, v1 = u0 - .7, u1 + .7, v0 - .7, v1 + .7
        if a.sum() / 4 < .72 * (u1 - u0) * (v1 - v0) or min(u1 - u0, v1 - v0) < 2:
            continue
        w = Polygon([(p * np.cos(t) - q * np.sin(t), p * np.sin(t) + q * np.cos(t)) for p, q in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
        g = b['poly'].buffer(.5, join_style=2).union(w.buffer(.5, join_style=2)).buffer(-.5, join_style=2)
        for o in todo:
            if o is not b and o['poly'].intersects(g):
                g = g.difference(o['poly'].buffer(.1))
        g = max(getattr(g, 'geoms', [g]), key=lambda k: k.area)
        g = Polygon(g.exterior).simplify(.25)
        if g.is_valid and g.area > b['poly'].area + 8:
            log.append({'id': b['id'], 'name': b['tags'].get('name'), 'added': round(g.area - b['poly'].area), 'x': round(x.mean() - E0), 'z': round(N0 - y.mean())})
            b['new'] = g.difference(b['poly']).union(b.get('new') or Polygon())
            b['poly'] = g
    return log


def steady(part, pl, x, y, z, ground):
    """Keep a fitted roof within the heights measured under it.

    A plane carried on to a corner without points shoots up like a blade, so it is cut off level. One steep plane from
    a porch roof up to the eaves of the house behind it is really two roofs, so it is cut in two."""
    if all(np.hypot(a, b) < .08 for a, b, _ in pl):
        return [(part, pl)]
    m = shapely.contains_xy(part, x, y)
    if m.sum() < 8:
        return [(part, [(0, 0, min(lowest(pl, 0, 0), ground + 4))])] if max(np.hypot(a, b) for a, b, _ in pl) > .5 else [(part, pl)]
    c = part.centroid
    u, v, w = x[m] - c.x, y[m] - c.y, z[m]
    cc = shapely.get_coordinates(part.exterior) - [c.x, c.y]
    a, b, k = max(pl, key=lambda q: np.hypot(q[0], q[1]))
    s = np.hypot(a, b)
    rest = [q for q in pl if q != (a, b, k)]
    if s > (1.3 if rest else .6):
        t, ends = (u * a + v * b) / s, cc @ [a / s, b / s]
        low = k + s * ends.min()
        if low < ground + 4.6 and s * np.ptp(ends) > 2.6:
            best = None
            for d in np.arange(ends.min() + .9, ends.max() - .9, .25):
                lo, hi = t < d, t >= d
                if min(lo.sum(), hi.sum()) > 4:
                    q = np.abs(w[lo] - np.median(w[lo])).sum() + np.abs(w[hi] - np.median(w[hi])).sum()
                    best = min(best or (1e9,), (q / len(w), d))
            fit = np.abs(w - lowest(pl, u, v)).mean()
            if best and (rest or best[0] < fit + .25) and np.median(w[t >= best[1]]) - np.median(w[t < best[1]]) > 1.8:
                d, L, n, e = best[1], 200, np.array([a, b]) / s, np.array([-b, a]) / s
                o = np.array([c.x, c.y]) + n * d
                cut = lambda sign: max((lambda g: getattr(g, 'geoms', [g]))(Polygon([o + e * L, o - e * L, o + n * sign * L - e * L, o + n * sign * L + e * L]).intersection(part)), key=lambda g: g.area)
                lower, upper = cut(-1), cut(1)
                if lower.area > 2 and upper.area > 2 and lower.area + upper.area > .93 * part.area:
                    h = float(np.median(w[t < d]))
                    x1, y1 = upper.centroid.x - c.x, upper.centroid.y - c.y
                    if rest:
                        return [(lower, [(0, 0, h)]), (upper, [(p, q, r + p * x1 + q * y1) for p, q, r in rest])]
                    n = shapely.contains_xy(upper, x, y)
                    return [(lower, [(0, 0, h)])] + fitted(upper, x[n], y[n], z[n])[0]
    top = np.percentile(w, 98) + .15
    if lowest(pl, *cc.T).max() > top + .4 or lowest(pl, 0, 0) > top + .4:
        pl = [q for q in pl if q[0] or q[1]] + [(0, 0, float(min([top] + [q[2] for q in pl if not (q[0] or q[1])])))]
    return [(part, pl)]


def inner_points(part):
    """Points along the edge and all over a roof part, to find its highest place."""
    b = part.bounds
    g = np.stack(np.meshgrid(np.arange(b[0], b[2], .7), np.arange(b[1], b[3], .7)), -1).reshape(-1, 2)
    return np.concatenate([shapely.get_coordinates(part.segmentize(1.5)), g[shapely.contains_xy(part, g[:, 0], g[:, 1])]])


def trim_trees(z, area):
    """Which roof points to fit: crowns hanging over a house rise well above nearly all of its roof."""
    top = np.percentile(z, 80) + 3
    return z < top if 0 < (z > top).mean() < .13 else np.ones(len(z), bool)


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
    poly, x, y, z, made, wing = job
    key = hashlib.md5(poly.wkb + z.tobytes() + bytes([made]) + (wing.wkb if wing else b'') + open(os.path.join(HERE, 'roofs.py'), 'rb').read()).hexdigest()
    path = os.path.join(CACHE, 'fits', key)
    if os.path.exists(path):
        fit = pickle.load(open(path, 'rb'))
    else:
        fit = fitted(poly, x, y, z, made)
        if wing:
            parts = []
            for g in (poly.intersection(wing), poly.difference(wing.buffer(.01))):
                g = max(getattr(g, 'geoms', [g]), key=lambda k: k.area)
                m = shapely.contains_xy(g, x, y)
                parts += fitted(g, x[m], y[m], z[m])[0]
            fit = (parts, *fit[1:])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        pickle.dump(fit, open(path, 'wb'))
    return (*fit, spikes(poly, fit[0], x, y, z))


def fitted(poly, x, y, z, made=False):
    try:
        return fit_building(poly, x, y, z, tidy=not made)
    except Exception as e:  # keep the building even if the roof fit fails
        return [(poly, [(0, 0, float(np.percentile(z, 60)))])], None, f'{e}'


def build(area, osm=None):
    osm = osm or OSM()
    ident = json.load(open(os.path.join(HERE, 'campus_buildings.json')))
    g = np.load(os.path.join(CACHE, 'grids.npz'))
    dem = Raster(np.load(os.path.join(CACHE, 'dem.npy')), 1)
    dem2 = np.kron(dem.a, np.ones((2, 2), 'f4'))
    above = g['solid'] - dem2
    tall = above > TALL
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
        if t['building'].startswith('demolished') or wid in replaced or wid in ident['gone']:
            log['removed'].append({'id': wid, 'name': t.get('name'), 'why': ident['removed'].get(wid) or ident['gone'].get(wid) or 'tagged demolished in OSM'})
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
    for key, m in ident['added'].items():
        q = Polygon([(E0 + x, N0 - z) for x, z in m['outline']])
        todo.append(dict(id=key, poly=q, tags={}, foot='2025 aerial photograph', ident=m, fixed=True, new=q))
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
            late = ident['built'].get(a['STRUCT_ID'])
            if late:
                rec['used'] = True
                todo.append(dict(id='m' + a['STRUCT_ID'], poly=q, tags={'height': str(late['height'])}, foot=f"MassGIS {a['SOURCEDATE'] // 100}", late=True))
            elif f > 0.5 and 'm' + a['STRUCT_ID'] not in ident['gone']:
                rec['used'] = True
                todo.append(dict(id='m' + a['STRUCT_ID'], poly=q, tags={}, foot=f"MassGIS {a['SOURCEDATE'] // 100}"))

    log['edges'], stay = [], []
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
        more = ident['wings'].get(b['id'])
        if more:
            local = lambda r: Polygon([(E0 + x, N0 - z) for x, z in r])
            q2 = max((lambda k: getattr(k, 'geoms', [k]))(shapely.unary_union([k.buffer(.4, join_style=2) for k in [q] + [local(r) for r in more['add']]]).buffer(-.4, join_style=2)), key=lambda k: k.area)
            q2 = Polygon(q2.exterior).simplify(.2)
            b['new'] = q2.difference(q)
            q = b['poly'] = q2
        elif b['id'] not in HANDMADE and not b.get('fixed') and not b.get('late') and q.area > 60:
            q2, by = fit_edges(q, above, [o['poly'] for o in todo if o['poly'].distance(q) < 6 and o is not b])
            if by:
                log['edges'].append({'id': b['id'], 'by': by, 'area': [round(q.area), round(q2.area)]})
                q = b['poly'] = q2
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
        b.update(campus=on_campus, cover=f1)
        stay.append(b)
    log['wings'] = wings(stay, above)
    jobs = []
    for b in stay:
        q, on_campus, f1 = b['poly'], b['campus'], b['cover']
        lo, hi = np.searchsorted(X, q.bounds[0]), np.searchsorted(X, q.bounds[2])
        m = (Y[lo:hi] > q.bounds[1]) & (Y[lo:hi] < q.bounds[3])
        x, y, z, n = (a[lo:hi][m] for a in (X, Y, Z, new))
        inner = q.buffer(-.35)
        m = shapely.contains_xy(inner if inner.area > q.area * .4 else q, x, y)
        x, y, z = x[m], y[m], z[m]
        if b.get('new') is not None:  # the point list ends beside the old outline, so take the half-metre raster there
            r, c = np.mgrid[int((N1 - q.bounds[3]) * 2):int((N1 - q.bounds[1]) * 2) + 1, int((q.bounds[0] - W0) * 2):int((q.bounds[2] - W0) * 2) + 1]
            gx, gy = W0 + (c + .5) / 2, N1 - (r + .5) / 2
            k = shapely.contains_xy(b['new'], gx, gy)
            x, y, z = np.append(x, gx[k]), np.append(y, gy[k]), np.append(z, g['solid'][r, c][k].astype('f8'))
            n = np.append(n[m], np.ones(k.sum(), bool))
        else:
            n = n[m]
        if len(z) > 20000:
            s = np.random.default_rng(1).permutation(len(z))[:20000]
            x, y, z = x[s], y[s], z[s]
        made = b['id'] in HANDMADE
        if not made and len(z) and not re.search('tower|cupola|steeple|stack', ' '.join(((ident['buildings'].get(b['id']) or {}).get('look') or {}).get('features', []))):
            m = trim_trees(z, q.area)
            x, y, z = x[m], y[m], z[m]
        b.update(n=len(z), src='lidar 2024' if len(n) and n.mean() > .5 else 'lidar 2015')
        good = not b.get('late') and f1 is not None and f1 > 0.5 and len(z) >= max(8, q.area * .3)
        jobs.append((b, (q, x, y, z, made, Polygon([(E0 + a, N0 - c) for a, c in ident['angled'][b['id']]['wing']]) if b['id'] in ident['angled'] else None) if good else None))
    with ProcessPoolExecutor(3) as ex:
        fits = iter(list(ex.map(work, [j for _, j in jobs if j], chunksize=4)))
    out = []
    paint = Roofs()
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
        if err is not None and err > .35 and ok < .6 and q.area < 420 and not who.get('name'):
            # No roof fits: trees hang over all of it. Better a plain low building than a tower of leaves.
            parts, tops_, src = [(q, [(0, 0, ground + (3 if q.area < 75 else 6))])], [], 'estimate'
        if len(parts) > 1 and b['id'] not in HANDMADE and not re.search('tower|cupola|steeple|stack', ' '.join((who.get('look') or {}).get('features', []))):
            # A small part standing far above all others is a tree as well.
            high = [max(lowest(pl, *(shapely.get_coordinates(part) - [part.centroid.x, part.centroid.y]).T).max(), min(k[2] for k in pl)) for part, pl in parts]
            for i in np.argsort(high)[::-1]:
                rest = max(v for k, v in enumerate(high) if k != i)
                if parts[i][0].area > .2 * q.area or high[i] < rest + 2:
                    break
                part, pl = parts[i]
                on = shapely.contains_xy(part, j[1], j[2])
                if not on.any() or np.median(np.abs(j[3][on] - lowest(pl, j[1][on] - part.centroid.x, j[2][on] - part.centroid.y))) < .3:
                    continue  # level or evenly sloped: a stair tower or a lift
                near = max((k for k in range(len(parts)) if k != i), key=lambda k: parts[k][0].buffer(.1).intersection(parts[i][0]).area)
                c0, c1 = parts[near][0].centroid, parts[i][0].centroid
                parts[i] = (parts[i][0], [(gx, gy, k + gx * (c1.x - c0.x) + gy * (c1.y - c0.y)) for gx, gy, k in parts[near][1]] + [(0, 0, rest)])
                high[i] = high[near]
        if j and not j[4]:
            parts = [q for part, pl in parts for q in steady(part, [tuple(k) for k in pl], j[1], j[2], j[3], ground)]
        # Parts at ground level are porches or errors in the outline; keep them only as low blocks.
        clean = []
        for part, pl in parts:
            part = part.simplify(.05).buffer(0)
            if b['id'] not in HANDMADE:  # no splinters left over from cutting
                part = part.buffer(-.12, join_style=2).buffer(.12, join_style=2).simplify(.03)
            part = max(getattr(part, 'geoms', [part]), key=lambda k: k.area)
            if part.is_empty or part.area < 1.5:
                continue
            c = part.centroid
            cc = shapely.get_coordinates(part.exterior)
            top = lowest(pl, cc[:, 0] - c.x, cc[:, 1] - c.y)
            if max(top.max(), pl[0][2] if len(pl) == 1 else -1e9) < ground + 1.2:
                continue
            clean.append((part, pl))
        parts = clean or [(q, [(0, 0, ground + 3)])]
        tops = np.array([lowest(pl, *(inner_points(part) - [part.centroid.x, part.centroid.y]).T).max() for part, pl in parts])
        areas = np.array([part.area for part, _ in parts])
        cz = np.concatenate([[min(k[2] for k in pl)] for _, pl in parts])
        rec = {
            'id': b['id'], 'name': who.get('name') or t.get('name'), 'nameEvidence': who.get('nameEvidence') or ('OpenStreetMap name tag' if t.get('name') else ('college map label' if who.get('name') else None)),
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
            flat = all(np.hypot(k[0], k[1]) < .08 for k in pl)
            rec['parts'].append({
                **paint.part(b['id'], part, flat),
                'o': [round(c.x - E0, 2), round(N0 - c.y, 2)],
                'p': [[round(a - E0, 2), round(N0 - k, 2)] for a, k in part.exterior.coords[:-1]],
                'h': [[round(gx, 3), round(-gy, 3), round(k - H0, 2)] for gx, gy, k in pl]})
        out.append(rec)
    paint.save()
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

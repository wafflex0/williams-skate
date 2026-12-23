"""Steps and retaining walls -> raw/steps.json.gz, with a confidence and the evidence for each.

Where they are: the college's Campus Basemap Template draws a flight as a box across a walk, and a retaining wall as
a line with small triangular ticks. OpenStreetMap adds its mapped steps. How high they are: always the unsmoothed
2024 lidar ground just above and below. A drawn box counts as steps only if the ground inside it is clearly steeper
than the ground beyond its ends. The template does not draw single treads, so tread counts are rise / 0.15 m.

  measured   closed box in the drawing, a normal tread depth, and lidar ground free on both ends
  partly     the same, but one of those is weaker (box not quite closed, lidar beside a wall, odd tread depth)
  uncertain  not built; listed for someone who knows the place
Handrails and cheek walls are in no source. Same rights and removal rule as basemap.py for what the template gave.
"""
import gzip
import json
import os

import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, polygonize, unary_union

import basemap
from common import CACHE, E0, H0, N0, N1, OSM, RAW, W0, Raster

FILE = os.path.join(RAW, 'steps.json.gz')
RISER = .15
# Finished after the template was drawn, so steps drawn beside them may have gone.
NEWER = {'Hopper Science Center', 'Wachenheim Science Center', 'Davis Center', 'Sawyer Library and Stetson Hall', 'Williams Bookstore', 'Williams Inn', 'Horn Hall', 'Weston Team Center', 'Multipurpose Recreation Center'}


def load():
    return json.load(gzip.open(FILE)) if os.path.exists(FILE) else {'steps': [], 'walls': [], 'uncertain': []}


def measure(z, a, b, wide):
    """Bottom and top heights of a run from a to b, and how much steeper it is than the ground beyond its ends."""
    run = np.hypot(*(b - a))
    u = (b - a) / run
    o = np.array([-u[1], u[0]])
    rows = lambda s: float(np.median(z(np.stack([a + u * s + o * wide * t for t in (-.3, -.15, 0, .15, .3)]))))
    lo, hi = rows(-.8), rows(run + .8)
    if hi < lo:
        return measure(z, b, a, wide)
    # The flatter end counts: the other may lead straight on to a second flight.
    beyond = min(abs(rows(-2.4) - lo), abs(rows(run + 2.4) - hi)) / 1.6
    return a, b, lo, hi, run, beyond


def main():
    lines, houses, _, B = basemap.aligned()
    R = Raster(np.load(os.path.join(CACHE, 'dem.npy')), 1)
    z = lambda p: R.sample(*np.atleast_2d(p).T)
    solid = unary_union([Polygon(np.array(b['outline']) * [1, -1] + [E0, N0]).buffer(0) for b in B])
    shapely.prepare(solid)
    newer = unary_union([Polygon(np.array(b['outline']) * [1, -1] + [E0, N0]).buffer(0) for b in B if b['name'] in NEWER])
    snap = lambda g: shapely.set_precision(g, .02)
    plain = list(polygonize(unary_union([snap(g) for g in lines + houses])))
    net = unary_union([snap(g) for g in lines + houses + basemap.closing(lines + houses)])

    inten = Raster(np.nan_to_num(np.load(os.path.join(CACHE, 'grids.npz'))['inten'], nan=17000), .5)
    found, doubt, taken = [], [], []
    # Boxes that close by themselves come first; those that need a gap bridged only fill in where there are none.
    for closed, p in [(True, p) for p in plain] + [(False, p) for p in polygonize(net)]:
        if not closed and any(p.intersection(t).area > .3 * p.area for t in taken):
            continue
        if not .8 < p.area < 170 or p.intersection(solid).area > .25 * p.area:
            continue
        r = p.minimum_rotated_rectangle
        if r.geom_type != 'Polygon':
            continue
        c = np.array(r.exterior.coords[:4])
        ways = (0, 1)
        apron = p.area < .86 * r.area
        if apron:
            # An apron of steps wraps three sides of a porch: use the part in front.
            e = shapely.get_coordinates(p.simplify(.1).exterior)
            n = np.hypot(*np.diff(e, axis=0).T)
            k = n.argmax()
            u = (e[k + 1] - e[k]) / n[k]
            inward = np.array([-u[1], u[0]]) if p.exterior.is_ccw else np.array([u[1], -u[0]])
            depth = np.median([LineString([m + inward * .02, m + inward * 9]).intersection(p).length for m in (e[k] + u * n[k] * t for t in (.3, .4, .5, .6, .7))])
            if n[k] < 5 or not .8 < depth < 6 or n[k] * depth < .55 * p.area:
                continue
            c = np.array([e[k], e[k + 1], e[k + 1] + inward * depth, e[k] + inward * depth])
            ways = (0,)
        best = None
        for k in ways:
            a, b, wide = (c[k] + c[k + 1]) / 2, (c[(k + 2) % 4] + c[(k + 3) % 4]) / 2, np.hypot(*(c[k + 1] - c[k]))
            run = np.hypot(*(b - a))
            if not .55 < run < 14 or not .9 < wide < 25:
                continue
            a, b, lo, hi, run, beyond = measure(z, a, b, wide)
            if hi - lo > .28 and (hi - lo) / run > .2 and (best is None or hi - lo > best['hi'] - best['lo']):
                best = {'a': a, 'b': b, 'w': float(wide), 'lo': lo, 'hi': hi, 'beyond': beyond}
        if not best:
            continue
        s, rise, run = best, best['hi'] - best['lo'], np.hypot(*(best['b'] - best['a']))
        s['n'] = max(2, round(rise / RISER))
        tread = run / s['n']
        u = (s['b'] - s['a']) / run
        o = np.array([-u[1], u[0]])
        spots = np.array([s['a'] + u * run * i + o * s['w'] * j for i in (.25, .5, .75) for j in (-.3, -.1, .1, .3)])
        bright = float(np.median(inten.sample(*spots.T)))
        porch = solid.distance(Point(s['b'] + u * .8)) < .6 or solid.distance(Point(s['a'] - u * .8)) < .6
        ratio = rise / run / max(.02, s['beyond'])
        weak = []
        if not closed: weak.append('box drawn with a small opening')
        if porch and not apron: weak.append('ends at a building, where lidar ground is filled in')
        note = ['wraps round a porch; only the front is used'] if apron else []
        if not .22 <= tread <= .55: weak.append(f'tread depth {tread:.2f} m is unusual')
        late = newer.distance(Point((s['a'] + s['b']) / 2)) < 25
        if late: weak.append('drawn before the building beside it was finished')
        if ratio < 2.5: weak.append('ground beyond is steep too')
        s['why'] = '; '.join([f'drawn box {run:.1f} by {s["w"]:.1f} m', f'lidar rise {rise:.2f} m, {ratio:.1f} times steeper than beyond its ends', *note, *weak])
        s['source'] = 'basemap'
        if bright > 19000: weak.append('surface as bright as grass in the lidar')
        s['why'] = '; '.join([s['why'], *weak[len(weak) - (bright > 19000):]])
        terrace = apron and (not porch or rise > 1.6) or not closed and s['w'] > 6 and not apron
        if closed: taken.append(p)
        if ratio < 1.5 or terrace or late and len(weak) > 1 or bright > 19000 and not (closed and s['w'] < 4.5 or apron and porch) or not .2 < tread < .8 or len(weak) >= 3 or (porch and not closed and rise < .6):
            doubt.append(s)
        else:
            s['confidence'] = 'partly' if weak else 'measured'
            found.append(s)

    osm = OSM()
    for wid, (p, t, _) in osm.ways.items():
        if t.get('highway') != 'steps' or len(p) < 2:
            continue
        a, b, lo, hi, run, beyond = measure(z, np.array(p[0]), np.array(p[-1]), 1.8)
        s = {'a': a, 'b': b, 'w': 1.8, 'lo': lo, 'hi': hi, 'n': max(2, round((hi - lo) / RISER)), 'source': f'osm way {wid}',
             'why': f'mapped as steps in OpenStreetMap; lidar rise {hi - lo:.2f} m; width not mapped', 'confidence': 'partly'}
        if hi - lo > .28 and not any(np.hypot(*((q['a'] + q['b']) / 2 - (a + b) / 2)) < 5 for q in found):
            (found if .2 < run / s['n'] < .8 else doubt).append(s)

    # Paths that drop faster than anyone would pave a ramp, with no steps recorded.
    every = [(q['a'] + q['b']) / 2 for q in found + doubt]
    for wid, (p, t, _) in osm.ways.items():
        if t.get('highway') not in ('footway', 'path', 'pedestrian') or t.get('surface') in ('ground', 'dirt', 'unpaved', 'earth', 'gravel') or len(p) < 2 or not osm.boundary.contains(LineString(p)):
            continue
        l = LineString(p)
        if l.length < 5:
            continue
        q = np.array([l.interpolate(v).coords[0] for v in np.arange(0, l.length, .5)])
        h = z(q)
        g = np.abs(h[5:] - h[:-5]) / 2.5
        while len(g) and g.max() > .28:
            k = int(g.argmax())
            a, b = (q[k], q[k + 5]) if h[k] < h[k + 5] else (q[k + 5], q[k])
            m = (a + b) / 2
            g[max(0, k - 16):k + 16] = 0
            if solid.distance(Point(m)) < 1.5 or any(np.hypot(*(m - e)) < 6 for e in every):
                continue
            every.append(m)
            lo, hi = sorted((float(h[k]), float(h[k + 5])))
            doubt.append({'a': a, 'b': b, 'w': 1.8, 'lo': lo, 'hi': hi, 'n': max(2, round((hi - lo) / RISER)), 'source': f'osm way {wid}',
                          'why': f'path drops {hi - lo:.2f} m in 2.5 m in the lidar, but no source shows steps'})
    for s in doubt:
        s['confidence'] = 'uncertain'

    # Retaining walls.
    short = [shapely.get_coordinates(l) for l in lines if l.length < 2.5]
    tips = cKDTree(np.concatenate([[c[0], c[-1]] for c in short]))
    walls = []
    whole = lambda ls: linemerge(unary_union([snap(h) for h in ls]).difference(solid.buffer(1.0)))
    # Thin lines count too, but only with closed triangles, since plain path edges are drawn the same way.
    tri = cKDTree([p.centroid.coords[0] for p in polygonize(unary_union([snap(LineString(c)) for c in short])) if p.area < .7])
    done = []
    for l, heavy in [(l, True) for l in whole(houses).geoms] + [(l, False) for l in whole([l for l in lines if l.length >= 2.5]).geoms]:
        if l.length < 3 or any(l.intersection(g).length > .5 * l.length for g in done):
            continue
        q = shapely.get_coordinates(l.segmentize(.5))
        ticks = len({i for g in tips.query_ball_point(q, .3) for i in g}) / 2 if heavy else len({i for g in tri.query_ball_point(q, .6) for i in g})
        # Closed boxes this heavy are sheds and transformers, not walls.
        if ticks < 2 or l.is_ring and Polygon(l).area < 60:
            continue
        l = l.simplify(.1)
        t = np.array(sorted({0., l.length, *[l.project(Point(c)) for c in l.coords], *np.arange(2, l.length - 1, 2)}))
        t = t[np.r_[True, np.diff(t) > .05]]
        row = []
        for v in t:
            p = np.array(l.interpolate(v).coords[0])
            e = np.array(l.interpolate(min(l.length, v + .4)).coords[0]) - np.array(l.interpolate(max(0, v - .4)).coords[0])
            o = np.array([-e[1], e[0]]) / (np.hypot(*e) or 1)
            row.append([*p, z(p + o * 1.5)[0], z(p - o * 1.5)[0]])
        row = np.array(row)
        up = np.sign(np.median(row[:, 2] - row[:, 3]))
        if up < 0:
            row = row[::-1][:, [0, 1, 3, 2]]
        top, foot = row[:, 2], row[:, 3]
        drop = np.median(top - foot)
        if drop < .25 or (top - foot > .1).mean() < .6:
            continue
        done.append(l.buffer(1.2))
        walls.append({'p': row[:, :2], 'top': top, 'foot': np.minimum(foot, top), 'drop': float(drop), 'confidence': 'measured' if ticks >= 3 and drop > .4 else 'partly',
                      'why': f'drawn as a retaining wall, {ticks:.0f} ticks; lidar drop {drop:.2f} m'})

    # Ground steeper than soil stands (45 degrees), at least 0.8 m high and 3 m long, with no wall drawn: probably a wall or a dock.
    dem = R.a
    steep = nd.binary_closing(np.hypot(*np.gradient(dem)) > 1, iterations=1)
    blocked = features.rasterize([(g, 1) for g in [solid.buffer(1.5), *done]], dem.shape, transform=from_origin(W0, N1, 1, 1), dtype='uint8').astype(bool)
    lab, n = nd.label(steep & ~blocked, np.ones((3, 3)))
    suspects = []
    for i, sl in enumerate(nd.find_objects(lab), 1):
        r, c = np.where(lab[sl] == i)
        r, c = r + sl[0].start, c + sl[1].start
        tall = dem[r, c].max() - dem[r, c].min()
        size = np.hypot(np.ptp(r), np.ptp(c))
        p = Point(W0 + np.median(c) + .5, N1 - np.median(r) - .5)
        if size >= 3 and tall > .8 and osm.boundary.buffer(5).contains(p):
            suspects.append({'at': p.coords[0], 'long': float(size), 'tall': float(tall)})

    loc = lambda p: [round(float(p[0]) - E0, 2), round(N0 - float(p[1]), 2)]
    hgt = lambda v: round(float(v) - H0, 3)
    C = [b for b in B if b['campus'] and b['name']]
    near = lambda p: min(C, key=lambda b: np.hypot(b['x'] - loc(p)[0], b['z'] - loc(p)[1]))['name']
    flight = lambda i, s: {'id': f'{"u" if s["confidence"] == "uncertain" else "s"}{i + 1}', 'a': loc(s['a']), 'b': loc(s['b']), 'w': round(s['w'], 2), 'lo': hgt(s['lo']), 'hi': hgt(s['hi']), 'n': int(s['n']),
                           'near': near(s['a']), 'confidence': s['confidence'], 'source': s['source'], 'why': s['why']}
    order = lambda q: sorted(q, key=lambda s: s['lo'] - s['hi'])
    keep = []  # the same box found twice, or one inside another: keep the higher
    for s in order(found):
        if not any(np.hypot(*((s['a'] + s['b']) / 2 - (q['a'] + q['b']) / 2)) < 1 for q in keep):
            keep.append(s)
    # An unclosed box right against a closed flight is its landing pad, not a second flight.
    pads = [q for q in keep if 'small opening' in q['why'] and any('small opening' not in t['why'] and min(np.hypot(*(q[i] - t[j])) for i in 'ab' for j in 'ab') < .4 for t in keep)]
    for q in pads:
        q['confidence'] = 'uncertain'
        q['why'] += '; probably the landing of the flight beside it'
    keep = [q for q in keep if q['confidence'] != 'uncertain']
    doubt += pads
    # Two flights with a short landing between them share its height, read in the middle of the landing.
    for q in keep:
        for t in keep:
            v = t['a'] - q['b']
            if q is t or np.hypot(*v) > 2.2 or (q['b'] - q['a']) @ (t['b'] - t['a']) < 0:
                continue
            level = float(z(q['b'] + v / 2)[0])
            if q['lo'] + .2 < level < t['hi'] - .2:
                q['hi'] = t['lo'] = level
                q['why'] += '; shares a landing'
                t['why'] += '; shares a landing'
    for q in keep:
        q['n'] = max(2, round((q['hi'] - q['lo']) / RISER))
    out = {'source': 'Williams College Campus Basemap Template (owner supplied, about 2010 to 2013, private use only) and OpenStreetMap; heights from 2024 lidar',
           'steps': [flight(i, s) for i, s in enumerate(keep)], 'uncertain': [flight(i, s) for i, s in enumerate(order(doubt))],
           # Places that look like walls in the lidar but are drawn nowhere. Not built as walls; the ground keeps its measured shape.
           'suspectedWalls': [{'at': loc(q['at']), 'long': round(q['long'], 1), 'tall': round(q['tall'], 1), 'near': near(q['at'])} for q in sorted(suspects, key=lambda q: -q['tall'] * q['long'])],
           # Each wall runs with its high side on the left on a north-up map.
           'walls': [{'id': f'w{i + 1}', 'p': [loc(r) for r in w['p']], 'top': [hgt(v) for v in w['top']], 'foot': [hgt(v) for v in w['foot']], 'near': near(w['p'][0]), 'confidence': w['confidence'], 'why': w['why']} for i, w in enumerate(sorted(walls, key=lambda w: -w['drop']))]}
    with open(FILE, 'wb') as f, gzip.GzipFile('', 'wb', 9, fileobj=f, mtime=0) as g:
        g.write(json.dumps(out, separators=(',', ':')).encode())
    print({k: len(out[k]) for k in ('steps', 'walls', 'uncertain', 'suspectedWalls')}, 'measured', sum(s['confidence'] == 'measured' for s in out['steps']), round(sum(LineString(w['p']).length for w in out['walls'])), 'm of wall', os.path.getsize(FILE), 'bytes')


if __name__ == '__main__':
    main()

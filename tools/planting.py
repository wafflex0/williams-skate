"""ARTISTIC planting zones. None of this is surveyed: it is dressing for the look the owner asked for.

Everything lands in planting.json.gz, apart from the mapped and measured data, so it can be switched off.
"""
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union
from shapely.strtree import STRtree

import surfaces
from common import E0, N0, TILE

LANDMARKS = ('Chapel', 'Hopkins Hall', 'Hopkins Observatory', 'Griffin', 'Chapin Hall', 'Lasell', 'Congregational', 'Paresky', 'Lawrence', "President's", "'62 Center", 'Sawyer')
STREET = ('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk')


def pieces(line, step, gap, start):
    s = start
    while s + 2 < line.length:
        yield substring(line, s, min(s + step, line.length))
        s += step + gap


def make(osm, polys, builds, foot, islands, flights, walls, trees, height, area, boundary):
    rng = np.random.default_rng(7)
    utm = lambda p: (E0 + p[0], N0 - p[1])
    paved = unary_union([p for k in ('asphalt', 'concrete', 'brickPaving', 'gravel', 'curb') for p in polys.get(k, [])]).buffer(.02)
    walks = unary_union([p for k in ('concrete', 'brickPaving') for p in polys.get(k, [])])
    houses = unary_union(foot)
    fields = unary_union([Polygon(p).buffer(3) for p, t, _ in osm.ways.values() if len(p) > 3 and (t.get('leisure') in ('pitch', 'track', 'playground') or t.get('golf') or t.get('landuse') == 'cemetery')])
    zone = boundary.buffer(25).intersection(area).difference(unary_union(polys['water']).buffer(1))
    grass = zone.difference(unary_union([paved.buffer(.2), houses.buffer(.1), fields]))

    # Junctions are points where three or more way arms meet.
    arms, road, spot = {}, set(), {}
    for p, t, refs in osm.ways.values():
        h = t.get('highway')
        if h in surfaces.ROAD or h in surfaces.WALK:
            for i, r in enumerate(refs):
                if r in osm.nodes:
                    arms[r] = arms.get(r, 0) + (1 if i in (0, len(refs) - 1) else 2)
                    spot[r] = osm.nodes[r]
                    if h in surfaces.ROAD and h != 'track':
                        road.add(r)
    joints = [(Point(spot[r]), r in road) for r, n in arms.items() if n >= 3 and zone.contains(Point(spot[r]))]
    # Room to skate: sightlines, crossings, steps with a run-up and a landing, walls and curbs worth grinding.
    ride = []
    for s in flights:
        a, b = np.array(utm(s['a'])), np.array(utm(s['b']))
        u = (b - a) / np.hypot(*(b - a))
        ride.append(LineString([a - u * 7, b + u * 6]).buffer(s['w'] / 2 + .8, cap_style='flat'))
    clear = unary_union([p.buffer(9 if r else 3.5) for p, r in joints] + ride + [LineString([utm(p) for p in w['p']]).buffer(2) for w in walls] + [i.buffer(4) for i in islands]
                        + [LineString(p).buffer(6) for p, t, _ in osm.ways.values() if t.get('footway') == 'crossing' and len(p) > 1])
    fronts = unary_union([f for b, f in zip(builds, foot) if b['name'] and any(k in b['name'] for k in LANDMARKS)])
    low, view = fronts.buffer(7), fronts.buffer(24)
    near_walk, main = walks.buffer(3.5), boundary.buffer(-10)
    for g in (near_walk, clear, grass, view, low, main):
        shapely.prepare(g)
    areas, extra = [], []

    def add(kind, shape, rank=None):
        for q in surfaces.polygons(shape):
            q = Polygon(q.simplify(.12).exterior)
            if q.area > .8:
                c = q.representative_point()
                areas.append((kind, rank or (1 if near_walk.contains(c) and main.contains(c) else 2 if main.contains(c) else 3), q))

    def tiled(g):
        """A big shape as small pieces in an index, so cutting and distance checks stay quick."""
        x0, y0, x1, y1 = g.bounds
        return STRtree([q for x in np.arange(x0, x1, 64) for y in np.arange(y0, y1, 64) for q in surfaces.polygons(shapely.clip_by_rect(g, x, y, x + 64, y + 64))])
    away = lambda tree, q, d: not len(tree.query(q, predicate='dwithin', distance=d))
    minus = lambda q, tree: q.difference(unary_union([tree.geometries[i] for i in tree.query(q)])) if not q.is_empty else q
    paved_t, houses_t = tiled(paved), STRtree(foot)
    grass_tree, clear_t, low_t, wide_t, view_t, tight_t = (tiled(g) for g in (grass, clear, low, paved.buffer(1.2), view, paved.buffer(.5)))
    lawn = lambda q: unary_union([grass_tree.geometries[i].intersection(q) for i in grass_tree.query(q)])
    rings = [LineString(r.coords) for p in surfaces.polygons(paved.intersection(zone)) for r in [p.exterior, *p.interiors] if r.length > 12]
    rim = zone.boundary.buffer(1)
    shapely.prepare(rim)
    for l in rings:
        for piece in pieces(l, 9 + rng.random() * 5, 3.5 + rng.random() * 2, rng.random() * 5):
            if rng.random() > .22 and not rim.intersects(piece):
                add('verge', minus(minus(lawn(piece.buffer(.7 + rng.random() ** 1.5 * 2, quad_segs=2)), clear_t), low_t))
    for b, f in zip(builds, foot):
        if not b['campus'] or f.area < 60 or 'under construction' in (b['name'] or ''):
            continue
        for p in surfaces.polygons(f):
            c = shapely.get_coordinates(p.exterior)
            for a, d in zip(c[:-1], c[1:]):
                l = LineString([a, d])
                if l.length > 3:
                    for piece in pieces(l, 7 + rng.random() * 4, 2, .6):
                        add('foundation', minus(minus(lawn(piece.buffer(1 + rng.random() * .8, cap_style='flat')), wide_t), clear_t), 2 if f.area > 300 else 3)
    for p, r in joints:
        if r or not main.contains(p) or view.contains(p) and rng.random() < .5:
            continue
        n = 0
        for a in rng.permutation(12) * np.pi / 6:
            blob = Point(p.x + np.cos(a) * 6, p.y + np.sin(a) * 6).buffer(1.5 + rng.random() * .7, quad_segs=3)
            if n < 2 and grass.contains(blob) and not blob.intersects(low) and not blob.intersects(clear) and away(paved_t, blob, .4):
                add('bed', blob, 1)
                n += 1
    for p, t, _ in osm.ways.values():
        if t.get('amenity') == 'parking' and len(p) > 3 and boundary.contains(Polygon(p).centroid):
            for piece in pieces(LineString(Polygon(p).buffer(1.1, join_style='mitre').exterior.coords), 16, 4.5, 2):
                if rng.random() < .55:
                    add('hedge', minus(minus(minus(lawn(piece.buffer(.4, cap_style='flat', join_style='mitre')), clear_t), view_t), tight_t), 2)
    # A hedge is solid, so nothing else grows in it.
    hedges = unary_union([q for k, _, q in areas if k == 'hedge']).buffer(.2)
    areas = [(k, r, q) for k, r, q in areas if k == 'hedge' or not q.intersects(hedges)]

    solid, placed = STRtree([Point(x, y) for x, y in trees[:, :2]]), []
    for p, t, _ in osm.ways.values():
        h = t.get('highway')
        if len(p) < 2 or not (h in STREET or h in ('footway', 'path', 'cycleway') and t.get('footway') != 'crossing'):
            continue
        l, side = LineString(p), 1
        for s in np.arange(6, l.length - 4, 13):
            side = -side
            a, b = l.interpolate(s), l.interpolate(s + .5)
            d = np.array([b.x - a.x, b.y - a.y]) * 2
            q = next((q for q in (Point(a.x - d[1] * side * off, a.y + d[0] * side * off) for off in (3, 4, 5, 6, 7.5, 9)) if away(paved_t, q, 1.6)), None)
            if q is None or not grass.contains(q) or clear.contains(q) or view.contains(q) or not away(houses_t, q, 5.5):
                continue
            if len(solid.query(q, predicate='dwithin', distance=6.5)) or any(np.hypot(q.x - u, q.y - v) < 9 for u, v in placed) or hedges.distance(q) < 1:
                continue
            placed.append((q.x, q.y))
            extra.append((q.x, q.y, round(8 + rng.random() * 5, 1), 1 if main.contains(q) and h != 'residential' else 2))

    tiles, count = {}, {}
    slot = lambda x, y: tiles.setdefault(f'{int((x - E0) // TILE)},{int((N0 - y) // TILE)}', {'areas': [], 'trees': []})
    for kind, r, q in areas:
        c = q.centroid
        slot(c.x, c.y)['areas'].append({'class': kind, 'rank': r, 'p': [[round(x - E0, 1), round(N0 - y, 1)] for x, y in q.exterior.coords[:-1]]})
        n = count.setdefault(kind, [0, 0])
        n[0] += 1
        n[1] += q.area
    for x, y, h, r in extra:
        slot(x, y)['trees'].append({'x': round(x - E0, 1), 'y': round(float(height(x, y)), 2), 'z': round(N0 - y, 1), 'height': h, 'kind': 'broadleaf', 'rank': r})
    for t in tiles.values():
        t['areas'].sort(key=lambda a: a['rank'])
        t['trees'].sort(key=lambda a: a['rank'])
    print('planting', {k: (n, round(a)) for k, (n, a) in count.items()}, 'extra trees', len(extra))
    return {'artistic': True, 'note': 'Not real. Planting invented for the look of the game; delete this file, or open the game with ?planting=off, to see only mapped and measured things.',
            'classes': ['verge', 'foundation', 'bed', 'hedge'], 'tiles': tiles}

"""Ground surfaces: roads, paths, parking and water as clean polygons, from OSM lines and lidar intensity.

OSM gives centre lines. Its `width` tags here come from the state road file and are the legal
right of way (10 to 23 m), not the pavement, so pavement widths are measured instead: asphalt
is dark and grass bright in the laser's near infrared, and the median cross-section of each
way shows where one becomes the other.
"""
import os
import warnings

import numpy as np
import shapely
from scipy import ndimage as nd
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

import basemap
import ortho_edits
from common import CACHE, E1, N1, OSM, S0, W0

KINDS = ['grass', 'asphalt', 'concrete', 'brickPaving', 'gravel', 'water', 'curb', 'track', 'court', 'courtInner', 'mulch']
# Half-width limits and default half-width by class, metres.
ROAD = {'trunk': (3.5, 7, 5), 'primary': (3, 7, 4.5), 'primary_link': (2.5, 5, 3), 'secondary': (3, 7, 4.5),
        'tertiary': (2.8, 6, 4), 'residential': (2.3, 5, 3.2), 'unclassified': (2.3, 5, 3), 'service': (1.4, 4.5, 2.2), 'track': (1.1, 2, 1.4)}
WALK = {'footway': (.7, 2.2, 1), 'path': (.7, 2.2, 1), 'cycleway': (1, 2.2, 1.4), 'steps': (.8, 2, 1.2)}
PAVED = {'asphalt': 'asphalt', 'concrete': 'concrete', 'paving_stones': 'brickPaving', 'bricks': 'brickPaving', 'wood': 'concrete',
         'gravel': 'gravel', 'compacted': 'gravel', 'dirt': 'gravel', 'ground': 'gravel', 'unpaved': 'gravel', 'woodchips': 'gravel', 'stepping stones': 'gravel'}


def lines(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'LineString' and p.length > 0]


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.02]


def profile(inten, line):
    s = np.arange(min(2, line.length / 3), line.length - min(2, line.length / 3) + 1e-6, 1.0)
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    q = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + .5, line.length)))
    d = q - p
    d /= np.hypot(*d.T)[:, None] + 1e-9
    off = np.arange(-10, 10.01, 0.25)
    x = p[:, :1] - d[:, 1:] * off
    y = p[:, 1:] + d[:, :1] * off
    r = ((N1 - y) * 2).astype(int).clip(0, inten.shape[0] - 1)
    c = ((x - W0) * 2).astype(int).clip(0, inten.shape[1] - 1)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        return off, np.nanmedian(inten[r, c], 0)


def measure(inten, line, lim):
    """(shift, half width, centre brightness, measured?) - shift moves the line onto the pavement's middle."""
    lo, hi, default = lim
    if line.length < 8:
        return 0, default, None, False
    off, v = profile(inten, line)
    if not np.isfinite(v).all():
        return 0, default, None, False
    near = np.abs(off) <= min(2.5, hi)
    c = np.where(near)[0][np.argmin(v[near] + 300 * np.abs(off[near]))]
    core = v[c]
    out = np.abs(off - off[c]) > lo
    right = np.percentile(v[(off > off[c]) & out & (off < off[c] + hi + 2.5)], 85)
    left = np.percentile(v[(off < off[c]) & out & (off > off[c] - hi - 2.5)], 85)
    edges = []
    for side, bright in ((-1, left), (1, right)):
        if bright < core * 1.35:
            edges.append(None)
            continue
        t = core + (bright - core) * 0.5
        i = c
        while 0 < i < len(v) - 1 and v[i] < t:
            i += side
        edges.append(off[i] - side * 0.12)
    a, b = edges
    if a is None and b is None:
        return 0, default, core, False
    if a is None:
        a = b - 2 * default
    if b is None:
        b = a + 2 * default
    half, mid = (b - a) / 2, (a + b) / 2
    if not lo * .8 <= half <= hi * 1.15 or abs(mid) > 3:
        return 0, float(np.clip(half, lo, default)) if half < lo else default, core, False
    return float(mid), float(np.clip(half, lo, hi)), core, True


def ribbon(line, shift, half):
    if abs(shift) > 0.3 and line.length > 6:
        # taper the shift to zero at the ends so ways still meet at junctions
        n = max(2, int(line.length / 4))
        s = np.linspace(0, line.length, n + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        d = np.gradient(p, axis=0)
        d /= np.hypot(*d.T)[:, None] + 1e-9
        w = np.clip(np.minimum(s, line.length - s) / 6, 0, 1)[:, None] * shift
        line = LineString(p + np.stack([-d[:, 1], d[:, 0]], 1) * w)
    return line.buffer(half, quad_segs=5, cap_style='round')


def build(osm, area, footprints, edits=True):
    """`edits=False` gives the ground before the corrections from the 2025 photo, for tools/ortho.py to compare with."""
    g = np.load(os.path.join(CACHE, 'grids.npz'))
    inten = g['inten']
    dark = float(g['dark'])      # intensity halfway between asphalt and grass
    layers = {k: [] for k in KINDS}
    ways, steps, stats = [], [], {'measured': 0, 'default': 0}
    for wid, (p, t, _) in osm.ways.items():
        h = t.get('highway')
        lim = ROAD.get(h) or WALK.get(h)
        if not lim or len(p) < 2 or t.get('area') == 'yes' or t.get('tunnel') == 'yes':
            continue
        line = LineString(p)
        if not line.intersects(area):
            continue
        shift, half, core, ok = measure(inten, line, lim)
        stats['measured' if ok else 'default'] += 1
        kind = PAVED.get(t.get('surface'))
        if not kind:
            if h in ROAD:
                kind = 'gravel' if h == 'track' else 'asphalt'
            elif core is None or not ok:
                kind = 'concrete' if t.get('footway') in ('sidewalk', 'crossing') else 'asphalt' if core is not None and core < dark else 'gravel'
            else:
                kind = 'asphalt' if core < dark * 0.85 else 'concrete'
        if t.get('footway') == 'crossing':
            shift, half = 0, 1.2
        if h == 'steps':
            steps.append((wid, p, half))
        shape = ribbon(line, shift, half)
        layers[kind].append((h in ROAD, shape))
        ways.append({'id': wid, 'class': h, 'name': t.get('name'), 'kind': kind, 'half': round(half, 2), 'measured': ok, 'footway': t.get('footway'),
                     'line': shapely.get_coordinates(line)})
    for wid, (p, t, _) in osm.ways.items():
        if len(p) < 4:
            continue
        lot = t.get('amenity') == 'parking' and t.get('parking', 'surface') == 'surface'
        court = t.get('leisure') in ('pitch', 'track') and (t.get('sport') in ('tennis', 'basketball', 'skateboard', 'pickleball') or t.get('surface') in ('asphalt', 'concrete', 'tartan', 'acrylic'))
        water = t.get('natural') == 'water'
        if lot or court or water:
            q = Polygon(p).buffer(0)
            if q.intersects(area):
                layers['water' if water else 'asphalt'].append((not water, q))
    for wid, (p, t, _) in osm.ways.items():
        if t.get('waterway') in ('river', 'stream') and len(p) > 1 and t.get('tunnel') is None:
            line = LineString(p)
            if line.intersects(area):
                layers['water'].append((False, line.buffer(4 if t['waterway'] == 'river' else 1, quad_segs=3)))

    # Junction corners get a 3 m radius; tiny slivers of grass between lanes close up.
    road = unary_union([s for k in ('asphalt', 'concrete', 'brickPaving') for r, s in layers[k] if r])
    road = road.buffer(3, quad_segs=4).buffer(-3, quad_segs=4)
    houses = unary_union(footprints)
    plan = basemap.load()
    if plan:
        # Where the college plan is confirmed, its curbs and walk edges replace the ribbons, which only have even widths.
        curb, walk, green = (unary_union(plan[k]).intersection(area) for k in ('asphalt', 'concrete', 'grass'))
        firm = unary_union([curb, walk])
        tidy = lambda g, r: g.buffer(-r, quad_segs=2).buffer(r, quad_segs=2)
        road = unary_union([tidy(road.difference(green).difference(firm), .8).buffer(.3).difference(green), curb])
        # Where the measured road stops just short of the plan's curb, take it to the curb.
        every = unary_union([road, green, walk])
        road = unary_union([road] + [p for p in polygons(every.buffer(.6, quad_segs=2).buffer(-.6, quad_segs=2).difference(every)) if p.area > .3 and p.distance(road) < .05])
        for k in ('asphalt', 'concrete', 'brickPaving', 'gravel'):
            layers[k] = [(r, s if r else tidy(s.difference(firm), .45).buffer(.2).intersection(s)) for r, s in layers[k]]
        # Add the plan's edges.
        layers['concrete'] = [(r, s) for r, s in layers['concrete']] + [(False, walk)]
        stats['basemap_m2'] = {k: round(sum(p.area for p in plan[k])) for k in ('asphalt', 'concrete', 'grass')}

    # Paved ground that nobody mapped (driveways, lots, courts): dark in the laser image, not road, not water.
    known = unary_union([road] + [s for k in KINDS for _, s in layers[k]])
    fields = unary_union([Polygon(p).buffer(2) for p, t, _ in osm.ways.values() if len(p) > 3 and t.get('leisure') in ('pitch', 'track') and t.get('sport') not in ('tennis', 'basketball')]
                         + [s.buffer(6) for _, s in layers['water']])
    found = unmapped(inten, dark, known, fields, houses, area)
    if plan:
        found = found.difference(green)
    road_all = unary_union([road, found]).buffer(0.6, quad_segs=2).buffer(-0.6, quad_segs=2)

    done = road_all
    out = {'asphalt': [road_all], 'water': []}
    for kind in ('brickPaving', 'concrete', 'asphalt', 'gravel', 'water'):
        g = unary_union([s for r, s in layers[kind] if not r]).buffer(0.4, quad_segs=2).buffer(-0.4, quad_segs=2)
        g = g.difference(done)
        out.setdefault(kind, []).append(g)
        done = unary_union([done, g])
    keep_out = houses.buffer(-0.3)
    # Round off the small steps where mapped ways of different widths meet, on every kind alike.
    soft = lambda g, r: g.buffer(-r, quad_segs=3).buffer(2 * r, quad_segs=3).buffer(-r, quad_segs=3)
    res, taken = {}, []
    for k in ('water', 'asphalt', 'brickPaving', 'concrete', 'gravel'):
        g = unary_union(out[k]).intersection(area)
        g = soft(g, .3) if k == 'water' else soft(g, .45).difference(keep_out)
        g = g.simplify(.04)
        if taken:
            g = g.difference(unary_union(taken))
        res[k] = [p for p in polygons(g) if p.area > 0.5 and p.buffer(-.12).area > .1]
        taken.append(unary_union(res[k]))
    if not edits:
        return res, ways, steps, stats
    stats['before'] = unary_union([p for k in ('asphalt', 'concrete', 'brickPaving') for p in res[k]])    # taken out again by build.py
    stats['ortho'] = ortho_edits.apply(res, area.difference(keep_out.difference(ortho_edits.under())))
    taken = [unary_union(v) for v in res.values()]
    # Slivers of grass a few centimetres wide between two pavings are drawing noise: give them to the concrete.
    paved = unary_union([p for k in ('asphalt', 'brickPaving', 'concrete') for p in res[k]])
    noise = [p for p in polygons(paved.buffer(.15, quad_segs=2).buffer(-.15, quad_segs=2).difference(unary_union(taken))) if p.area > .01]
    res['concrete'] = polygons(unary_union(res['concrete'] + noise))
    # Curbs: a flush 16 cm stone strip along road edges where the plan draws one. Flush, so rolling stays smooth.
    if plan:
        edge = unary_union(res['asphalt']).boundary
        drawn = unary_union(plan['curbs']).buffer(.8, quad_segs=2)
        strip = edge.intersection(drawn).buffer(.08, cap_style='flat', join_style='mitre', mitre_limit=2)
        strip = strip.difference(unary_union(res['water'])).difference(keep_out).intersection(area)
        res['curb'] = [p for p in polygons(strip) if p.area > .15]
        strip = unary_union(res['curb'])
        for k in [k for k in res if k not in ('water', 'curb')]:
            res[k] = [p for p in polygons(unary_union(res[k]).difference(strip)) if p.area > .02]
        stats['curb_m'] = round(edge.intersection(drawn).length)
    stats['unmapped_paving_m2'] = round(found.area)
    return res, ways, steps, stats


def unmapped(inten, dark, known, exclude, houses, area):
    from rasterio import features
    from rasterio.transform import from_origin
    tf = from_origin(W0, N1, 0.5, 0.5)
    burn = lambda g: features.rasterize([(q, 1) for q in polygons(g)], inten.shape, transform=tf, dtype='uint8').astype(bool)
    m = np.isfinite(inten) & (nd.gaussian_filter(np.nan_to_num(inten, nan=dark * 1.2), 1.2) < dark * 0.78)
    m |= burn(known)
    m &= ~burn(exclude) & ~burn(houses)
    r = 3  # 1.5 m: drops anything narrower than about 3 m
    disk = np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r
    m = nd.binary_opening(nd.binary_closing(m, disk, iterations=1), disk)
    m &= ~burn(known.buffer(0.5))
    m = nd.binary_opening(m, iterations=1)
    lab, n = nd.label(m)
    size = np.bincount(lab.ravel())
    keep = size * 0.25 > 60
    keep[0] = False
    m = keep[lab]
    shapes = [shapely.geometry.shape(s) for s, v in features.shapes(m.astype('uint8'), mask=m, transform=tf) if v]
    g = unary_union(shapes).buffer(1.2, quad_segs=3).buffer(-2.0, quad_segs=3).buffer(1.0, quad_segs=3).simplify(0.35)
    # only places a board could plausibly reach: touching known pavement
    near = known.buffer(1.5)
    g = unary_union([q for q in polygons(g) if q.intersects(near) and q.area > 50])
    return g.buffer(0.7, quad_segs=2).difference(houses).intersection(area)

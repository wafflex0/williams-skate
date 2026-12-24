"""Traces the ground in the 2025 MassGIS aerial photo (15 cm, with near infrared) and writes raw/ortho_traced.json.

  ORTHO=folder/with/jp2/tiles python tools/ortho.py

Living plants are bright in near infrared and pavement is not, so (NIR - red) / (NIR + red) splits paving from grass almost
cleanly, in shadow too. The older sources are kept wherever they agree with the photo to about a quarter of a metre, because
their lines are cleaner than a traced one, and wherever the photo cannot see the ground: beside buildings, under evergreens,
under cars. Everywhere else the photo wins. Needs contourpy.
"""
import glob
import json
import os
import sys

import contourpy
import numpy as np
import rasterio
import shapely
from affine import Affine
from rasterio import features
from rasterio.enums import Resampling
from rasterio.merge import merge
from scipy import ndimage as nd
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import build
import surfaces
from common import CACHE, E0, E1, N0, N1, OSM, RAW, S0, W0

R = .25
X0, Z0, X1, Z1 = -704, -1328, 1088, 784
H, W = int((Z1 - Z0) / R), int((X1 - X0) / R)
TF = Affine(R, 0, E0 + X0, 0, -R, N0 - Z0)
KINDS = ['grass', 'asphalt', 'concrete', 'brickPaving', 'gravel', 'track', 'court']


def burn(shapes, values=None):
    s = [(g, 1 if values is None else v) for g, v in zip(shapes, values or shapes) if not g.is_empty]
    return features.rasterize(s, (H, W), transform=TF, dtype='uint8') if s else np.zeros((H, W), 'u1')


def photo():
    """The whole photo on the grid, four bands. Unpacking it takes minutes, so it is kept in the cache folder named by ORTHO_CACHE."""
    kept = os.path.join(os.environ.get('ORTHO_CACHE', CACHE), 'photo25.npy')
    if not os.path.exists(kept):
        b = (E0 + X0, N0 - Z1, E0 + X1, N0 - Z0)
        src = [rasterio.open(f) for f in glob.glob(os.path.join(os.environ['ORTHO'], '**', '*.jp2'), recursive=True)]
        src = [s for s in src if s.bounds.left < b[2] and s.bounds.right > b[0] and s.bounds.bottom < b[3] and s.bounds.top > b[1]]
        np.save(kept, merge(src, bounds=b, res=R, indexes=[1, 2, 3, 4], resampling=Resampling.average)[0])
    return np.load(kept, mmap_mode='r')


def evidence(q, pic, *w):
    """Everything the photo and lidar say in a window of the grid: `dry` is below zero on paving and bare ground."""
    r, g, b, n = [nd.gaussian_filter(v.astype('f4'), .6) for v in pic[:, w[0]:w[2], w[1]:w[3]]]
    light = (r + g + b) / 3
    dry = (n - r) / (n + r + 1) - np.interp(light, [42, 60, 95], [.36, .22, .05]).astype('f4')
    r0, c0 = int((N1 - (N0 - Z0)) * 2), int((E0 + X0 - W0) * 2)
    cut = lambda k: np.kron(q[k][r0 + w[0] // 2:r0 + w[2] // 2, c0 + w[1] // 2:c0 + w[3] // 2], np.ones((2, 2), 'f4'))
    return {'dry': dry, 'ndvi': (n - r) / (n + r + 1), 'light': light, 'warm': r - b, 'red': r - g, 'tall': cut('dsm') - cut('ground'),
            'laser': nd.gaussian_filter(np.nan_to_num(cut('inten'), nan=11500), 2)}


def big(m, radius, area):
    """Parts of `m` at least 2 * radius wide and `area` square metres, whole."""
    core = nd.distance_transform_edt(m) * R >= radius
    lab, n = nd.label(m, np.ones((3, 3)))
    size = np.bincount(lab.ravel()) * R * R
    has = np.zeros(n + 1, bool)
    has[np.unique(lab[core])] = True
    has &= size >= area
    has[0] = False
    return has[lab], core


def outlines(f, r0, c0, level=0):
    """Polygons in UTM where the field is above the level; r0, c0 is the window's corner in the grid."""
    x, y = E0 + X0 + (c0 + np.arange(f.shape[1]) + .5) * R, N0 - Z0 - (r0 + np.arange(f.shape[0]) + .5) * R
    c = contourpy.contour_generator(x, y, f, fill_type='OuterOffset')
    pts, offs = c.filled(level, 1e9)
    out = []
    for p, o in zip(pts, offs):
        rings = [p[a:b] for a, b in zip(o[:-1], o[1:])]
        out.append(Polygon(rings[0], [h for h in rings[1:] if len(h) > 3]).buffer(0))
    return unary_union(out)


def window(e, old, water, house, inside, keep):
    """What the ground is in one window: kind, how far the photo decides, the paving's edge (positive inside), and where anything changed."""
    hard0 = old > 0
    wet = nd.binary_dilation(water, iterations=24)
    away = nd.distance_transform_edt(~house) * R
    crown = (e['tall'] > 2.5) & ~house
    dark = e['light'] < 80

    p = np.clip(.5 - e['dry'] / .1, 0, 1)
    red = ~dark & (e['red'] > 45) & (e['warm'] > 40)    # running track, and red cars
    p[red] = .9
    litter = ~red & (e['warm'] > 16) & (e['light'] < 135) & (e['dry'] > -.06) & ~dark     # mulch and fallen leaves
    p[litter] = np.minimum(p[litter], .3)
    shade = e['light'] < 62    # deep shade: colour says little, so ask the laser, which brings its own light
    p = np.where(shade & ~crown & ~wet, .4 * p + .6 * np.interp(e['laser'], [13000, 20000], [1, 0]), p).astype('f4')
    trust = np.interp(away, [.6, 1.6, 2.6], [.02, .5, 1]).astype('f4')
    trust[nd.binary_dilation(crown, iterations=5) & (p < .5) & hard0] *= .15    # twigs and their shade hide paths: believe the older sources there
    trust[crown & (p >= .5) & ~hard0] *= np.where(p[crown & (p >= .5) & ~hard0] > .92, .7, .35)
    trust[e['light'] < 40] *= .3
    trust[wet] = 0
    trust[~inside | keep] = 0
    see = nd.gaussian_filter(trust * p + (1 - trust) * hard0, 1.6)
    new = see > .5

    more, core1 = big(new & ~hard0, .3, 4)
    less, core2 = big(hard0 & ~new, .3, 5)
    core2 &= see < .4
    # A car or a dark patch in the middle of a lot is not a lawn.
    lab, n = nd.label(less)
    if n:
        edge = nd.binary_dilation(~hard0, iterations=2)
        size, open_ = np.bincount(lab.ravel()) * R * R, np.zeros(n + 1, bool)
        open_[np.unique(lab[edge & (lab > 0)])] = True
        less &= (open_ | (size > 60))[lab]
    core = (more & core1) | (less & core2)
    blend = np.clip(nd.gaussian_filter(nd.binary_dilation(core, iterations=7).astype('f4'), 3) * 1.6, 0, 1)
    blend[keep] = 0
    sdf = lambda m: np.clip((nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)) * R, -3, 3).astype('f4')
    def fine(f, m):
        d = sdf(m)
        return np.where(np.abs(d) < .5, np.clip((f - .5) * 1.5, -.5, .5), d)
    hard0s = nd.gaussian_filter(hard0.astype('f4'), .8)
    final = blend * fine(see, new) + (1 - blend) * fine(hard0s, hard0)
    paved = final > 0

    # What the paving is made of. Laser brightness is blind to shade; colour is only used in the light.
    vote = np.zeros((len(KINDS), *old.shape), 'f4')
    lit = ~dark
    earth = lit & ~red & (e['warm'] > 33) & (e['light'] < 185)
    pale = np.where(lit, (e['light'] - 152) / 25, 0) + (e['laser'] - 12500) / 5000
    vote[KINDS.index('track')] = red
    vote[KINDS.index('gravel')] = earth
    vote[KINDS.index('concrete')] = ~red & ~earth & (pale > 0)
    vote[KINDS.index('asphalt')] = ~red & ~earth & (pale <= 0)
    vote *= paved
    for i in range(len(KINDS)):
        vote[i] = nd.gaussian_filter(vote[i], 3)
    total = vote.sum(0) + 1e-3
    vote[0] = 0
    says, sure = vote.argmax(0).astype('u1'), vote.max(0) / total
    kind = np.where(hard0, old, says)
    swap, c = big(paved & hard0 & (says != old) & (sure > .7) & (old != KINDS.index('brickPaving')) & (away > 1.5) & ~crown & lit & inside & ~keep, .7, 14)
    loose = old == KINDS.index('gravel')    # 'gravel' was the old guess for any path nobody could measure
    swap |= big(paved & loose & (says != old) & (sure > .55) & lit & inside & ~keep & ~nd.binary_dilation(crown, iterations=5), .3, 4)[0]
    kind[swap] = says[swap]
    kind[~paved] = 0
    soft = np.stack([nd.gaussian_filter((kind == i).astype('f4'), 2.5) for i in range(1, len(KINDS))])
    kind = np.where(paved, soft.argmax(0) + 1, 0) * (blend > 0) + kind * (blend <= 0)
    # Planting beds near buildings: bark mulch is brown and dry, but not as dry as paving.
    ndvi = nd.gaussian_filter(e['ndvi'], 1.4)
    bed = (final < 0) & (ndvi > -.04) & (ndvi < .14) & (e['red'] > 5) & (e['warm'] > 14) & (e['light'] > 62) & (e['light'] < 150) & (away > .8) & (away < 25) & inside & ~wet
    bed &= nd.uniform_filter(crown.astype('f4'), 81) < .4
    bed = nd.binary_closing(nd.binary_opening(bed, iterations=3), iterations=3)
    bed = big(bed, .5, 10)[0]
    return kind, blend, final, (blend > 0) | nd.binary_dilation(swap, iterations=4), bed


def kerbs(ways, kind):
    """Streets have straight or evenly curved sides, but parked cars and tree shade nibble at the traced ones. Measures each side
    every metre and takes the running middle over 30 m. Returns the street as pieces, and strips beside it that are not street."""
    street, verge = [], []
    asphalt = KINDS.index('asphalt')
    for w in ways:
        line = shapely.geometry.LineString(w['line'])
        if w['class'] not in ('trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified') or line.length < 25:
            continue
        s = np.arange(0, line.length, 1.)
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(s + d, 0, line.length))) for d in (-3, 3))
        t = (b - a) / np.hypot(*(b - a).T)[:, None]
        for side in (1, -1):
            nrm = np.stack([-t[:, 1], t[:, 0]], 1) * side
            d = np.arange(1, 12, .125)
            q = p[:, None] + nrm[:, None] * d[None, :, None]
            r = ((N0 - Z0 - q[..., 1]) / R).astype(int).clip(0, H - 1)
            c = ((q[..., 0] - E0 - X0) / R).astype(int).clip(0, W - 1)
            off = kind[r, c] != asphalt
            reach = np.where(off.any(1), d[off.argmax(1)], 99.)
            good = (reach > 1.5) & (reach < 9)
            mid = np.full(len(s), np.nan)
            for i in range(len(s)):
                v = reach[max(0, i - 15):i + 16][good[max(0, i - 15):i + 16]]
                if len(v) >= 14:
                    mid[i] = np.median(v)
            ok = np.isfinite(mid)
            if ok.sum() < 12:
                continue
            mid = nd.gaussian_filter1d(np.interp(s, s[ok], mid[ok]), 3)
            for i in range(len(s) - 1):
                if ok[i] and ok[i + 1] and abs(reach[i] - mid[i]) < 1.5 and abs(reach[i + 1] - mid[i + 1]) < 1.5:
                    k, m = p[i:i + 2], p[i:i + 2] + nrm[i:i + 2] * mid[i:i + 2, None]
                    street.append(Polygon([k[0], m[0], m[1], k[1]]).buffer(.02))
                    past = int((max(reach[i], reach[i + 1]) - 1) / .125) + 4
                    if max(reach[i], reach[i + 1]) > mid[i] and past < len(d) and not kind[r[i, past], c[i, past]]:
                        f = m + nrm[i:i + 2] * 1.7
                        verge.append(Polygon([m[0], f[0], f[1], m[1]]).buffer(.02))
    return street, verge


def main():
    osm = OSM()
    campus = osm.boundary
    near = campus.buffer(60)
    area = unary_union([build.tile_box(x, z) for x in range(-6, 8) for z in range(-8, 8) if build.tile_box(x, z).intersects(near) and box(W0, S0, E1, N1).contains(build.tile_box(x, z))])
    B = json.load(open(os.path.join(CACHE, 'buildings.json')))['buildings']
    foot = [Polygon([(E0 + x, N0 - z) for x, z in b['outline']]).buffer(0) for b in B if area.contains(shapely.Point(E0 + b['x'], N0 - b['z']))]
    cache = os.environ.get('ORTHO_PRIOR')
    import pickle
    if cache and os.path.exists(cache):
        prior, ways = pickle.load(open(cache, 'rb'))
    else:
        prior, ways = surfaces.build(osm, area, foot, edits=False)[:2]
        if cache:
            pickle.dump((prior, ways), open(cache, 'wb'))
    hand = json.load(open(os.path.join(RAW, 'ortho_edits.json'))) if os.path.exists(os.path.join(RAW, 'ortho_edits.json')) else {}
    keep = unary_union([Polygon([(E0 + x, N0 - z) for x, z in k['p'][0]]) for k in hand.get('keep', [])])

    old = np.zeros((H, W), 'u1')
    for i, k in enumerate(KINDS[:5]):
        if i and prior.get(k):
            old[burn(prior[k]) > 0] = i
    layers = {'old': old, 'water': burn([unary_union(prior['water'])]) > 0, 'house': burn(foot) > 0, 'inside': burn([campus.buffer(12)]) > 0, 'keep': burn([keep]) > 0}
    q = np.load(os.path.join(CACHE, 'grids.npz'))
    q = {k: q[k] for k in ('dsm', 'ground', 'inten')}
    kind, blend, final, zone, beds = np.zeros((H, W), 'u1'), np.zeros((H, W), 'f2'), np.zeros((H, W), 'f4'), np.zeros((H, W), bool), np.zeros((H, W), bool)
    pic = photo()
    S, M = 1408, 200    # windows, and how far each looks past its edge
    for r in range(0, H, S):
        for c in range(0, W, S):
            w = max(0, r - M), max(0, c - M), min(H, r + S + M), min(W, c + S + M)
            cut = {k: v[w[0]:w[2], w[1]:w[3]] for k, v in layers.items()}
            if not cut['inside'].any():
                kind[r:r + S, c:c + S], final[r:r + S, c:c + S] = old[r:r + S, c:c + S], np.where(old[r:r + S, c:c + S] > 0, 1, -1)
                continue
            for to, v in zip((kind, blend, final, zone, beds), window(evidence(q, pic, *w), **cut)):
                to[r:r + S, c:c + S] = v[r - w[0]:r - w[0] + S, c - w[1]:c - w[1] + S]
    del q
    # The old 'gravel' was mostly a guess: small pieces of it, and of bare earth, take the look of the paving they touch.
    lab, n = nd.label(kind == KINDS.index('gravel'))
    size = np.bincount(lab.ravel()) * R * R
    small = (size < 60)[lab] & (lab > 0)
    final[small & (old == 0)], kind[small & (old == 0)] = -1, 0
    kind[small & (old > 0)] = KINDS.index('concrete')
    # Specks of paving that join nothing go, unless they stand against a building.
    lab, n = nd.label(final > 0, np.ones((3, 3)))
    size, held = np.bincount(lab.ravel()) * R * R, np.zeros(n + 1, bool)
    held[np.unique(lab[nd.binary_dilation(layers['house'], iterations=8)])] = True
    speck = ((size < 25) & ~held)[lab] & (lab > 0) & layers['inside'] & ~layers['keep']
    final[speck], kind[speck] = -1, 0
    zone |= nd.binary_dilation(speck | small & layers['inside'], iterations=3)
    streets, verges = kerbs(ways, kind)
    zone |= burn([g.buffer(.5) for g in streets + verges]) > 0
    zone &= ~layers['keep']
    if '--debug' in sys.argv:
        np.savez(os.path.join(os.environ['ORTHO_DEBUG'], 'debug.npz'), kind=kind.astype('u1'), old=old, blend=blend, beds=beds)

    road_tree, verge_tree = shapely.STRtree(streets), shapely.STRtree(verges)
    trees = {k: shapely.STRtree(v) for k, v in prior.items() if v}
    houses = shapely.STRtree(foot)
    clean = lambda g, r=.05: [q for q in surfaces.polygons(g.buffer(-r, quad_segs=2).buffer(r, quad_segs=2)) if q.area > .4]
    edits = []
    for z in range(-1400, 800, 100):
        for x in range(-800, 1100, 100):
            r0, c0, r1, c1 = max(0, int((z - Z0) / R) - 40), max(0, int((x - X0) / R) - 40), min(H, int((z + 100 - Z0) / R) + 40), min(W, int((x + 100 - X0) / R) + 40)
            if r1 <= r0 or c1 <= c0 or not (zone | beds)[r0:r1, c0:c1].any():
                continue
            w = np.s_[r0:r1, c0:c1]
            tf = Affine(R, 0, E0 + X0 + c0 * R, 0, -R, N0 - Z0 - r0 * R)
            square = box(E0 + x, N0 - z - 100, E0 + x + 100, N0 - z)
            where = unary_union([shapely.geometry.shape(s) for s, v in features.shapes(zone[w].astype('u1'), mask=zone[w], transform=tf) if v]).buffer(.3).simplify(.25).intersection(square)
            every = outlines(final[w], r0, c0).simplify(.1)
            had = {k: unary_union([t.geometries[i].intersection(square) for i in t.query(square)]) for k, t in trees.items()}
            lane = unary_union([road_tree.geometries[i] for i in road_tree.query(square)])
            verge = unary_union([verge_tree.geometries[i] for i in verge_tree.query(square)]).difference(lane)
            every = every.union(lane).difference(verge)
            shut = unary_union([houses.geometries[i] for i in houses.query(square)]).buffer(-.3)

            def put(op, k, g):
                for q in clean(g):
                    loc = lambda ring: [[round(a - E0, 2), round(N0 - b, 2)] for a, b in ring.coords[:-1]]
                    q = q.simplify(.04)
                    edits.append({'op': op, **({'kind': k} if k else {}), 'square': f'{x},{z}', 'm2': round(q.area, 1), 'p': [loc(q.exterior)] + [loc(h) for h in q.interiors if Polygon(h).area > .3]})
            put('remove', None, unary_union([had[k] for k in KINDS[1:5] if k in had]).intersection(where).difference(every))
            left = every.intersection(where).difference(shut)
            for i, k in enumerate(KINDS[1:], 1):
                m = kind[w] == i
                if m.sum() < 20:
                    continue
                f = nd.gaussian_filter(m.astype('f4'), 2) - nd.gaussian_filter((~m & (final[w] > 0)).astype('f4'), 2)
                g = outlines(f, r0, c0).simplify(.1)
                g = g.union(lane) if k == 'asphalt' else g.difference(lane)
                put('add', k, left.intersection(g).difference(had.get(k, Polygon())))
            if beds[w].any():
                put('add', 'mulch', outlines(nd.gaussian_filter(beds[w].astype('f4'), 1.5), r0, c0, .5).simplify(.1).intersection(square).difference(unary_union([every, shut])))
    order = {'remove': 0, 'add': 1}
    edits.sort(key=lambda q: (order[q['op']], q.get('kind', ''), q['square'], -q['m2']))
    head = {'source': 'MassGIS 2025 aerial photo, 15 cm, red, green, blue and near infrared', 'method': 'tools/ortho.py; do not edit by hand, put corrections in ortho_edits.json'}
    with open(os.path.join(RAW, 'ortho_traced.json'), 'w') as f:
        f.write(json.dumps(head)[:-1] + ', "edits": [\n' + ',\n'.join(json.dumps(q, separators=(',', ':')) for q in edits) + '\n]}\n')
    total = {}
    for q in edits:
        t = total.setdefault((q['op'], q.get('kind')), [0, 0])
        t[0] += 1
        t[1] += q['m2']
    print(len(edits), {k: (n, round(a)) for k, (n, a) in total.items()}, os.path.getsize(os.path.join(RAW, 'ortho_traced.json')))


if __name__ == '__main__':
    main()

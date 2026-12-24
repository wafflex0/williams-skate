"""Fit simple roofs to lidar.

A roof is a set of parts. Each part is a polygon with a few planes, and its surface is the
lowest of those planes: one level plane is a flat roof, two opposite slopes a gable, four a
hip, slopes plus a level plane a mansard. Slopes always run along the building's own axes.
"""
import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import box

CLIP = 2.5
PLANE_COST = 0.02


def lowest(planes, u, v):
    return np.min([a * u + b * v + c for a, b, c in planes], axis=0)


def templates(u, v, z, b):
    u0, v0, u1, v1 = b
    lo, hi = np.percentile(z, [8, 94])
    um, vm = (u0 + u1) / 2, (v0 + v1) / 2
    hu, hv = (u1 - u0) / 2, (v1 - v0) / 2
    rise = max(hi - lo, 0.4)
    U = lambda s, h: [(s, 0, h - s * um), (-s, 0, h + s * um)]
    V = lambda s, h: [(0, s, h - s * vm), (0, -s, h + s * vm)]
    yield [(0, 0, float(np.median(z)))]
    k = np.linalg.lstsq(np.stack([u, np.ones_like(u)], 1), z, rcond=None)[0]
    yield [(k[0], 0, k[1])]
    k = np.linalg.lstsq(np.stack([v, np.ones_like(v)], 1), z, rcond=None)[0]
    yield [(0, k[0], k[1])]
    su, sv, s = rise / hu, rise / hv, rise / min(hu, hv)
    yield U(su, hi)
    yield V(sv, hi)
    yield V(s, hi) + U(s, hi + s * (hu - hv)) if hu > hv else U(s, hi) + V(s, hi + s * (hv - hu))
    yield U(su * 1.6, hi + rise * .6) + [(0, 0, hi)]
    yield V(sv * 1.6, hi + rise * .6) + [(0, 0, hi)]
    yield U(2 * rise / hu, hi + rise) + V(2 * rise / hv, hi + rise) + [(0, 0, hi)]
    if min(hu, hv) > 3:
        yield U(su * .5, hi) + U(su * 2, hi + rise)      # gambrel or curved
        yield V(sv * .5, hi) + V(sv * 2, hi + rise)


def refine(planes, u, v, z, steps=7):
    planes = [tuple(map(float, p)) for p in planes]
    for _ in range(steps):
        all_h = np.stack([a * u + b * v + c for a, b, c in planes])
        who = np.argmin(all_h, 0)
        res = z - all_h[who, np.arange(len(z))]
        good = np.abs(res) < max(0.7, 1.5 * np.median(np.abs(res)))
        out = []
        for i, (a, b, c) in enumerate(planes):
            m = good & (who == i)
            if m.sum() < 6:
                if m.sum() >= 1 or len(planes) == 1:
                    out.append((a, b, c))
                continue
            if a == 0 and b == 0:
                out.append((0., 0., float(np.median(z[m]))))
                continue
            t = u[m] if a else v[m]
            tm, zm = t.mean(), z[m].mean()
            k = float(np.clip(((t - tm) * (z[m] - zm)).sum() / max(((t - tm) ** 2).sum(), 1e-6), -3, 3))
            if len(planes) > 1 and k * np.sign(a or b) < 0.03:
                k = 0.0
            out.append((k, 0., float(zm - k * tm)) if a else (0., k, float(zm - k * tm)))
        if not out:
            return planes
        planes = out
    level = [p for p in planes if p[0] == 0 and p[1] == 0]
    if len(level) > 1:
        planes = [p for p in planes if p[0] or p[1]] + [min(level, key=lambda p: p[2])]
    return planes


def cost_of(planes, u, v, z):
    return float(np.minimum(np.abs(z - lowest(planes, u, v)), CLIP).mean()) if len(z) else 0.


def fit(u, v, z, b):
    if len(z) > 3000:
        s = np.random.default_rng(0).permutation(len(z))[:3000]
        u, v, z = u[s], v[s], z[s]
    best = None
    for t in templates(u, v, z, b):
        p = refine(t, u, v, z)
        c = cost_of(p, u, v, z) + PLANE_COST * (len(p) - 1)
        if best is None or c < best[0]:
            best = (c, p)
    return best


def quick(u, v, z):
    """Cheap fit, used only to search for places to split."""
    if len(z) < 6:
        return CLIP
    um, vm = (u.min() + u.max()) / 2, (v.min() + v.max()) / 2
    o = np.ones_like(u)
    best = np.minimum(np.abs(z - np.median(z)), CLIP).mean()
    for A in (np.stack([u, v, o], 1), np.stack([np.abs(u - um), o], 1), np.stack([np.abs(v - vm), o], 1)):
        k = np.linalg.lstsq(A, z, rcond=None)[0]
        r = np.abs(z - A @ k)
        m = r < 1.5
        if m.sum() > 6:
            k = np.linalg.lstsq(A[m], z[m], rcond=None)[0]
            r = np.abs(z - A @ k)
        best = min(best, np.minimum(r, CLIP).mean() + PLANE_COST)
    return best


def polys(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.5]


def axis_angle(poly):
    c = np.array(poly.exterior.coords)
    d = np.diff(c, axis=0)
    return float(np.angle((np.hypot(*d.T) * np.exp(4j * np.arctan2(d[:, 1], d[:, 0]))).sum()) / 4)


def split(poly, u, v, z, depth, parts, rng, tries=2):
    inside = shapely.contains_xy(poly, u, v)
    U, V, Z = u[inside], v[inside], z[inside]
    b = poly.bounds
    if len(Z) < 8:
        parts.append((poly, None))
        return
    c, planes = fit(U, V, Z, b)
    fill = poly.area / max(box(*b).area, 1e-6)
    total = c + (0.2 * (1 - fill) if len(planes) > 1 else 0)
    if depth == 0 or total < 0.14 or poly.area < 14:
        parts.append((poly, planes))
        return
    s = rng.permutation(len(Z))[:2000]
    qu, qv, qz = U[s], V[s], Z[s]
    corners = np.array(poly.exterior.coords)
    best = None
    for ax, t in ((0, qu), (1, qv)):
        lo, hi = b[ax], b[ax + 2]
        cand = np.unique(np.round(np.concatenate([corners[:, ax], np.arange(lo + 1.5, hi - 1, max(0.75, (hi - lo) / 40))]), 1))
        real = np.unique(np.round(corners[:, ax], 1))
        for x in cand[(cand > lo + 1.3) & (cand < hi - 1.3)]:
            m = t < x
            n = m.sum()
            if n < 6 or len(t) - n < 6:
                continue
            q = (quick(qu[m], qv[m], qz[m]) * n + quick(qu[~m], qv[~m], qz[~m]) * (len(t) - n)) / len(t)
            if np.abs(real - x).min() < 0.15:
                q -= 0.03  # prefer splitting at a real corner
            if best is None or q < best[0]:
                best = (q, ax, float(x))
    base = quick(qu, qv, qz)
    # A block in the middle of a roof needs two cuts before anything improves, so allow a couple
    # of cuts on trust; merge_parts joins the pieces again if they did not help.
    gained = best is not None and best[0] < min(total, base + 0.2 * (1 - fill)) - 0.035 * (1 + 20 / poly.area)
    if best is None or not (gained or (tries and total > 0.22)):
        parts.append((poly, planes))
        return
    _, ax, x = best
    big = 1e4
    halves = (box(-big, -big, x, big), box(x, -big, big, big)) if ax == 0 else (box(-big, -big, big, x), box(-big, x, big, big))
    for h in halves:
        for p in polys(poly.intersection(h)):
            split(p, u, v, z, depth - 1, parts, rng, 2 if gained else tries - 1)


def merge_parts(parts, u, v, z):
    """Join neighbours again when one roof explains both."""
    def once():
        for i in range(len(parts)):
            for j in range(i + 1, len(parts)):
                (p, a), (q, b) = parts[i], parts[j]
                if a is None or b is None or p.buffer(.05).intersection(q).area < .05:
                    continue
                g = p.buffer(.01, join_style=2).union(q.buffer(.01, join_style=2)).buffer(-.01, join_style=2)
                if g.geom_type != 'Polygon' or g.interiors:
                    continue
                m = shapely.contains_xy(g, u, v)
                if m.sum() < 8:
                    continue
                c, planes = fit(u[m], v[m], z[m], g.bounds)
                if len(planes) > 1 and g.area < 0.93 * box(*g.bounds).area:
                    continue
                mp, mq = shapely.contains_xy(p, u, v), shapely.contains_xy(q, u, v)
                old = (cost_of(a, u[mp], v[mp], z[mp]) * mp.sum() + cost_of(b, u[mq], v[mq], z[mq]) * mq.sum()) / max(mp.sum() + mq.sum(), 1)
                if c < old + 0.06 * min(1, 25 / min(p.area, q.area)) + 0.015:
                    parts[i] = (g, planes)
                    parts.pop(j)
                    return True
        return False
    while once():
        pass
    return parts


def extend(parts, foot, u, v, z):
    """Let a lower gabled wing run on under its neighbour so the roofs meet instead of stopping at a wall."""
    inside = [shapely.contains_xy(p, u, v) for p, _ in parts]
    H = np.full((len(parts), len(z)), -np.inf)
    for i, (p, pl) in enumerate(parts):
        H[i, inside[i]] = lowest(pl, u[inside[i]], v[inside[i]])
    some = np.any(inside, 0)
    if not some.any():
        return parts
    now = lambda: np.minimum(np.abs(z[some] - H.max(0)[some]), CLIP).mean()
    room = foot.buffer(0.05, join_style=2)
    for i, (p, pl) in enumerate(parts):
        if len(pl) != 2 or min(abs(a) + abs(b) for a, b, _ in pl) < .1:
            continue
        ax = 0 if pl[0][1] else 1  # the ridge runs across the slope
        b = list(p.bounds)
        if p.area < .93 * box(*b).area:
            continue
        for side in (ax, ax + 2):
            for d in (8, 6, 4.5, 3, 2, 1):
                nb = list(b)
                nb[side] += d if side >= 2 else -d
                g = box(*nb)
                if not room.contains(g):
                    continue
                keep, old = H[i].copy(), now()
                m = shapely.contains_xy(g, u, v)
                H[i, m] = lowest(pl, u[m], v[m])
                if now() <= old + 0.004:
                    b = nb
                    parts[i] = (g, pl)
                    break
                H[i] = keep
    return parts


def narrow(p):
    r = np.array(p.minimum_rotated_rectangle.exterior.coords)
    return np.hypot(*(r[1:3] - r[0:2]).T).min()


def absorb(parts, small=7, thin=1.4):
    """Give slivers to the neighbour they share most of their edge with. The search cuts a few off at eaves and trees."""
    parts = list(parts)
    while len(parts) > 1:
        k = min((i for i, (p, _) in enumerate(parts) if p.area < small or narrow(p) < thin), key=lambda i: parts[i][0].area, default=None)
        if k is None:
            break
        p, pl = parts.pop(k)
        touch = sorted(((q.buffer(.05).intersection(p.exterior).length, i) for i, (q, _) in enumerate(parts)), reverse=True)
        for shared, i in touch:
            g = parts[i][0].buffer(.02, join_style=2).union(p.buffer(.02, join_style=2)).buffer(-.02, join_style=2)
            if shared > .3 and g.geom_type == 'Polygon' and not g.interiors:
                parts[i] = (g, parts[i][1])
                break
    return parts


def fit_building(poly, x, y, z, seed=1, tidy=True):
    """Returns ([(polygon, planes)], median absolute error, share of points explained within 0.5 m)."""
    ang = axis_angle(poly)
    cx, cy = poly.centroid.x, poly.centroid.y
    c, s = np.cos(-ang), np.sin(-ang)
    u = (x - cx) * c - (y - cy) * s
    v = (x - cx) * s + (y - cy) * c
    rot = affinity.rotate(affinity.translate(poly, -cx, -cy), -ang, origin=(0, 0), use_radians=True).simplify(0.15)
    parts = []
    split(rot, u, v, z, 8, parts, np.random.default_rng(seed))
    parts = merge_parts(parts, u, v, z)
    level = float(np.median(z))
    parts = [(p, pl or [(0, 0, level)]) for p, pl in parts]
    parts = extend(absorb(parts) if tidy else parts, rot, u, v, z)
    top = np.full(len(z), -np.inf)
    for p, pl in parts:
        m = shapely.contains_xy(p, u, v)
        top[m] = np.maximum(top[m], lowest(pl, u[m], v[m]))
    ok = np.isfinite(top)
    err = np.abs(z[ok] - top[ok])
    C, S = np.cos(ang), np.sin(ang)  # back to map axes: gradients turn with the building
    out = []
    for p, pl in parts:
        q = affinity.translate(affinity.rotate(p, ang, origin=(0, 0), use_radians=True), cx, cy)
        o = q.centroid
        planes = []
        for a, b, k in pl:
            gx, gy = a * C - b * S, a * S + b * C
            planes.append((gx, gy, k + gx * (o.x - cx) + gy * (o.y - cy)))  # height at the part's centre
        out.append((q, planes))
    return out, float(np.median(err)) if len(err) else None, float((err < .5).mean()) if len(err) else None

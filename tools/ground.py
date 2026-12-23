"""The ground you skate on: a 1 m grid of true heights, with real breaks at steps and retaining walls.

Only pavement is smoothed, and only along its own direction, so slopes, banks and swales keep the shape the lidar
measured. A height grid cannot stand upright, so at each wall and flight the grid is lowered under the high side and
`cover` triangles, cut to the same cells, carry the high ground right up to the edge.
"""
import numpy as np
import shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

import surfaces
from common import E0, H0, N0, N1, W0

TF = from_origin(W0, N1, 1, 1)


def pavement(dem, paved, ways, breaks):
    """Average pavement heights along the way (Gaussian, 2.2 m), never across a step, a wall or a pavement edge."""
    mask = features.rasterize([(p, 1) for p in paved], dem.shape, transform=TF, dtype='uint8').astype(bool)
    cut = features.rasterize([(g, 1) for g in breaks], dem.shape, transform=TF, dtype='uint8').astype(bool) if breaks else np.zeros_like(mask)
    ok = mask & ~cut
    angle = np.full(dem.shape, np.nan, 'f4')
    burn = []
    for line, half in ways:
        c = np.array(line.coords)
        for a, b in zip(c[:-1], c[1:]):
            if np.hypot(*(b - a)) > .2:
                burn.append((LineString([a, b]).buffer(half + .7), float(np.arctan2(b[1] - a[1], b[0] - a[0]))))
    features.rasterize(burn, out=angle, transform=TF)
    r, c = np.where(ok)
    th = angle[r, c]
    known = np.isfinite(th)
    out = dem.copy()
    val, wgt = dem[r, c].astype('f8'), np.ones(len(r))
    base = val.copy()
    for turn in (0, np.pi / 2):  # open areas with no direction are averaged both ways, over a shorter reach
        t = np.where(known, th, turn)
        use = known if turn == 0 else ~known
        for sign in (1, -1):
            alive = np.ones(len(r), bool) if turn == 0 else use.copy()
            for k in range(1, 6):
                w = np.where(known, np.exp(-k * k / (2 * 2.2 ** 2)), np.exp(-k * k / (2 * 1.1 ** 2)))
                rr, cc = r - np.sin(t) * k * sign, c + np.cos(t) * k * sign
                i, j = np.rint(rr).astype(int).clip(0, dem.shape[0] - 1), np.rint(cc).astype(int).clip(0, dem.shape[1] - 1)
                alive &= ok[i, j]
                val += np.where(alive, w * nd.map_coordinates(dem, [rr, cc], order=1, mode='nearest'), 0)
                wgt += np.where(alive, w, 0)
    out[r, c] = val / wgt
    # Half weight on the outermost metre, so an edge does not step away from the lawn beside it.
    inner = nd.uniform_filter(mask.astype('f4'), 3)[r, c]
    out[r, c] = base + (out[r, c] - base) * np.clip((inner - .45) / .4, .4, 1)
    return out.astype('f4'), mask


class Ground:
    """Heights at whole-metre corners: `low` is the grid, `top` the ground you see. They differ only at breaks."""

    def __init__(self, dem, paved, ways, steps, walls):
        self.raw = dem
        utm = lambda p: (E0 + p[0], N0 - p[1])
        self.rects, near = [], []
        for s in steps:
            a, b = np.array(utm(s['a'])), np.array(utm(s['b']))
            u = (b - a) / np.hypot(*(b - a))
            o = np.array([-u[1], u[0]]) * s['w'] / 2
            self.rects.append((Polygon([a - o, a + o, b + o, b - o]), a, u, float(np.hypot(*(b - a))), s['w'], s['lo'] + H0, s['hi'] + H0))
            near.append(self.rects[-1][0].buffer(.6))
        self.walls = [(LineString([utm(p) for p in w['p']]), np.array(w['top']) + H0, np.array(w['foot']) + H0) for w in walls]
        smooth, self.mask = pavement(dem, paved, ways, near + [l.buffer(.8) for l, _, _ in self.walls])
        rows, cols = dem.shape[0] + 1, dem.shape[1] + 1
        r, c = np.mgrid[0:rows, 0:cols]
        self.top = nd.map_coordinates(smooth, [r - .5, c - .5], order=3, mode='nearest', prefilter=True).astype('f8')
        self.low = self.top.copy()
        lowered, raised, self.split = np.zeros(self.top.shape, bool), np.zeros(self.top.shape, bool), np.zeros(dem.shape, bool)
        at = lambda g, m: (max(0, int(N1 - g.bounds[3] - m)), max(0, int(g.bounds[0] - W0 - m)), int(N1 - g.bounds[1] + m) + 2, int(g.bounds[2] - W0 + m) + 2)
        under, lows = [], []
        ends = shapely.multipoints([p for l, _, _ in self.walls for p in (l.coords[0], l.coords[-1])]) if self.walls else None
        flights = unary_union([q[0] for q in self.rects]) if self.rects else Polygon()
        for l, top, foot in self.walls:
            r0, c0, r1, c1 = at(l, 3)
            rr, cc = np.mgrid[r0:r1, c0:c1]
            P = np.stack([W0 + cc.ravel(), N1 - rr.ravel()], 1).astype('f8')
            v = np.array(l.coords)
            seg = np.diff(v, axis=0)
            L = np.hypot(*seg.T)
            t = np.clip(((P[:, None] - v[None, :-1]) * seg).sum(2) / L ** 2, 0, 1)
            d = np.hypot(*np.moveaxis(P[:, None] - (v[:-1] + t[..., None] * seg), 2, 0))
            k = d.argmin(1)
            i = np.arange(len(P))
            dist, tt = d[i, k], t[i, k]
            q = P - v[k]
            left = seg[k, 0] * q[:, 1] - seg[k, 1] * q[:, 0] > 0
            T, F = top[k] + tt * (top[k + 1] - top[k]), foot[k] + tt * (foot[k + 1] - foot[k])
            beside = ((tt > 0) | (k > 0)) & ((tt < 1) | (k < len(L) - 1)) | (dist < .3)
            hi, lo = self.top[r0:r1, c0:c1], self.low[r0:r1, c0:c1]
            m = (left & beside & (dist < 1)).reshape(rr.shape)
            hi[m] = np.maximum(hi[m], T.reshape(rr.shape)[m])
            lo[m] = hi[m]
            m = (~left & beside & (dist < 1)).reshape(rr.shape)
            lo[m] = np.minimum(lo[m], F.reshape(rr.shape)[m])
            under.append((l, r0, c0, rr.shape, F, T, left))
            e = v.copy()
            for j, n, s in ((0, 1, L[0]), (-1, -2, L[-1])):
                p = shapely.Point(v[j])
                if flights.distance(p) > 1 and sum(p.distance(g) < 1 for g in ends.geoms) < 2:
                    e[j] = v[j] + (v[j] - v[n]) / s * 1.6
            lows.append(LineString(e).buffer(-1.5, single_sided=True, join_style='mitre', mitre_limit=2))
        self.touched = np.zeros((rows, cols), bool)
        # Lower the grid under every cell a wall runs through, on its high side.
        for l, r0, c0, shape, F, T, left in under:
            v = np.zeros(shape, bool)
            cells = shapely.box(*np.moveaxis(np.array([[(W0 + c0 + j, N1 - r0 - i - 1, W0 + c0 + j + 1, N1 - r0 - i) for j in range(shape[1] - 1)] for i in range(shape[0] - 1)]), 2, 0))
            hit = shapely.intersects(cells, l)
            self.split[r0:r0 + shape[0] - 1, c0:c0 + shape[1] - 1] |= hit
            for a, b in ((0, 0), (0, 1), (1, 0), (1, 1)):
                v[a:shape[0] - 1 + a, b:shape[1] - 1 + b] |= hit
            lo, hi = self.low[r0:r0 + shape[0], c0:c0 + shape[1]], self.top[r0:r0 + shape[0], c0:c0 + shape[1]]
            m = v & left.reshape(shape)
            lo[m] = np.minimum(lo[m], F.reshape(shape)[m])
            lowered[r0:r0 + shape[0], c0:c0 + shape[1]] |= m
            m = v & ~left.reshape(shape)
            hi[m] = np.maximum(hi[m], T.reshape(shape)[m])
            raised[r0:r0 + shape[0], c0:c0 + shape[1]] |= m
            self.touched[r0:r0 + shape[0], c0:c0 + shape[1]] |= v
        for g, a, u, run, w, lo_, hi_ in self.rects:
            r0, c0, r1, c1 = at(g, 3)
            rr, cc = np.mgrid[r0:r1, c0:c1]
            q = np.stack([W0 + cc - a[0], N1 - rr - a[1]], 2)
            s, t = q @ u, np.abs(q @ np.array([-u[1], u[0]]))
            hi, lo = self.top[r0:r1, c0:c1], self.low[r0:r1, c0:c1]
            # Meet the bottom and top steps exactly for the first metre, then ease back to the measured ground.
            f = np.clip((-s - 1.1) / 1.2, 0, 1) * (s < run / 2) + np.clip((s - run - 1.1) / 1.2, 0, 1) * (s >= run / 2)
            f = np.maximum(f, np.clip((t - w / 2 - .3) / .9, 0, 1))
            f[(s > 1) & (s < run - 1) & (t > w / 2)] = 1
            aim = np.where(s < run / 2, lo_, hi_)
            up, dn = raised[r0:r1, c0:c1], lowered[r0:r1, c0:c1]
            real = np.where(up, lo, hi)
            real = aim + (real - aim) * f
            hi[~up] = real[~up]
            lo[~dn] = real[~dn]
        # `base` is the grid with walls but before room is made for steps: the true ground on the low side of a wall.
        self.base = self.low.copy()
        for g, a, u, run, w, lo_, hi_ in self.rects:
            r0, c0, r1, c1 = at(g, 2)
            q = np.stack(np.meshgrid(W0 + np.arange(c0, c1) - a[0], N1 - np.arange(r0, r1) - a[1]), 2)
            s = q @ u
            v = np.zeros(s.shape, bool)
            for i in range(r1 - r0 - 1):
                for j in range(c1 - c0 - 1):
                    if g.intersects(box(W0 + c0 + j, N1 - r0 - i - 1, W0 + c0 + j + 1, N1 - r0 - i)):
                        v[i:i + 2, j:j + 2] = True
            lo = self.low[r0:r1, c0:c1]
            lo[v] = np.minimum(lo, lo_ + (hi_ - lo_) * np.clip(s / run, 0, 1) - .35)[v]
            self.touched[r0:r1, c0:c1] |= v
        self.low_side = unary_union([g for g in lows if not g.is_empty]) if lows else Polygon()
        self.flights = flights
        self.lowered = lowered

    def flatten(self, r0, c0, n, wild, paved_tol=.018, tol=.05, wild_tol=.12):
        """For the n by n block of cells at (r0, c0): which 2 m squares are flat enough to draw as two triangles.
        Their edge and middle corners are moved onto those triangles, so what is drawn is exactly what is rolled on."""
        a = self.low[r0:r0 + n + 1, c0:c0 + n + 1]
        nw, ne, sw, se = a[:-2:2, :-2:2], a[:-2:2, 2::2], a[2::2, :-2:2], a[2::2, 2::2]
        off = np.max([np.abs(a[:-2:2, 1::2] - (nw + ne) / 2), np.abs(a[1::2, :-2:2] - (nw + sw) / 2), np.abs(a[1::2, 1::2] - (ne + sw) / 2),
                      np.abs(a[2::2, 1::2] - (sw + se) / 2), np.abs(a[1::2, 2::2] - (ne + se) / 2)], 0)
        t = self.touched[r0:r0 + n + 1, c0:c0 + n + 1]
        busy = np.zeros_like(off, bool)
        for i in range(3):
            for j in range(3):
                busy |= t[i:n + 1 - 2 + i:2, j:n + 1 - 2 + j:2][:busy.shape[0], :busy.shape[1]]
        m = self.mask[r0:r0 + n, c0:c0 + n]
        paved = (m[::2, ::2] | m[1::2, ::2] | m[::2, 1::2] | m[1::2, 1::2])
        w = wild[r0:r0 + n, c0:c0 + n]
        w = w[::2, ::2] & w[1::2, ::2] & w[::2, 1::2] & w[1::2, 1::2]
        return (off < np.where(paved, paved_tol, np.where(w, wild_tol, tol))) & ~busy

    def settle(self, flat, r0, c0):
        a = self.low[r0:r0 + flat.shape[0] * 2 + 1, c0:c0 + flat.shape[1] * 2 + 1]
        i, j = np.where(flat)
        i, j = i * 2, j * 2
        nw, ne, sw, se = a[i, j], a[i, j + 2], a[i + 2, j], a[i + 2, j + 2]
        a[i, j + 1], a[i + 1, j], a[i + 1, j + 1], a[i + 2, j + 1], a[i + 1, j + 2] = (nw + ne) / 2, (nw + sw) / 2, (ne + sw) / 2, (sw + se) / 2, (ne + se) / 2

    def finish(self, q=256):
        """Round to the stored unit, and let the two surfaces agree wherever there is no break."""
        self.low = np.rint((self.low - H0) * q) / q + H0
        # Breaks are corners that were lowered; elsewhere the seen ground is the grid itself.
        cells = lambda d: d[:-1, :-1] | d[1:, :-1] | d[:-1, 1:] | d[1:, 1:]
        for v in (self.top, self.base):
            v[~self.touched] = self.low[~self.touched]
        self.by_wall = self.split | cells(self.lowered)
        self.by_steps = cells(self.base - self.low > .004)
        self.broken = self.by_wall | self.by_steps

    @staticmethod
    def interp(v, x, y):
        """Height on the two triangles of a cell, split from north-east to south-west as in the game."""
        u, w = np.asarray(x) - W0, N1 - np.asarray(y)
        c, r = np.floor(u).astype(int).clip(0, v.shape[1] - 2), np.floor(w).astype(int).clip(0, v.shape[0] - 2)
        fx, fz = u - c, w - r
        a, ne, sw, se = v[r, c], v[r, c + 1], v[r + 1, c], v[r + 1, c + 1]
        return np.where(fx + fz <= 1, a + (ne - a) * fx + (sw - a) * fz, se + (sw - se) * (1 - fx) + (ne - se) * (1 - fz))

    def land(self, p, y):
        """Points on the landing at either end of a flight take that step's exact height: some flights are too short for the grid to show both ends."""
        y = y.copy()
        for g, a, u, run, w, lo, hi in self.rects:
            q = p - a
            m = np.abs(q).max(1) < run + w + 3
            if not m.any():
                continue
            s, t = q @ u, np.abs(q @ np.array([-u[1], u[0]]))
            for v, h in ((-s, lo), (s - run, hi)):
                k = m & (v > -.03) & (v < 1.05) & (t < w / 2 + .03) & (np.abs(y - h) < .65)
                y[k] = h
        return y

    def cover(self, tb, polys):
        """The high ground at breaks inside one tile, by surface kind: {kind: (points x, y, height; triangles)}, and the
        upright faces that close it off below."""
        window = np.s_[int(N1 - tb[3]):int(N1 - tb[1]), int(tb[0] - W0):int(tb[2] - W0)]
        mesh, faces, wall_part = {}, [], Polygon()
        for cells, heights in ((self.by_wall, self.top), (self.by_steps, self.base)):
            r, c = np.where(cells[window])
            if not len(r):
                continue
            X, Y = tb[0] + c, tb[3] - r
            region = unary_union(shapely.box(X, Y - 1, X + 1, Y)).difference(self.flights)
            region = region.difference(self.low_side) if heights is self.top else region.difference(wall_part)
            # Slivers left over between a wall and the grid are not worth a triangle.
            region = unary_union([p for p in surfaces.polygons(region) if p.area > .02])
            if region.is_empty:
                continue
            if heights is self.top:
                wall_part = region
            grid = [LineString([(x + 1, y), (x, y), (x, y - 1), (x + 1, y - 1), (x + 1, y), (x, y - 1)]) for x, y in zip(X, Y)]
            local = {k: shapely.clip_by_rect(g, *region.bounds) for k, g in polys.items()}
            net = shapely.union_all(np.array(grid + [region.boundary] + [g.boundary for g in local.values() if not g.is_empty], dtype=object), grid_size=1 / 128)
            shapely.prepare(region)
            out = {}
            for f in shapely.get_parts(shapely.polygonize([net])):
                p = f.representative_point()
                if not region.contains(p):
                    continue
                kind = next((k for k, g in local.items() if g.contains(p)), 0)
                a = shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(f))).reshape(-1, 4, 2)[:, :3]
                area = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
                a[area < 0] = a[area < 0][:, ::-1]
                out.setdefault(kind, []).append(a[area != 0])
            for k, a in out.items():
                v, i = np.unique(np.rint(np.concatenate(a).reshape(-1, 2) * 128) / 128, axis=0, return_inverse=True)
                v, i = np.column_stack([v, self.land(v, self.interp(heights, *v.T))]), i.reshape(-1, 3)
                if k in mesh:
                    i = i + len(mesh[k][0])
                    v, i = np.concatenate([mesh[k][0], v]), np.concatenate([mesh[k][1], i])
                mesh[k] = (v, i)
            for p in surfaces.polygons(region):
                for ring in [p.exterior, *p.interiors]:
                    q = shapely.get_coordinates(LineString(ring.coords).segmentize(.5))
                    hi, lo = self.land(q, self.interp(heights, *q.T)), self.interp(self.low, *q.T)
                    for a, b, ha, hb, la, lb in zip(q[:-1], q[1:], hi[:-1], hi[1:], lo[:-1], lo[1:]):
                        if max(ha - la, hb - lb) > .03:
                            faces.append([[*a, la - .1], [*b, lb - .1], [*b, hb], [*a, ha]])
        return mesh, np.array(faces).reshape(-1, 4, 3)

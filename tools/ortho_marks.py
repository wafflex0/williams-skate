"""Fits painted lines to the 2025 aerial photo and writes raw/ortho_marks.json.

  ORTHO=folder/with/jp2/tiles python tools/ortho_marks.py

Parking bays: raw/ortho_edits.json says roughly where each row stands; the exact spacing, start and angle are the ones under
which the photo is brightest along the lines. Centre lines: yellow paint is looked for within 2.5 m of each street's middle.
"""
import glob
import json
import os

import numpy as np
import rasterio
import shapely
from rasterio.enums import Resampling
from rasterio.merge import merge
from scipy import ndimage as nd
from shapely.geometry import LineString

import surfaces
from common import CACHE, E0, N0, OSM, RAW

R = .15
STREET = ('trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified')


class Photo:
    """The photo in game metres."""
    def __init__(self):
        kept = os.path.join(os.environ.get('ORTHO_CACHE', CACHE), 'mos15.npy')
        self.x0, self.z0 = -704, -1328
        if not os.path.exists(kept):
            src = [rasterio.open(f) for f in glob.glob(os.path.join(os.environ['ORTHO'], '**', '*.jp2'), recursive=True)]
            b = (E0 + self.x0, N0 - 784, E0 + 1088.05, N0 - self.z0)
            src = [s for s in src if s.bounds.left < b[2] and s.bounds.right > b[0] and s.bounds.bottom < b[3] and s.bounds.top > b[1]]
            np.save(kept, np.moveaxis(merge(src, bounds=b, res=R, indexes=[1, 2, 3], resampling=Resampling.average)[0], 0, 2))
        self.a = np.load(kept, mmap_mode='r')

    def near(self, pts, what, m=8):
        """A sampler for the area round some points: how much a spot stands out by brightness (`paint`) or by yellowness."""
        p = np.array(pts)
        c0, r0 = ((p.min(0) - m - (self.x0, self.z0)) / R).astype(int).clip(0)
        c1, r1 = ((p.max(0) + m - (self.x0, self.z0)) / R).astype(int)
        a = self.a[r0:r1, c0:c1].astype('f4')
        if what == 'paint':
            light = a[..., 0] * .5 + a[..., 1] * .4 + a[..., 2] * .1
            f = np.clip(light - nd.median_filter(light, 9), -12, 16)
        else:
            warm = a[..., 0] - a[..., 2]
            f = np.clip(warm - nd.uniform_filter(warm, 13), 0, 30)
        return lambda x, z: nd.map_coordinates(f, [(np.asarray(z) - self.z0) / R - r0 - .5, (np.asarray(x) - self.x0) / R - c0 - .5], order=1, mode='nearest')


def bays(photo, row, depth=5.0):
    a, b = np.array(row['line'], 'f8')
    length = np.hypot(*(b - a))
    paint = photo.near([a, b], 'paint')
    best = (-9,)
    t = np.linspace(.6, depth - .4, 26)
    sides = {'right': (1,), 'left': (-1,), 'both': (1, -1)}[row['side']]
    for turn in np.radians(np.arange(-2, 2.1, .5)):
        u = (b - a) / length
        u = np.array([u[0] * np.cos(turn) - u[1] * np.sin(turn), u[0] * np.sin(turn) + u[1] * np.cos(turn)])
        for lean in np.radians((-4, -2, 0, 2, 4)):
            v = np.array([-u[1] * np.cos(lean) - u[0] * np.sin(lean), u[0] * np.cos(lean) - u[1] * np.sin(lean)])
            s = np.arange(0, length, .1)
            tone = 0
            for k in sides:
                q = a + u * s[:, None]
                tone = tone + paint(q[:, :1] + v[0] * t * k, q[:, 1:] + v[1] * t * k).mean(1)
            for gap in np.arange(2.5, 2.96, .02):
                for start in np.arange(0, gap, .1):
                    at = np.arange(start, length, gap)
                    score = np.interp(at, s, tone).mean()
                    score *= 1 if abs(gap - 2.74) < .05 else .8    # nine feet is the rule
                    if score > best[0]:
                        best = (score, u, v, gap, start)
    score, u, v, gap, start = best
    lines = [[a + u * w, a + u * w + v * depth * k] for w in np.arange(start, length + .1, gap) for k in sides]
    return round(float(score), 2), round(float(gap), 2), lines


def centres(photo):
    """Street middles moved onto the yellow line; only the stretches where the photo shows one."""
    out, area = [], shapely.box(-690, -1310, 1060, 760)
    roads = {}
    for p, t, _ in OSM().ways.values():
        if t.get('highway') in STREET and len(p) > 1:
            roads.setdefault(t.get('ref') or t.get('name'), []).append(LineString([(x - E0, N0 - y) for x, y in p]))
    for name, parts in roads.items():
        for line in surfaces.lines(shapely.line_merge(shapely.union_all(parts)).intersection(area)):
            if line.length < 40:
                continue
            s = np.arange(0, line.length + .1, 2.)
            q = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
            d = np.gradient(q, axis=0)
            d /= np.hypot(*d.T)[:, None] + 1e-9
            n = np.stack([-d[:, 1], d[:, 0]], 1)
            yellow = photo.near(q, 'yellow')
            off = np.arange(-3, 3.01, .1)
            v = np.stack([yellow(q[:, 0] + n[:, 0] * o + d[:, 0] * k, q[:, 1] + n[:, 1] * o + d[:, 1] * k) for k in (-.7, 0, .7) for o in off], 1).reshape(len(s), 3, -1).mean(1)
            v = nd.uniform_filter1d(v, 11, axis=0)    # agree along 20 m
            peak = v.argmax(1)
            strong = v.max(1) - np.median(v, 1)
            hit = strong > 1.7
            ok = nd.binary_closing(nd.binary_opening(np.pad(hit, 12), iterations=2), iterations=11)[12:-12]
            print(name, round(line.length), 'm, yellow paint on', round(100 * hit.mean()), '%')
            if hit.mean() < .3 or name == 'Morley Drive':    # that one is a parked row, not paint
                continue
            o = nd.gaussian_filter1d(nd.median_filter(np.interp(s, s[hit], off[peak][hit]), 9), 2)
            m = q + n * o[:, None]
            lab, k = nd.label(ok)
            out += [LineString(m[lab == i + 1]).simplify(.06) for i in range(k) if (lab == i + 1).sum() >= 10]
    return out


def main():
    hand = json.load(open(os.path.join(RAW, 'ortho_edits.json')))
    photo = Photo()
    flat = lambda l: [[round(float(x), 2), round(float(z), 2)] for x, z in l]
    rows = []
    for row in hand['bays']:
        score, gap, lines = bays(photo, row)
        rows.append({'score': score, 'gap': gap, 'lines': [flat(l) for l in lines]})
        print('row', row['line'], len(lines), 'lines', gap, 'm apart, score', score)
    mid = centres(photo)
    print('centre lines', len(mid), round(sum(l.length for l in mid)), 'm')
    with open(os.path.join(RAW, 'ortho_marks.json'), 'w') as f:
        f.write('{"source": "MassGIS 2025 aerial photo; tools/ortho_marks.py", "bays": [\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + '\n], "centres": [\n'
                + ',\n'.join(json.dumps(flat(l.coords), separators=(',', ':')) for l in mid) + '\n]}\n')


if __name__ == '__main__':
    main()

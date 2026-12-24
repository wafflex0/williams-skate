"""Picks lidar points on and beside the modelled landmarks, for tests/landmarks.test.ts.

Roof points must agree with a small plane through their neighbours, so trees, wires and edges drop out.
Writes tests/landmark_survey.json: id -> {roof: [[x, height, z], ...], open: [[x, height, z], ...]}. Buildings already in the file are left alone.
"""
import gzip
import json
import os

import laspy
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Point, Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('CAMPUS_CACHE', os.path.join(HERE, 'cache'))
IDS = ['214110565', '214110692', '843340560', '214110482', '214110791', '214111042', '214110684', '214110547', '214110675', '214110500', '214110741', '214111018', '214110807', '214111192', '214110800', '214110942',
       # Spring Street
       '214110912', '214110844', '214110961', '214110939', '842953686', '214110783', '843340559', '214110747', '214110749', '214110802', '214110805', '214110838', '214110935', '214110928']


def main():
    campus = json.load(gzip.open(os.path.join(HERE, '../src/world/data/campus.json.gz')))
    o = campus['origin']
    las = laspy.read(os.path.join(CACHE, 'campus2024.laz'))
    x, y, z = np.array(las.x) - o['E'], np.array(las.z) - o['height'], o['N'] - np.array(las.y)
    cls = np.array(las.classification)
    rng = np.random.default_rng(1)
    path = os.path.join(HERE, '../tests/landmark_survey.json')
    out = json.load(open(path)) if os.path.exists(path) else {}
    def others(b, q):
        """Whether a point lies on another building."""
        for n in campus['buildings']:
            if n['id'] == b['id'] or abs(n['x'] - q[0]) > 90 or abs(n['z'] - q[1]) > 90:
                continue
            if any(Polygon(part['p']).contains(Point(q)) for part in n['parts']):
                return True
        return False
    for b in campus['buildings']:
        if b['id'] not in IDS or b['id'] in out:
            continue
        edge = np.array([p for q in b['parts'] for p in q['p']])
        lo, hi = edge.min(0) - 7, edge.max(0) + 7
        m = (x > lo[0]) & (x < hi[0]) & (z > lo[1]) & (z < hi[1]) & (cls != 7) & (cls != 18)
        p = np.stack([x[m], y[m], z[m]], 1)
        c = cls[m]
        tree = cKDTree(p[:, [0, 2]])
        kept = {'roof': [], 'open': []}
        for name, pool in (('roof', np.flatnonzero((c != 2) & (p[:, 1] > b['ground'] + 3))), ('open', np.flatnonzero(c == 2))):
            for i in rng.permutation(pool):
                if name == 'roof' and others(b, p[i, [0, 2]]):
                    continue
                near = p[tree.query_ball_point(p[i, [0, 2]], 0.6)]
                if len(near) < 9:
                    continue
                a = np.c_[near[:, [0, 2]] - p[i, [0, 2]], np.ones(len(near))]
                k, *_ = np.linalg.lstsq(a, near[:, 1], rcond=None)
                if np.abs(a @ k - near[:, 1]).max() > 0.12 or abs(k[2] - p[i, 1]) > 0.08:
                    continue
                kept[name].append([round(float(v), 2) for v in p[i]])
                if len(kept[name]) == 260:
                    break
        out[b['id']] = kept
        print(b['name'], len(kept['roof']), len(kept['open']))
    json.dump(out, open(path, 'w'), separators=(',', ':'))


main()

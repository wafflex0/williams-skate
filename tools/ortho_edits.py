"""Corrections to the ground from the 2025 MassGIS aerial photo, applied after OpenStreetMap, lidar and the old base map.

Two files, both one correction per line and in local metres [x, z]:
  raw/ortho_traced.json  drawn by tools/ortho.py wherever the photo and the older sources disagree
  raw/ortho_edits.json   drawn by hand from the photo; these come last and win
Each correction: op (`add` a surface, or `remove` paving down to grass), kind, square (100 m, by its north-west corner),
note, `under` if the paving runs on into arcades, porches and recessed doors, and p, the outline followed by any holes, or line and w, a strip w metres wide.
"""
import json
import os

import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

from common import E0, N0, RAW

FILES = ('ortho_traced.json', 'ortho_edits.json')


def read(name):
    path = os.path.join(RAW, name)
    return json.load(open(path)) if os.path.exists(path) else {}


def shape(e):
    un = lambda r: [(E0 + x, N0 - z) for x, z in r]
    if 'line' in e:
        return LineString(un(e['line'])).buffer(e['w'] / 2, quad_segs=6)
    return Polygon(un(e['p'][0]), [un(h) for h in e['p'][1:]]).buffer(0)


def under():
    return unary_union([shape(e) for name in FILES for e in read(name).get('edits', []) if e.get('under')])


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.02]


def apply(res, area):
    """Changes `res`, {kind: [polygon]}, in place. Returns square metres added and removed by file."""
    out = {}
    for name in FILES:
        todo = read(name).get('edits', [])
        # Runs of the same kind of edit go on together, in the order written.
        runs = []
        for e in todo:
            key = (e['op'], e.get('kind'))
            if not runs or runs[-1][0] != key:
                runs.append((key, []))
            runs[-1][1].append(shape(e))
        now = {k: unary_union(v) for k, v in res.items()}
        total = {'add': 0, 'remove': 0}
        for (op, kind), gs in runs:
            g = unary_union(gs).intersection(area)
            total[op] += round(g.area)
            for k in now:
                if k != kind:
                    now[k] = now[k].difference(g)
            if op == 'add':
                now[kind] = unary_union([now.get(kind, Polygon()), g])
        # Close the hairlines left where a traced edge meets a drawn one.
        taken = []
        for k in ('water', 'courtInner', 'court', 'track', 'asphalt', 'brickPaving', 'concrete', 'gravel', 'mulch'):
            if k not in now:
                continue
            g = now[k].buffer(.06, quad_segs=2).buffer(-.12, quad_segs=2).buffer(.06, quad_segs=2).simplify(.03).intersection(area) if todo else now[k]
            if taken:
                g = g.difference(unary_union(taken))
            res[k] = [p for p in polygons(g) if p.area > .5 and p.buffer(-.12).area > .1]
            taken.append(unary_union(res[k]))
        if todo:
            out[name] = total
    return out

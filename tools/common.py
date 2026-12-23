"""Shared settings for the campus map pipeline. All geometry is NAD83 / UTM 18N (EPSG:26918) until export."""
import gzip
import os
import xml.etree.ElementTree as ET

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')      # committed: OSM and MassGIS extracts
CACHE = os.environ.get('CAMPUS_CACHE', os.path.join(HERE, 'cache'))  # not committed: elevation and lidar
OUT = os.path.join(HERE, '..', 'src', 'world', 'data')

# Local frame: x = E - E0, z = N0 - N (so -Z is grid north), y = NAVD88 height - H0. 1 unit = 1 m.
E0, N0, H0 = 647120, 4730480, 215
TILE = 256
CELL = 1  # height grid
# Raster window (UTM), a little larger than the tiles that touch the campus.
W0, S0, E1, N1 = 646336, 4729696, 648416, 4732032
OSM_BBOX = (-73.2150, 42.7030, -73.1865, 42.7255)
CAMPUS_RELATION = '8405131'

# OSM is WGS84, the lidar is NAD83(2011). Here the two differ by (+0.53, -1.10) m (EPSG:7912 to 6319, epoch
# 2020), which the plain transform ignores. Road surfaces in the lidar agree: they fit best at (+0.2, -0.6).
DATUM = (0.53, -1.10)
to_utm = Transformer.from_crs(4326, 26918, always_xy=True)
to_ll = Transformer.from_crs(26918, 4326, always_xy=True)


class OSM:
    def __init__(self, path=os.path.join(RAW, 'osm.xml.gz')):
        root = ET.parse(gzip.open(path)).getroot()
        tags = lambda e: {t.get('k'): t.get('v') for t in e.findall('tag')}
        ids, ll = [], []
        self.node_tags = {}
        for n in root.findall('node'):
            ids.append(n.get('id'))
            ll.append((float(n.get('lon')), float(n.get('lat'))))
            t = tags(n)
            if t:
                self.node_tags[n.get('id')] = t
        x, y = to_utm.transform(*np.array(ll).T)
        self.nodes = dict(zip(ids, zip(x + DATUM[0], y + DATUM[1])))
        self.ways = {}
        for w in root.findall('way'):
            refs = [r.get('ref') for r in w.findall('nd')]
            self.ways[w.get('id')] = ([self.nodes[r] for r in refs if r in self.nodes], tags(w), refs)
        self.rels = {r.get('id'): ([(m.get('type'), m.get('ref'), m.get('role')) for m in r.findall('member')], tags(r)) for r in root.findall('relation')}

    def multipolygon(self, rid):
        members, _ = self.rels[rid]
        lines = lambda role: [LineString(self.ways[r][0]) for t, r, o in members if t == 'way' and o == role and r in self.ways and len(self.ways[r][0]) > 1]
        shell = unary_union(list(polygonize(unary_union(lines('outer')))))
        inner = lines('inner')
        return shell.difference(unary_union(list(polygonize(unary_union(inner))))) if inner else shell

    @property
    def campus(self):
        return self.multipolygon(CAMPUS_RELATION)

    @property
    def boundary(self):
        """College land plus the public streets that run through it. This follows the dashed boundary in the
        college's April 2023 campus plan (PDF pages 8 and 13), which also includes Route 2 and Spring Street."""
        g = self.campus.buffer(45, join_style='mitre').buffer(-45, join_style='mitre')
        g = max(getattr(g, 'geoms', [g]), key=lambda a: a.area)
        return Polygon(g.exterior).simplify(1)


class Raster:
    """North-up grid covering the raster window; cell centres hold the values."""
    def __init__(self, a, res):
        self.a, self.res = a, res

    def sample(self, x, y, order=1):
        from scipy.ndimage import map_coordinates
        r = (N1 - np.asarray(y)) / self.res - 0.5
        c = (np.asarray(x) - W0) / self.res - 0.5
        return map_coordinates(self.a, [r, c], order=order, mode='nearest')

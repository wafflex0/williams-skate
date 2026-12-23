"""Independent checks for the tests -> tests/campus.fixture.json: ellipsoid distances between buildings straight from
OpenStreetMap longitudes and latitudes, and random heights straight from the unsmoothed lidar ground."""
import gzip
import json
import os
import xml.etree.ElementTree as ET

import numpy as np
import shapely
from pyproj import Geod
from shapely.geometry import Polygon

from common import CACHE, E0, H0, HERE, N0, OSM, OUT, RAW, Raster

PAIRS = [('Thompson Memorial Chapel', 'Hopkins Hall'), ('Thompson Memorial Chapel', 'Mission Park'), ('Griffin Hall', "President's House"), ('Chapin Hall', 'Hopkins Hall'),
         ('Weston Hall', 'Hopkins Hall'), ('Oakley Center', 'Mission Park'), ('Prospect House', 'East College')]


def main():
    root = ET.parse(gzip.open(os.path.join(RAW, 'osm.xml.gz'))).getroot()
    ll = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in root.findall('node')}
    ways = {w.get('id'): Polygon([ll[r.get('ref')] for r in w.findall('nd')]).centroid for w in root.findall('way') if len(w.findall('nd')) > 3}
    C = json.load(gzip.open(os.path.join(OUT, 'campus.json.gz')))
    ids = {b['name']: b['id'].split('/')[-1].lstrip('w') for b in C['buildings'] if b['name']}
    geod, dist = Geod(ellps='WGS84'), []
    for a, b in PAIRS:
        if ids.get(a) in ways and ids.get(b) in ways:
            p, q = ways[ids[a]], ways[ids[b]]
            dist.append([a, b, round(geod.inv(p.x, p.y, q.x, q.y)[2], 1)])
    R = Raster(np.load(os.path.join(CACHE, 'dem.npy')), 1)
    rng = np.random.default_rng(5)
    osm = OSM()
    houses = shapely.union_all([Polygon([(E0 + x, N0 - z) for x, z in p['p']]).buffer(0) for b in C['buildings'] for p in b['parts']]).buffer(2)
    out = []
    while len(out) < 300:
        p = shapely.Point(rng.uniform(E0 - 700, E0 + 500), rng.uniform(N0 - 700, N0 + 700))
        if osm.boundary.contains(p) and not houses.contains(p):
            out.append([round(p.x - E0, 2), round(N0 - p.y, 2), round(float(R.sample([p.x], [p.y])[0]) - H0, 3)])
    json.dump({'distances': dist, 'heights': out}, open(os.path.join(HERE, '..', 'tests', 'campus.fixture.json'), 'w'), separators=(',', ':'))
    print(dist, len(out))


main()

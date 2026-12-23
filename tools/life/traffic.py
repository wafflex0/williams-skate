"""Road rules and parking for src/life, from the same OpenStreetMap extract as the map. Writes src/life/traffic.json.
Usage: python3 tools/life/traffic.py   (needs pyproj)"""
import gzip, json, os, xml.etree.ElementTree as ET
from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
E0, N0, DATUM = 647120, 4730480, (0.53, -1.10)  # as in tools/common.py
to_utm = Transformer.from_crs(4326, 26918, always_xy=True)
root = ET.parse(gzip.open(os.path.join(HERE, '..', 'raw', 'osm.xml.gz'))).getroot()
tags = lambda e: {t.get('k'): t.get('v') for t in e.findall('tag')}


def local(n):
    x, y = to_utm.transform(float(n.get('lon')), float(n.get('lat')))
    return [round(x + DATUM[0] - E0, 1), round(N0 - y - DATUM[1], 1)]


nodes = {n.get('id'): n for n in root.findall('node')}
have = {w['id'] for w in json.load(gzip.open(os.path.join(HERE, '..', '..', 'src', 'world', 'data', 'campus.json.gz')))['ways']}
out = {'ways': {}, 'parking': [], 'signals': [], 'stops': [], 'benches': []}
for w in root.findall('way'):
    t, wid = tags(w), w.get('id')
    if t.get('amenity') == 'parking' and 'building' not in t and t.get('parking') in (None, 'surface', 'street_side'):
        out['parking'].append([local(nodes[r.get('ref')]) for r in w.findall('nd') if r.get('ref') in nodes])
    if wid not in have or 'highway' not in t:
        continue
    rule = {}
    if t.get('oneway') in ('yes', '-1') or t.get('junction') == 'roundabout':
        rule['oneway'] = -1 if t.get('oneway') == '-1' else 1
    if t.get('maxspeed', '').endswith(' mph'):
        rule['mph'] = int(t['maxspeed'][:-4])
    if t.get('service'):
        rule['service'] = t['service']
    if t.get('footway'):
        rule['footway'] = t['footway']
    if t.get('access') in ('private', 'no') or t.get('foot') == 'no':
        rule['closed'] = 1
    if t.get('tunnel') or t.get('indoor') or t.get('covered') == 'yes':
        rule['covered'] = 1
    if rule:
        out['ways'][wid] = rule
for n in nodes.values():
    t = tags(n)
    for key, name in (('traffic_signals', 'signals'), ('stop', 'stops')):
        if t.get('highway') == key:
            out[name].append(local(n))
    if t.get('amenity') == 'bench':
        out['benches'].append(local(n))
json.dump(out, open(os.path.join(HERE, '..', '..', 'src', 'life', 'traffic.json'), 'w'), separators=(',', ':'))
print({k: len(v) for k, v in out.items()})

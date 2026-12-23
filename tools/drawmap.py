"""Plans for people to check: python tools/drawmap.py OUTDIR -> stairs-map.png, boundary.png"""
import gzip
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

from common import OUT


def font(size):
    return ImageFont.load_default(size)


def read(name):
    return json.load(gzip.open(os.path.join(OUT, name)))


def base(C, x0, z0, x1, z1, k):
    im = Image.new('RGB', (int((x1 - x0) * k), int((z1 - z0) * k)), '#e4ecd8')
    d = ImageDraw.Draw(im)
    T = lambda p: ((p[0] - x0) * k, (p[1] - z0) * k)
    for road in (False, True):
        for w in C['ways']:
            if (w['c'] in ('footway', 'path', 'cycleway', 'steps', 'pedestrian')) != road and len(w['p']) > 1:
                d.line([T(p) for p in w['p']], fill='#b9bcc2' if not road else '#fbfaf6', width=max(1, round(w['w'] * k)), joint='curve')
    for b in C['buildings']:
        for q in b['parts']:
            d.polygon([T(p) for p in q['p']], fill='#c9b8d8' if b['campus'] else '#d5d3cd')
    return im, d, T


def main(out):
    C, B = read('campus.json.gz'), read('breaks.json.gz')
    k, box = 3.2, (-600, -335, 300, 480)
    im, d, T = base(C, *box, k)
    for b in C['buildings']:
        if b['campus'] and b['name'] and b['area'] > 350:
            d.text(T((b['x'], b['z'])), b['name'].split(' (')[0].replace(' and ', '\nand '), fill='#5d4a70', font=font(15), anchor='mm', align='center')
    look = {'measured': '#0b7a3b', 'partly': '#c96a00', 'uncertain': '#c4122f'}
    for w in B['walls']:
        d.line([T(p) for p in w['p']], fill='#3a3a3a', width=4)
    for s in B['uncertain'] + C['steps']:
        a, b, c = T(s['a']), T(s['b']), look[s['confidence']]
        built = s['confidence'] != 'uncertain'
        d.line([a, b], fill=c, width=max(5, round(s['w'] * k * .7)) if built else 3)
        x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        r = 5
        if s['confidence'] == 'uncertain':
            d.polygon([(x, y - r - 1), (x + r, y + r - 1), (x - r, y + r - 1)], outline=c, fill='white')
        elif s['confidence'] == 'partly':
            d.rectangle([x - r, y - r, x + r, y + r], fill=c, outline='white')
        else:
            d.ellipse([x - r, y - r, x + r, y + r], fill=c, outline='white')
        d.text((x + 9, y), f'{s["id"]}' + (f' ({s["n"]})' if built else ''), fill=c, font=font(17 if built else 13), anchor='lm', stroke_width=3, stroke_fill='white')
    n = {c: sum(s['confidence'] == c for s in C['steps'] + B['uncertain']) for c in look}
    d.rectangle([14, 14, 640, 190], fill='white', outline='#888')
    d.text((30, 24), 'Outdoor steps found in the data', fill='black', font=font(26))
    for i, (c, t) in enumerate([('measured', 'drawn as steps, height from lidar'), ('partly', 'same, but one part is weaker'), ('uncertain', 'NOT built, please check')]):
        y = 72 + i * 28
        [d.ellipse, d.rectangle, lambda q, **a: d.polygon([(38, y - 6), (44, y + 5), (32, y + 5)], **a)][i]([32, y - 6, 44, y + 6], fill=look[c] if i < 2 else 'white', outline=look[c])
        d.text((56, y), f'{c}: {t} ({n[c]})', fill='black', font=font(19), anchor='lm')
    d.line([(28, 158), (48, 158)], fill='#3a3a3a', width=4)
    d.text((56, 158), 'retaining wall.  s12 (13) = flight number (steps). North is up.', fill='black', font=font(19), anchor='lm')
    d.text((16, im.height - 26), 'Map data (c) OpenStreetMap contributors, MassGIS, USGS; college basemap template (private use)', fill='#444', font=font(16))
    im.save(os.path.join(out, 'stairs-map.png'))

    tile, k = C['tile'], .62
    xs, zs = [t[0] for t in C['tiles']], [t[1] for t in C['tiles']]
    im, d, T = base(C, min(xs) * tile - 40, min(zs) * tile - 40, (max(xs) + 1) * tile + 40, (max(zs) + 1) * tile + 40, k)
    for tx, tz in C['tiles']:
        d.rectangle([T((tx * tile, tz * tile)), T(((tx + 1) * tile, (tz + 1) * tile))], outline='#8aa0b8')
    for ring in C['boundary']:
        d.line([T(p) for p in ring + ring[:1]], fill='#c4122f', width=4)
    for n in ('Mission Park', 'Paresky Student Center', 'Prospect House', 'Cole Field House', 'Oakley Center', 'Weston Team Center', 'Hopkins Hall', 'Center for Development Economics'):
        b = next(b for b in C['buildings'] if b['name'] == n)
        d.text(T((b['x'], b['z'])), n, fill='black', font=font(15), anchor='mm', stroke_width=3, stroke_fill='white')
    d.text((10, 8), 'Red: campus boundary. Blue: loaded 256 m tiles.', fill='black', font=font(18), stroke_width=3, stroke_fill='white')
    im.save(os.path.join(out, 'boundary.png'))


main(sys.argv[1])

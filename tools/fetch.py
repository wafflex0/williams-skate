"""Download the raw data. `raw/` is committed, `cache/` is not.

  python tools/fetch.py          # elevation and lidar (about 1.2 GB in tools/cache)
  python tools/fetch.py --osm    # also refresh the committed OSM and MassGIS extracts
"""
import gzip
import io
import json
import os
import sys
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

import laspy
import numpy as np
import rasterio
import requests
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.merge import merge

from common import CACHE, E1, N1, OSM_BBOX, RAW, S0, W0

os.makedirs(CACHE, exist_ok=True)
os.makedirs(RAW, exist_ok=True)
S = requests.Session()


def get(url):
    err = None
    for _ in range(5):
        try:
            r = S.get(url, timeout=120)
            if r.ok:
                return r.content
            err = r.status_code
        except requests.RequestException as e:
            err = e
    raise RuntimeError(f'{url}: {err}')


def save_gz(name, data):
    with open(os.path.join(RAW, name), 'wb') as f, gzip.GzipFile('', 'wb', fileobj=f, mtime=0) as g:
        g.write(data)


def vectors():
    b = ','.join(map(str, OSM_BBOX))
    root = ET.fromstring(get(f'https://api.openstreetmap.org/api/0.6/map?bbox={b}'))
    for e in root:  # drop editor names and other metadata we do not need
        for k in ('user', 'uid', 'changeset', 'visible', 'version', 'timestamp'):
            e.attrib.pop(k, None)
    save_gz('osm.xml.gz', ET.tostring(root))
    j = json.loads(get(
        'https://services1.arcgis.com/hGdibHYSPO59RG1h/ArcGIS/rest/services/Building_Structures/FeatureServer/0/query'
        f'?where=1%3D1&geometry={b}&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&geometryPrecision=7'
        '&outFields=STRUCT_ID,SOURCE,SOURCEDATE,SOURCEDATA&f=geojson'))
    assert not j.get('exceededTransferLimit') and not (j.get('properties') or {}).get('exceededTransferLimit')
    save_gz('massgis_structures.geojson.gz', json.dumps(j, separators=(',', ':')).encode())
    print('massgis', len(j['features']))


def terrain():
    """USGS 3DEP 1 m bare-earth DEM, project MA_Western_B24, flown April-May 2024."""
    base = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/MA_Western_B24/TIFF/USGS_1M_18_x64y%d_MA_Western_B24.tif'
    ds = [rasterio.open(base % y) for y in (473, 474)]
    a, _ = merge(ds, bounds=(W0, S0, E1, N1), res=1)
    assert a.min() > 0
    np.save(os.path.join(CACHE, 'dem.npy'), a[0])
    # Coarse surroundings for the horizon.
    far, _ = merge(ds, bounds=(644096, 4727456, 650000, 4733504), res=32, resampling=Resampling.average)
    np.save(os.path.join(CACHE, 'far.npy'), far[0])
    print('dem', a.shape, a.min(), a.max(), 'far', far.shape, far.min())


def points():
    """USGS lidar point cloud flown spring 2015 (QL2), clipped from the public Entwine copy."""
    base = 'https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_MA_ME_MA_QL2_UTM18_L1_2015_LAS_2018/'
    b = json.loads(get(base + 'ept.json'))['bounds']
    fwd = Transformer.from_crs(26918, 3857, always_xy=True)
    inv = Transformer.from_crs(3857, 26918, always_xy=True)
    c = np.array([fwd.transform(x, y) for x in (W0, E1) for y in (S0, N1)])
    (x0, y0), (x1, y1) = c.min(0), c.max(0)

    def hit(k):
        d, x, y, _ = map(int, k.split('-'))
        s = (b[3] - b[0]) / 2 ** d
        return b[0] + x * s < x1 and b[0] + (x + 1) * s > x0 and b[1] + y * s < y1 and b[1] + (y + 1) * s > y0
    nodes = []

    def walk(root):
        for k, n in json.loads(get(f'{base}ept-hierarchy/{root}.json')).items():
            if hit(k):
                walk(k) if n == -1 else nodes.append(k)
    walk('0-0-0-0')

    def load(k):
        las = laspy.read(io.BytesIO(get(f'{base}ept-data/{k}.laz')))
        x, y = inv.transform(np.asarray(las.x), np.asarray(las.y))
        m = (x >= W0) & (x < E1) & (y >= S0) & (y < N1)
        p = np.stack([x[m] - W0, y[m] - S0, np.asarray(las.z)[m], np.asarray(las.intensity)[m]], 1).astype('f4')
        c = np.stack([np.asarray(las.classification)[m], np.asarray(las.return_number)[m], np.asarray(las.number_of_returns)[m]], 1).astype('u1')
        return p, c
    with ThreadPoolExecutor(8) as ex:
        parts = list(ex.map(load, nodes))
    p = np.concatenate([q[0] for q in parts])
    c = np.concatenate([q[1] for q in parts])
    np.savez(os.path.join(CACHE, 'points2015.npz'), p=p, c=c)
    print('points', p.shape)


def points2024():
    """The 2024 tile that holds the main campus (311 MB, throttled by the server, so expect 10 to 20 minutes)."""
    out = os.path.join(CACHE, 'campus2024.laz')
    if os.path.exists(out):
        return
    url = 'https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/MA_Western_B24/MA_Western_1_B24/LAZ/USGS_LPC_MA_Western_B24_18TXN646729.laz'
    size = int(S.head(url, timeout=60).headers['content-length'])
    step = 2_000_000

    def part(start):
        end = min(start + step, size)
        at = start
        while at < end:
            try:
                with S.get(url, headers={'Range': f'bytes={at}-{end - 1}'}, timeout=60, stream=True) as r:
                    r.raise_for_status()
                    for b in r.iter_content(65536):
                        os.pwrite(fd, b, at)
                        at += len(b)
            except requests.ConnectionError:
                pass
    fd = os.open(out + '.part', os.O_RDWR | os.O_CREAT)
    os.ftruncate(fd, size)
    with ThreadPoolExecutor(8) as ex:
        list(ex.map(part, range(0, size, step)))
    os.close(fd)
    os.rename(out + '.part', out)


if __name__ == '__main__':
    if '--osm' in sys.argv:
        vectors()
    terrain()
    points()
    points2024()

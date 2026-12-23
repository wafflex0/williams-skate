#!/usr/bin/env python3
"""Rebuilds public/assets/ from Poly Haven (CC0) downloads plus drawn leaves.

Only needed when changing the art: the game uses the committed results.
Usage: python3 scripts/build-art.py <download cache folder> [name ...]
Needs numpy and Pillow. The skater comes from scripts/build-skater.cjs.
"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

CACHE = os.path.abspath(sys.argv[1])
ONLY = set(sys.argv[2:])
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
os.makedirs(OUT, exist_ok=True)
os.makedirs(CACHE, exist_ok=True)


def get(url, name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        subprocess.run(['curl', '-sSf', '-m', '120', '-H', 'User-Agent: asset-fetch/1.0', '-o', path, url], check=True)
    return path


def files(asset):
    return json.load(open(get(f'https://api.polyhaven.com/files/{asset}', asset + '.json')))


def tex(asset, key, size, fmt='jpg', res='1k'):
    j = files(asset)
    k = next(x for x in j if x.lower() == key.lower())
    p = get(j[k][res][fmt]['url'], f'{asset}_{key}_{res}.{fmt}')
    im = Image.open(p)
    if im.mode.startswith('I') or im.mode == 'F':
        im = Image.fromarray((np.asarray(im).astype(float) / 257).astype(np.uint8))
    return im.convert('RGB').resize((size, size), Image.LANCZOS)


def arr(im): return np.asarray(im).astype(np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def save(name, color, nra, q=82, alpha=None):
    """alpha: occlusion in the texture's own crevices, or for metal how metallic each spot is."""
    im = img(color)
    if alpha is not None:
        im.putalpha(img(np.maximum(alpha, 0.08)))
    im.save(f'{OUT}/{name}.webp', quality=q, alpha_quality=55, method=6, exact=True)
    img(nra).save(f'{OUT}/{name}_n.jpg', quality=78, subsampling=0, optimize=True)


def blur_wrap(a, r):
    n = a.shape[0]
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    g = np.exp(-2 * (math.pi * r) ** 2 * f)
    if a.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., c]) * g)) for c in range(a.shape[2])], -1)


# name: (asset, size, target mean sRGB, saturation, contrast, how much to flatten large blotches)
MATERIALS = {
    'asphalt':  ('asphalt_04', 1024, (94, 94, 95), 0.5, 1.55, 0.6),
    'concrete': ('granular_concrete', 1024, (172, 167, 157), 0.6, 1.25, 0.3),
    'paving':   ('short_bricks_floor', 1024, (134, 98, 84), 0.85, 1.0, 0.2),
    'brick':    ('red_brick', 1024, (132, 78, 64), 0.9, 0.95, 0.4),
    'stone':    ('marble_01', 1024, (193, 184, 166), 0.65, 1.0, 0.2),
    'slate':    ('grey_roof_tiles_02', 1024, (104, 108, 114), 0.9, 1.0, 0.3),
    'shingle':  ('grey_roof_01', 1024, (100, 97, 94), 0.8, 1.0, 0.4),
    'wood':     ('plywood', 1024, (176, 141, 99), 0.85, 1.1, 0.3),
    'grass':    ('grass_ground', 1024, (86, 122, 44), 1.0, 1.0, 0.6),
    'leaves':   ('leaves_forest_ground', 1024, (120, 88, 52), 1.15, 0.95, 0.2),
    'dirt':     ('park_dirt', 512, (122, 103, 78), 0.8, 1.0, 0.3),
    'bark':     ('bark_brown_02', 1024, (104, 94, 82), 0.45, 1.0, 0.75),
}


def material(name):
    asset, size, mean, sat, con, flat = MATERIALS[name]
    c = arr(tex(asset, 'Diffuse', size))
    low = blur_wrap(c, size / 9)
    c = c / np.maximum(low * flat + c.mean((0, 1)) * (1 - flat), 0.02) * c.mean((0, 1))
    c *= (np.array(mean) / 255) / c.mean((0, 1))
    grey = c.mean(2, keepdims=True)
    c = grey + (c - grey) * sat
    m = c.mean((0, 1))
    c = (c - m) * con + m
    ao = arr(tex(asset, 'AO', size))[..., 0]
    n = arr(tex(asset, 'nor_gl', size))
    r = arr(tex(asset, 'Rough', size))[..., :1]
    save(name, c, np.concatenate([n[..., :2], r], 2), alpha=ao)


def normal_from(h, strength):
    dx = np.roll(h, -1, 1) - np.roll(h, 1, 1)
    dy = np.roll(h, 1, 0) - np.roll(h, -1, 0)  # image rows run down, v runs up
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n[..., :2] * 0.5 + 0.5


rng = np.random.default_rng(7)
def noise(size, rx, ry):
    a = rng.standard_normal((size, size))
    f = np.exp(-2 * math.pi ** 2 * ((np.fft.fftfreq(size)[:, None] * ry) ** 2 + (np.fft.fftfreq(size)[None, :] * rx) ** 2))
    a = np.real(np.fft.ifft2(np.fft.fft2(a) * f))
    return a / a.std()


def clapboard():
    """White lapped boards, 8 to a tile; the tile is 0.9 m square."""
    S, N = 512, 8
    row = S // N
    y = np.arange(S) % row / row
    lap = 1 - 0.75 * (1 - y)                       # thicker toward the bottom edge
    h = np.repeat((lap * 7)[:, None], S, 1)
    grain = noise(S, 60, 0.8)
    h += grain * 0.10
    shade = np.ones(S); shade[y < 0.10] = 0.45; shade[(y >= 0.10) & (y < 0.2)] = 0.85
    c = np.repeat(shade[:, None], S, 1) * (0.86 + grain * 0.012 + noise(S, 40, 14) * 0.012)
    for i in range(N):                              # butt joints
        x = int(rng.integers(0, S)); c[i * row:(i + 1) * row, x:x + 1] *= 0.6
    c = np.stack([c * 0.985, c * 0.975, c * 0.94], -1)
    r = np.full((S, S, 1), 0.62) + noise(S, 20, 6)[..., None] * 0.03
    save('clapboard', c, np.concatenate([normal_from(h, 0.5), r], 2), alpha=np.repeat(np.clip(y * 5, 0.35, 1)[:, None], S, 1))


def metal():
    S = 512
    n1, n2 = noise(S, 1, 40), noise(S, 14, 14)
    c = 0.70 + n1 * 0.012 + n2 * 0.02
    r = 0.36 + n1 * 0.03 + n2 * 0.06
    grime = np.clip((noise(S, 22, 22) * 0.6 + noise(S, 3, 3) * 0.5 - 1.25) * 2.2, 0, 1)   # oxide and dirt are not metallic
    col = np.stack([c, c * 1.005, c * 1.01], -1)
    col = col * (1 - grime[..., None]) + np.array([0.34, 0.25, 0.18]) * grime[..., None]
    r = r * (1 - grime) + 0.85 * grime
    save('metal', col, np.concatenate([normal_from(n1 * 0.05 + n2 * 0.25, 0.6), r[..., None]], 2), alpha=1 - grime)


# ---- leaves

def maple_outline():
    half = [(0, 1.0), (0.055, 0.86), (0.13, 0.80), (0.105, 0.70), (0.17, 0.52), (0.33, 0.66), (0.36, 0.60), (0.50, 0.62), (0.47, 0.50),
            (0.56, 0.44), (0.42, 0.33), (0.34, 0.235), (0.47, 0.20), (0.43, 0.13), (0.30, 0.05), (0.13, 0.03), (0.02, 0.06)]
    return [(x, y) for x, y in half] + [(-x, y) for x, y in reversed(half)]


def oak_outline():
    pts = []
    for i in range(41):
        t = i / 40
        w = 0.27 * math.sin(math.pi * min(1, t * 1.02) ** 0.85) * (1 + 0.32 * math.sin(t * math.pi * 9)) + 0.004
        pts.append((w, 0.04 + t * 0.94))
    return pts + [(-x, y) for x, y in reversed(pts)]


def real_leaves():
    d = tex('shrub_03', 'Diffuse', 1024)
    a = tex('shrub_03', 'Alpha', 1024, 'png').convert('L')
    d.putalpha(a)
    # two photographed leaves: tip up, flesh cropped to the blade
    return [d.crop((8, 318, 322, 640)), d.crop((488, 618, 772, 920))]


def leaf(kind, size, seed):
    """One leaf, tip up, stem base at bottom centre. Photographic blade flesh under a drawn outline."""
    r = np.random.default_rng(seed)
    if kind == 'heart':
        im = real_leaves()[seed % 2].resize((size, size), Image.LANCZOS)
        a = arr(im)
    else:
        flesh = real_leaves()[seed % 2]
        w, h = flesh.size
        body = flesh.crop((int(w * .28), int(h * .30), int(w * .72), int(h * .74))).convert('RGB').resize((size, size), Image.LANCZOS)
        S = size * 4
        mask = Image.new('L', (S, S))
        veins = Image.new('L', (S, S))
        dm, dv = ImageDraw.Draw(mask), ImageDraw.Draw(veins)
        base = 0.14
        P = lambda x, y: ((0.5 + x * 0.86) * S, (1 - base - y * (0.97 - base)) * S)
        out = maple_outline() if kind == 'maple' else oak_outline()
        jig = [(x * (1 + r.normal(0, .035)), y + r.normal(0, .008)) for x, y in out]
        dm.polygon([P(*p) for p in jig], fill=255)
        dm.line([P(0, 0.05), ((0.5 + r.normal(0, .03)) * S, 0.995 * S)], fill=255, width=int(S * .014))
        tips = [(0, .96), (.47, .58), (-.47, .58), (.42, .17), (-.42, .17)] if kind == 'maple' else [(0, .95)] + [(s * .2, .2 + .17 * i) for i in range(5) for s in (1, -1)]
        for i, (x, y) in enumerate(tips):
            a0 = (0, .06) if kind == 'maple' else (0, max(.05, y - .14))
            dv.line([P(*a0), P(x, y)], fill=255, width=int(S * .008))
            if kind == 'maple':
                for t in (.4, .6, .78):
                    bx, by = x * t, .06 + (y - .06) * t
                    for s in (1, -1):
                        ang = math.atan2(y - .06, x) + s * .7
                        L = .16 * (1.1 - t)
                        dv.line([P(bx, by), P(bx + math.cos(ang) * L, by + math.sin(ang) * L)], fill=130, width=int(S * .004))
        mask = arr(mask.resize((size, size), Image.LANCZOS))
        veins = arr(veins.filter(ImageFilter.GaussianBlur(S / 400)).resize((size, size), Image.LANCZOS))
        rgb = arr(body)
        rgb = rgb * (1 - 0.35 * veins[..., None]) + veins[..., None] * 0.16
        edge = arr(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(size / 22)))
        rgb *= (0.72 + 0.32 * edge)[..., None]
        a = np.dstack([rgb, mask])
    # Neutral, bright flesh: the tree tints it, and small hue shifts survive the tint.
    lum = a[..., :3].mean(2, keepdims=True)
    a[..., :3] = (lum + (a[..., :3] - lum) * 0.10) / max(1e-3, float((lum[..., 0] * a[..., 3]).sum() / a[..., 3].sum())) * 0.72
    return a


def card(kind, size, seed, count):
    """A twig carrying many overlapping leaves; root at bottom centre."""
    r = np.random.default_rng(seed)
    SS = size * 2
    out = np.zeros((SS, SS, 4), np.float32)
    twig = Image.new('RGBA', (SS, SS)); d = ImageDraw.Draw(twig)
    nodes, segs = [], []
    def grow(x, y, ang, length, w, depth):
        steps = 7
        for i in range(steps):
            nx, ny = x + math.sin(ang) * length / steps, y - math.cos(ang) * length / steps
            segs.append((x, y, nx, ny, max(2, int(w * (1 - i / steps * .6)))))
            x, y = nx, ny
            ang += r.normal(0, .12)
            nodes.append((x, y, ang))
            if depth and i in (1, 3, 4):
                grow(x, y, ang + r.choice([-1, 1]) * r.uniform(.6, 1.1), length * r.uniform(.45, .65), w * .6, depth - 1)
    grow(SS / 2, SS * .99, r.normal(0, .08), SS * .72, SS / 90, 2)
    # fit the twig to the cell, keeping its root at the bottom centre
    kx = .37 * SS / max(abs(n[0] - SS / 2) for n in nodes)
    ky = .84 * SS / max(SS * .99 - n[1] for n in nodes)
    fx, fy = (lambda x: SS / 2 + (x - SS / 2) * kx), (lambda y: SS * .99 - (SS * .99 - y) * ky)
    for x0, y0, x1, y1, w in segs: d.line([(fx(x0), fy(y0)), (fx(x1), fy(y1))], fill=(96, 78, 62, 255), width=w)
    nodes = [(fx(x), fy(y), a) for x, y, a in nodes if fy(y) < SS * .80]
    out[:] = arr(twig)
    lib = [leaf(kind, 220, seed * 10 + k) for k in range(5)]
    order = r.permutation(len(nodes))
    for i in range(count):
        x, y, ang = nodes[order[i % len(nodes)]]
        L = arr(img(lib[r.integers(len(lib))]))
        px = int(SS * r.uniform(.075, .115) * (1.15 if kind == 'maple' else 1))
        im = img(L).resize((max(8, int(px * r.uniform(.5, 1))), max(8, int(px * r.uniform(.6, 1)))), Image.LANCZOS)
        im = im.rotate(-math.degrees(ang + r.uniform(-1.5, 1.5)), expand=True, resample=Image.BICUBIC)
        L = arr(im)
        hh, ww = L.shape[:2]
        x0 = int(x - ww / 2 + math.sin(ang) * px * .3 + r.normal(0, px * 1.1)); y0 = int(y - hh / 2 - math.cos(ang) * px * .3 + r.normal(0, px * 1.1))
        if min(x0, y0) < 4 or max(x0 + ww, y0 + hh) > SS - 4: continue   # never cut a leaf at the cell edge
        sx, sy = max(0, -x0), max(0, -y0)
        ex, ey = min(ww, SS - x0), min(hh, SS - y0)
        if ex <= sx or ey <= sy: continue
        L = L[sy:ey, sx:ex].copy()
        depth = .38 + .62 * i / count                 # early leaves sit deeper in shade
        tint = np.array([1 + r.normal(0, .03), 1 + r.normal(0, .055), 1 + r.normal(0, .03)])
        L[..., :3] *= depth * r.uniform(.85, 1.12) * tint
        dst = out[y0 + sy:y0 + ey, x0 + sx:x0 + ex]
        al = L[..., 3:]
        # soft contact shadow of this leaf on those below
        dst[..., :3] = dst[..., :3] * (1 - al) + L[..., :3] * al
        dst[..., 3:] = np.maximum(dst[..., 3:], al)
    return arr(img(out).resize((size, size), Image.LANCZOS))


def bleed(a, fill):
    """Spread leaf colour under the transparent area so mip levels do not go dark."""
    rgb, al = a[..., :3], a[..., 3:]
    for rad in (2, 6, 20):
        w = blur_wrap(al[..., 0], rad)[..., None]
        c = blur_wrap(rgb * al, rad) / np.maximum(w, 1e-3)
        fill = np.where(w > 0.02, c, fill)
    return np.dstack([rgb * al + fill * (1 - al), al[..., 0]])


def leaves_atlas():
    S = 512
    a = np.zeros((S * 2, S * 2, 4), np.float32)
    cells = [('maple', 3, 250), ('maple', 4, 230), ('oak', 5, 300), ('heart', 6, 250)]
    for i, (k, seed, n) in enumerate(cells):
        y, x = divmod(i, 2)
        a[y * S:(y + 1) * S, x * S:(x + 1) * S] = bleed(card(k, S, seed, n), np.array([.5, .5, .5]))
    img(a).save(f'{OUT}/leafcards.webp', quality=84, method=6, alpha_quality=90)
    # Single fallen leaves
    b = np.zeros((512, 512, 4), np.float32)
    for i, (k, seed) in enumerate([('maple', 21), ('maple', 32), ('oak', 43), ('heart', 54)]):
        y, x = divmod(i, 2)
        b[y * 256:(y + 1) * 256, x * 256:(x + 1) * 256] = bleed(leaf(k, 256, seed), np.array([.5, .5, .5]))
    img(b).save(f'{OUT}/fallen.webp', quality=84, method=6, alpha_quality=90)


def conifer():
    d = tex('fir_tree_01', 'twig_diff', 1024)
    a = tex('fir_tree_01', 'twig_alpha', 1024, 'png').convert('L')
    d.putalpha(a)
    # one full spray (upright, stem at the bottom)
    im = d.crop((300, 395, 665, 800))
    for box in ((225, 0, 365, 14), (290, 0, 365, 60), (325, 235, 365, 405)): im.paste((0, 0, 0, 0), box)  # neighbours in the atlas
    c = Image.new('RGBA', (512, 512))
    im = im.resize((int(im.width * 512 / im.height), 512), Image.LANCZOS)
    c.paste(im, ((512 - im.width) // 2, 0))
    c = arr(c)
    c[..., :3] = np.clip(c[..., :3] * 1.15, 0, 1)
    img(bleed(c, np.array([.2, .24, .14]))).save(f'{OUT}/conifer.webp', quality=84, method=6)


def grass():
    d = tex('grass_medium_01', 'Diffuse', 1024)
    a = tex('grass_medium_01', 'Alpha', 1024, 'png').convert('L')
    d.putalpha(a)
    # photographed tufts along the bottom of the atlas
    cuts = [(205, 765, 510, 905), (590, 770, 800, 880), (235, 910, 505, 1015), (585, 895, 800, 1015)]
    out = np.zeros((128, 1024, 4), np.float32)
    for i, box in enumerate(cuts):
        im = d.crop(box)
        k = min(250 / im.width, 126 / im.height)
        im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
        cell = Image.new('RGBA', (256, 128))
        cell.paste(im, ((256 - im.width) // 2, 128 - im.height))
        out[:, i * 256:(i + 1) * 256] = arr(cell)
    al = out[..., 3:]; mean = (out[..., :3] * al).sum((0, 1)) / al.sum()
    out[..., :3] = out[..., :3] * al + mean * (1 - al)
    img(out).save(f'{OUT}/grasstuft.webp', quality=86, method=6)


# ---- sky

def read_hdr(path):
    f = open(path, 'rb').read()
    p = f.index(b'\n\n') + 2
    e = f.index(b'\n', p)
    t = f[p:e].split(); H, W = int(t[1]), int(t[3]); p = e + 1
    out = np.zeros((H, W, 4), np.uint8)
    for y in range(H):
        p += 4
        for c in range(4):
            x = 0
            while x < W:
                n = f[p]; p += 1
                if n > 128: out[y, x:x + n - 128, c] = f[p]; p += 1; x += n - 128
                else: out[y, x:x + n, c] = np.frombuffer(f, np.uint8, n, p); p += n; x += n
    return out[..., :3].astype(np.float32) * np.exp2(out[..., 3:].astype(np.float32) - 136)


SKY = 'kloofendal_48d_partly_cloudy_puresky'
def sky():
    j = files(SKY)
    big = Image.open(get(j['tonemapped']['url'], SKY + '.jpg')).convert('RGB').resize((4096, 2048), Image.LANCZOS)
    c = arr(big.crop((0, 0, 4096, 1100)))
    img(c).save(f'{OUT}/sky.jpg', quality=80, optimize=True)
    h = read_hdr(get(j['hdri']['1k']['hdr']['url'], SKY + '.hdr'))
    i = np.unravel_index(np.argmax(blur_wrap(h.mean(2)[:512, :512], 3)), (512, 512)), h.mean(2).argmax()
    print('sun at row, col', np.unravel_index(i[1], h.shape[:2]), 'of', h.shape)
    h = h.reshape(128, 4, 256, 4, 3)
    h = np.minimum(h, 6.0).mean((1, 3))             # the sun itself is a real light in the game
    h[65:] = 0                                     # lower half: filled in at run time with ground bounce
    print('sky mean', h[:64].mean((0, 1)))
    np.dstack([h, np.ones(h.shape[:2])]).astype(np.float16).tofile(f'{OUT}/sky.bin')


def skater():
    """Rocketbox Male_Adult_20 (MIT) textures: hoodie recoloured, packed like the rest."""
    base = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Adults/Male_Adult_20/Textures/m027_'
    for part, size in (('body', 1024), ('head', 1024)):
        g = {k: arr(Image.open(get(f'{base}{part}_{k}.tga', f'm027_{part}_{k}.tga')).convert('RGB').resize((size, size), Image.LANCZOS)) for k in ('color', 'normal', 'specular')}
        c = g['color']
        if part == 'body':
            hsv = np.asarray(img(c).convert('HSV')).astype(np.float32) / 255
            yy, xx = np.mgrid[0:size, 0:size] / size
            cloth = (yy < 0.70) & ~((yy < 0.445) & ((xx < 0.315) | (xx > 0.69)))
            cloth |= (yy >= 0.70) & (xx > 0.31) & (xx < 0.69) & ((yy < 0.855) | ((yy < 0.95) & (abs(xx - 0.5) < 0.12)))
            cloth &= hsv[..., 2] < 0.42
            m = np.clip(blur_wrap(cloth.astype(float), 1.5), 0, 1)[..., None]
            lum = c.mean(2, keepdims=True)
            hood = lum * np.array([1.12, 0.90, 1.55]) * 1.35   # deep aubergine
            c = c * (1 - m) + hood * m
        spec = g['specular'].mean(2, keepdims=True)
        rough = np.clip(0.95 - spec * (0.9 if part == 'head' else 0.6), 0.42, 1)
        save('skater_' + part, c, np.concatenate([g['normal'][..., :2], rough], 2), 86)


jobs = {**{k: (lambda k=k: material(k)) for k in MATERIALS}, 'clapboard': clapboard, 'metal': metal, 'leafcards': leaves_atlas,
        'conifer': conifer, 'grasstuft': grass, 'sky': sky, 'skater': skater}
for name, job in jobs.items():
    if not ONLY or name in ONLY:
        job(); print(name, flush=True)

"""The parts of public/assets/ that are drawn by code: road cracks and wildflower heads.
Also cuts three plants out of one of Fuji Drift's sheets (MIT, see THIRD_PARTY_NOTICES.md).

Usage: python3 scripts/drawn-art.py [path to fuji-drift/assets/world]
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
rng = np.random.default_rng(21)
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
def noise(size, r):
    f = np.exp(-2 * math.pi ** 2 * r * r * (np.fft.fftfreq(size)[:, None] ** 2 + np.fft.fftfreq(size)[None, :] ** 2))
    a = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * f))
    return a / a.std()


def cracks():
    """Old asphalt, 8 m to a tile. Red: long cracks. Green: fine crazing. Blue: repair patches."""
    S = 1024
    gy, gx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    def edges(n, warp, seed):
        x, y = gx + warp[0], gy + warp[1]
        d1 = np.full((S, S), 9.0, np.float32); d2 = d1.copy()
        for px, py in np.random.default_rng(seed).random((n, 2)).astype(np.float32):
            dx = x - px; dx -= np.round(dx); dy = y - py; dy -= np.round(dy)
            d = np.sqrt(dx * dx + dy * dy)
            d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
        return (d2 - d1) * S
    fine = [noise(S, 2) * 0.0016 + noise(S, 7) * 0.004 for _ in range(2)]
    big = edges(15, [noise(S, 40) * 0.016 + f for f in fine], 3)
    width = np.clip(1.6 + noise(S, 25) * 1.3, 0.0, 5)
    R = np.clip(1 - big / np.maximum(width * 1.6, 0.01), 0, 1) * np.clip(0.75 + noise(S, 45) * 0.8, 0, 1)
    small = edges(520, fine, 8)
    G = np.clip(1 - small / 2.6, 0, 1) * np.clip(noise(S, 60) * 1.3 - 0.7, 0, 1)
    B = np.zeros((S, S)); r = np.random.default_rng(12)
    ys, xs = np.ogrid[0:S, 0:S]
    for k, (x0, y0) in enumerate([(110, 120), (620, 60), (380, 640), (800, 520)]):  # square-cut repairs with a tar seam
        w, h = r.integers(90, 210), r.integers(70, 260)
        d = np.minimum(np.minimum(xs - x0, x0 + w - xs), np.minimum(ys - y0, y0 + h - ys)) + noise(S, 5) * 0.8
        B = np.where(d > 0, 0.55 + 0.35 * (k % 2), B)
        R = np.where(d > 2, R * 0.12, R); G = np.where(d > 2, 0, G)
        R = np.maximum(R, np.clip(1 - np.abs(d) / 2.4, 0, 1) * 0.8)
    img(np.stack([R, G, B], -1)).save(f'{OUT}/cracks.webp', quality=88, method=6)


def flowers():
    """Eight heads of late-season New England wildflowers: two asters, daisy, black-eyed Susan, two goldenrods, two seed heads."""
    C = 512; out = Image.new('RGBA', (C * 8, C)); r = np.random.default_rng(4)
    for k in range(8):
        im = Image.new('RGBA', (C, C)); d = ImageDraw.Draw(im)
        if k < 4:
            petal = [(140, 104, 196), (168, 120, 206), (240, 238, 236), (238, 172, 28)][k]
            for ring in (0, 1):
                for i in range(17):
                    a = 2 * math.pi * (i + ring * .5) / 17 + r.normal(0, .05); L = C * (.45 - .05 * ring) * (1 + r.normal(0, .06)); w = C * .036
                    t = 0.82 + 0.18 * ring + r.normal(0, .04); col = tuple(int(min(255, c * t)) for c in petal) + (255,)
                    p = lambda s, o: (C / 2 + math.cos(a) * s - math.sin(a) * o, C / 2 + math.sin(a) * s + math.cos(a) * o)
                    d.polygon([p(L * .1, -w * .5), p(L * .6, -w), p(L * .92, -w * .7), p(L, 0), p(L * .92, w * .7), p(L * .6, w), p(L * .1, w * .5)], fill=col)
            for i in range(170):
                a, q, s = r.random() * 6.28, r.random() ** .5 * C * .1, C * .013
                x, y, v = C / 2 + math.cos(a) * q, C / 2 + math.sin(a) * q, int(170 + 70 * r.random()) if k < 3 else int(50 + 40 * r.random())
                d.ellipse([x - s, y - s, x + s, y + s], fill=(v, int(v * .68), 30, 255))
        else:
            gold = k < 6
            d.line([(C / 2, C), (C / 2 + 8, C * .12)], fill=(96, 104, 46, 255) if gold else (150, 122, 78, 255), width=9)
            for i in range(26):
                t = i / 26; y = C * (.12 + .75 * t); s = (-1) ** i; L = C * (.04 + .24 * t * (1 - .35 * t)) * (.8 + .4 * r.random())
                n = 15
                for j in range(n):
                    q = j / n; x = C / 2 + s * L * q; yy = y - L * .30 * math.sin(q * 2.2) + r.normal(0, 5)
                    v = .74 + .26 * r.random(); b = C * (.013 if gold else .010) * (1.1 - .3 * q)
                    col = (int(244 * v), int(206 * v), int(52 * v), 255) if gold else (int(196 * v), int(170 * v), int(124 * v), 255)
                    d.ellipse([x - b, yy - b, x + b, yy + b], fill=col)
        out.paste(im, (k * C, 0))
    out.resize((1024, 128), Image.LANCZOS).save(f'{OUT}/flowers.webp', quality=88, method=6)


def understory(folder):
    """Fern, hydrangea and flowering cushion, side by side."""
    a = Image.open(f'{folder}/understory.webp').convert('RGBA')
    out = Image.new('RGBA', (1536, 512))
    for i, k in enumerate((2, 1, 3)):
        c = a.crop((k % 2 * a.width // 2, k // 2 * a.height // 2, (k % 2 + 1) * a.width // 2, (k // 2 + 1) * a.height // 2))
        c = c.crop(c.getchannel('A').point(lambda v: 255 * (v > 40)).getbbox()); c.thumbnail((500, 500), Image.LANCZOS)
        out.paste(c, (i * 512 + (512 - c.width) // 2, 512 - c.height))
    out.save(f'{OUT}/understory.webp', quality=70, method=6, alpha_quality=60)


if __name__ == '__main__':
    cracks(); flowers()
    if len(sys.argv) > 1: understory(sys.argv[1])

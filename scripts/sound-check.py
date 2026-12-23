"""Measures what scripts/sound-check.cjs rendered: levels, clipping, offset, spectra, joints. Draws spectrograms and writes the demo."""
import glob, json, os, sys, wave
import numpy as np
from scipy import signal

out = sys.argv[1]
RATE = 48000
about = json.load(open(f'{out}/about.json'))
sounds = {os.path.basename(f)[:-4]: np.fromfile(f, '<f4').reshape(-1, 2) for f in sorted(glob.glob(f'{out}/*.f32'))}
db = lambda x: 20 * np.log10(max(1e-9, x))
bad = []

def check(ok, what):
    if not ok:
        bad.append(what)

def spectrum(x):
    f, p = signal.welch(x.mean(1), RATE, nperseg=4096)
    return f, p

def centroid(x):
    f, p = spectrum(x)
    a = np.sqrt(p)
    k = (f > 40) & (f < 16000)
    return (f[k] * a[k]).sum() / a[k].sum()

def bands(x):
    f, p = spectrum(x)
    edges = [40, 120, 250, 500, 1000, 2000, 4000, 8000, 16000]
    e = np.array([p[(f >= a) & (f < b)].sum() for a, b in zip(edges, edges[1:])])
    return 10 * np.log10(e / e.sum() + 1e-9)

print(f"{'sound':18}{'peak dB':>8}{'rms dB':>8}{'offset':>9}{'centre Hz':>10}{'voices':>7}{'cpu %':>7}{'ms/frame':>9}   40 120 250 500 1k 2k 4k 8k (dB of total)")
for n, x in sounds.items():
    body = x[int(.6 * RATE):] if len(x) > RATE else x
    a = about.get(n, {})
    peak, rms = np.abs(x).max(), np.sqrt((body ** 2).mean())
    print(f"{n:18}{db(peak):8.1f}{db(rms):8.1f}{x.mean():9.5f}{centroid(body):10.0f}{a.get('voices', 0):7}{a.get('load', 0) * 100:7.1f}{a.get('frameMs', 0):9.3f}   " + ' '.join(f'{b:.0f}' for b in bands(body)))
    check(np.isfinite(x).all(), f'{n}: not a number')
    check(peak < .97, f'{n}: clips')
    check(abs(x.mean()) < .002, f'{n}: offset')
    check(a.get('voices', 0) <= 24, f'{n}: too many voices')

rolls = [s for s in ('asphalt', 'concrete', 'brick', 'wood', 'grass') if all(f'roll-{s}-{v}' in sounds for v in (2, 4, 7))]
for s in rolls:
    c = [centroid(sounds[f'roll-{s}-{v}'][RATE // 2:]) for v in (2, 4, 7)]
    l = [db(np.sqrt((sounds[f'roll-{s}-{v}'][RATE // 2:] ** 2).mean())) for v in (2, 4, 7)]
    print(f'{s:9} centre at 2, 4, 7 m/s: {c[0]:.0f} {c[1]:.0f} {c[2]:.0f} Hz   level {l[0]:.1f} {l[1]:.1f} {l[2]:.1f} dB')
    check(c[0] < c[1] < c[2], f'{s}: does not brighten with speed')
    check(l[0] < l[1] < l[2], f'{s}: does not get louder with speed')
for i, a in enumerate(rolls):
    for b in rolls[i + 1:]:
        d = np.abs(np.clip(bands(sounds[f'roll-{a}-4'][RATE // 2:]), -40, 0) - np.clip(bands(sounds[f'roll-{b}-4'][RATE // 2:]), -40, 0)).mean()
        check(d > 1.5, f'{a} and {b} sound alike ({d:.1f} dB)')
        print(f'{a} / {b}: {d:.1f} dB apart on average')

for v in (3, 6):
    n = f'joints-{v}'
    if n not in sounds:
        continue
    # clicks: jumps of the envelope; find the spacing at which they best line up with themselves
    x = signal.sosfilt(signal.butter(4, [500, 4500], 'band', fs=RATE, output='sos'), sounds[n].mean(1))[RATE // 2:]
    e = np.sqrt(np.convolve(x ** 2, np.ones(192) / 192, 'same')[::48])
    e = np.diff(np.log(e + 1e-5), prepend=0).clip(0)
    e = np.convolve(e, np.ones(5) / 5, 'same')
    e -= e.mean()
    ac = signal.correlate(e, e, 'full')[len(e) - 1:]
    want = 1.524 / v
    lo, hi = int(want * 700), int(want * 1400)
    lag = (lo + np.argmax(ac[lo:hi])) / 1000
    top = np.sort(np.abs(x))
    print(f'  click over roll: {db(top[-200:].mean() / np.sqrt((x ** 2).mean())):.1f} dB, correlation {ac[int(lag * 1000)] / ac[0]:.2f}')
    print(f'joints at {v} m/s: every {lag * 1000:.0f} ms, wanted {want * 1000:.0f} ms ({about[n]["crossed"]} crossed in 8 s, wanted about {8 * v / 1.524:.0f})')
    check(abs(lag - want) < .04 * want, f'{n}: wrong rhythm')

def write(name, x):
    with wave.open(f'{out}/{name}.wav', 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

def draw(ax, x, title):
    f, t, s = signal.spectrogram(x.mean(1), RATE, nperseg=1024, noverlap=768)
    ax.pcolormesh(t, f[1:], 10 * np.log10(s[1:] + 1e-14), vmin=-115, vmax=-45, shading='auto', cmap='magma', rasterized=True)
    ax.set_yscale('log'); ax.set_ylim(50, 18000); ax.set_title(title, fontsize=9); ax.set_yticks([100, 1000, 10000], ['100', '1k', '10k'])
small = [n for n in ('roll-asphalt-4', 'roll-concrete-4', 'roll-brick-4', 'roll-wood-4', 'roll-grass-4', 'roll-asphalt-7', 'joints-6', 'grind-metal', 'grind-stone', 'grind-slide', 'powerslide', 'tail', 'shots', 'car', 'music', 'place') if n in sounds]
fig = plt.figure(figsize=(17, 16))
grid = fig.add_gridspec(5, 4)
if 'ride-demo' in sounds:
    ax = fig.add_subplot(grid[0, :])
    draw(ax, sounds['ride-demo'], 'ride-demo (Hz over seconds)')
for i, n in enumerate(small):
    draw(fig.add_subplot(grid[1 + i // 4, i % 4]), sounds[n], n)
fig.tight_layout()
fig.savefig(f'{out}/spectrograms.png', dpi=80)
for n in sounds:
    write(n, sounds[n])
if 'ride-demo' in sounds:
    os.system(f'ffmpeg -y -loglevel error -i {out}/ride-demo.wav -b:a 160k {out}/ride-demo.mp3')
    json.dump(about.get('ride-demo', {}).get('log'), open(f'{out}/ride-log.json', 'w'), indent=0)
for f in glob.glob(f'{out}/*.f32'):
    os.remove(f)
print('PROBLEMS\n' + '\n'.join(bad) if bad else 'ok')
sys.exit(bool(bad))

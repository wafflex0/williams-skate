"""Bakes one skateboard push from motion capture into src/motion/pushClip.ts.

Usage: python3 scripts/build-push-clip.py folder-with-134_02.bvh-and-134_08.bvh
Source: subject 134 (Skateboard Motions) of the CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu,
in the BVH conversion by Bruce Hahne. Free for use in research and commercial projects.
The capture is of a goofy rider; it is mirrored to regular, measured from the front ankle and scaled to our legs.
"""
import sys, numpy as np

INCH = 0.056444
LEG = 0.796  # hip joint to ankle of our model
NAMES = 'hx hy hz pYaw pPitch pRoll cYaw cPitch cRoll hYaw hPitch hRoll abF flF elF twF abB flB elB twB fx fy fz fYaw'.split()


def load(path):
    lines = open(path).read().split('\n')
    names, parent, offset, chans, i, cur = [], [], [], [], 0, -1
    while not lines[i].startswith('MOTION'):
        t = lines[i].split()
        if t and t[0] in ('ROOT', 'JOINT', 'End'):
            names.append(t[1] if t[0] != 'End' else names[cur] + '_end')
            parent.append(cur); chans.append([]); offset.append([0, 0, 0]); cur = len(names) - 1
        elif t and t[0] == 'OFFSET': offset[cur] = [float(x) for x in t[1:4]]
        elif t and t[0] == 'CHANNELS': chans[cur] = t[2:]
        elif t and t[0] == '}': cur = parent[cur]
        i += 1
    n, dt = int(lines[i + 1].split()[1]), float(lines[i + 2].split()[2])
    data = np.array([[float(x) for x in l.split()] for l in lines[i + 3:i + 3 + n]])
    P, R, k = np.zeros((n, len(names), 3)), np.zeros((n, len(names), 3, 3)), 0
    for j in range(len(names)):
        r, t = np.tile(np.eye(3), (n, 1, 1)), np.tile(np.array(offset[j], float), (n, 1))
        for c in chans[j]:
            v = data[:, k]; k += 1
            x = 'XYZ'.index(c[0])
            if c.endswith('position'): t[:, x] = v; continue
            a, m, y, z = np.radians(v), np.tile(np.eye(3), (n, 1, 1)), (x + 1) % 3, (x + 2) % 3
            m[:, y, y] = m[:, z, z] = np.cos(a); m[:, y, z] = -np.sin(a); m[:, z, y] = np.sin(a)
            r = r @ m
        if parent[j] < 0: P[:, j], R[:, j] = t, r
        else:
            P[:, j] = P[:, parent[j]] + np.einsum('fij,fj->fi', R[:, parent[j]], t); R[:, j] = R[:, parent[j]] @ r
    return names, P * INCH, R, dt


def euler(R):  # yaw, pitch, roll
    return np.arctan2(R[:, 0, 2], R[:, 2, 2]), np.arcsin(np.clip(-R[:, 1, 2], -1, 1)), np.arctan2(R[:, 1, 0], R[:, 1, 1])


def channels(path, win=30):
    names, P, R, dt = load(path)
    g, n = names.index, len(P)
    v = np.gradient(P[:, 0], dt, axis=0); v[:, 1] = 0
    k = np.hanning(2 * win + 1); k /= k.sum()
    t = np.stack([np.convolve(np.pad(v[:, i], win, 'edge'), k, 'valid') for i in range(3)], 1)
    t /= np.maximum(1e-6, np.linalg.norm(t, axis=1))[:, None]
    # rows: toe side, up, back along the travel; the first is flipped to mirror the rider
    W = np.stack([-np.cross(t, [0, 1, 0]), np.tile([0, 1, 0], (n, 1)), -t], 1)
    S = np.diag([-1., 1, 1])
    pos = lambda j: np.einsum('fij,fj->fi', W, P[:, g(j)])
    rot = lambda j: np.einsum('fij,fjk->fik', W, R[:, g(j)]) @ S
    seg = lambda a, b: np.linalg.norm(P[0, g(a)] - P[0, g(b)])
    scale = LEG / (seg('RightUpLeg', 'RightLeg') + seg('RightLeg', 'RightFoot'))
    front, back = pos('RightFoot'), pos('LeftFoot')
    hip = (.5 * (pos('RightUpLeg') + pos('LeftUpLeg')) - front) * scale
    foot = (back - front) * scale
    Rp, Rc, Rh = rot('Hips'), rot('Spine1'), rot('Head')
    unwrap = lambda a: (a - np.pi / 2 + np.pi) % (2 * np.pi) - np.pi
    p, c, h = euler(Rp), euler(np.einsum('fji,fjk->fik', Rp, Rc)), euler(Rh)

    def arm(side, s):
        u, w = pos(side + 'ForeArm') - pos(side + 'Arm'), pos(side + 'Hand') - pos(side + 'ForeArm')
        u, w = [np.einsum('fji,fj->fi', Rc, x) for x in (u, w)]
        u, w = [x / np.linalg.norm(x, axis=1)[:, None] for x in (u, w)]
        flex, out = np.arctan2(u[:, 2], -u[:, 1]), np.arcsin(np.clip(s * u[:, 0], -1, 1))
        c1, s1, c2, s2 = np.cos(-flex), np.sin(-flex), np.cos(s * out), np.sin(s * out)
        y, z = c1 * w[:, 1] + s1 * w[:, 2], -s1 * w[:, 1] + c1 * w[:, 2]
        x, y = c2 * w[:, 0] + s2 * y, -s2 * w[:, 0] + c2 * y
        return out, flex, np.arccos(np.clip(-y, -1, 1)), np.arctan2(-s * x, z)
    d = pos('RightToeBase') - front
    head = h[1] - 0.45  # the capture's head bone leans forward at rest
    return np.stack([*hip.T, unwrap(p[0]), p[1], p[2], *c, unwrap(h[0]), head, h[2], *arm('Right', 1), *arm('Left', -1),
                     *foot.T, np.arctan2(-d[:, 2], d[:, 0])], 1), dt


if __name__ == '__main__':
    folder, KEYS = sys.argv[1], 26
    # seconds in the clip: foot leaves the deck, touches the ground, leaves it, is back on the deck, settled
    marks = {'134_08': [.07, .29, .50, .84, 1.02], '134_02': [.38, .62, .88, 1.24, 1.42]}
    phase, out = [0, .2, .47, .82, 1], 0
    x = np.linspace(0, 1, KEYS)
    for name, m in marks.items():
        C, dt = channels(f'{folder}/{name}.bvh')
        k = np.hanning(9); k /= k.sum()
        C = np.stack([np.convolve(np.pad(C[:, i], 4, 'edge'), k, 'valid') for i in range(C.shape[1])], 1)
        t = np.interp(x, phase, m) / dt
        out = out + np.stack([np.interp(t, np.arange(len(C)), C[:, i]) for i in range(C.shape[1])], 1) * (.6 if name == '134_08' else .4)
    if '-v' in sys.argv:
        print('ph  ' + ' '.join(f'{n:>6}' for n in NAMES))
        for a, r in zip(x, out): print(f'{a:.2f}' + ' '.join(f'{v:6.2f}' for v in r))
    rows = ',\n'.join('  ' + ','.join(f'{v:.3f}'.replace('0.', '.', 1) if abs(v) < 1 else f'{v:.3f}' for v in r) for r in out)
    open('src/motion/pushClip.ts', 'w').write(f'''// Written by scripts/build-push-clip.py. Do not edit by hand.
// The data used in this project was obtained from mocap.cs.cmu.edu.
// The database was created with funding from NSF EIA-0196217.
/** Channel order of one key. hx..hz and fx..fz: hips and pushing ankle from the front ankle, metres; the rest radians. */
export const pushChannels = {NAMES} as const;
export const pushKeys = {KEYS};
/** Foot on the ground from phase 0.2 to 0.47, back on the deck at 0.82. */
export const pushClip = new Float32Array([
{rows},
]);
''')

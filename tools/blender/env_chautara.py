"""The chautara: a two-step stone resting platform under a broad pipal."""
from __future__ import annotations

import math

CX, CZ = 8.0, -4.0


def add(env, b):
    f = env.Frame(CX, 0, CZ)
    sides = 24 if env.LITE else 40
    # Lower step and the seat ledge (the villagers sit on its top, 0.73 m).
    b.lathe('stone', (0, -0.1, 0), [(7.15, 0), (7.15, 0.42), (7.05, 0.46)], sides, f)
    b.lathe('stone', (0, 0.3, 0), [(5.62, 0), (5.62, 0.38), (5.5, 0.43)], sides, f)
    b.lathe('dirt', (0, 0.72, 0), [(4.3, 0), (3.2, 0.09), (1.5, 0.2)], sides, f, color=(1.3, 1.0, 0.75))

    # Bole: buttressed at the foot, round by head height.
    def lobes(i, t):
        flare = (1.25, 0.8, 0.35, 0.12, 0.05, 0.0)[i]
        return 1 + flare * (0.55 + 0.45 * math.cos(t * 7 + 0.6)) * (0.75 + 0.25 * math.cos(t * 3))

    trunk = [(0, 0.6, 0), (0, 1.25, 0), (0.05, 2.2, 0.02), (0.1, 3.5, 0.05), (0.14, 5.0, 0.08), (0.18, 6.4, 0.1)]
    b.tube('bark', trunk, [1.45, 1.2, 1.02, 0.92, 0.84, 0.72], 28, f, color=(1.05, 0.95, 0.82), lobes=lobes)
    for i in range(7):
        a = 2 * math.pi * i / 7 + 0.3
        c, s = math.cos(a), math.sin(a)
        reach = 5.2 + 1.3 * math.sin(i * 2.1)
        path = [(c * 0.5, 4.4 + 0.25 * (i % 3), s * 0.5), (c * 2.3, 6.1, s * 2.3),
                (c * reach * 0.75, 7.6, s * reach * 0.75), (c * reach, 8.3, s * reach)]
        b.tube('bark', path, [0.42, 0.30, 0.18, 0.08], 7, f, color=(1.0, 0.9, 0.78), cap=False)

    # Quiet scale cues on the ledge: a brass gagri and a clay pot.
    b.lathe('paint', (-4.6, 0.73, 1.6), [(0.10, 0), (0.23, 0.12), (0.25, 0.27), (0.10, 0.42), (0.15, 0.50)], 12, f, color=(0.55, 0.34, 0.08))
    b.lathe('paint', (4.5, 0.73, 1.9), [(0.12, 0), (0.26, 0.16), (0.24, 0.34), (0.13, 0.44)], 12, f, color=(0.38, 0.13, 0.06))

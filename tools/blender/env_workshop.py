#!/usr/bin/env python3
"""The Workshop: a warm timber study in the same mountain, with three stations (web, data, tools).

No lettering anywhere: screens, sheets and spines carry plain shapes, and the skills live in the HTML.

    blender -b --factory-startup --python tools/blender/env_workshop.py -- --width 1280 --samples 48 --views room
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_common as E  # noqa: E402
from env_gallery import Shapes, fabric, lamp, paint, stone, three, wood  # noqa: E402

RNG = random.Random(1618)
HALF = 4.3                     # half width of the room
HEIGHT = 3.7
Y0, Y1 = -7.0, 4.0             # Blender y runs into the room (three.js -z)
BENCH = 0.92                   # top of the long bench
WINDOW = (-0.1, 2.5, 1.05, 2.75)   # y0, y1, z0, z1 in the right wall
STATIONS = ["web", "data", "tools"]


def stops() -> list[tuple[tuple, tuple]]:
    """Camera (position, target) in three.js space: the establishing view, then one per station."""
    return [(three(0.3, -5.7, 2.35), three(-0.1, 2.0, 1.2)),
            (three(-1.0, 0.35, 2.05), three(-1.7, 3.3, 1.12)),
            (three(1.1, 0.0, 2.05), three(2.55, 3.8, 1.65)),
            (three(-0.7, -2.9, 2.15), three(-3.7, -0.1, 1.2))]


def kiri_spot(n: int) -> tuple[float, float, float]:
    return [three(0.9, -1.4, 0.75), three(-0.2, 2.45, 1.25), three(3.0, 2.9, 1.1), three(-2.55, 0.35, 1.2)][n]


def anchor_points() -> dict:
    return {"anchor_station_web": three(-1.7, 3.2, 1.2), "anchor_station_data": three(2.55, 3.7, 1.5),
            "anchor_station_tools": three(-3.5, -0.4, 1.1)}


# --------------------------------------------------------------------------------------- materials

def make_materials() -> dict:
    books = [(0.24, 0.045, 0.03), (0.03, 0.09, 0.13), (0.06, 0.12, 0.055), (0.35, 0.2, 0.05), (0.5, 0.44, 0.32),
             (0.12, 0.035, 0.08), (0.2, 0.1, 0.045), (0.07, 0.07, 0.08)]
    return {
        "wall": stone("study_wall", "rustic_stone_wall_02_diff.jpg", (0.95, 0.84, 0.7), 2.4),
        "floor": [wood(f"floor_plank_{i}", tint, 1.2 + 0.3 * i, 0.42)
                  for i, tint in enumerate([(0.5, 0.3, 0.18), (0.62, 0.38, 0.22), (0.42, 0.25, 0.15)])],
        "ceiling": wood("ceiling_boards", (0.55, 0.34, 0.2), 1.6, 0.7),
        "timber": wood("study_timber", (0.62, 0.34, 0.2)),
        "carved": wood("study_carved", (0.95, 0.52, 0.28), 0.9, 0.42),
        "bench": wood("bench_top", (1.5, 0.95, 0.55), 1.1, 0.35),
        "books": [paint(f"book_{i}", c, 0.7) for i, c in enumerate(books)],
        "brass": paint("study_brass", (0.62, 0.4, 0.14), 0.32, 1.0),
        "copper": paint("study_copper", (0.68, 0.28, 0.14), 0.35, 1.0),
        "steel": paint("study_steel", (0.42, 0.44, 0.47), 0.34, 1.0),
        "dark": paint("study_dark", (0.016, 0.017, 0.02), 0.42),
        "paper": paint("study_paper", (0.72, 0.68, 0.58), 0.85),
        "ink": paint("study_ink", (0.045, 0.05, 0.065), 0.8),
        "red": paint("study_red", (0.55, 0.035, 0.02), 0.6),
        "blue": paint("study_blue", (0.03, 0.14, 0.4), 0.5),
        "teal": paint("study_teal", (0.015, 0.3, 0.3), 0.4),
        "amber": paint("study_amber", (0.8, 0.33, 0.02), 0.4),
        "screen": paint("laptop_screen", (0.02, 0.045, 0.075), 0.2, 0.0, 1.0),
        "code_a": paint("code_teal", (0.12, 0.75, 0.68), 0.4, 0.0, 1.2),
        "code_b": paint("code_warm", (0.95, 0.62, 0.28), 0.4, 0.0, 1.2),
        "code_c": paint("code_pale", (0.55, 0.65, 0.8), 0.4, 0.0, 1.0),
        "pcb": paint("study_pcb", (0.006, 0.07, 0.045), 0.4),
        "led": paint("study_led", (0.05, 0.8, 0.5), 0.4, 0.0, 3.0),
        "cork": fabric("pin_cloth", "hessian_230_diff.jpg", (0.52, 0.34, 0.2), 0.3),
        "rug": fabric("rug_red", "rough_linen_diff.jpg", (0.17, 0.05, 0.04), 0.22),
        "rug_edge": fabric("rug_cream", "rough_linen_diff.jpg", (0.34, 0.25, 0.15), 0.2),
        "clay": paint("clay_pot", (0.35, 0.12, 0.06), 0.75),
        "leaf": paint("plant_leaf", (0.05, 0.19, 0.03), 0.65),
        "glow": paint("lamp_warm", (1.0, 0.62, 0.3), 0.5, 0.0, 11.0),
        "sky": paint("window_sky", (0.5, 0.68, 0.95), 1.0, 0.0, 1.5),
        "peak": paint("window_peak", (0.78, 0.8, 0.9), 1.0, 0.0, 1.5),
        "ridge_far": paint("window_ridge_far", (0.2, 0.3, 0.46), 1.0, 0.0, 1.1),
        "ridge_near": paint("window_ridge_near", (0.07, 0.14, 0.12), 1.0, 0.0, 1.0),
    }


# --------------------------------------------------------------------------------------- room

def room(b: Shapes, back: Shapes, left: Shapes, m) -> None:
    """The back and left walls go to their own builders: the stations look at them closely."""
    x = -HALF
    while x < HALF - 0.05:     # floor planks run into the room
        width = min(RNG.choice((0.26, 0.32, 0.38)), HALF - x)
        y = Y0 - RNG.uniform(0, 1.5)
        while y < Y1:
            length = RNG.uniform(1.6, 3.4)
            lo, hi = max(y, Y0), min(y + length, Y1)
            if hi - lo > 0.05:
                b.cube(RNG.choice(m["floor"]), (x + width / 2, (lo + hi) / 2, -0.04), (width - 0.008, hi - lo - 0.008, 0.08))
            y += length
        x += width
    b.cube(m["timber"], (0, (Y0 + Y1) / 2, -0.1), (HALF * 2, Y1 - Y0, 0.03))
    back.cube(m["wall"], (0, Y1 + 0.2, HEIGHT / 2), (HALF * 2 + 0.8, 0.4, HEIGHT))
    b.cube(m["wall"], (0, Y0 - 0.2, HEIGHT / 2), (HALF * 2 + 0.8, 0.4, HEIGHT))
    left.cube(m["wall"], (-HALF - 0.2, (Y0 + Y1) / 2, HEIGHT / 2), (0.4, Y1 - Y0, HEIGHT))
    y0, y1, z0, z1 = WINDOW
    right = HALF + 0.2
    b.cube(m["wall"], (right, (Y0 + y0) / 2, HEIGHT / 2), (0.4, y0 - Y0, HEIGHT))
    b.cube(m["wall"], (right, (y1 + Y1) / 2, HEIGHT / 2), (0.4, Y1 - y1, HEIGHT))
    b.cube(m["wall"], (right, (y0 + y1) / 2, z0 / 2), (0.4, y1 - y0, z0))
    b.cube(m["wall"], (right, (y0 + y1) / 2, (z1 + HEIGHT) / 2), (0.4, y1 - y0, HEIGHT - z1))
    b.cube(m["ceiling"], (0, (Y0 + Y1) / 2, HEIGHT + 0.06), (HALF * 2 + 0.8, Y1 - Y0, 0.12))
    for y in (-4.6, -2.4, -0.2, 2.0):
        b.cube(m["timber"], (0, y, HEIGHT - 0.12), (HALF * 2, 0.2, 0.24))
        for side in (-1, 1):
            b.cube(m["timber"], (side * (HALF - 0.09), y, HEIGHT / 2), (0.18, 0.2, HEIGHT))
            b.rod(m["carved"], (side * (HALF - 0.12), y, HEIGHT - 0.85), (side * (HALF - 0.8), y, HEIGHT - 0.2), 0.06, 6)
    for k in range(11):    # ceiling joists
        b.cube(m["carved"], (-HALF + 0.4 + 0.78 * k, (Y0 + Y1) / 2, HEIGHT - 0.01), (0.09, Y1 - Y0, 0.08))
    b.cube(m["timber"], (0, Y1 - 0.04, 0.09), (HALF * 2, 0.08, 0.18))
    b.cube(m["timber"], (0, Y1 - 0.06, HEIGHT - 0.5), (HALF * 2, 0.12, 0.16))
    for x in (-HALF + 0.1, 1.15):
        b.cube(m["timber"], (x, Y1 - 0.07, HEIGHT / 2), (0.16, 0.14, HEIGHT))


def window(b: Shapes, m) -> None:
    y0, y1, z0, z1 = WINDOW
    mid, width = (y0 + y1) / 2, y1 - y0
    # the view: sky, a snow peak and two ridges, each a flat card a little nearer
    b.cube(m["sky"], (HALF + 0.62, mid, 1.9), (0.02, width + 1.4, 2.6))

    def ridge(mat, x, points):
        pts = [(x, y0 - 0.5, 0.6)] + [(x, y0 + width * u, z) for u, z in points] + [(x, y1 + 0.5, 0.6)]
        b.poly(mat, pts, [tuple(range(len(pts)))])

    ridge(m["peak"], HALF + 0.58, [(-0.2, 1.5), (0.25, 1.85), (0.52, 2.42), (0.64, 2.2), (0.75, 2.28), (1.2, 1.6)])
    ridge(m["ridge_far"], HALF + 0.54, [(-0.2, 1.9), (0.12, 2.0), (0.4, 1.55), (0.72, 1.82), (0.95, 1.62), (1.2, 1.9)])
    ridge(m["ridge_near"], HALF + 0.5, [(-0.2, 1.3), (0.2, 1.52), (0.5, 1.32), (0.8, 1.45), (1.2, 1.22)])
    for z in (z0, z1):
        b.cube(m["carved"], (HALF - 0.02, mid, z), (0.2, width + 0.26, 0.12))
    for y in (y0, mid, y1):
        b.cube(m["carved"], (HALF, y, (z0 + z1) / 2), (0.1, 0.1 if y != mid else 0.06, z1 - z0))
    b.cube(m["timber"], (HALF, mid, z0 + (z1 - z0) * 0.62), (0.08, width, 0.05))
    b.cube(m["bench"], (HALF - 0.17, mid, z0 - 0.03), (0.36, width + 0.3, 0.06))   # sill


# --------------------------------------------------------------------------------------- furniture

def table(b: Shapes, m, x, y, width, depth, top, turn=0.0) -> None:
    keep, b.matrix = b.matrix, b.matrix @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z")
    for k in range(3):
        b.cube(m["bench"], (0, (k - 1) * depth / 3, top - 0.04), (width, depth / 3 - 0.006, 0.08))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cube(m["timber"], (sx * (width / 2 - 0.1), sy * (depth / 2 - 0.09), (top - 0.08) / 2), (0.1, 0.1, top - 0.08))
        b.cube(m["timber"], (sx * (width / 2 - 0.1), 0, 0.18), (0.07, depth - 0.2, 0.07))
    b.cube(m["timber"], (0, depth / 2 - 0.09, 0.3), (width - 0.2, 0.05, 0.22))
    b.cube(m["carved"], (0, -depth / 2 + 0.06, top - 0.15), (width - 0.24, 0.04, 0.12))
    b.matrix = keep


def stool(b: Shapes, m, x, y) -> None:
    b.lathe(m["carved"], [(0, 0.56), (0.2, 0.56), (0.22, 0.59), (0.2, 0.62), (0, 0.62)], (x, y, 0), 20)
    for k in range(4):
        a = math.pi / 4 + math.pi / 2 * k
        b.rod(m["timber"], (x + 0.2 * math.cos(a), y + 0.2 * math.sin(a), 0), (x + 0.12 * math.cos(a), y + 0.12 * math.sin(a), 0.57), 0.025, 8)
    b.ring(m["timber"], (x, y, 0.22), 0.16, 0.016, Matrix.Rotation(math.pi / 2, 4, "X"), 24, 6)


def book_row(b: Shapes, m, x, y0, y1, z, depth, along_y=True) -> None:
    """Books standing on a shelf that runs along y (spines facing +x) with gaps, leans and small stacks."""
    y = y0
    while y < y1 - 0.08:
        roll = RNG.random()
        if roll < 0.07:       # a stack lying flat
            for k in range(RNG.randint(2, 4)):
                b.cube(RNG.choice(m["books"]), (x, y + 0.11, z + 0.022 + 0.044 * k), (depth * RNG.uniform(0.75, 0.95), RNG.uniform(0.17, 0.22), 0.042))
            y += 0.27
        elif roll < 0.12:     # a gap, with a pot or a box
            if RNG.random() < 0.5:
                b.lathe(m["clay"], [(0, 0), (0.05, 0), (0.08, 0.07), (0.045, 0.15), (0.055, 0.18)], (x, y + 0.11, z), 14)
            else:
                b.cube(m["carved"], (x, y + 0.11, z + 0.06), (depth * 0.8, 0.16, 0.12))
            y += 0.24
        else:
            width, height = RNG.uniform(0.032, 0.07), RNG.uniform(0.21, 0.33)
            lean = RNG.uniform(0.12, 0.24) if RNG.random() < 0.05 else 0.0
            cover = RNG.choice(m["books"])
            front = x + RNG.uniform(-0.02, 0.01)
            b.cube(cover, (front, y + width / 2 + lean * 0.1, z + height / 2), (depth * 0.82, width, height), (lean, 0, 0))
            if not lean:
                for band in (0.8, 0.2):
                    b.cube(m["brass" if band > 0.5 else "paper"], (front + depth * 0.41, y + width / 2, z + height * band), (0.004, width * 0.8, 0.012))
            y += width + 0.004 + lean * 0.22


def shelves(b: Shapes, m) -> None:
    """The tall bookcase on the left wall."""
    x, y0, y1 = -HALF + 0.2, 0.7, 3.65
    levels = [0.12, 0.62, 1.12, 1.62, 2.12, 2.62]
    for y in (y0, (y0 + y1) / 2, y1):
        b.cube(m["timber"], (x, y, 1.5), (0.38, 0.07, 3.0))
    for z in levels:
        b.cube(m["timber"], (x, (y0 + y1) / 2, z - 0.025), (0.4, y1 - y0, 0.05))
    b.cube(m["carved"], (x + 0.02, (y0 + y1) / 2, 3.04), (0.46, y1 - y0 + 0.16, 0.1))
    for z in levels:
        for lo, hi in ((y0 + 0.05, (y0 + y1) / 2 - 0.05), ((y0 + y1) / 2 + 0.05, y1 - 0.05)):
            book_row(b, m, x + 0.02, lo, hi, z, 0.3)


def pegboard(b: Shapes, m) -> None:
    """Hand tools hung on the left wall above the side table."""
    x = -HALF + 0.05
    b.cube(m["carved"], (x, -0.5, 1.85), (0.05, 1.9, 1.05))
    for dz in (-0.55, 0.55):
        b.cube(m["timber"], (x + 0.02, -0.5, 1.85 + dz), (0.09, 2.0, 0.07))
    x += 0.07
    for k, y in enumerate((-1.3, -1.15, -1.0, -0.85)):   # screwdrivers
        b.rod(m[("red", "blue", "amber", "dark")[k]], (x, y, 1.98), (x, y, 2.18), 0.028, 10)
        b.rod(m["steel"], (x, y, 1.75 - 0.03 * k), (x, y, 1.98), 0.009, 8)
    b.rod(m["timber"], (x, -0.55, 1.6), (x, -0.55, 2.12), 0.024)   # hammer
    b.cube(m["steel"], (x, -0.55, 2.15), (0.06, 0.2, 0.08))
    for side in (-1, 1):                                            # pliers
        b.rod(m["red"], (x, -0.25 + side * 0.07, 1.62), (x, -0.25, 1.9), 0.016)
        b.rod(m["steel"], (x, -0.25, 1.9), (x, -0.25 - side * 0.035, 2.08), 0.012)
    b.ring(m["copper"], (x, 0.08, 1.95), 0.13, 0.022, Matrix.Rotation(math.pi / 2, 4, "Z"))   # coil
    b.ring(m["copper"], (x + 0.02, 0.09, 1.93), 0.12, 0.018, Matrix.Rotation(math.pi / 2, 4, "Z"))
    b.cube(m["steel"], (x, 0.33, 1.85), (0.012, 0.06, 0.6))         # rule
    for k in range(14):
        b.cube(m["ink"], (x + 0.008, 0.31, 1.58 + 0.041 * k), (0.002, 0.025, 0.006))
    for k in range(5):                                              # spanners
        y = -1.25 + 0.17 * k
        b.rod(m["steel"], (x, y, 1.38 + 0.02 * k), (x, y, 1.62), 0.014, 8)
        b.ring(m["steel"], (x, y, 1.36 + 0.02 * k), 0.03, 0.01, Matrix.Rotation(math.pi / 2, 4, "Z"), 16, 6)


# --------------------------------------------------------------------------------------- objects

def sheet(s: Shapes, m, x, y, z, w, h, turn=0.0) -> None:
    """A loose sheet lying flat, with a sketch of boxes and links."""
    keep, s.matrix = s.matrix, s.matrix @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")
    s.cube(m["paper"], (0, 0, 0), (w, h, 0.004))
    spots = [(-w * 0.27, h * 0.22), (w * 0.22, h * 0.14), (-w * 0.08, -h * 0.24)]
    for sx, sy in spots:
        for dx, dy, bw, bh in ((0, 0.04, 0.1, 0.008), (0, -0.04, 0.1, 0.008), (0.05, 0, 0.008, 0.08), (-0.05, 0, 0.008, 0.08)):
            s.cube(m["ink"], (sx + dx * w * 2.4, sy + dy * h * 1.6, 0.003), (bw * w * 2.4 if bw > bh else 0.007, bh * h * 1.6 if bh > bw else 0.007, 0.0015))
    for (ax, ay), (bx, by) in zip(spots, spots[1:]):
        s.rod(m["blue"], (ax, ay, 0.003), (bx, by, 0.003), 0.003, 5)
    s.matrix = keep


def laptop(s: Shapes, m) -> None:
    s.cube(m["steel"], (0, 0, 0.012), (0.66, 0.44, 0.024))
    s.cube(m["dark"], (0, 0.05, 0.026), (0.58, 0.24, 0.004))
    for row in range(5):
        for col in range(14):
            s.cube(m["steel"], (-0.26 + 0.04 * col, -0.04 + 0.044 * row, 0.03), (0.03, 0.032, 0.004))
    s.cube(m["dark"], (0, -0.14, 0.026), (0.18, 0.1, 0.003))
    keep, s.matrix = s.matrix, s.matrix @ Matrix.Translation((0, 0.22, 0.024)) @ Matrix.Rotation(-0.24, 4, "X")
    s.cube(m["steel"], (0, 0.008, 0.215), (0.66, 0.016, 0.43))
    s.cube(m["screen"], (0, -0.002, 0.22), (0.62, 0.004, 0.38))
    # an editor and a page preview, drawn as bars
    z, indent = 0.375, 0
    for k in range(11):
        indent = max(0, min(3, indent + RNG.choice((-1, 0, 1))))
        x = -0.28 + 0.028 * indent
        for _ in range(RNG.randint(1, 3)):
            w = RNG.uniform(0.025, 0.08)
            if x + w > 0.04:
                break
            s.cube(m[RNG.choice(("code_a", "code_b", "code_c", "code_c"))], (x + w / 2, -0.006, z), (w, 0.002, 0.011))
            x += w + 0.012
        z -= 0.03
    s.cube(m["code_c"], (0.185, -0.006, 0.36), (0.22, 0.002, 0.04))
    for k in range(3):
        s.cube(m["code_a"], (0.11 + 0.075 * k, -0.006, 0.26), (0.062, 0.002, 0.11))
    s.cube(m["code_b"], (0.14, -0.006, 0.14), (0.12, 0.002, 0.035))
    s.matrix = keep


def board(s: Shapes, m) -> None:
    """A small prototype board: chips, headers, a lit indicator and jumper wires."""
    s.cube(m["pcb"], (0, 0, 0.02), (0.36, 0.24, 0.018))
    s.cube(m["dark"], (-0.05, 0.01, 0.042), (0.09, 0.09, 0.026))
    s.cube(m["steel"], (0.15, 0.03, 0.055), (0.07, 0.08, 0.05))
    for y in (-0.1, 0.1):
        for k in range(14):
            s.cube(m["brass"], (-0.14 + 0.021 * k, y, 0.045), (0.008, 0.008, 0.032))
    for _ in range(30):
        s.cube(m[RNG.choice(("dark", "steel", "brass"))], (RNG.uniform(-0.16, 0.1), RNG.uniform(-0.08, 0.08), 0.033), (0.018, 0.01, 0.01))
    s.ball(m["led"], (0.08, -0.06, 0.04), 0.011, 8)
    for k, mat in enumerate(("red", "blue", "amber", "dark")):
        x = -0.12 + 0.03 * k
        s.wire(m[mat], [(x, 0.1, 0.06), (x - 0.04, 0.17, 0.12), (x - 0.1 + 0.02 * k, 0.22, 0.015)], 0.006, 6)


def desk_lamp(s: Shapes, m, base: Vector, head: Vector) -> None:
    elbow = (base + head) / 2 + Vector((0, 0.08, 0.3))
    s.lathe(m["dark"], [(0, 0), (0.11, 0), (0.1, 0.025), (0.03, 0.04)], base, 20)
    s.rod(m["brass"], base + Vector((0, 0, 0.03)), elbow, 0.014)
    s.rod(m["brass"], elbow, head, 0.012)
    s.ball(m["brass"], elbow, 0.025, 10)
    s.lathe(m["dark"], [(0.13, -0.09), (0.11, -0.02), (0.06, 0.04), (0, 0.055)], head, 22)
    s.ball(m["glow"], head + Vector((0, 0, -0.055)), 0.045, 12)


def mug(s: Shapes, m, x, y, z, mat) -> None:
    s.lathe(m[mat], [(0, 0), (0.045, 0), (0.05, 0.1), (0.043, 0.1), (0.04, 0.015), (0, 0.015)], (x, y, z), 18)
    s.ring(m[mat], (x + 0.062, y, z + 0.052), 0.028, 0.009, None, 18, 6)


def web_bench(s: Shapes, m) -> None:
    keep = s.matrix
    s.matrix = keep @ Matrix.Translation((-1.85, 3.12, BENCH)) @ Matrix.Rotation(0.08, 4, "Z")
    laptop(s, m)
    s.matrix = keep
    s.matrix = keep @ Matrix.Translation((-1.0, 2.98, BENCH)) @ Matrix.Rotation(-0.25, 4, "Z")
    board(s, m)
    s.matrix = keep
    # an open notebook
    s.cube(m["books"][0], (-2.68, 3.0, BENCH + 0.008), (0.5, 0.34, 0.016), (0, 0, 0.18))
    for side in (-1, 1):
        keep_m, s.matrix = s.matrix, s.matrix @ Matrix.Translation((-2.68, 3.0, BENCH + 0.02)) @ Matrix.Rotation(0.18, 4, "Z")
        s.cube(m["paper"], (side * 0.118, 0, 0), (0.228, 0.31, 0.012))
        for k in range(8):
            w = RNG.uniform(0.09, 0.17)
            s.cube(m["ink"], (side * 0.118 - 0.085 + w / 2, 0.11 - 0.032 * k, 0.007), (w, 0.007, 0.001))
        s.matrix = keep_m
    s.rod(m["blue"], (-2.5, 2.86, BENCH + 0.045), (-2.34, 3.02, BENCH + 0.045), 0.009)
    desk_lamp(s, m, Vector((-3.05, 3.5, BENCH)), Vector((-2.55, 3.2, BENCH + 0.58)))
    mug(s, m, -1.35, 3.2, BENCH, "clay")
    for k in range(4):
        s.cube(m["books"][(k * 3 + 1) % 8], (-0.25, 3.4, BENCH + 0.03 + 0.058 * k), (0.4 - 0.025 * k, 0.28, 0.055), (0, 0, 0.12 - 0.09 * k))
    sheet(s, m, -0.35, 2.95, BENCH + 0.004, 0.34, 0.26, 0.3)
    sheet(s, m, -0.48, 3.02, BENCH + 0.01, 0.3, 0.24, -0.15)
    s.lathe(m["clay"], [(0, 0), (0.055, 0), (0.065, 0.13), (0.055, 0.13)], (0.3, 3.42, BENCH), 16)
    for k, mat in enumerate(("red", "blue", "amber", "teal", "ink")):
        dx, dy = 0.03 * math.cos(k * 1.4), 0.03 * math.sin(k * 1.4)
        s.rod(m[mat], (0.3 + dx * 0.5, 3.42 + dy * 0.5, BENCH + 0.02), (0.3 + dx * 2.0, 3.42 + dy * 2.0, BENCH + 0.28), 0.007, 6)
    # shelf above the bench, with a few books
    s.cube(m["timber"], (-2.1, 3.84, 2.3), (2.4, 0.3, 0.05))
    for x in (-3.15, -1.05):
        s.rod(m["carved"], (x, 3.98, 2.0), (x, 3.72, 2.28), 0.025, 6)
    x = -3.2
    while x < -1.3:
        w, h = RNG.uniform(0.04, 0.08), RNG.uniform(0.2, 0.31)
        s.cube(RNG.choice(m["books"]), (x + w / 2, 3.84, 2.325 + h / 2), (w, 0.23, h))
        x += w + 0.005
    s.lathe(m["clay"], [(0, 0), (0.07, 0), (0.1, 0.08), (0.06, 0.18), (0.07, 0.21)], (-1.0, 3.84, 2.325), 16)


def diagram_wall(s: Shapes, m) -> None:
    """Pinned sheets of shapes, joined by red thread."""
    y = Y1 - 0.04
    s.cube(m["cork"], (2.65, y, 2.02), (2.6, 0.04, 1.5))
    for z in (1.25, 2.79):
        s.cube(m["carved"], (2.65, y - 0.02, z), (2.72, 0.07, 0.08))
    for x in (1.33, 3.97):
        s.cube(m["carved"], (x, y - 0.02, 2.02), (0.08, 0.07, 1.6))
    y -= 0.03
    cards = [(1.82, 2.42, 0.62, 0.48, "nodes"), (2.68, 2.46, 0.7, 0.46, "bars"), (3.52, 2.36, 0.6, 0.56, "dots"),
             (1.9, 1.74, 0.66, 0.5, "dots"), (2.72, 1.78, 0.52, 0.6, "tree"), (3.44, 1.66, 0.7, 0.44, "line")]
    pins = []
    for k, (x, z, w, h, kind) in enumerate(cards):
        layer = y - 0.004 * (k % 3)
        s.cube(m["paper"], (x, layer, z), (w, 0.006, h))
        f = layer - 0.006
        pins.append(Vector((x, f - 0.012, z + h / 2 - 0.045)))
        s.ball(m["red" if k % 2 else "brass"], pins[-1], 0.018, 8)
        if kind == "bars":
            for i in range(7):
                tall = h * (0.18 + 0.5 * RNG.random())
                s.cube(m["teal" if i % 3 else "amber"], (x - w * 0.36 + w * 0.12 * i, f, z - h * 0.34 + tall / 2), (w * 0.08, 0.004, tall))
            s.cube(m["ink"], (x, f, z - h * 0.36), (w * 0.84, 0.004, 0.008))
        elif kind == "dots":
            for i in range(34):
                two = i % 2
                s.ball(m["blue" if two else "amber"], (x + RNG.gauss(0.1 if two else -0.1, 0.06) * w, f,
                                                       z + RNG.gauss(0.08 if two else -0.1, 0.07) * h), 0.012, 6)
            s.rod(m["ink"], (x - w * 0.3, f, z + h * 0.25), (x + w * 0.3, f, z - h * 0.3), 0.004, 5)
        elif kind == "line":
            pts = [(x - w * 0.4 + w * 0.08 * i, f, z - h * 0.2 + h * 0.025 * i + h * 0.1 * math.sin(i * 1.3)) for i in range(11)]
            s.wire(m["blue"], pts[:8], 0.007, 6)
            s.wire(m["amber"], pts[7:], 0.007, 6)
            s.cube(m["ink"], (x, f, z - h * 0.36), (w * 0.86, 0.004, 0.008))
        else:
            layers = [3, 4, 2] if kind == "nodes" else [1, 2, 4]
            pts = []
            for c, count in enumerate(layers):
                if kind == "nodes":
                    pts.append([(x + w * 0.3 * (c - 1), f, z + h * 0.2 * (i - (count - 1) / 2) - 0.02) for i in range(count)])
                else:
                    pts.append([(x + w * 0.22 * (i - (count - 1) / 2), f, z + h * 0.22 * (1 - c)) for i in range(count)])
            for a, b in zip(pts, pts[1:]):
                for p in a:
                    for q in b:
                        s.rod(m["ink"], p, q, 0.0025, 4)
            for column in pts:
                for p in column:
                    s.ball(m["teal"], p, 0.026, 10)
    for a, b in ((0, 1), (1, 4), (4, 3), (1, 2), (2, 5)):
        s.rod(m["red"], pins[a], pins[b], 0.004, 5)


def data_desk(s: Shapes, m) -> None:
    top = 0.82
    # a tablet on a stand showing a chart
    keep = s.matrix
    s.matrix = keep @ Matrix.Translation((2.15, 3.5, top)) @ Matrix.Rotation(0.18, 4, "Z") @ Matrix.Rotation(-0.25, 4, "X")
    s.cube(m["dark"], (0, 0, 0.19), (0.5, 0.025, 0.36))
    s.cube(m["screen"], (0, -0.015, 0.19), (0.46, 0.004, 0.32))
    for i in range(8):
        tall = 0.05 + 0.2 * abs(math.sin(i * 0.8 + 0.5))
        s.cube(m["code_a" if i % 3 else "code_b"], (-0.17 + 0.05 * i, -0.019, 0.06 + tall / 2), (0.032, 0.002, tall))
    s.matrix = keep
    # a wire model of a point cloud on a wooden base
    s.cube(m["carved"], (3.2, 3.3, top + 0.02), (0.5, 0.36, 0.04))
    for k in range(40):
        two = k % 2
        p = Vector((3.2 + (0.09 if two else -0.09) + RNG.gauss(0, 0.05), 3.3 + RNG.gauss(0, 0.07),
                    top + 0.2 + (0.08 if two else -0.04) + RNG.gauss(0, 0.045)))
        s.rod(m["steel"], (p.x, p.y, top + 0.04), p, 0.0022, 5)
        s.ball(m["amber" if two else "teal"], p, 0.018, 8)
    for k, (x, y, turn) in enumerate([(2.55, 3.05, 0.2), (2.75, 3.18, -0.25), (1.75, 3.08, -0.1), (3.65, 3.05, 0.35)]):
        sheet(s, m, x, y, top + 0.004 + 0.006 * k, 0.34, 0.25, turn)
    s.rod(m["amber"], (2.42, 2.9, top + 0.03), (2.62, 2.95, top + 0.03), 0.009)
    mug(s, m, 1.65, 3.45, top, "blue")
    for k in range(3):
        s.cube(m["books"][k + 2], (3.8, 3.5, top + 0.032 + 0.06 * k), (0.3, 0.24, 0.056), (0, 0, -0.1 * k))


def tool_table(s: Shapes, m) -> None:
    top = 0.88
    keep = s.matrix
    s.matrix = keep @ Matrix.Translation((-3.55, -0.2, top)) @ Matrix.Rotation(1.25, 4, "Z")
    board(s, m)
    s.matrix = keep
    # a half-built wooden frame prototype
    base = Vector((-3.6, -0.95, top))
    corners = [base + Vector((dx, dy, 0.02)) for dx, dy in ((-0.18, -0.2), (0.18, -0.2), (0.18, 0.2), (-0.18, 0.2))]
    for a, b in zip(corners, corners[1:] + corners[:1]):
        s.rod(m["carved"], a, b, 0.018, 8)
    apex = base + Vector((0, 0, 0.36))
    for c in corners:
        s.rod(m["carved"], c, apex, 0.013, 8)
        s.ball(m["brass"], c, 0.025, 8)
    s.ball(m["brass"], apex, 0.028, 10)
    # soldering stand and iron
    s.cube(m["dark"], (-3.8, 0.45, top + 0.025), (0.16, 0.22, 0.05))
    s.wire(m["steel"], [(-3.8, 0.42, top + 0.05), (-3.75, 0.45, top + 0.14), (-3.68, 0.48, top + 0.16)], 0.014, 8)
    s.rod(m["blue"], (-3.82, 0.4, top + 0.09), (-3.7, 0.47, top + 0.17), 0.022)
    # calipers, a screwdriver and a parts tray
    s.cube(m["steel"], (-3.2, -0.5, top + 0.008), (0.035, 0.42, 0.012), (0, 0, 0.5))
    s.rod(m["red"], (-3.28, 0.1, top + 0.028), (-3.14, 0.2, top + 0.028), 0.027)
    s.rod(m["steel"], (-3.14, 0.2, top + 0.028), (-2.98, 0.31, top + 0.028), 0.008)
    for i in range(3):
        for j in range(2):
            x, y = -3.3 + 0.13 * j, -1.35 + 0.13 * i
            s.cube(m["carved"], (x, y, top + 0.03), (0.12, 0.12, 0.012))
            for dx in (-0.056, 0.056):
                s.cube(m["carved"], (x + dx, y, top + 0.05), (0.008, 0.12, 0.05))
                s.cube(m["carved"], (x, y + dx, top + 0.05), (0.12, 0.008, 0.05))
            for _ in range(6):
                s.ball(m[("brass", "steel", "copper")[(i + j) % 3]], (x + RNG.uniform(-0.04, 0.04), y + RNG.uniform(-0.04, 0.04), top + 0.05), 0.014, 7)
    desk_lamp(s, m, Vector((-4.0, -1.35, top)), Vector((-3.6, -0.8, top + 0.62)))


def comforts(s: Shapes, m) -> None:
    """A rug, a plant by the window, rolled drawings and a crate."""
    s.cube(m["rug"], (0.1, -0.2, 0.008), (3.0, 3.6, 0.012))
    for k in (-1, 1):
        s.cube(m["rug_edge"], (0.1, -0.2 + k * 1.55, 0.016), (2.8, 0.09, 0.006))
        s.cube(m["rug_edge"], (0.1 + k * 1.28, -0.2, 0.016), (0.09, 3.1, 0.006))
    for k in range(3):
        s.cube(m["rug_edge"], (0.1, -1.1 + 0.9 * k, 0.017), (0.42, 0.42, 0.005), (0, 0, math.pi / 4))
    s.lathe(m["clay"], [(0, 0), (0.16, 0), (0.25, 0.4), (0.27, 0.44), (0.22, 0.44), (0, 0.4)], (3.7, -0.7, 0), 20)
    for k in range(70):
        a, r, h = RNG.uniform(0, math.tau), RNG.uniform(0.04, 0.34), RNG.uniform(0.55, 1.25)
        tip = Vector((3.7 + r * math.cos(a), -0.7 + r * math.sin(a), h))
        s.rod(m["leaf"], (3.7, -0.7, 0.4), tip, 0.006, 5)
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.05
        out = Vector((math.cos(a), math.sin(a), -0.2)) * 0.1
        s.poly(m["leaf"], [tip - out * 0.4, tip + side, tip + out, tip - side], [(0, 1, 2, 3)])
    s.lathe(m["carved"], [(0, 0), (0.2, 0), (0.24, 0.55), (0.2, 0.55), (0, 0.5)], (3.75, 2.6, 0), 14)
    for k in range(6):
        a = k * 1.1
        s.rod(m["paper"], (3.75 + 0.08 * math.cos(a), 2.6 + 0.08 * math.sin(a), 0.1),
              (3.75 + 0.17 * math.cos(a), 2.6 + 0.17 * math.sin(a), 0.98 + 0.07 * (k % 3)), 0.032, 10)
    s.cube(m["timber"], (-3.7, 3.4, 0.22), (0.55, 0.5, 0.44))
    for z in (0.08, 0.36):
        s.cube(m["carved"], (-3.7, 3.14, z), (0.57, 0.02, 0.06))


def pendant(b: Shapes, m, x, y, z) -> None:
    b.rod(m["dark"], (x, y, z + 0.08), (x, y, HEIGHT), 0.01, 6)
    b.lathe(m["copper"], [(0.27, -0.1), (0.22, 0.0), (0.09, 0.08), (0, 0.1)], (x, y, z), 28)
    b.ball(m["glow"], (x, y, z - 0.07), 0.065, 14)
    lamp("POINT", f"pendant_{x}_{y}", (x, y, z - 0.2), 75.0, (1.0, 0.68, 0.38), shadow_soft_size=0.12)


# --------------------------------------------------------------------------------------- light

def light(b: Shapes, m) -> None:
    E.world_hdri(0.6, Vector((1.0, 0.2, 0.0)).normalized())
    y0, y1, z0, z1 = WINDOW
    mid = (y0 + y1) / 2
    E.area("window_light", (HALF + 0.35, mid, 2.0), (0.0, mid - 0.6, 0.6), 190.0, (0.72, 0.83, 1.0), 1.7)
    E.area("window_sun", (HALF + 0.3, mid + 0.5, 2.6), (0.6, 0.4, 0.0), 110.0, (1.0, 0.72, 0.45), 0.5)
    pendant(b, m, -1.5, 2.55, 2.55)
    pendant(b, m, 0.2, -1.2, 2.85)
    pendant(b, m, -2.8, -0.35, 2.75)
    lamp("POINT", "bench_lamp", (-2.55, 3.18, BENCH + 0.46), 14.0, (1.0, 0.62, 0.3), shadow_soft_size=0.05)
    lamp("POINT", "tool_lamp", (-3.6, -0.8, 1.38), 12.0, (1.0, 0.62, 0.3), shadow_soft_size=0.05)
    E.area("diagram_wash", (2.4, 2.3, 3.2), (2.7, 4.0, 1.7), 35.0, (1.0, 0.85, 0.66), 0.9)
    E.area("shelf_wash", (-2.2, 1.6, 3.0), (-4.2, 2.2, 1.2), 28.0, (1.0, 0.8, 0.58), 0.9)
    E.area("entrance_fill", (0.6, -6.6, 2.9), (0.0, 1.0, 0.8), 90.0, (1.0, 0.82, 0.66), 3.5)


# --------------------------------------------------------------------------------------- build

def build():
    m = make_materials()
    shell, back, left, furniture, objects = Shapes(), Shapes(), Shapes(), Shapes(), Shapes()
    room(shell, back, left, m)
    window(shell, m)
    table(furniture, m, -1.25, 3.25, 4.3, 0.9, BENCH)
    table(furniture, m, 2.7, 3.35, 2.6, 0.85, 0.82)
    table(furniture, m, -3.5, -0.5, 2.2, 0.8, 0.88, math.pi / 2)
    stool(furniture, m, -1.9, 2.2)
    stool(furniture, m, 2.5, 2.45)
    shelves(furniture, m)
    pegboard(furniture, m)
    web_bench(objects, m)
    diagram_wall(objects, m)
    data_desk(objects, m)
    tool_table(objects, m)
    comforts(objects, m)
    light(furniture, m)
    groups = {"room": shell.finish("room"), "back": back.finish("back"), "left": left.finish("left"), "furniture": furniture.finish("furniture"), "objects": objects.finish("object")}
    for name, made in groups.items():
        count = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
        print(f"ENV tris group {name}: {count:,}", flush=True)
    return m, groups


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.6)
    build()
    table_ = stops()
    names = ["room"] + STATIONS
    for view in args.views.split(","):
        position, target = table_[names.index(view)]
        E.camera(E.blender(position), E.blender(target), 28 if view == "room" else 35)
        suffix = "" if view == "room" and not args.tag else f"-{view}{args.tag}"
        E.render(E.REPORTS / f"p5a-workshop-blender{suffix}.png")


if __name__ == "__main__":
    main()

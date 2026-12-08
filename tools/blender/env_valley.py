#!/usr/bin/env python3
"""Lamjung valley: a terraced spur with Gurung stone houses, forested ridges and a snow peak.

    blender -b --python tools/blender/env_valley.py -- --stage look --width 960 --samples 32
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_common as E  # noqa: E402

RNG = random.Random(24018)
WEB = False   # lighter prototypes and scatter for the exported GLB

SUN_TOWARD = Vector((0.76, -0.50, 0.37)).normalized()
SKY_TOWARD = Vector((0.45, 1.0, 0.0)).normalized()

LEVELS = 9
RISE_LEFT, DROP_RIGHT = 0.75, 0.85

# house: (side, level, y, yaw degrees, width, depth, plaster)
HOUSES = [(-1, 2, 10.5, 40, 5.2, 3.8, True), (-1, 4, 23.0, 28, 4.6, 3.5, False), (1, 2, 22.0, -34, 4.8, 3.6, True),
          (-1, 1, 29.0, 15, 3.8, 3.0, False)]


def house_x(side: int, level: int, y: float) -> float:
    return side * (edge(side, level, y) + edge(side, level + 1, y)) / 2


def edge(side: int, level: int, y: float) -> float:
    """Distance from the centre line to the riser that starts terrace `level` (1-based)."""
    base = 3.1 + 2.45 * (level - 1)
    wiggle = E.fbm((level * 7.3 + side * 31.0, y * 0.9, 0.0), 0.07, 3) * min(1.6, 0.45 + level * 0.3)
    pad = 0.0
    for hs, hl, hy, *_ in HOUSES:
        if hs == side and level > hl:
            pad = max(pad, 3.8 * math.exp(-((y - hy) / 4.6) ** 4))
    return base + wiggle + pad


def level_height(side: int, level: int) -> float:
    return level * RISE_LEFT if side < 0 else -level * DROP_RIGHT


def spur_end(side: int, level: int, x: float) -> float:
    lower = level if side > 0 else 0
    return 37.0 - 1.2 * lower + 3.5 * E.fbm((x, level * 3.1, 0.0), 0.12, 3)


def ground(x: float, y: float) -> float:
    side = -1 if x < 0 else 1
    level = 0
    while level < LEVELS and abs(x) >= edge(side, level + 1, y):
        level += 1
    return level_height(side, level)


# ------------------------------------------------------------------------------------ materials

def make_materials():
    def terrace(name, tint, path=False, offset=0.0):
        g = E.Graph(name)
        grass = g.box_texture("leafy_grass_diff.jpg", 2.2, offset)
        grass = g.mix(1.0, grass, tint, "MULTIPLY")
        litter = g.mix(1.0, g.box_texture("forrest_ground_01_diff.jpg", 3.1, offset), (1.5, 1.25, 0.8), "MULTIPLY")
        color = g.mix(g.ramp(g.noise(0.45, 5.0), 0.46, 0.64), grass, litter)
        color = g.mix(g.ramp(g.noise(0.09, 3.0), 0.4, 0.65), color, g.mix(1.0, color, (1.35, 1.2, 0.7), "MULTIPLY"))
        if path:
            p = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs
            centre = g.math("MULTIPLY", g.math("SINE", g.math("MULTIPLY", p["Y"], 0.19)), 0.55)
            off = g.math("ABSOLUTE", g.math("SUBTRACT", p["X"], centre))
            off = g.math("ADD", off, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(1.3, 4.0), 0.5), 1.1))
            dirt = g.mix(1.0, g.box_texture("rocky_trail_diff.jpg", 2.6), (1.45, 1.12, 0.82), "MULTIPLY")
            color = g.mix(g.ramp(off, 0.62, 1.15), dirt, color)
        return g.finish(g.principled(color, 0.95, g.luminance(color), 0.8, 0.09))

    return {
        "bench": terrace("terrace_bench", (1.15, 1.2, 0.75), path=True),
        "green": terrace("terrace_green", (0.95, 1.25, 0.6), offset=3.0),
        "gold": terrace("terrace_millet", (2.3, 1.6, 0.55), offset=7.0),
        "riser": E.surface("riser_stone", "rustic_stone_wall_02_diff.jpg", 1.7, (0.74, 0.72, 0.66), 1.0, variation=0.6, saturation=0.45),
        "soil": E.surface("riser_soil", "red_laterite_soil_stones_diff.jpg", 2.0, (0.75, 0.7, 0.6), 0.9),
        "wall": E.surface("house_stone", "rustic_stone_wall_02_diff.jpg", 1.5, (1.05, 1.03, 0.98), 1.0, variation=0.25, saturation=0.5),
        "white": E.surface("house_limewash", "red_laterite_soil_stones_diff.jpg", 3.0, (1.0, 0.97, 0.92), 0.15,
                           variation=0.15, saturation=0.1, value=4.6),
        "ochre": E.surface("house_ochre", "brown_mud_03_diff.jpg", 2.0, (1.9, 0.85, 0.5), 0.35, variation=0.2),
        "slate": E.surface("roof_slate", "roof_slates_03_diff.jpg", 1.6, (0.78, 0.8, 0.86), 0.9, roughness=0.65),
        "wood": E.surface("timber", "weathered_brown_planks_diff.jpg", 1.1, (0.85, 0.65, 0.48), 0.5),
        "dark": E.flat("window_dark", (0.012, 0.009, 0.007), 0.4),
        "glow": E.flat("window_glow", (1.0, 0.45, 0.13), haze=False, emission=2.2),
        "cloth_r": E.flat("flag_red", (0.45, 0.03, 0.02)),
        "cloth_y": E.flat("flag_yellow", (0.7, 0.42, 0.03)),
        "cloth_b": E.flat("flag_blue", (0.03, 0.09, 0.35)),
        "cloth_w": E.flat("flag_white", (0.7, 0.68, 0.62)),
        "cloth_g": E.flat("flag_green", (0.03, 0.22, 0.07)),
        "needles": E.foliage_material("pine_needles", "fir_tree_01_twig_diff.png", "fir_tree_01_twig_alpha.png",
                                      (0.78, 0.9, 0.62)),
        "bark": E.surface("pine_bark", "pine_bark_diff.jpg", 0.6, (0.8, 0.65, 0.55), 0.8),
        "leaf": E.flat("paddy_blades", (0.12, 0.19, 0.032), 0.8),
        "moss": E.flat("moss_blades", (0.075, 0.125, 0.025), 0.85),
        "dry": E.flat("dry_blades", (0.27, 0.22, 0.07), 0.85),
        "straw": E.flat("millet_blades", (0.45, 0.27, 0.052), 0.8),
        "bloom": E.flat("rhododendron_bloom", (0.5, 0.012, 0.025), 0.6),
    }


# ------------------------------------------------------------------------------------ terraces

def terraces(m) -> list:
    objects = []
    ys = np.linspace(-26.0, 1.0, 116)
    top_names = {}
    for side in (-1, 1):
        for level in range(0, LEVELS + 1):
            if level == 0 and side == 1:
                continue
            top = m["bench"] if level == 0 else m["gold"] if (level + (side > 0)) % 3 == 1 else m["green"]
            rows = []
            for t in np.linspace(0, 1, 110):
                y_ref = -26.0 + t * 66.0
                if level == 0:
                    a, b = -edge(-1, 1, y_ref), edge(1, 1, y_ref)
                else:
                    a, b = side * edge(side, level, y_ref), side * edge(side, level + 1, y_ref)
                    if level == LEVELS:
                        b = side * (abs(b) + 7.0)
                x_lo, x_hi = min(a, b), max(a, b)
                end = spur_end(side, level, (x_lo + x_hi) / 2)
                y = -26.0 + t * (end + 26.0)
                if level == 0:
                    a, b = -edge(-1, 1, y), edge(1, 1, y)
                else:
                    a, b = side * edge(side, level, y), side * edge(side, level + 1, y)
                    if level == LEVELS:
                        b = side * (abs(b) + 7.0)
                rows.append((min(a, b), max(a, b), y))
            z = level_height(side, level) if level else 0.0
            across = 14 if level == 0 else 6
            verts, faces = [], []
            for i, (x0, x1, y) in enumerate(rows):
                for k in range(across + 1):
                    x = x0 + (x1 - x0) * k / across
                    bump = 0.07 * E.fbm((x, y, level * 1.0), 0.7, 3) * math.sin(math.pi * k / across)
                    verts.append((x, y, z + bump))
            stride = across + 1
            for i in range(len(rows) - 1):
                for k in range(across):
                    v = i * stride + k
                    faces.append((v, v + 1, v + stride + 1, v + stride))
            objects.append(E.mesh_object(f"terrace_top_{side}_{level}", verts, faces, top, smooth=True))

            # Riser: the stone face holding this terrace (inner edge), then the end of the spur.
            def wall(points, z_top, z_bottom, name, mat, outward):
                vs, fs = [], []
                steps = 4
                for i, p in enumerate(points):
                    for k in range(steps + 1):
                        f = k / steps
                        zz = z_top + (z_bottom - z_top) * f
                        jut = 0.16 * f + 0.09 * E.fbm((p[0], p[1], zz * 3.0), 1.4, 3) * (0 < k < steps)
                        vs.append((p[0] + outward[0] * jut, p[1] + outward[1] * jut, zz))
                for i in range(len(points) - 1):
                    for k in range(steps):
                        v = i * (steps + 1) + k
                        fs.append((v, v + 1, v + steps + 2, v + steps + 1))
                objects.append(E.mesh_object(name, vs, fs, mat))

            if level:
                inner = [((r[0] if side > 0 else r[1]), r[2]) for r in rows]
                prev = level_height(side, level - 1)
                mat = m["riser"] if level < 4 else m["soil"]
                if side < 0:   # rising terrace: face from this top down to the previous one, facing the path
                    wall(inner, z + 0.03, prev, f"riser_{side}_{level}", mat, (1, 0))
                else:          # falling terrace: face from the previous top down to this one, facing outwards
                    wall(inner, prev + 0.03, z, f"riser_{side}_{level}", mat, (1, 0))
            x0, x1, y_end = rows[-1]
            end_points = [(x0 + (x1 - x0) * k / 6, y_end) for k in range(7)]
            wall(end_points, z, -17.0, f"spur_end_{side}_{level}", m["soil"], (0, 1))
    return objects


def edge_stones(m, rocks) -> None:
    count = 0
    for side in (-1, 1):
        for level in range(1, 7):
            y = -18.0
            end = spur_end(side, level, side * edge(side, level, 20)) - 1.5
            while y < end:
                x = side * edge(side, level, y)
                z = level_height(side, level) if side < 0 else level_height(side, level - 1)
                size = RNG.uniform(0.28, 0.6)
                E.instance(RNG.choice(rocks), f"edge_stone_{count}", (x + RNG.uniform(-0.1, 0.1), y, z - 0.03),
                           (size, size, size * 0.8), (RNG.uniform(-0.2, 0.2), RNG.uniform(-0.2, 0.2), RNG.uniform(0, 6.3)))
                y += size * RNG.uniform(0.75, 1.5)
                count += 1


def near_house(x: float, y: float, margin: float = 0.0) -> bool:
    return any(math.hypot(x - house_x(s, l, hy), y - hy) < w * 0.62 + margin for s, l, hy, _, w, _, _ in HOUSES)


def lawn(m) -> None:
    """Dense, short, mixed base grass under the crops so the ground never reads as bare cards."""
    blades = 7 if WEB else 38
    protos = [E.tuft_mesh(f"sward_{i}", m[("leaf", "moss", "dry", "moss")[i]], 300 + i, blades, 0.27, (0.12, 0.085, 0.15, 0.06)[i])
              for i in range(4)]
    placed, wanted = 0, 1000 if WEB else 11000
    while placed < wanted:
        y = RNG.uniform(-17.0, 24.0 if RNG.random() < 0.7 else 35.0)
        x = RNG.uniform(-11.0, 11.0)
        if abs(x - 0.55 * math.sin(y * 0.19)) < 0.9 + 0.3 * RNG.random() or (abs(x) < 2.4 and 11 < y < 15.5):
            continue
        side = -1 if x < 0 else 1
        if near_house(x, y, 0.3) or y > spur_end(side, 0, x) - 0.4 or E.fbm((x, y, 21), 0.5) < -0.22:
            continue
        E.instance(RNG.choice(protos), f"sward_{placed}", (x, y, ground(x, y) + 0.01),
                   RNG.uniform(0.65, 1.35), (0, 0, RNG.uniform(0, 6.3)))
        placed += 1


def crops(m, rocks) -> None:
    blades = 8 if WEB else 30
    green = [E.tuft_mesh(f"paddy_{i}", m[("leaf", "moss", "leaf")[i]], 100 + i, blades, 0.2, (0.24, 0.2, 0.3)[i]) for i in range(3)]
    gold = [E.tuft_mesh(f"millet_{i}", m[("straw", "dry", "straw")[i]], 200 + i, blades, 0.19, (0.4, 0.33, 0.46)[i]) for i in range(3)]
    placed = 0
    wanted = 2100 if WEB else 6000
    for _ in range(30000):
        side = RNG.choice((-1, 1))
        y = RNG.uniform(-16.0, 34.0)
        level = RNG.choices(range(0, 7), weights=[5, 6, 5, 4, 3, 2, 2])[0]
        inner = edge(side, level, y) if level else 0.0
        outer = edge(side, level + 1, y)
        x = side * RNG.uniform(inner + 0.35, outer - 0.1)
        if y > spur_end(side, level, x) - 0.5 or near_house(x, y, 0.6):
            continue
        if level == 0:
            off = abs(x - 0.55 * math.sin(y * 0.19))
            if off < 1.0 or (abs(x) < 2.6 and 11 < y < 16) or RNG.random() > 0.4:
                continue
            proto, scale = RNG.choice(green + gold[:1]), RNG.uniform(0.4, 0.85)
        else:
            is_gold = (level + (side > 0)) % 3 == 1
            if not is_gold and E.fbm((x, y, 0), 0.35) < -0.1:
                continue
            proto, scale = RNG.choice(gold if is_gold else green), RNG.uniform(0.75, 1.25)
        z = level_height(side, level) if level else 0.0
        E.instance(proto, f"crop_{placed}", (x, y, z), scale, (0, 0, RNG.uniform(0, 6.3)))
        placed += 1
        if placed >= wanted:
            break
    # Pebbles and boulders along the trail.
    for i in range(120 if WEB else 230):
        y = RNG.uniform(-12, 33)
        x = 0.55 * math.sin(y * 0.19) + RNG.choice((-1, 1)) * RNG.uniform(0.65, 2.4)
        size = RNG.uniform(0.07, 0.24) if i > 14 else RNG.uniform(0.5, 1.0)
        if size > 0.4 and (abs(x) < 1.9 or 10 < y < 16 or abs(y + 1) < 4):
            continue
        E.instance(RNG.choice(rocks), f"pebble_{i}", (x, y, 0.0), size, (0, 0, RNG.uniform(0, 6.3)))
    print(f"crops {placed}", flush=True)


# ------------------------------------------------------------------------------------ buildings

def dry_wall(b, mat, start, end, base_z, height=0.75, matrix=None):
    start, end = Vector(start), Vector(end)
    run = end - start
    length = run.length
    yaw = Matrix.Rotation(math.atan2(run.y, run.x), 4, "Z")
    courses = max(2, int(height / 0.17))
    for course in range(courses):
        s = RNG.uniform(0, 0.2)
        while s < length:
            w = RNG.uniform(0.16, 0.4)
            p = start + run.normalized() * (s + w / 2)
            E_h = height / courses
            b.box(mat, (p.x, p.y, base_z + E_h * (course + 0.5)), (w * 0.96, RNG.uniform(0.28, 0.4), E_h * 0.97),
                  matrix, 0.055, RNG, yaw)
            s += w


def house(b, m, side, level, y, yaw, width, depth, plaster) -> None:
    x = house_x(side, level, y)
    z = level_height(side, level)
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, "Z")
    hw, hd = width / 2, depth / 2
    height = 3.55 if width > 4.2 else 3.0
    thick = 0.32
    wall = m["wall"]
    # Plinth of large stones.
    for sx, sy, ex, ey in ((-hw, -hd, hw, -hd), (hw, -hd, hw, hd), (hw, hd, -hw, hd), (-hw, hd, -hw, -hd)):
        dry_wall(b, m["riser"], (sx * 1.06, sy * 1.08, 0), (ex * 1.06, ey * 1.08, 0), -0.05, 0.4, M)
    # Back and side walls solid, front wall built around its openings.
    b.box(wall, (0, hd - thick / 2, height / 2), (width, thick, height), M)
    for s in (-1, 1):
        b.box(wall, (s * (hw - thick / 2), 0, height / 2), (thick, depth - thick, height), M)
    upper = height > 3.2
    openings = [(0.0, 0.3, 0.95, 1.75)]
    openings += [(s * width * 0.3, 1.0, 0.78, 0.8) for s in (-1, 1)]
    if upper:
        openings += [(s * width * 0.25, 2.4, 0.95, 0.7) for s in (-1, 1)] + [(0.0, 2.4, 0.6, 0.7)]
    xs = sorted({-hw, hw, *(c - w / 2 for c, _, w, _ in openings), *(c + w / 2 for c, _, w, _ in openings)})
    zs = sorted({0.0, height, *(zb for _, zb, _, _ in openings), *(zb + h for _, zb, _, h in openings)})
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
            if any(abs(cx - c) < w / 2 and zb < cz < zb + h for c, zb, w, h in openings):
                continue
            b.box(wall, (cx, -hd + thick / 2, cz), (x1 - x0, thick, z1 - z0), M)
    if plaster:   # Limewash above, ochre mud dado below: the village signature.
        for x0, x1 in zip(xs, xs[1:]):
            for z0, z1 in zip(zs, zs[1:]):
                cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
                if any(abs(cx - c) < w / 2 and zb < cz < zb + h for c, zb, w, h in openings):
                    continue
                for lo, hi, mat in ((max(z0, 0.4), min(z1, 1.0), m["ochre"]), (max(z0, 1.0), z1, m["white"])):
                    if hi - lo > 0.01:
                        b.box(mat, (cx, -hd - 0.012, (lo + hi) / 2), (x1 - x0, 0.02, hi - lo), M)
        for s in (-1, 1):
            b.box(m["ochre"], (s * (hw + 0.012), 0, 0.7), (0.02, depth, 0.6), M)
            b.box(m["white"], (s * (hw + 0.012), 0, (height + 1.0) / 2), (0.02, depth, height - 1.0), M)
    for i, (cx, zb, w, h) in enumerate(openings):
        door = i == 0
        lit = not door and (i % 3 == 1)
        b.box(m["glow"] if lit else m["dark"], (cx, -hd + 0.24, zb + h / 2), (w, 0.04, h), M)
        for s in (-1, 1):
            b.box(m["wood"], (cx + s * (w / 2 + 0.045), -hd - 0.03, zb + h / 2), (0.11, 0.22, h + 0.1), M)
        b.box(m["wood"], (cx, -hd - 0.05, zb + h + 0.08), (w + 0.42, 0.24, 0.15), M)
        b.box(m["wood"], (cx, -hd - 0.07, zb - 0.05), (w + 0.28, 0.26, 0.1), M)
        if door:
            swing = Matrix.Rotation(math.radians(14), 4, "Z")
            b.box(m["wood"], (cx - w * 0.22, -hd + 0.1, zb + h / 2), (w * 0.5, 0.07, h - 0.04), M, rotation=swing)
        else:
            for k in range(1, 4):
                b.box(m["wood"], (cx - w / 2 + w * k / 4, -hd + 0.04, zb + h / 2), (0.04, 0.05, h), M)
            b.box(m["wood"], (cx, -hd + 0.03, zb + h * 0.55), (w, 0.05, 0.045), M)
            for s in (-1, 1) if zb > 2 else ():
                b.box(m["wood"], (cx + s * (w / 2 + 0.2), -hd - 0.1, zb + h / 2), (w * 0.24, 0.05, h), M,
                      rotation=Matrix.Rotation(-s * 0.28, 4, "Z"))
    # Corner stones.
    for sx in (-1, 1):
        for sy in (-1, 1):
            k = 0
            while k * 0.27 < height - 0.2:
                long = k % 2
                b.box(m["riser"], (sx * (hw - 0.14 * long), sy * (hd - 0.14 * (1 - long)), 0.14 + k * 0.27),
                      (0.62 if long else 0.34, 0.34 if long else 0.62, 0.25), M, 0.02, RNG)
                k += 1
    # Roof: real slabs, then overlapping slate courses.
    pitch = math.radians(29)
    reach = hd + 0.7
    rise = math.tan(pitch) * hd
    apex = height + rise + 0.12
    length = width + 0.9
    slope = reach / math.cos(pitch)
    for s in (-1, 1):
        R = Matrix.Rotation(-s * pitch, 4, "X")
        mid = Vector((0, s * reach / 2, apex - math.tan(pitch) * reach / 2))
        b.box(m["wood"], (mid.x, mid.y, mid.z - 0.1), (length - 0.12, slope, 0.09), M, rotation=R)
        courses = int(slope / 0.24)
        for c in range(courses):
            along = (c + 0.5) / courses
            py = s * reach * along
            pz = apex - math.tan(pitch) * reach * along
            px = -length / 2 + RNG.uniform(-0.1, 0.0)
            while px < length / 2:
                w = RNG.uniform(0.28, 0.5)
                b.box(m["slate"], (px + w / 2, py, pz + RNG.uniform(0.0, 0.02)), (w * 0.97, slope / courses * 1.35, 0.045),
                      M, 0.012, RNG, Matrix.Rotation(-s * (pitch - 0.075), 4, "X"))
                px += w
        for k in range(int(length / 0.55) + 1):   # rafter ends under the eaves
            b.box(m["wood"], (-length / 2 + 0.12 + k * 0.55, s * (reach - 0.28), apex - math.tan(pitch) * (reach - 0.28) - 0.2),
                  (0.09, 0.55, 0.11), M, rotation=R)
    k = -length / 2
    while k < length / 2:
        b.box(m["slate"], (k + 0.22, 0, apex + 0.07), (0.45, 0.34, 0.11), M, 0.02, RNG)
        k += 0.44
    for s in (-1, 1):   # gable ends
        gx = s * (hw - thick / 2)
        pts = [(gx - thick / 2, -hd, height), (gx - thick / 2, hd, height), (gx - thick / 2, 0, apex - 0.1),
               (gx + thick / 2, -hd, height), (gx + thick / 2, hd, height), (gx + thick / 2, 0, apex - 0.1)]
        b.add(m["white"] if plaster else wall, [M @ Vector(p) for p in pts],
              [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)])
    # Veranda on timber posts.
    if upper:
        for px in (-hw + 0.1, -width * 0.12, width * 0.12, hw - 0.1):
            b.box(m["wood"], (px, -hd - 0.85, 1.1), (0.14, 0.14, 2.25), M)
            b.box(m["riser"], (px, -hd - 0.85, 0.06), (0.34, 0.34, 0.14), M, 0.03, RNG)
        b.box(m["wood"], (0, -hd - 0.5, 2.16), (width, 1.0, 0.12), M)
        for k in range(int(width / 0.17)):
            b.box(m["wood"], (-hw + 0.1 + k * 0.17, -hd - 0.95, 2.45), (0.045, 0.045, 0.5), M)
        b.box(m["wood"], (0, -hd - 0.95, 2.72), (width, 0.1, 0.08), M)
        for k in range(9):   # maize hung to dry
            b.box(m["straw"], (-hw + 0.5 + k * 0.17, -hd - 0.93, 2.0), (0.09, 0.09, RNG.uniform(0.22, 0.34)), M)
    # Courtyard wall with a gap for the path.
    front = -hd - 1.55
    dry_wall(b, m["riser"], (-hw - 0.6, front, 0), (-0.8, front, 0), -0.9, 1.5, M)
    dry_wall(b, m["riser"], (0.8, front, 0), (hw + 0.6, front, 0), -0.9, 1.5, M)
    for s in (-1, 1):
        dry_wall(b, m["riser"], (s * (hw + 0.6), front, 0), (s * (hw + 0.6), 0, 0), 0, 0.68, M)
    for k in range(16):   # firewood
        b.box(m["wood"], (hw + 0.28, -0.6 + (k % 6) * 0.2, 0.1 + (k // 6) * 0.17), (0.5, 0.15, 0.15), M, 0.02, RNG)


def props(b, m) -> None:
    # Stone viewing platform on the trail, three broad steps up to it.
    for i in range(3):
        dry_wall(b, m["riser"], (-1.9, 11.35 + i * 0.34, 0), (1.9, 11.35 + i * 0.34, 0), 0, 0.22 * (i + 1))
    for a, c in (((-2.2, 12.4, 0), (2.2, 12.4, 0)), ((2.2, 12.4, 0), (2.2, 15.2, 0)), ((2.2, 15.2, 0), (-2.2, 15.2, 0)),
                 ((-2.2, 15.2, 0), (-2.2, 12.4, 0))):
        dry_wall(b, m["riser"], a, c, 0, 0.82)
    x = -2.1
    while x < 2.1:
        y = 12.45
        while y < 15.1:
            d = RNG.uniform(0.45, 0.75)
            b.box(m["wall"], (x + 0.29, y + d / 2, 0.83), (0.56, d * 0.96, 0.12), None, 0.025, RNG)
            y += d
        x += 0.58
    for x in (-2.1, -0.7, 0.7, 2.1):
        b.box(m["wood"], (x, 15.1, 1.3), (0.1, 0.1, 0.85), None, 0.01, RNG)
    b.box(m["wood"], (0, 15.1, 1.72), (4.35, 0.09, 0.09))
    # Prayer flags from a pole above the first house.
    cloths = [m[k] for k in ("cloth_b", "cloth_w", "cloth_r", "cloth_g", "cloth_y")]
    for (a, c) in (((-4.6, 2.0, 3.9), (-11.5, 12.0, 7.6)), ((4.4, 17.0, 2.5), (8.8, 24.0, 4.6))):
        a, c = Vector(a), Vector(c)
        for end in (a, c):
            base = ground(end.x, end.y)
            b.box(m["wood"], (end.x, end.y, (end.z + base) / 2), (0.1, 0.1, end.z - base))
        yaw = Matrix.Rotation(math.atan2((c - a).y, (c - a).x), 4, "Z")
        n = int((c - a).length / 0.36)
        for i in range(n):
            t = (i + 0.5) / n
            p = a.lerp(c, t) - Vector((0, 0, math.sin(math.pi * t) * 0.8))
            b.box(m["wood"], tuple(p + Vector((0, 0, 0.14))), ((c - a).length / n * 1.05, 0.012, 0.012), rotation=yaw)
            b.box(cloths[i % 5], tuple(p), (0.27, 0.012, 0.27), None, 0.035, RNG, yaw)


# ------------------------------------------------------------------------------------ landscape

def land_height(x: float, y: float) -> float:
    wob = 18 * E.fbm((x, y, 0), 0.008, 3)
    floor = -19.0 + 2.2 * E.fbm((x, y, 3), 0.025, 4)

    def ridge(distance, width, height, seed, centre_dip):
        crest = height * (0.72 + 0.55 * E.fbm((x, seed, 0), 0.011, 5))
        dip = 1 - centre_dip * math.exp(-((x - 8) / (distance * 0.3)) ** 2)
        return crest * dip * math.exp(-((y - distance - wob - 0.00045 * x * x) / width) ** 2)

    h = floor
    h += ridge(105, 30, 33, 1.0, 0.55)
    h += ridge(200, 45, 62, 7.0, 0.45)
    h += ridge(330, 60, 82, 13.0, 0.35)
    # Valley walls on both sides.
    left = max(0.0, -x - 31 - max(0.0, y - 40) * 0.25)
    right = max(0.0, x - 52 - max(0.0, y - 30) * 0.15)
    h += min(62.0, left * 0.72) * math.exp(-max(0.0, y - 90) / 90)
    h += min(55.0, right * 0.5) * math.exp(-max(0.0, y - 120) / 120)
    if y < 42 and -33 < x < -22:   # meet the top terrace without a gap
        h = max(h, level_height(-1, LEVELS) - 0.4 - max(0.0, x + 31) * 2.5)
    rough = E.fbm((x, y, 9), 0.06, 5)
    h += rough * (1.5 + max(0.0, h + 10) * 0.06)
    w = fields(x, y)
    if w > 0.0:   # distant terraced fields: flat treads and short risers on the lower slopes
        k = h / 2.1
        step = (math.floor(k) + min(1.0, (k - math.floor(k)) * 5.0)) * 2.1
        h += (step - h) * w * 0.12
    return h


def fields(x: float, y: float) -> float:
    def patch(cx, cy, rx, ry):
        return max(0.0, min(1.0, 2.2 * (1.0 - math.hypot((x - cx) / rx, (y - cy) / ry))))

    return max(patch(34, 78, 34, 30), patch(-18, 84, 26, 24), patch(66, 125, 30, 30))


def peak_height(x: float, y: float) -> float:
    def summit(cx, cy, h, r):
        d = math.hypot((x - cx) / 1.25, y - cy)
        return h * max(0.0, 1 - d / r) ** 1.35

    base = max(summit(-35, 640, 168, 215), summit(55, 665, 132, 190), summit(-170, 690, 112, 190),
               summit(190, 650, 98, 180))
    crag = E.noise.fractal(Vector((x, y, 0)) * 0.018, 0.7, 2.1, 6, noise_basis="PERLIN_ORIGINAL")
    ridged = 1 - abs(E.noise.noise(Vector((x * 0.022, y * 0.012, 4.0))))
    return -25 + base * (0.86 + 0.2 * ridged ** 2) + crag * (4 + base * 0.075)


def land_uv(obj) -> None:
    """One unbroken island per height field, so no bake or mip seam can show on the distant slopes.

    The land takes the lower part of the atlas, with more texels near the camera stops; the peaks take the top strip.
    """
    layer = obj.data.uv_layers.new(name="bake")
    obj.data.uv_layers.active = layer
    spread = math.atan(300 / 40 * 1.2)
    coords = []
    for loop in obj.data.loops:
        x, y, _ = obj.data.vertices[loop.vertex_index].co
        if y > 440:   # peaks: x -420..420, y 450..780
            u, v = (x + 420) / 840, 0.752 + 0.244 * (y - 450) / 330
        else:         # land: x -300..300, y -40..430
            u = 0.5 + 0.5 * math.atan(x / (y + 80) * 1.2) / spread
            v = math.log((y + 70) / 30) / math.log(500 / 30) * 0.744
        coords += (0.002 + 0.996 * u, 0.002 + v)
    layer.data.foreach_set("uv", coords)


def landscape_materials():
    g = E.Graph("far_forest_floor")
    grass = g.mix(1.0, g.box_texture("forrest_ground_01_diff.jpg", 14.0), (0.55, 0.85, 0.42), "MULTIPLY")
    meadow = g.mix(1.0, g.box_texture("leafy_grass_diff.jpg", 9.0), (1.4, 1.2, 0.6), "MULTIPLY")
    color = g.mix(g.ramp(g.noise(0.035, 5.0), 0.5, 0.62), grass, meadow)
    normal = g.node("ShaderNodeNewGeometry").outputs["True Normal"]
    up = g.node("ShaderNodeSeparateXYZ", {0: normal}).outputs["Z"]
    rock = g.mix(1.0, g.box_texture("rock_face_03_diff.jpg", 18.0), (0.85, 0.8, 0.75), "MULTIPLY")
    color = g.mix(g.ramp(up, 0.5, 0.72), rock, color)
    attribute = g.node("ShaderNodeAttribute", attribute_name="fields").outputs["Fac"]
    z = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"]
    band = g.math("FRACT", g.math("MULTIPLY", z, 1 / 4.2))
    crop = g.mix(g.ramp(band, 0.45, 0.55), (0.36, 0.24, 0.05), (0.13, 0.19, 0.035))
    crop = g.mix(g.ramp(up, 0.7, 0.93), (0.07, 0.045, 0.025), crop)
    color = g.mix(g.ramp(attribute, 0.05, 0.4), color, crop)
    if WEB:   # the browser draws far fewer trees than the still, so the slopes carry their canopy as tone
        woods = g.math("MULTIPLY", g.ramp(g.noise(0.022, 3.0), 0.4, 0.56), g.ramp(g.noise(0.42, 2.0), 0.4, 0.56))
        woods = g.math("MULTIPLY", woods, g.ramp(up, 0.45, 0.7))
        woods = g.math("MULTIPLY", woods, g.math("SUBTRACT", 1.0, g.ramp(attribute, 0.05, 0.4)))
        away = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Y"]
        woods = g.math("MULTIPLY", woods, g.ramp(away, 55.0, 95.0))
        color = g.mix(woods, color, (0.012, 0.032, 0.016))
    land = g.finish(g.principled(color, 1.0, g.noise(0.5, 6.0), 0.8, 1.2))

    g = E.Graph("snow_peak")
    rock = g.mix(1.0, g.box_texture("rock_face_03_diff.jpg", 55.0), (0.5, 0.52, 0.6), "MULTIPLY")
    z = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"]
    z = g.math("ADD", z, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(0.045, 8.0), 0.5), 85.0))
    normal = g.node("ShaderNodeNewGeometry").outputs["True Normal"]
    up = g.node("ShaderNodeSeparateXYZ", {0: normal}).outputs["Z"]
    up = g.math("ADD", up, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(0.11, 8.0), 0.5), 0.8))
    snow = g.math("MULTIPLY", g.ramp(z, 42.0, 66.0), g.ramp(up, 0.3, 0.5))
    color = g.mix(snow, rock, (0.86, 0.87, 0.9))
    peak = g.principled(color, 0.7, g.noise(0.09, 8.0), 1.0, 5.0)
    # The peak keeps its own, thinner haze so it still reads as a summit.
    glow = g.node("ShaderNodeEmission", {"Color": (0.52, 0.55, 0.66, 1.0)}).outputs[0]
    low = g.ramp(g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"], 20.0, 120.0)
    factor = g.node("ShaderNodeMapRange", {0: low, 3: 0.72, 4: 0.36}).outputs[0]
    peak = g.node("ShaderNodeMixShader", {0: factor, 1: peak, 2: glow}).outputs[0]
    return land, g.finish(peak, haze=False)


def grid(name, x0, x1, y0, y1, nx, ny, height, material, warp=1.0):
    verts, faces = [], []
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * (j / ny) ** warp
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            verts.append((x, y, height(x, y)))
    for j in range(ny):
        for i in range(nx):
            v = j * (nx + 1) + i
            faces.append((v, v + 1, v + nx + 2, v + nx + 1))
    obj = E.mesh_object(name, verts, faces, material, smooth=True)
    layer = obj.data.attributes.new("fields", "FLOAT", "POINT")
    layer.data.foreach_set("value", [fields(v[0], v[1]) for v in verts])
    return obj


def landscape() -> list:
    land, snow = landscape_materials()
    return [grid("land", -300, 300, -40, 430, *((150, 140) if WEB else (230, 210)), land_height, land, 1.35),
            grid("peaks", -420, 420, 450, 780, *((130, 56) if WEB else (300, 130)), peak_height, snow)]


# ------------------------------------------------------------------------------------ trees

def impostors(m, protos) -> list:
    """Render each pine once from the side; distant forest is two crossed cards of that picture."""
    scene = bpy.context.scene
    keep = (scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.camera)
    scene.render.resolution_x, scene.render.resolution_y = 256, 384
    scene.cycles.samples = 48
    scene.render.film_transparent = True
    haze_range = E.HAZE["start"]
    cam = E.camera((0, -5, 0.52), (0, 0, 0.52))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.12
    hidden = [o for o in scene.collection.objects if o.type == "MESH"]
    for o in hidden:
        o.hide_render = True
    result = []
    for i, proto in enumerate(protos):
        path = E.OUT / f"impostor_{i}.exr"
        obj = E.instance(proto, "impostor_subject", (0, 0, 0))
        if True:
            settings = scene.render.image_settings
            settings.file_format, settings.color_mode, settings.color_depth = "OPEN_EXR", "RGBA", "16"
            E.render(path)
        bpy.data.objects.remove(obj)
        img = bpy.data.images.load(str(path))
        g = E.Graph(f"impostor_{i}")
        uv = g.node("ShaderNodeTexCoord").outputs["UV"]
        tex = g.node("ShaderNodeTexImage", {"Vector": uv}, extension="CLIP")
        tex.image = img
        shade = g.node("ShaderNodeObjectInfo").outputs["Random"]
        strength = g.node("ShaderNodeMapRange", {0: shade, 3: 0.65, 4: 1.35}).outputs[0]
        glow = g.node("ShaderNodeEmission", {"Color": tex.outputs["Color"], "Strength": strength}).outputs[0]
        mat = g.finish(glow, True, g.ramp(tex.outputs["Alpha"], 0.2, 0.6))
        verts, faces, uvs = [], [], []
        for k in range(1 if WEB else 2):   # the web forest is single cards facing the camera stops
            a = math.pi * k / 2
            side = Vector((math.cos(a), math.sin(a), 0)) * (1.12 * 256 / 384 / 2)
            s = len(verts)
            verts += [-side + Vector((0, 0, -0.04)), side + Vector((0, 0, -0.04)),
                      side + Vector((0, 0, 1.08)), -side + Vector((0, 0, 1.08))]
            faces.append((s, s + 1, s + 2, s + 3))
            uvs.append([(0, 0), (1, 0), (1, 1), (0, 1)])
        result.append(E.detach(E.mesh_object(f"far_pine_{i}", verts, faces, mat, uvs)))
    for o in hidden:
        o.hide_render = False
    scene.render.film_transparent = False
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.color_depth = "PNG", "RGB", "8"
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.camera = keep
    bpy.data.objects.remove(cam)
    return result


def forest(m, pines, far) -> None:
    def pine(name, protos, x, y, z, h):
        yaw = math.atan2(-x, y + 5.0) if WEB and protos is far else RNG.uniform(0, 6.3)
        E.instance(RNG.choice(protos), name, (x, y, z), (h * RNG.uniform(0.85, 1.2),) * 2 + (h,),
                   (RNG.uniform(-0.03, 0.03), RNG.uniform(-0.03, 0.03), yaw))

    # Framing trees on the terraces: tall ones at the edges of the shot, groups behind the houses.
    hero = [(-12.5, -1.0, 7.5), (-15.0, 3.0, 8.5), (-13.5, 9.0, 6.0), (-18.0, 14.0, 7.5), (-16.5, 19.0, 6.5),
            (-12.0, 31.0, 6.0), (-9.0, 33.5, 5.0), (-19.0, 28.0, 7.0), (-21.0, 6.0, 8.0),
            (12.8, 5.0, 9.5), (16.5, 9.0, 9.5), (12.0, 13.0, 6.0), (-10.5, 4.5, 4.2), (-11.5, 19.0, 5.5), (14.0, 29.0, 8.0), (17.5, 24.0, 9.0),
            (9.5, 31.0, 5.5), (21.0, 13.0, 10.0), (24.0, 2.0, 12.0)]
    for i, (x, y, h) in enumerate(hero):
        if not near_house(x, y, 0.8):
            pine(f"pine_hero_{i}", pines, x, y, ground(x, y) - 0.1, h)
    n = 0
    for _ in range(900):
        side = RNG.choice((-1, 1))
        x = side * RNG.uniform(17.0, 31.0)
        y = RNG.uniform(-12.0, 35.0)
        if near_house(x, y, 1.5) or E.fbm((x, y, 5), 0.11) < 0.0:
            continue
        pine(f"pine_mid_{n}", pines, x, y, ground(x, y) - 0.15, RNG.uniform(2.6, 6.0))
        n += 1
        if n >= 90:
            break
    n = 0
    for _ in range(90000):
        x = RNG.uniform(-230.0, 230.0)
        y = RNG.uniform(30.0, 370.0) if RNG.random() < 0.8 else RNG.uniform(-25.0, 60.0)
        if abs(x) > 45 + y * 0.85 or (y < 46 and -31 < x < 34):
            continue
        z = land_height(x, y)
        slope = abs(land_height(x + 1.5, y) - z) / 1.5
        if z < -17 or slope > 1.1 or fields(x, y) > 0.05 or E.fbm((x, y, 11), 0.028, 3) < -0.12:
            continue
        pine(f"pine_far_{n}", far, x, y, z - 0.4, RNG.uniform(3.2, 6.8))
        n += 1
        if n >= (7600 if WEB else 9000):
            break
    print(f"far trees {n}", flush=True)


def shrubs(m, pines) -> None:
    g = random.Random(77)
    verts, faces = [], []
    clusters = []
    for i in range(110 if WEB else 520):   # one clump: many small leaf diamonds on a squashed ball
        d = Vector((g.gauss(0, 1), g.gauss(0, 1), g.gauss(0, 1))).normalized() * g.uniform(0.55, 1.0)
        p = Vector((d.x * 0.5, d.y * 0.5, d.z * 0.36 + 0.34))
        u = d.orthogonal().normalized() * 0.055
        v = d.cross(u).normalized() * 0.03
        s = len(verts)
        verts += [p - u, p - v, p + u, p + v]
        faces.append((s, s + 1, s + 2, s + 3))
        if i % (5 if WEB else 11) == 0 and d.z > 0:
            clusters.append(p + d * 0.05)
    leaf = E.detach(E.mesh_object("rhodo_leaves", verts, faces, m["leaf"]))
    verts, faces = [], []
    for p in clusters:
        for _ in range(2 if WEB else 5):
            q = p + Vector((g.uniform(-0.04, 0.04), g.uniform(-0.04, 0.04), g.uniform(-0.03, 0.03)))
            s = len(verts)
            verts += [q + Vector((0.035, 0, 0)), q + Vector((0, 0.035, 0.01)), q + Vector((-0.035, 0, 0)),
                      q + Vector((0, -0.035, 0.01))]
            faces.append((s, s + 1, s + 2, s + 3))
    blooms = E.detach(E.mesh_object("rhodo_blooms", verts, faces, m["bloom"]))
    spots = [(-9.8, 2.5, 1.7), (-11.0, 4.0, 1.3), (-4.2, 17.0, 1.1), (8.0, 15.0, 1.5), (-9.2, 17.0, 1.6),
             (10.5, 20.0, 1.4), (-4.4, -3.5, 0.9), (6.2, 31.0, 1.2), (-7.0, 27.0, 1.2), (4.4, 3.0, 1.0)]
    for i in range(46):
        side = RNG.choice((-1, 1))
        y = RNG.uniform(-8, 34)
        level = RNG.randint(1, 6)
        spots.append((side * (edge(side, level, y) + 0.5), y, RNG.uniform(0.6, 1.3)))
    for i, (x, y, s) in enumerate(spots):
        if near_house(x, y, 0.4):
            continue
        z = ground(x, y)
        turn = (0, 0, RNG.uniform(0, 6.3))
        E.instance(leaf, f"shrub_{i}", (x, y, z - 0.1), s, turn)
        if i < 10 or i % 3 == 0:
            E.instance(blooms, f"bloom_{i}", (x, y, z - 0.1), s, turn)


# ------------------------------------------------------------------------------------ build

def build():
    m = make_materials()
    rocks = [E.scanned_rock("rock_moss_set_01", 56 if WEB else 220, variant=i, tint=(0.9, 0.86, 0.76)) for i in range(4)]
    objects = {"terrain": terraces(m)}
    pines = [E.pine_mesh(f"pine_{i}", m["needles"], m["bark"], 5 + i, 13 - i if WEB else 18 - i, 5 if WEB else 7) for i in range(3)]
    far = impostors(m, pines)
    b = E.Builder()
    for spec in HOUSES:
        house(b, m, *spec)
    props(b, m)
    objects["houses"] = b.build("village")
    edge_stones(m, rocks)
    crops(m, rocks)
    lawn(m)
    objects["land"] = landscape()
    forest(m, pines, far)
    shrubs(m, pines)
    return m, objects


def light():
    E.world_hdri(0.85, SKY_TOWARD)
    E.sun(SUN_TOWARD, 5.8, (1.0, 0.67, 0.39), 2.8)


VIEWS = {  # name: three.js position / target, matching cameraStops.ts
    "hero": ((0.0, 3.4, 14.0), (0.0, 2.3, -4.0)),
    "terrace": ((1.4, 3.35, -8.0), (-0.2, 3.0, -26.0)),
    "house": ((-1.0, 3.6, -3.0), (-7.4, 3.0, -10.5)),
}


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.15)
    light()
    build()
    for view in args.views.split(","):
        if view == "vista":   # linear EXR used as the picture beyond the cave mouth
            E.camera(E.blender((0.0, 5.2, 6.0)), E.blender((0.0, 3.6, -34.0)), 28)
            settings = bpy.context.scene.render.image_settings
            settings.file_format, settings.color_depth = "OPEN_EXR", "16"
            E.render(E.OUT / "vista.exr")
            settings.file_format, settings.color_depth = "PNG", "8"
        else:
            position, target = VIEWS[view]
            E.camera(E.blender(position), E.blender(target), 35)
            E.render(E.REPORTS / f"p4-world2-valley-{'blender' if view == 'hero' else view}{args.tag}.png")


if __name__ == "__main__":
    main()

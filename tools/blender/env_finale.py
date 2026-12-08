#!/usr/bin/env python3
"""The Finale, the Meeting Place: a timber and stone pavilion on a ridge over the valley at golden hour.

The pavilion is empty: no figure, portrait or silhouette, and no lettering.

    blender -b --factory-startup --python tools/blender/env_finale.py -- --width 960 --samples 24 --views arrive,outlook
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_common as E  # noqa: E402
import env_horizon as H  # noqa: E402
import env_valley as V  # noqa: E402

RNG = random.Random(1974)
SUN_TOWARD = Vector((-0.78, 0.2, 0.3)).normalized()
SKY_TOWARD = Vector((-0.5, 1.0, 0.0)).normalized()
EXPOSURE = 0.15
FLOOR = 0.32
CENTRE = 4.4   # the pavilion's middle, Blender y
VIEWS = {  # three.js position / target, matching cameraStops.ts
    "arrive": ((4.6, 2.9, 8.6), (-0.7, 1.9, -5.0)),
    "outlook": ((0.2, 2.15, -1.1), (-0.2, 1.7, -20.0)),
}
KIRI = [(1.2, 0.75, -0.2), (1.45, 0.78, -5.0)]
HAZE = {"color": (0.7, 0.46, 0.31), "start": 40.0, "range": 360.0, "max": 0.8, "viewer": (0.0, -8.0, 3.0)}


def light() -> None:
    E.HAZE.update(HAZE)
    E.world_hdri(0.8, SKY_TOWARD)
    E.sun(SUN_TOWARD, 6.4, (1.0, 0.52, 0.2), 2.6)


def ridge_height(x: float, y: float) -> float:
    """A rounded promontory: flat where the pavilion stands, falling away to the valley floor."""
    d = math.hypot(x / 1.15, (y - 0.5) / (1.0 if y > 0.5 else 3.0))
    edge = 10.0 + 1.6 * E.fbm((x, y, 1.0), 0.14, 3)
    over = max(0.0, d - edge)
    fall = min(21.0, over * 0.55 + over * over * 0.09)
    flat = min(1.0, max(0.0, (math.hypot(x, y - CENTRE) - 4.2) / 3.0))
    return -fall + flat * 0.22 * E.fbm((x, y, 6.0), 0.35, 4) - 0.03


def materials() -> dict:
    m = H.materials()
    g = E.Graph("ridge_turf")
    grass = g.mix(1.0, g.box_texture("leafy_grass_diff.jpg", 2.4), (1.5, 1.25, 0.6), "MULTIPLY")
    dirt = g.mix(1.0, g.box_texture("rocky_trail_diff.jpg", 2.4), (1.4, 1.08, 0.8), "MULTIPLY")
    p = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs
    off = g.math("ADD", g.math("ABSOLUTE", p["X"]), g.math("MULTIPLY", g.math("SUBTRACT", g.noise(1.2, 4.0), 0.5), 1.4))
    color = g.mix(g.ramp(off, 0.9, 1.5), dirt, grass)
    normal = g.node("ShaderNodeNewGeometry").outputs["True Normal"]
    up = g.node("ShaderNodeSeparateXYZ", {0: normal}).outputs["Z"]
    rock = g.mix(1.0, g.box_texture("rock_face_03_diff.jpg", 6.0), (0.85, 0.75, 0.66), "MULTIPLY")
    color = g.mix(g.ramp(up, 0.55, 0.8), rock, color)
    m["turf"] = g.finish(g.principled(color, 0.95, g.luminance(color), 0.8, 0.1), False)
    m.update({
        "plinth": E.surface("plinth_stone", "rustic_stone_wall_02_diff.jpg", 1.4, (1.0, 0.92, 0.82), 1.0, haze=False,
                            saturation=0.55),
        "flag": E.surface("floor_stone", "rock_face_03_diff.jpg", 2.0, (1.05, 0.94, 0.82), 0.5, haze=False),
        "timber": E.surface("pavilion_timber", "weathered_brown_planks_diff.jpg", 1.1, (0.95, 0.58, 0.36), 0.5, haze=False),
        "slate": E.surface("pavilion_slate", "roof_slates_03_diff.jpg", 1.4, (0.8, 0.74, 0.72), 0.9, roughness=0.6,
                           haze=False),
        "brass": E.flat("brass_cap", (0.6, 0.36, 0.1), 0.35, haze=False),
        "glow": E.flat("lamp_glow", (1.0, 0.46, 0.12), haze=False, emission=5.0),
    })
    brass = m["brass"].node_tree.nodes
    next(n for n in brass if n.type == "BSDF_PRINCIPLED").inputs["Metallic"].default_value = 1.0
    return m


def hip_roof(b: E.Builder, m: dict, half_x: float, half_y: float, base: float, rise: float, top: float) -> None:
    """One tier: timber soffit and overlapping slate courses on four sides, ending in a smaller rectangle."""
    courses = max(5, int(math.hypot(rise, half_x - half_x * top) / 0.2))
    centre = Vector((0, CENTRE, 0))

    def corner(t: float, sx: int, sy: int) -> Vector:
        k = 1 - (1 - top) * t
        lift = base + rise * t ** 1.25 + 0.12 * (1 - t) ** 4   # eaves kick up a little
        return centre + Vector((sx * half_x * k, sy * half_y * k, lift))

    ring = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for c in range(courses):
        t0, t1 = c / courses, min(1.0, (c + 1.35) / courses)
        for i in range(4):
            a, d = ring[i], ring[(i + 1) % 4]
            p0, p1 = corner(t0, *a), corner(t0, *d)
            q0, q1 = corner(t1, *a), corner(t1, *d)
            count = max(2, int((p1 - p0).length / 0.34))
            for k in range(count):
                f0, f1 = k / count, (k + 0.94) / count
                lift = Vector((0, 0, 0.035 + RNG.uniform(0.0, 0.018)))
                quad = [p0.lerp(p1, f0) + lift, p0.lerp(p1, f1) + lift, q0.lerp(q1, f1) + Vector((0, 0, 0.012)),
                        q0.lerp(q1, f0) + Vector((0, 0, 0.012))]
                b.add(m["slate"], quad, [(0, 1, 2, 3)])
    for i in range(4):
        a, d = ring[i], ring[(i + 1) % 4]
        b.add(m["timber"], [corner(0, *a), corner(1, *a), corner(1, *d), corner(0, *d)], [(0, 1, 2, 3)])
        steps = 7
        for s in range(steps):   # hip ridge on each corner
            p, q = corner(s / steps, *a), corner((s + 1) / steps, *a)
            mid, run = (p + q) / 2, q - p
            b.box(m["timber"], tuple(mid + Vector((0, 0, 0.06))), (0.13, 0.1, run.length * 1.1),
                  rotation=run.to_track_quat("Z", "Y").to_matrix().to_4x4())


def pavilion(b: E.Builder, m: dict) -> None:
    hx, hy = 3.1, 2.6
    V.RNG.seed(11)
    for sx, sy, ex, ey in ((-hx, -hy, hx, -hy), (hx, -hy, hx, hy), (hx, hy, -hx, hy), (-hx, hy, -hx, -hy)):
        V.dry_wall(b, m["plinth"], (sx * 1.12, CENTRE + sy * 1.14, 0), (ex * 1.12, CENTRE + ey * 1.14, 0), -0.5,
                   0.5 + FLOOR - 0.07)
    y = CENTRE - hy - 0.28
    while y < CENTRE + hy + 0.28:
        d = RNG.uniform(0.5, 0.8)
        x = -hx - 0.34
        while x < hx + 0.34:
            w = RNG.uniform(0.55, 0.95)
            w = min(w, hx + 0.34 - x)
            b.box(m["flag"], (x + w / 2, y + d / 2, FLOOR - 0.06), (w - 0.025, d - 0.025, 0.12), None, 0.008, RNG)
            x += w
        y += d
    b.box(m["flag"], (0, CENTRE - hy - 0.65, 0.07), (1.9, 0.55, 0.16), None, 0.012, RNG)   # the step
    posts = [(sx * hx * f, sy * hy) for sy in (-1, 1) for sx, f in ((-1, 1), (1, 1))] + [(-hx, 0), (hx, 0)]
    top = FLOOR + 3.0
    for x, dy in posts:
        py = CENTRE + dy
        b.box(m["plinth"], (x, py, FLOOR + 0.12), (0.46, 0.46, 0.24), None, 0.03, RNG)
        b.box(m["timber"], (x, py, FLOOR + 1.6), (0.24, 0.24, 2.9))
        b.box(m["timber"], (x, py, top - 0.12), (0.38, 0.38, 0.14))
        for s in (-1, 1):   # brackets under the beams
            turn = Matrix.Rotation(s * math.radians(45), 4, "Y")
            b.box(m["timber"], (x + s * 0.28, py, top - 0.42), (0.09, 0.1, 0.72), rotation=turn)
    for dy in (-hy, hy):
        b.box(m["timber"], (0, CENTRE + dy, top + 0.05), (hx * 2 + 0.7, 0.2, 0.2))
    for x in (-hx, hx):
        b.box(m["timber"], (x, CENTRE, top + 0.05), (0.2, hy * 2 + 0.7, 0.2))
    for x in (-2.0, -0.65, 0.65, 2.0):
        b.box(m["timber"], (x, CENTRE, top + 0.2), (0.11, hy * 2 + 0.9, 0.13))
    # a low rail on the valley side and the flanks, with a bench inside it
    for a, c in (((-hx, hy), (hx, hy)), ((-hx, 0), (-hx, hy)), ((hx, 0), (hx, hy))):
        a, c = Vector((a[0], CENTRE + a[1], 0)), Vector((c[0], CENTRE + c[1], 0))
        run = c - a
        yaw = Matrix.Rotation(math.atan2(run.y, run.x), 4, "Z")
        mid = (a + c) / 2
        for z in (0.78, 0.5):
            b.box(m["timber"], (mid.x, mid.y, FLOOR + z), (run.length, 0.09, 0.08), rotation=yaw)
        for k in range(1, int(run.length / 0.34)):
            p = a + run * k / int(run.length / 0.34)
            b.box(m["timber"], (p.x, p.y, FLOOR + 0.39), (0.05, 0.05, 0.76))
    for x in (-hx + 0.42, hx - 0.42):
        b.box(m["timber"], (x, CENTRE + 1.2, FLOOR + 0.42), (0.55, 2.2, 0.09))
        for dy in (0.25, 2.15):
            b.box(m["plinth"], (x, CENTRE + dy, FLOOR + 0.19), (0.42, 0.28, 0.38), None, 0.02, RNG)
    hip_roof(b, m, hx + 0.95, hy + 0.95, top + 0.26, 1.15, 0.42)
    b.box(m["timber"], (0, CENTRE, top + 1.62), ((hx + 0.95) * 0.74, (hy + 0.95) * 0.74, 0.44))
    hip_roof(b, m, (hx + 0.95) * 0.58, (hy + 0.95) * 0.58, top + 1.86, 0.82, 0.08)
    apex = top + 2.68
    for z, s in ((0.06, 0.34), (0.24, 0.2), (0.42, 0.26), (0.62, 0.09)):
        b.box(m["brass"], (0, CENTRE, apex + z), (s, s, 0.16 if s > 0.1 else 0.3))
    for x in (-1.55, 1.55):   # two hanging lamps
        y = CENTRE - hy
        b.box(m["timber"], (x, y, top - 0.32), (0.015, 0.015, 0.46))
        b.box(m["glow"], (x, y, top - 0.7), (0.17, 0.17, 0.24))
        for z, s in ((-0.54, 0.28), (-0.85, 0.22)):
            b.box(m["brass"], (x, y, top + z), (s, s, 0.05))
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.box(m["brass"], (x + sx * 0.095, y + sy * 0.095, top - 0.7), (0.022, 0.022, 0.3))
        data = bpy.data.lights.new(f"lamp_{x}", "POINT")
        data.energy, data.color, data.shadow_soft_size = 28.0, (1.0, 0.55, 0.2), 0.12
        E.link(bpy.data.objects.new(f"lamp_{x}", data)).location = (x, y - 0.02, top - 0.7)


def build():
    V.WEB = True
    light()
    m = materials()
    # the same valley and peak as Chapter 01, in this scene's own light and haze
    land_material, snow_material = V.landscape_materials()
    rocks = [E.scanned_rock("rock_moss_set_01", 90, haze=False, variant=i, tint=(0.95, 0.84, 0.7)) for i in range(4)]
    pines = [E.pine_mesh(f"pine_{i}", m["needles"], m["bark"], 5 + i, 13 - i, 5) for i in range(3)]
    far = V.impostors(m, pines)

    ridge = V.grid("ridge", -34, 34, -24, 34, 136, 116, ridge_height, m["turf"])
    land = [V.grid("land", -300, 300, -40, 430, 130, 120, V.land_height, land_material, 1.35),
            V.grid("peaks", -420, 420, 450, 780, 130, 56, V.peak_height, snow_material)]
    b = E.Builder()
    pavilion(b, m)
    for x, y, top in ((-7.4, 2.0, 3.7), (-4.4, 9.0, 3.0), (8.6, 6.0, 3.5)):
        b.box(m["wood"], (x, y, (top + ridge_height(x, y)) / 2), (0.11, 0.11, top - ridge_height(x, y)))
    H.flag_line(b, m, (-7.4, 2.0, 3.55), (-4.4, 9.0, 2.85), 0.55, RNG)
    built = b.build("finale")

    for i in range(260):
        a = RNG.uniform(0, math.tau)
        x, y = math.cos(a) * RNG.uniform(5.0, 15.0), CENTRE + math.sin(a) * RNG.uniform(4.0, 11.0)
        if abs(x) < 1.8 and y < CENTRE:
            continue
        size = RNG.uniform(0.1, 0.35) if RNG.random() < 0.9 else RNG.uniform(0.7, 1.5)
        E.instance(RNG.choice(rocks), f"ridge_rock_{i}", (x, y, ridge_height(x, y)), size, (0, 0, RNG.uniform(0, 6.3)))
    tufts = [E.tuft_mesh(f"tuft_{i}", m[("moss", "dry", "dry")[i]], 500 + i, 9, 0.14, (0.2, 0.3, 0.16)[i])
             for i in range(3)]
    placed = 0
    while placed < 1100:
        x, y = RNG.uniform(-13, 13), RNG.uniform(-12, 13)
        if (abs(x) < 3.8 and abs(y - CENTRE) < 3.3) or abs(x) < 1.2 or ridge_height(x, y) < -1.5:
            continue
        E.instance(RNG.choice(tufts), f"tuft_i{placed}", (x, y, ridge_height(x, y)), RNG.uniform(0.6, 1.3),
                   (0, 0, RNG.uniform(0, 6.3)))
        placed += 1
    n = 0
    for _ in range(3000):   # pines frame the ridge and stay clear of the outlook
        x = RNG.choice((-1, 1)) * RNG.uniform(8.0, 24.0)
        y = RNG.uniform(-10.0, 16.0)
        z = ridge_height(x, y)
        if z < -7 or (abs(x) < 10 and y > 4) or E.fbm((x, y, 5), 0.12) < 0.0:
            continue
        h = RNG.uniform(3.0, 7.5)
        E.instance(RNG.choice(pines), f"pine_near_{n}", (x, y, z - 0.2), (h * RNG.uniform(0.85, 1.15),) * 2 + (h,),
                   (0, 0, RNG.uniform(0, 6.3)))
        n += 1
        if n >= 36:
            break
    n = 0
    for _ in range(80000):
        x = RNG.uniform(-220.0, 220.0)
        y = RNG.uniform(22.0, 340.0)
        z = V.land_height(x, y)
        grove = z < -17 and E.fbm((x, y, 31), 0.045, 3) < 0.08   # clumps on the valley floor, open ground between
        if abs(x) > 45 + y * 0.85 or grove or abs(V.land_height(x + 1.5, y) - z) > 1.65 or V.fields(x, y) > 0.05 \
                or E.fbm((x, y, 11), 0.028, 3) < -0.12:
            continue
        h = RNG.uniform(4.0, 8.0)
        E.instance(RNG.choice(far), f"pine_far_{n}", (x, y, z - 0.4), (h, h, h), (0, 0, math.atan2(-x, y + 8.0)))
        n += 1
        if n >= 4200:
            break
    print(f"far pines {n}", flush=True)
    return m, {"pavilion": built, "ridge": [ridge], "land": land}


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=EXPOSURE)
    build()
    for view in args.views.split(","):
        if view == "hero":
            view = "arrive"
        position, target = VIEWS[view]
        E.camera(E.blender(position), E.blender(target), 28)
        suffix = "" if view == "arrive" else f"-{view}"
        E.render(E.REPORTS / f"p5b-finale-blender{suffix}{args.tag}.png")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""The hand-made props: the trail marker, the terrace telescope and the signal lantern. No lettering.

Each is modelled with its foot at the origin, lit like the place it stands in, and baked into props.glb.

    blender -b --factory-startup --python tools/blender/env_props.py -- --width 1920 --samples 96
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
import env_gallery as G  # noqa: E402
import env_valley  # noqa: E402

RNG = random.Random(5150)
SIGNAL = (0.783, 0.0648, 0.0437)   # #E5483B, linear
SPACING = 8.0                      # props stand apart while baking so none shades another


def materials() -> dict:
    return {
        "timber": G.wood("prop_timber", (0.8, 0.46, 0.26), 0.9, 0.55),
        "carved": G.wood("prop_carved", (1.35, 0.8, 0.45), 0.7, 0.5),
        "dark": G.wood("prop_dark_wood", (0.4, 0.22, 0.14), 0.6, 0.45),
        "brass": G.paint("prop_brass", (0.72, 0.47, 0.16), 0.3, 1.0),
        "copper": G.paint("prop_copper", (0.74, 0.31, 0.15), 0.34, 1.0),
        "patina": G.paint("prop_patina", (0.2, 0.13, 0.08), 0.5, 1.0),
        "black": G.paint("prop_black", (0.008, 0.008, 0.009), 0.4),
        "lens": G.paint("prop_lens", (0.02, 0.05, 0.09), 0.05),
        "core": G.paint("prop_core", SIGNAL, 0.5, 0.0, 1.5),
        "soil": G.stone("prop_ground", "rocky_trail_diff.jpg", (0.75, 0.62, 0.46), 2.4),
    }


def marker(m, origin: Vector) -> list:
    """A cairn of scanned stones round a carved timber post that carries a small blank brass plaque."""
    s = G.Shapes(Matrix.Translation(origin))
    s.cube(m["timber"], (0, 0.04, 0.66), (0.15, 0.13, 1.32))
    for z, w in [(1.34, 0.22), (1.39, 0.17)]:
        s.cube(m["carved"], (0, 0.04, z), (w, w - 0.02, 0.05))
    s.poly(m["timber"], [(-0.085, -0.045, 1.415), (0.085, -0.045, 1.415), (0.085, 0.125, 1.415), (-0.085, 0.125, 1.415),
                         (0, 0.04, 1.53)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])
    for z in (0.56, 0.68, 0.8):   # carved lozenges below the plaque
        s.cube(m["carved"], (0, -0.028, z), (0.058, 0.014, 0.058), (0, math.pi / 4, 0))
    for z in (0.92, 1.28):
        s.cube(m["carved"], (0, 0.04, z), (0.17, 0.15, 0.028))
    s.cube(m["patina"], (0, -0.032, 1.1), (0.25, 0.014, 0.2))
    s.cube(m["brass"], (0, -0.043, 1.1), (0.222, 0.012, 0.172))
    for x in (-0.09, 0.09):
        for z in (1.035, 1.165):
            s.ball(m["patina"], (x, -0.05, z), 0.01, 8)
    made = s.finish("marker")
    stones = [E.scanned_rock("rock_moss_set_01", 650, haze=False, variant=i, tint=(1.0, 0.94, 0.84)) for i in range(4)]
    # (x, y, z of the stone's foot, width, height)
    heap = [(-0.24, -0.1, 0.0, 0.46, 0.24), (0.23, -0.12, 0.0, 0.44, 0.22), (0.06, 0.24, 0.0, 0.5, 0.26),
            (-0.28, 0.17, 0.0, 0.34, 0.2), (0.0, -0.19, 0.0, 0.34, 0.17), (-0.12, -0.06, 0.18, 0.36, 0.2),
            (0.15, 0.01, 0.17, 0.35, 0.19), (0.0, 0.15, 0.2, 0.32, 0.18), (0.0, -0.07, 0.34, 0.25, 0.15)]
    for i, (x, y, z, width, height) in enumerate(heap):
        proto = stones[i % 4]
        zs = [v.co.z for v in proto.vertices]
        obj = E.instance(proto, f"marker_stone_{i}", (0, 0, 0), width, (0, 0, RNG.uniform(0, 6.3)))
        obj.scale.z = height / (max(zs) - min(zs))
        obj.location = origin + Vector((x, y, z - min(zs) * obj.scale.z))
        made.append(obj)
    return made


def telescope(m, origin: Vector) -> list:
    """A brass and timber glass on a wooden tripod, its eyepiece towards the visitor."""
    s = G.Shapes(Matrix.Translation(origin))
    hub = Vector((0, 0, 1.08))
    for k in range(3):
        a = math.tau * k / 3 + math.pi / 2
        foot = Vector((math.cos(a) * 0.48, math.sin(a) * 0.48, 0.0))
        top = hub + Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, -0.03))
        s.rod(m["timber"], foot.lerp(top, 0.07), top, 0.03, 10)
        s.rod(m["brass"], foot, foot.lerp(top, 0.09), 0.034, 10)
        s.rod(m["brass"], foot.lerp(top, 0.44), foot.lerp(top, 0.49), 0.036, 10)
        s.rod(m["brass"], foot.lerp(top, 0.465), (0, 0, foot.lerp(top, 0.465).z), 0.009, 8)
    s.lathe(m["brass"], [(0, -0.05), (0.085, -0.05), (0.095, 0.0), (0.06, 0.035), (0.032, 0.05), (0.032, 0.14), (0, 0.14)],
            hub, 20)
    # the tube: aimed up the valley, turned so its length shows from the terrace camera
    aim = Vector((-0.62, 0.74, 0.2)).normalized()
    side = aim.cross(Vector((0, 0, 1))).normalized()
    pivot = hub + Vector((0, 0, 0.27))
    for sign in (-1, 1):
        s.rod(m["brass"], hub + Vector((0, 0, 0.13)) + side * sign * 0.03, pivot + side * sign * 0.115, 0.016, 10)
        s.rod(m["patina"], pivot + side * sign * 0.095, pivot + side * sign * 0.14, 0.032, 14)
    turn = aim.to_track_quat("Z", "Y").to_matrix().to_4x4()

    def band(mat, profile):
        s.lathe(m[mat], profile, pivot, 28, turn)

    band("brass", [(0, -0.46), (0.07, -0.46), (0.07, -0.36), (0.078, -0.35)])
    band("dark", [(0.074, -0.35), (0.09, 0.28)])
    band("brass", [(0.09, 0.28), (0.1, 0.29), (0.102, 0.52), (0.12, 0.53), (0.122, 0.64), (0.106, 0.645), (0.1, 0.6)])
    band("lens", [(0.1, 0.6), (0.06, 0.612), (0, 0.616)])
    for z, r in [(-0.2, 0.083), (0.02, 0.089), (0.24, 0.096)]:
        band("brass", [(r - 0.004, z), (r + 0.006, z + 0.008), (r + 0.006, z + 0.036), (r - 0.003, z + 0.044)])
    band("brass", [(0, -0.6), (0.026, -0.6), (0.026, -0.46), (0.045, -0.455)])
    band("black", [(0, -0.66), (0.036, -0.655), (0.032, -0.6), (0, -0.6)])
    up = side.cross(aim).normalized()
    s.rod(m["brass"], pivot + up * 0.13 - aim * 0.22, pivot + up * 0.13 + aim * 0.16, 0.022, 14)   # finder
    for z in (-0.17, 0.11):
        s.rod(m["patina"], pivot + up * 0.07 + aim * z, pivot + up * 0.125 + aim * z, 0.01, 8)
    return s.finish("telescope")


def lantern(m, origin: Vector) -> tuple[list, list]:
    """A six-sided copper lantern with a tiered cap. Returns (baked body, glowing core)."""
    s = G.Shapes(Matrix.Translation(origin))
    s.lathe(m["copper"], [(0, 0.0), (0.17, 0.0), (0.175, 0.025), (0.14, 0.04), (0.145, 0.065), (0.115, 0.085), (0, 0.085)],
            (0, 0, 0), 6)
    for k in range(6):
        a = math.tau * k / 6
        c, n = Vector((math.cos(a), math.sin(a), 0)), Vector((math.cos(a + math.tau / 6), math.sin(a + math.tau / 6), 0))
        s.wire(m["copper"], [c * 0.11 + Vector((0, 0, 0.08)), c * 0.128 + Vector((0, 0, 0.2)),
                             c * 0.11 + Vector((0, 0, 0.32))], 0.009)
        s.rod(m["patina"], c * 0.128 + Vector((0, 0, 0.2)), n * 0.128 + Vector((0, 0, 0.2)), 0.005)
        for z in (0.1, 0.3):
            s.rod(m["copper"], c * 0.112 + Vector((0, 0, z)), n * 0.112 + Vector((0, 0, z)), 0.008)
    s.lathe(m["copper"], [(0, 0.318), (0.135, 0.318), (0.185, 0.335), (0.105, 0.37), (0.07, 0.4), (0.1, 0.41),
                          (0.05, 0.445), (0.025, 0.46), (0, 0.46)], (0, 0, 0), 6)
    s.ball(m["brass"], (0, 0, 0.475), 0.022, 12)
    s.ring(m["patina"], (0, 0, 0.528), 0.04, 0.007)
    s.lathe(m["patina"], [(0.05, 0.085), (0.035, 0.11), (0, 0.115)], (0, 0, 0), 12)
    glow = G.Shapes(Matrix.Translation(origin))
    glow.lathe(m["core"], [(0, 0.113), (0.04, 0.135), (0.055, 0.18), (0.042, 0.23), (0.018, 0.27), (0, 0.29)], (0, 0, 0), 10)
    return s.finish("lantern"), glow.finish("lantern_core")


def ground(m) -> list:
    s = G.Shapes()
    s.cube(m["soil"], (SPACING, 0, -0.05), (SPACING * 4, 12, 0.1))
    return s.finish("ground")


def valley_light() -> list:
    before = set(bpy.data.objects)
    env_valley.light()
    return [o for o in bpy.data.objects if o not in before]


def cave_light(origin: Vector) -> None:
    """The lantern's own setting: dim cave, daylight from the mouth behind it, red from within."""
    E.world_hdri(0.25, Vector((0.2, 1.0, 0.0)).normalized())
    E.sun(Vector((-0.3, 1.0, 0.56)).normalized(), 5.0, (1.0, 0.66, 0.36), 1.0)
    E.area("fill", origin + Vector((-1.0, -2.2, 1.4)), origin + Vector((0, 0, 0.2)), 28.0, (0.75, 0.72, 0.8), 1.6)
    data = bpy.data.lights.new("core_glow", "POINT")
    data.energy, data.color, data.shadow_soft_size = 3.5, SIGNAL, 0.04
    lamp = E.link(bpy.data.objects.new("core_glow", data))
    lamp.location = origin + Vector((0, 0, 0.2))


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.15)
    m = materials()
    valley_light()
    ground(m)
    marker(m, Vector((-1.35, 0, 0)))
    telescope(m, Vector((0.0, 0.15, 0)))
    s = G.Shapes()   # a stone block lifts the lantern to a comparable height in the still
    s.cube(m["soil"], (1.35, 0, 0.35), (0.5, 0.5, 0.7))
    s.finish("block")
    lantern(m, Vector((1.35, 0, 0.7)))
    data = bpy.data.lights.new("core_glow", "POINT")
    data.energy, data.color, data.shadow_soft_size = 3.5, SIGNAL, 0.04
    E.link(bpy.data.objects.new("core_glow", data)).location = (1.35, 0, 0.9)
    E.camera((0.35, -3.9, 1.75), (0.0, 0.0, 0.82), 42)
    E.render(E.REPORTS / f"p4-props-blender{args.tag}.png")


if __name__ == "__main__":
    main()

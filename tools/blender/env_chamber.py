#!/usr/bin/env python3
"""The Unmapped Chamber: a round chamber deeper in the mountain, smooth stone and floating forms.

Cobalt and warm-white light only. Nothing here stands for a particular piece of work.

    blender -b --factory-startup --python tools/blender/env_chamber.py -- --width 1280 --samples 48 --views chamber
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
from env_gallery import Shapes, lamp, paint, stone, three  # noqa: E402

RNG = random.Random(1414)
RADIUS = 7.0
CENTRE = Vector((0.0, 1.0, 0.0))     # of the round floor
HEART = Vector((0.0, 2.8, 2.05))     # the middle of the great ring
COBALT = (0.06, 0.18, 1.0)
WARM = (1.0, 0.9, 0.76)


def stops() -> list[tuple[tuple, tuple]]:
    """Camera (position, target) in three.js space: the establishing view, then the ring."""
    return [(three(0.0, -5.4, 2.05), three(0.0, 2.0, 1.75)),
            (three(1.7, -2.6, 1.75), three(-0.1, 2.8, 1.8))]


def kiri_spot(n: int) -> tuple[float, float, float]:
    return [three(0.95, -1.2, 0.85), three(-0.9, 1.35, 1.4)][n]


def anchor_points() -> dict:
    return {"anchor_ring": three(HEART.x, HEART.y, HEART.z)}


def smooth_stone(name, tone, metres, roughness):
    """Dressed stone: the rock photo only tints a flat colour, so the surface reads as worked and calm."""
    g = E.Graph(name)
    grain = g.math("ADD", g.math("MULTIPLY", g.luminance(g.box_texture("rock_face_03_diff.jpg", metres)), 0.9), 0.72)
    color = g.mix(1.0, g.node("ShaderNodeCombineColor", {0: grain, 1: grain, 2: grain}).outputs[0], tone, "MULTIPLY")
    return g.finish(g.principled(color, roughness, g.luminance(color), 0.12, 0.03), haze=False)


def make_materials() -> dict:
    return {
        "wall": smooth_stone("chamber_wall", (0.17, 0.17, 0.19), 5.5, 0.7),
        "floor": smooth_stone("chamber_floor", (0.1, 0.105, 0.12), 4.0, 0.22),
        "slab": stone("chamber_slab", "rock_face_03_diff.jpg", (0.9, 0.88, 0.86), 2.2, 0.45, 0.15, 0.1),
        "dark": stone("chamber_basalt", "rock_face_03_diff.jpg", (0.22, 0.23, 0.27), 1.8, 0.3, 0.1, 0.1),
        "cobalt": paint("cobalt_line", COBALT, 0.4, 0.0, 5.0),
        "warm": paint("warm_line", (1.0, 0.82, 0.58), 0.4, 0.0, 4.0),
        "orb": paint("warm_orb", (1.0, 0.86, 0.66), 0.4, 0.0, 7.0),
        "brass": paint("chamber_brass", (0.55, 0.42, 0.22), 0.28, 1.0),
        "sky": paint("oculus_sky", (0.75, 0.82, 0.95), 1.0, 0.0, 2.5),
    }


# --------------------------------------------------------------------------------------- shell

def dome(m) -> list:
    """Wall and vault as one smooth surface of revolution, gently uneven, open at the top."""
    around, up = 112, 40
    verts, faces = [], []
    for j in range(up + 1):
        t = j / up
        if t < 0.4:
            r, z = RADIUS, 3.0 * t / 0.4
        else:
            a = (t - 0.4) / 0.6 * math.radians(78)
            r, z = RADIUS * math.cos(a), 3.0 + 3.6 * math.sin(a)
        for i in range(around):
            a = math.tau * i / around
            p = CENTRE + Vector((r * math.cos(a), r * math.sin(a), z))
            swell = 0.22 * E.fbm(p, 0.4, 3) + 0.03 * E.fbm(p, 1.8, 2)
            # shallow vertical flutes catch the grazing light
            flute = 0.12 * (abs(math.sin(a * 14)) ** 0.35 - 0.7) if t < 0.5 else 0.0
            verts.append(p + Vector((math.cos(a), math.sin(a), 0)) * (swell + flute))
    for j in range(up):
        for i in range(around):
            a, b = j * around + i, j * around + (i + 1) % around
            faces.append((a, a + around, b + around, b))       # normals look inward
    # One unbroken sheet in the atlas (angle across, height up), cut once behind the visitor: no seams in view.
    uvs = []
    for j in range(up):
        for i in range(around):
            u0 = ((i - around * 3 // 4) % around) / around
            u1 = u0 + 1 / around
            v0, v1 = (0.004 + 0.992 * k / up for k in (j, j + 1))
            uvs.append([(u0, v0), (u0, v1), (u1, v1), (u1, v0)])
    return [E.mesh_object("chamber_dome", verts, faces, m["wall"], uvs, smooth=True)]


def floor(b: Shapes, m) -> None:
    base = (CENTRE.x, CENTRE.y, 0.0)
    b.lathe(m["floor"], [(RADIUS + 0.4, -0.02), (3.6, 0.0), (0.0, 0.0)], base, 96)
    for r in (2.6, 4.6):      # thin inlaid circles
        b.ring(m["brass"], (HEART.x, HEART.y, 0.0), r, 0.016, Matrix.Rotation(math.pi / 2, 4, "X"), 128, 6)
    # a low two-step dais under the ring
    for radius, top in ((1.9, 0.12), (1.45, 0.24)):
        b.lathe(m["slab"], [(radius, top - 0.12), (radius, top - 0.015), (radius - 0.02, top), (0, top)], (HEART.x, HEART.y, 0), 72)
    b.ring(m["cobalt"], (HEART.x, HEART.y, 0.125), 1.915, 0.012, Matrix.Rotation(math.pi / 2, 4, "X"), 128, 6)


def oculus(b: Shapes, m) -> None:
    top = CENTRE + Vector((0, 0, 6.6))
    b.lathe(m["sky"], [(0, 0.55), (RADIUS * 0.3, 0.55)], top, 48)
    b.ring(m["slab"], top, RADIUS * math.cos(math.radians(78)) + 0.06, 0.16, Matrix.Rotation(math.pi / 2, 4, "X"), 72, 10)


# --------------------------------------------------------------------------------------- forms

def monolith(position: Vector, size, turn, mat, edge, m) -> list:
    """A bevelled floating slab with one thin seam of light."""
    s = Shapes(Matrix.Translation(position) @ Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y")
               @ Matrix.Rotation(turn[0], 4, "X"))
    s.cube(mat, (0, 0, 0), size)
    made = s.build(f"monolith_{position.x:.1f}_{position.y:.1f}")
    bevel = made[0].modifiers.new("bevel", "BEVEL")
    bevel.width, bevel.segments = 0.035, 3
    bpy.context.view_layer.objects.active = made[0]
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    seam = Shapes(s.matrix)
    seam.cube(edge, (size[0] * 0.22, -size[1] / 2 - 0.002, 0), (0.016, 0.006, size[2] * 0.82))
    return made + seam.finish(f"seam_{position.x:.1f}_{position.y:.1f}")


def forms(m) -> list:
    made = []
    for x, y, z, size, turn, mat, edge in [
        (-3.1, 3.6, 2.2, (0.75, 0.3, 2.6), (0.04, 0.09, 0.45), "slab", "cobalt"),
        (3.2, 4.0, 1.9, (0.65, 0.34, 2.2), (-0.05, -0.12, -0.5), "slab", "warm"),
        (-4.1, 1.0, 1.55, (0.6, 0.28, 1.7), (0.02, -0.1, 0.85), "dark", "warm"),
        (4.3, 1.4, 2.7, (0.5, 0.26, 1.5), (0.1, 0.14, -0.9), "dark", "cobalt"),
        (-1.9, 6.2, 3.3, (0.45, 0.22, 1.3), (0.0, 0.2, 0.2), "dark", "cobalt"),
        (2.0, 6.4, 3.0, (0.5, 0.24, 1.6), (0.05, -0.16, -0.2), "dark", "warm"),
        (-2.6, 0.2, 3.5, (0.34, 0.34, 0.34), (0.5, 0.6, 0.3), "slab", "cobalt"),
        (2.4, 0.9, 0.85, (0.26, 0.26, 0.26), (0.7, 0.4, 0.9), "slab", "cobalt"),
        (-2.3, 1.8, 0.7, (0.18, 0.18, 0.18), (0.3, 0.8, 0.4), "dark", "warm"),
    ]:
        made += monolith(Vector((x, y, z)), size, turn, m[mat], m[edge], m)
    s = Shapes()
    upright = Matrix.Rotation(0, 4, "Z")
    s.ring(m["slab"], HEART, 1.5, 0.1, upright, 144, 20)
    s.ring(m["warm"], HEART + Vector((0, -0.02, 0)), 1.39, 0.012, upright, 144, 6)
    s.ring(m["brass"], HEART, 1.86, 0.022, Matrix.Rotation(0.55, 4, "Z") @ Matrix.Rotation(0.3, 4, "X"), 128, 8)
    s.ring(m["dark"], HEART, 2.2, 0.035, Matrix.Rotation(-0.75, 4, "Z") @ Matrix.Rotation(-0.18, 4, "X"), 128, 10)
    s.ball(m["orb"], HEART, 0.2, 32)
    s.ring(m["brass"], HEART, 0.36, 0.008, Matrix.Rotation(1.0, 4, "X"), 64, 6)
    for k in range(14):     # small bodies drifting round the ring
        a = math.tau * k / 14 + 0.2
        p = HEART + Vector((math.cos(a) * 2.55, 0.4 * math.sin(a * 3), math.sin(a) * 1.9))
        if p.z > 0.4:
            s.ball(m["slab" if k % 3 else "brass"], p, 0.035 + 0.03 * RNG.random(), 14)
    return made + s.finish("rings")


# --------------------------------------------------------------------------------------- light

def light() -> None:
    E.world_hdri(0.25, Vector((0.0, 0.2, 1.0)).normalized())
    top = CENTRE + Vector((0, 0, 6.7))
    E.area("oculus_light", top, (0.0, 1.8, 0.0), 260.0, WARM, 2.6)
    lamp("POINT", "heart", HEART + Vector((0, -0.35, 0)), 55.0, (1.0, 0.76, 0.5), shadow_soft_size=0.2)
    for x, y in ((-4.6, 4.6), (4.6, 4.8), (0.0, 7.2)):      # cobalt wash up the far wall
        E.area(f"cobalt_{x}_{y}", (x, y, 0.35), (x * 1.5, y + 2.0, 3.0), 90.0, COBALT, 1.6)
    for x in (-5.4, 5.4):
        E.area(f"cobalt_side_{x}", (x, -0.8, 0.4), (x * 1.4, 0.0, 2.6), 40.0, COBALT, 1.2)
    E.area("key", (-3.0, -3.6, 4.2), (0.0, 2.8, 1.2), 110.0, WARM, 2.2)
    E.area("entrance_fill", (1.5, -5.6, 2.4), (0.0, 2.0, 1.4), 35.0, (0.7, 0.78, 1.0), 3.0)


# --------------------------------------------------------------------------------------- build

def build():
    m = make_materials()
    ground, top = Shapes(), Shapes()
    floor(ground, m)
    oculus(top, m)
    light()
    groups = {"floor": ground.finish("floor"), "shell": dome(m), "forms": forms(m) + top.finish("oculus")}
    for name, made in groups.items():
        count = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
        print(f"ENV tris group {name}: {count:,}", flush=True)
    return m, groups


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.4)
    build()
    table = stops()
    names = ["chamber", "ring"]
    for view in args.views.split(","):
        position, target = table[names.index(view)]
        E.camera(E.blender(position), E.blender(target), 28 if view == "chamber" else 35)
        suffix = "" if view == "chamber" and not args.tag else f"-{view}{args.tag}"
        E.render(E.REPORTS / f"p5a-chamber-blender{suffix}.png")


if __name__ == "__main__":
    main()

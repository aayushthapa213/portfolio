#!/usr/bin/env python3
"""The Entrance: one continuous rock shell, a worn dirt path and the valley beyond the mouth.

Run env_valley.py with `--views vista` first: it writes the picture used beyond the mouth.

    blender -b --python tools/blender/env_cave.py -- --stage look --width 960 --samples 48
"""

from __future__ import annotations

import math
import random
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector, noise

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_common as E  # noqa: E402

RNG = random.Random(8041)
MOUTH_Y = 7.0
WEB = False   # lighter geometry for the exported GLB
SUN_TOWARD = Vector((-0.30, 1.0, 0.56)).normalized()


def path_x(y: float) -> float:
    return 0.75 * math.sin(y * 0.27 + 0.4) + 0.2


def smooth(a: float, b: float, v: float) -> float:
    t = min(1.0, max(0.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def floor_height(x: float, y: float) -> float:
    off = abs(x - path_x(y))
    rough = smooth(0.7, 2.2, off)
    h = 0.12 * E.fbm((x, y, 0), 0.35, 4)
    h += rough * (0.22 * E.fbm((x, y, 2), 1.1, 4) + 0.35 * max(0.0, off - 2.5) ** 1.1 * 0.35)
    h -= 0.06 * (1 - rough)
    h -= smooth(MOUTH_Y + 1.5, MOUTH_Y + 5.0, y) * 2.6
    return h


def section(y: float):
    """Half-width, height above centre, centre x and centre z of the tunnel at depth y."""
    t = smooth(-6.0, MOUTH_Y, y)
    throat = 1.0 - 0.07 * math.sin(min(1.0, max(0.0, (y + 3) / 10)) * math.pi)
    return (8.6 - 3.7 * t) * throat, (5.9 - 2.55 * t) * throat, 0.25 * math.sin(y * 0.31) + 0.15, 1.15


def rock_offset(p: Vector) -> float:
    """Inward (negative) relief: big buttresses, fractured blocks and horizontal strata."""
    warped = Vector((p.x, p.y * 0.9, p.z * 1.5))
    big = noise.fractal(p * 0.22, 0.9, 2.0, 3, noise_basis="PERLIN_ORIGINAL")
    cells = noise.voronoi(warped * 0.62, distance_metric="DISTANCE", exponent=2.5)[0]
    blocks = cells[1] - cells[0]
    strata = noise.noise(Vector((p.x * 0.18, p.y * 0.18, p.z * 2.1)))
    fine = noise.fractal(p * 1.9, 0.8, 2.1, 4, noise_basis="PERLIN_ORIGINAL")
    return 0.85 * big + 0.55 * min(blocks, 0.7) + 0.2 * strata + 0.09 * fine


def shell(mat) -> bpy.types.Object:
    around, deep, face = (150, 112, 16) if WEB else (220, 150, 20)
    verts, faces = [], []
    rows = [(-16.0 + (MOUTH_Y + 16.0) * (j / deep) ** 0.85, 1.0) for j in range(deep + 1)]
    # The lip rolls outward into the cliff face so no edge of the shell is ever visible.
    rows += [(MOUTH_Y + 0.9 * math.sin(math.pi * 0.5 * k / face) - max(0, k - face / 2) * 0.03, 1.0 + 3.0 * (k / face) ** 1.4)
             for k in range(1, face + 1)]
    for j, (y, flare) in enumerate(rows):
        a, b, cx, cz = section(min(y, MOUTH_Y))
        for i in range(around + 1):
            th = -0.5 + (math.pi + 1.0) * i / around
            c, s = math.cos(th), math.sin(th)
            # slightly squared arch with a lopsided shoulder
            sx = math.copysign(abs(c) ** 0.82, c)
            sz = math.copysign(abs(s) ** 0.9, s)
            lopsided = 1.0 + 0.1 * math.sin(th * 2.0 + 0.7) + 0.05 * math.sin(th * 5.0)
            p = Vector((cx + a * sx * flare * lopsided, y, cz + b * sz * flare * lopsided))
            radial = Vector((c, 0, s))
            lip = 1.0 + 0.5 * smooth(MOUTH_Y - 2.5, MOUTH_Y, y)
            offset = rock_offset(p) * lip
            verts.append(p - radial * offset)
    stride = around + 1
    for j in range(len(rows) - 1):
        for i in range(around):
            v = j * stride + i
            faces.append((v, v + stride, v + stride + 1, v + 1))
    return E.mesh_object("cave_shell", verts, faces, mat)


def floor(mat) -> bpy.types.Object:
    nx, ny = (96, 112) if WEB else (150, 170)
    verts, faces = [], []
    for j in range(ny + 1):
        y = -15.0 + (MOUTH_Y + 5.5 + 15.0) * j / ny
        for i in range(nx + 1):
            x = -10.0 + 20.0 * i / nx
            verts.append((x, y, floor_height(x, y)))
    for j in range(ny):
        for i in range(nx):
            v = j * (nx + 1) + i
            faces.append((v, v + 1, v + nx + 2, v + nx + 1))
    return E.mesh_object("cave_floor", verts, faces, mat, smooth=True)


def make_materials():
    def rock(name, tint, metres):
        g = E.Graph(name)
        color = g.box_texture("rock_face_03_diff.jpg", metres)
        color = g.node("ShaderNodeHueSaturation", {"Color": color, "Saturation": 0.8}).outputs[0]
        color = g.mix(1.0, color, tint, "MULTIPLY")
        color = g.mix(g.ramp(g.noise(0.35, 5.0), 0.42, 0.66), color, g.mix(1.0, color, (1.55, 1.1, 0.72), "MULTIPLY"))
        color = g.mix(g.ramp(g.noise(0.9, 4.0), 0.55, 0.72), color, g.mix(1.0, color, (0.45, 0.45, 0.5), "MULTIPLY"))
        # Moss on ledges that catch the daylight.
        up = g.node("ShaderNodeSeparateXYZ", {0: g.node("ShaderNodeNewGeometry").outputs["True Normal"]}).outputs["Z"]
        y = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Y"]
        moss = g.math("MULTIPLY", g.ramp(up, 0.15, 0.6), g.ramp(y, 1.5, MOUTH_Y))
        moss = g.math("MULTIPLY", moss, g.ramp(g.noise(1.4, 6.0), 0.42, 0.6))
        green = g.mix(1.0, g.box_texture("forrest_ground_01_diff.jpg", 1.4), (0.8, 1.5, 0.4), "MULTIPLY")
        color = g.mix(moss, color, green)
        height = g.math("ADD", g.luminance(color), g.math("MULTIPLY", g.noise(3.0, 8.0), 0.5))
        return g.finish(g.principled(color, 0.82, height, 0.9, 0.16), haze=False)

    g = E.Graph("cave_ground")
    gravel = g.mix(1.0, g.box_texture("rocky_trail_diff.jpg", 2.4), (0.66, 0.62, 0.58), "MULTIPLY")
    dirt = g.mix(1.0, g.box_texture("brown_mud_03_diff.jpg", 1.8), (2.3, 1.5, 0.95), "MULTIPLY")
    p = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs
    centre = g.math("ADD", g.math("MULTIPLY", g.math("SINE", g.math("ADD", g.math("MULTIPLY", p["Y"], 0.27), 0.4)), 0.75), 0.2)
    off = g.math("ABSOLUTE", g.math("SUBTRACT", p["X"], centre))
    off = g.math("ADD", off, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(1.2, 5.0), 0.5), 1.2))
    color = g.mix(g.ramp(off, 0.7, 1.1), dirt, gravel)
    ground = g.finish(g.principled(color, 0.88, g.luminance(color), 1.0, 0.09), haze=False)

    signal = E.flat("signal_red", (0.8, 0.008, 0.004), 0.35, haze=False, emission=2.4)
    return {
        "rock": rock("cave_rock", (0.8, 0.74, 0.68), 3.6),
        "cairn": rock("cairn_rock", (1.15, 1.05, 0.95), 1.1),
        "ground": ground,
        "signal": signal,
        "grass": E.flat("mouth_grass", (0.12, 0.17, 0.025), 0.8, haze=False),
        "straw": E.flat("mouth_straw", (0.36, 0.22, 0.045), 0.8, haze=False),
    }


def vista(strength: float = 0.92):
    """The valley beyond the mouth: a card carrying the linear render of the valley scene."""
    img = bpy.data.images.load(str(E.OUT / "vista.exr"))
    g = E.Graph("vista")
    uv = g.node("ShaderNodeTexCoord").outputs["UV"]
    tex = g.node("ShaderNodeTexImage", {"Vector": uv}, extension="EXTEND")
    tex.image = img
    color = g.mix(1.0, tex.outputs["Color"], (1.06, 1.0, 0.93), "MULTIPLY")
    mat = g.finish(g.node("ShaderNodeEmission", {"Color": color, "Strength": strength}).outputs[0], haze=False)
    distance, scale = 70.0, 0.6
    y = -11.0 + distance
    half_w = distance * (18.0 / 28.0) * scale
    half_h = half_w * 9 / 16
    cz = 2.3 - distance * (math.tan(math.radians(2.3)) * scale + math.tan(math.radians(3.4)))
    verts = [(-half_w, y, cz - half_h), (half_w, y, cz - half_h), (half_w, y, cz + half_h), (-half_w, y, cz + half_h)]
    obj = E.mesh_object("vista_card", verts, [(0, 1, 2, 3)], mat, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    obj.visible_shadow = False
    obj.visible_diffuse = False
    obj.visible_glossy = False
    return obj


def rocks_and_plants(m) -> dict:
    boulders = [E.scanned_rock("boulder_01", 1500, haze=False, tint=(0.8, 0.74, 0.68)),
                E.scanned_rock("namaqualand_boulder_02", 1500, haze=False, tint=(0.62, 0.55, 0.5))]
    small = [E.scanned_rock("rock_moss_set_01", 56 if WEB else 160, haze=False, variant=i, tint=(0.85, 0.8, 0.72)) for i in range(4)]
    placed, pebbles = [], []

    def rock(proto, x, y, size, sink=0.0, into=placed):
        into.append(E.instance(proto, f"rock_{len(into)}_{id(into) % 97}", (x, y, floor_height(x, y) - sink), size,
                               (RNG.uniform(-0.25, 0.25), RNG.uniform(-0.25, 0.25), RNG.uniform(0, 6.3))))

    # (x, y, size): heaps at the foot of both walls and framing the mouth.
    for x, y, s in [(-5.9, -1.0, 2.6), (-4.7, 2.2, 1.5), (-4.4, 5.2, 2.3), (-3.1, 6.6, 1.0), (-6.6, -4.5, 2.2),
                    (6.1, -2.0, 2.4), (5.0, 1.0, 1.1), (4.7, 4.6, 2.5), (3.4, 6.8, 1.3), (6.8, -5.0, 2.0),
                    (-3.7, -3.2, 0.9), (4.1, -4.0, 0.8), (-7.2, 1.5, 2.8), (7.3, 2.5, 2.6)]:
        rock(RNG.choice(boulders), x, y, s, 0.05 * s)
    for i in range(240 if WEB else 520):
        y = RNG.uniform(-11.0, MOUTH_Y + 2.5)
        off = RNG.uniform(0.75, 1.1) if i % 7 == 0 else RNG.uniform(1.1, 6.5)
        x = path_x(y) + RNG.choice((-1, 1)) * off
        size = RNG.uniform(0.05, 0.18) if off < 1.8 else RNG.uniform(0.1, 0.55) * (1 if i % 5 else 1.8)
        rock(RNG.choice(small), x, y, size, 0.02, pebbles)
    tufts = [E.tuft_mesh(f"grass_{i}", m["grass"], 40 + i, 9 if WEB else 30, 0.17, 0.36) for i in range(3)]
    tufts += [E.tuft_mesh("straw_0", m["straw"], 50, 9 if WEB else 26, 0.14, 0.45)]
    plants = []
    for i in range(240 if WEB else 520):
        y = MOUTH_Y + RNG.uniform(-2.8, 4.0) if i < (200 if WEB else 440) else RNG.uniform(-1.0, 4.0)
        x = RNG.uniform(-5.5, 5.5)
        if abs(x - path_x(y)) < 1.15 or (i >= (200 if WEB else 440) and abs(x) < 3.6):
            continue
        if E.fbm((x, y, 7), 0.8) < -0.05:
            continue
        plants.append(E.instance(RNG.choice(tufts), f"tuft_{i}", (x, y, floor_height(x, y)),
                                 RNG.uniform(0.55, 1.25), (0, 0, RNG.uniform(0, 6.3))))
    # Cairn and signal.
    cairn = []
    z = floor_height(2.4, 2.6) - 0.05
    for i, (w, h) in enumerate([(1.25, 0.34), (0.95, 0.3), (0.74, 0.25), (0.52, 0.2)]):
        obj = E.instance(small[i % 4], f"cairn_{i}", (2.4 + RNG.uniform(-0.05, 0.05), 2.6, z + h * 0.62), w,
                         (0, 0, RNG.uniform(0, 6.3)))
        zs = [v.co.z for v in obj.data.vertices]
        obj.scale.z = h * 1.15 / (max(zs) - min(zs))
        obj.location.z = z - min(zs) * obj.scale.z
        z += h
        cairn.append(obj)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.17, location=(2.4, 2.6, z + 0.27))
    beacon = bpy.context.object
    beacon.name = "signal_beacon"
    beacon.scale = (0.85, 0.85, 1.35)
    beacon.data.materials.append(m["signal"])
    glow = bpy.data.lights.new("signal_glow", "POINT")
    glow.energy, glow.color, glow.shadow_soft_size = 45.0, (1.0, 0.1, 0.05), 0.25
    lamp = E.link(bpy.data.objects.new("signal_glow", glow))
    lamp.location = (2.4, 2.45, z + 0.4)
    return {"boulders": placed, "pebbles": pebbles, "plants": plants, "cairn": cairn, "beacon": [beacon]}


def stalactites(mat) -> list:
    made = []
    for i in range(22):
        y = RNG.uniform(1.0, MOUTH_Y + 0.3)
        a, b, cx, cz = section(y)
        th = RNG.uniform(0.75, math.pi - 0.75)
        top = Vector((cx + a * math.cos(th), y, cz + b * math.sin(th) - 0.1))
        length, radius = RNG.uniform(0.15, 0.7), RNG.uniform(0.12, 0.28)
        verts, faces, sides, steps = [], [], 7, 5
        for k in range(steps + 1):
            f = k / steps
            r = radius * (1 - f) ** 1.2 + 0.008
            for s in range(sides):
                an = math.tau * s / sides
                wob = 1 + 0.35 * noise.noise(Vector((i * 3.1 + s, f * 4.0, 0.0)))
                verts.append(top + Vector((math.cos(an) * r * wob, math.sin(an) * r * wob, 0.45 - f * (length + 0.45))))
        for k in range(steps):
            for s in range(sides):
                v = k * sides + s
                w = k * sides + (s + 1) % sides
                faces.append((v, v + sides, w + sides, w))
        made.append(E.mesh_object(f"stalactite_{i}", verts, faces, mat))
    return made


def light():
    E.world_hdri(1.3, Vector((0.2, 1.0, 0.0)).normalized())
    E.sun(SUN_TOWARD, 11.0, (1.0, 0.66, 0.36), 1.0)
    E.area("mouth_bounce", (0.0, MOUTH_Y + 1.2, 3.0), (0.0, -2.0, 0.6), 520.0, (1.0, 0.7, 0.45), 5.5)
    E.area("cool_fill", (-2.5, -10.0, 5.0), (0.5, 1.0, 1.0), 190.0, (0.4, 0.55, 1.0), 6.0)
    E.area("ceiling_lift", (1.0, -2.0, 4.2), (0.0, 1.0, 0.0), 40.0, (1.0, 0.72, 0.5), 3.0)


def haze_volume() -> bpy.types.Object:
    """Thin dust in the throat of the cave so the daylight has a body (look-dev and hero only)."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 6.0, 2.5))
    obj = bpy.context.object
    obj.name = "dust_volume"
    obj.scale = (11.0, 10.0, 6.0)
    mat = bpy.data.materials.new("dust")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes["Principled BSDF"])
    vol = nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = (1.0, 0.82, 0.62, 1.0)
    vol.inputs["Density"].default_value = 0.0055
    vol.inputs["Anisotropy"].default_value = 0.65
    mat.node_tree.links.new(vol.outputs[0], nodes["Material Output"].inputs["Volume"])
    obj.data.materials.append(mat)
    return obj


def build():
    m = make_materials()
    parts = {"shell": [shell(m["rock"])], "floor": [floor(m["ground"])], "spikes": stalactites(m["rock"])}
    parts.update(rocks_and_plants(m))
    parts["vista"] = [vista()]
    return m, parts


VIEWS = {
    "hero": ((-0.2, 2.3, 11.0), (0.2, 0.9, 0.0)),
    "signal": ((-0.5, 1.7, 3.4), (1.3, 1.0, -2.0)),
}


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.25)
    light()
    build()
    haze_volume()
    for view in args.views.split(","):
        position, target = VIEWS[view]
        E.camera(E.blender(position), E.blender(target), 32)
        E.render(E.REPORTS / f"p4-world2-cave-{'blender' if view == 'hero' else view}{args.tag}.png")
        if view == "hero" and not args.tag:
            shutil.copyfile(E.REPORTS / "p4-world2-cave-blender.png", E.REPORTS / "p4-world2-hero.png")


if __name__ == "__main__":
    main()

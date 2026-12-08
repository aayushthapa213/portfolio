#!/usr/bin/env python3
"""Chapter 05, the Quiet Horizon: a still alpine lake at twilight with its ridges, a snow peak and a stone shore.

The water is not reflective in the browser: Cycles bakes the reflection into its texture as seen from the shore.

    blender -b --factory-startup --python tools/blender/env_horizon.py -- --width 960 --samples 24 --views shore,flags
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
import env_valley as V  # noqa: E402

RNG = random.Random(8848)
SUN_TOWARD = Vector((-0.82, 0.42, 0.17)).normalized()
EXPOSURE = 0.5
VIEWS = {  # three.js position / target, matching cameraStops.ts
    "shore": ((0.0, 2.7, 7.0), (0.0, 2.0, -30.0)),
    "flags": ((-3.2, 2.0, 0.5), (1.0, 2.1, -30.0)),
}
KIRI = [(1.5, 0.78, 0.6), (-1.5, 0.74, -3.4)]
HAZE = {"color": (0.27, 0.2, 0.36), "start": 60.0, "range": 420.0, "max": 0.7, "viewer": (0.0, -7.0, 3.0)}


def sky() -> None:
    """Amber at the horizon through rose into violet, brighter toward the sun, with thin streaks of cloud."""
    world = bpy.data.worlds.new("twilight")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links

    def node(kind, **props):
        n = nodes.new(kind)
        for key, value in props.items():
            setattr(n, key, value)
        return n

    def ramp(source, stops):
        n = node("ShaderNodeValToRGB")
        elements = n.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (at, color) in zip(elements, stops):
            element.position, element.color = at, (*color, 1.0)
        links.new(source, n.inputs[0])
        return n.outputs["Color"]

    def op(kind, a, b):
        n = node("ShaderNodeMath", operation=kind, use_clamp=False)
        for socket, value in zip(n.inputs, (a, b)):
            if isinstance(value, bpy.types.NodeSocket):
                links.new(value, socket)
            else:
                socket.default_value = value
        return n.outputs[0]

    def mix(factor, a, b, blend="MIX"):
        n = node("ShaderNodeMix", data_type="RGBA", blend_type=blend, clamp_factor=True)
        for socket, value in ((n.inputs[0], factor), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(value, bpy.types.NodeSocket):
                links.new(value, socket)
            else:
                socket.default_value = (*value, 1.0) if isinstance(value, tuple) else value
        return n.outputs[2]

    direction = node("ShaderNodeTexCoord").outputs["Generated"]
    xyz = node("ShaderNodeSeparateXYZ")
    links.new(direction, xyz.inputs[0])
    up = xyz.outputs["Z"]
    color = ramp(up, [(0.0, (0.9, 0.42, 0.2)), (0.075, (0.95, 0.45, 0.24)), (0.17, (0.4, 0.22, 0.4)),
                      (0.36, (0.13, 0.12, 0.33)), (0.9, (0.025, 0.035, 0.12))])
    toward = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    links.new(direction, toward.inputs[0])
    toward.inputs[1].default_value = Vector((SUN_TOWARD.x, SUN_TOWARD.y, 0)).normalized()
    glow = op("POWER", op("MAXIMUM", toward.outputs["Value"], 0.0), 3.0)
    glow = op("MULTIPLY", glow, op("MAXIMUM", op("SUBTRACT", 1.0, op("MULTIPLY", up, 3.5)), 0.0))
    color = mix(glow, color, (1.7, 0.85, 0.34))
    mapping = node("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.3, 1.3, 11.0)
    links.new(direction, mapping.inputs["Vector"])
    cloud = node("ShaderNodeTexNoise")
    cloud.inputs["Scale"].default_value, cloud.inputs["Detail"].default_value = 1.6, 7.0
    links.new(mapping.outputs["Vector"], cloud.inputs["Vector"])
    streak = node("ShaderNodeMapRange", clamp=True, interpolation_type="SMOOTHSTEP")
    links.new(cloud.outputs["Fac"], streak.inputs[0])
    streak.inputs[1].default_value, streak.inputs[2].default_value = 0.5, 0.72
    band = op("MULTIPLY", streak.outputs[0], op("MAXIMUM", op("SUBTRACT", 1.0, op("MULTIPLY", up, 2.6)), 0.0))
    tint = ramp(up, [(0.02, (1.5, 0.62, 0.3)), (0.14, (0.95, 0.38, 0.38)), (0.4, (0.32, 0.2, 0.45))])
    color = mix(band, color, tint)
    links.new(color, nodes["Background"].inputs["Color"])
    nodes["Background"].inputs["Strength"].default_value = 1.0


def light() -> None:
    E.HAZE.update(HAZE)
    sky()
    E.sun(SUN_TOWARD, 4.2, (1.0, 0.5, 0.27), 3.0)
    # the glow behind the visitor lifts the near shore out of silhouette
    E.area("afterglow", (-9.0, -16.0, 9.0), (0.0, 2.0, 0.0), 1500.0, (1.0, 0.66, 0.52), 9.0)


def shoreline(x: float) -> float:
    return 5.6 + 1.5 * math.sin(x * 0.17 + 0.6) + 1.2 * E.fbm((x, 2.0, 0.0), 0.12, 3) + 0.0016 * x * x


def shore_height(x: float, y: float) -> float:
    inland = shoreline(x) - y
    bank = 0.42 * min(1.0, max(-1.6, inland / 3.0))
    rise = max(0.0, inland - 12.0) * 0.16 + max(0.0, abs(x) - 12.0) * 0.12 * min(1.0, max(0.0, inland / 6.0))
    return bank + rise + 0.07 * E.fbm((x, y, 4.0), 0.5, 4)


def land_height(x: float, y: float) -> float:
    """Ridges round the lake. The basin is below the water; the far ridges open in the middle for the peak."""
    wob = 14 * E.fbm((x, y, 0), 0.009, 3)

    def ridge(distance, width, height, seed, dip):
        crest = height * (0.7 + 0.6 * E.fbm((x, seed, 0), 0.012, 5))
        crest *= 1 - dip * math.exp(-((x + 6) / (distance * 0.34)) ** 2)
        return crest * math.exp(-((y - distance - wob - 0.0005 * x * x) / width) ** 2)

    h = -3.0 + ridge(185, 30, 31, 3.0, 0.7) + ridge(255, 45, 56, 9.0, 0.55) + ridge(350, 60, 78, 15.0, 0.4)
    side = max(0.0, abs(x - 6) - 52 - 0.22 * y)
    h += min(58.0, side * 0.55) * math.exp(-max(0.0, y - 140) / 130)
    h += E.fbm((x, y, 9), 0.055, 5) * (0.6 + max(0.0, h) * 0.09)
    if y < 30 and abs(x) < 46:   # stay hidden under the near shore
        h = min(h, -3.0)
    return h


def materials() -> dict:
    g = E.Graph("shore_ground")
    grass = g.mix(1.0, g.box_texture("leafy_grass_diff.jpg", 2.4), (1.1, 1.0, 0.65), "MULTIPLY")
    gravel = g.mix(1.0, g.box_texture("rocky_trail_diff.jpg", 2.2), (1.0, 0.9, 0.82), "MULTIPLY")
    z = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"]
    wet = g.ramp(g.math("ADD", z, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(0.9, 4.0), 0.5), 0.35)), 0.12, 0.36)
    color = g.mix(wet, gravel, grass)
    color = g.mix(g.ramp(g.noise(0.35, 4.0), 0.52, 0.66), color, g.mix(1.0, gravel, (0.8, 0.75, 0.7), "MULTIPLY"))
    ground = g.finish(g.principled(color, 0.95, g.luminance(color), 0.8, 0.08), False)

    g = E.Graph("lake_water")
    water = g.finish(g.principled((0.006, 0.016, 0.026, 1.0), 0.015, g.noise(0.9, 2.0), 0.035, 0.1,
                                  **{"IOR": 1.33, "Specular IOR Level": 0.5}), False)

    g = E.Graph("ridge_floor")
    forest = g.mix(1.0, g.box_texture("forrest_ground_01_diff.jpg", 13.0), (0.36, 0.55, 0.38), "MULTIPLY")
    normal = g.node("ShaderNodeNewGeometry").outputs["True Normal"]
    up = g.node("ShaderNodeSeparateXYZ", {0: normal}).outputs["Z"]
    rock = g.mix(1.0, g.box_texture("rock_face_03_diff.jpg", 18.0), (0.62, 0.58, 0.6), "MULTIPLY")
    color = g.mix(g.ramp(up, 0.52, 0.76), rock, forest)
    woods = g.math("MULTIPLY", g.ramp(g.noise(0.03, 3.0), 0.4, 0.56), g.ramp(g.noise(0.45, 2.0), 0.4, 0.56))
    color = g.mix(g.math("MULTIPLY", woods, g.ramp(up, 0.45, 0.7)), color, (0.008, 0.022, 0.016))
    ridge = g.finish(g.principled(color, 1.0, g.noise(0.5, 6.0), 0.8, 1.2))

    g = E.Graph("alpenglow_snow")
    rock = g.mix(1.0, g.box_texture("rock_face_03_diff.jpg", 55.0), (0.36, 0.33, 0.42), "MULTIPLY")
    z = g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"]
    z = g.math("ADD", z, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(0.045, 8.0), 0.5), 85.0))
    normal = g.node("ShaderNodeNewGeometry").outputs["True Normal"]
    up = g.node("ShaderNodeSeparateXYZ", {0: normal}).outputs["Z"]
    up = g.math("ADD", up, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(0.11, 8.0), 0.5), 0.8))
    color = g.mix(g.math("MULTIPLY", g.ramp(z, 40.0, 66.0), g.ramp(up, 0.3, 0.5)), rock, (0.85, 0.84, 0.9))
    peak = g.principled(color, 0.7, g.noise(0.09, 8.0), 1.0, 5.0)
    haze = g.node("ShaderNodeEmission", {"Color": (0.24, 0.18, 0.4, 1.0)}).outputs[0]
    low = g.ramp(g.node("ShaderNodeSeparateXYZ", {0: g.position()}).outputs["Z"], 20.0, 120.0)
    factor = g.node("ShaderNodeMapRange", {0: low, 3: 0.62, 4: 0.18}).outputs[0]
    snow = g.finish(g.node("ShaderNodeMixShader", {0: factor, 1: peak, 2: haze}).outputs[0], False)

    return {
        "ground": ground, "water": water, "ridge": ridge, "snow": snow,
        "stone": E.surface("path_stone", "rock_face_03_diff.jpg", 1.1, (0.9, 0.86, 0.86), 0.8, haze=False),
        "wood": E.surface("pole_wood", "weathered_brown_planks_diff.jpg", 0.9, (0.7, 0.55, 0.45), 0.5, haze=False),
        "cloth_r": E.flat("flag_red", (0.5, 0.035, 0.025), haze=False),
        "cloth_y": E.flat("flag_yellow", (0.75, 0.46, 0.04), haze=False),
        "cloth_b": E.flat("flag_blue", (0.035, 0.1, 0.4), haze=False),
        "cloth_w": E.flat("flag_white", (0.72, 0.7, 0.66), haze=False),
        "cloth_g": E.flat("flag_green", (0.035, 0.24, 0.08), haze=False),
        "needles": E.foliage_material("pine_needles", "fir_tree_01_twig_diff.png", "fir_tree_01_twig_alpha.png",
                                      (0.62, 0.75, 0.6)),
        "bark": E.surface("pine_bark", "pine_bark_diff.jpg", 0.6, (0.7, 0.56, 0.5), 0.8),
        "moss": E.flat("moss_blades", (0.075, 0.12, 0.035), 0.85, haze=False),
        "dry": E.flat("dry_blades", (0.25, 0.19, 0.07), 0.85, haze=False),
    }


def flag_line(builder: E.Builder, m: dict, a, c, sag: float, rng: random.Random) -> None:
    """Plain coloured cloth on a cord between two poles. No lettering and no printed pattern."""
    a, c = Vector(a), Vector(c)
    run = c - a
    yaw = Matrix.Rotation(math.atan2(run.y, run.x), 4, "Z")
    cloths = [m[k] for k in ("cloth_b", "cloth_w", "cloth_r", "cloth_g", "cloth_y")]
    n = int(run.length / 0.34)
    for i in range(n):
        p = a.lerp(c, (i + 0.5) / n) - Vector((0, 0, math.sin(math.pi * (i + 0.5) / n) * sag))
        builder.box(m["wood"], tuple(p + Vector((0, 0, 0.13))), (run.length / n * 1.1, 0.012, 0.012), rotation=yaw)
        builder.box(cloths[i % 5], tuple(p), (0.25, 0.008, 0.25), None, 0.03, rng, yaw)


def path_x(y: float) -> float:
    return -0.6 + 1.6 * math.sin((y + 6.0) * 0.2)


def build():
    V.WEB = True
    light()
    m = materials()
    rocks = [E.scanned_rock("rock_moss_set_01", 90, haze=False, variant=i, tint=(0.82, 0.76, 0.74)) for i in range(4)]
    pines = [E.pine_mesh(f"pine_{i}", m["needles"], m["bark"], 5 + i, 13 - i, 5) for i in range(3)]
    far = V.impostors(m, pines)

    near = V.grid("shore", -48, 48, -22, 34, 150, 110, shore_height, m["ground"])
    land = [V.grid("land", -300, 300, -40, 430, 130, 120, land_height, m["ridge"], 1.35),
            V.grid("peaks", -420, 420, 450, 780, 130, 56, V.peak_height, m["snow"])]
    water = V.grid("water", -170, 170, 2, 215, 70, 70, lambda x, y: 0.0, m["water"], 1.8)

    b = E.Builder()
    y = -9.0
    while y < 4.2:   # flat stepping stones down to the water
        for k in range(RNG.choice((2, 2, 3))):
            x = path_x(y) + (k - 0.8) * 0.5 + RNG.uniform(-0.1, 0.1)
            b.box(m["stone"], (x, y + RNG.uniform(-0.12, 0.12), shore_height(x, y) + 0.015),
                  (RNG.uniform(0.36, 0.52), RNG.uniform(0.38, 0.56), 0.07), None, 0.06, RNG,
                  Matrix.Rotation(RNG.uniform(-0.4, 0.4), 4, "Z"))
        y += 0.56
    poles = [(-8.8, 1.0, 4.3), (-4.9, 5.4, 2.7), (6.8, 3.2, 3.2)]
    for x, py, top in poles:
        base = min(0.0, shore_height(x, py))
        b.box(m["wood"], (x, py, (top + base) / 2), (0.11, 0.11, top - base))
        for i in range(7):
            E.instance(RNG.choice(rocks), f"pole_stone_{x}_{i}",
                       (x + math.cos(i) * 0.24, py + math.sin(i) * 0.24, max(0.0, shore_height(x, py)) + (i > 4) * 0.14),
                       RNG.uniform(0.25, 0.4), (0, 0, RNG.uniform(0, 6.3)))
    ends = [Vector((x, y, top - 0.15)) for x, y, top in poles]
    flag_line(b, m, ends[0], ends[1], 0.4, RNG)
    flag_line(b, m, ends[2], Vector((13.0, -0.5, 4.2)), 0.35, RNG)
    b.box(m["wood"], (13.0, -0.5, 2.1), (0.11, 0.11, 4.4))
    built = b.build("horizon")

    for i in range(420):   # boulders and pebbles along the waterline
        x = RNG.uniform(-30, 30)
        y = shoreline(x) + RNG.gauss(0.0, 0.9) - 0.3
        size = RNG.uniform(0.1, 0.34) if RNG.random() < 0.93 else RNG.uniform(0.6, 1.3)
        if size > 0.5 and abs(x) < 5:
            continue
        E.instance(RNG.choice(rocks), f"shore_rock_{i}", (x, y, shore_height(x, y) - 0.02), size,
                   (0, 0, RNG.uniform(0, 6.3)))
    tufts = [E.tuft_mesh(f"tuft_{i}", m[("moss", "dry", "moss")[i]], 400 + i, 9, 0.14, (0.2, 0.28, 0.14)[i])
             for i in range(3)]
    placed = 0
    while placed < 900:
        x, y = RNG.uniform(-22, 22), RNG.uniform(-12, 8)
        if shoreline(x) - y < 1.2 or abs(x - path_x(y)) < 1.0 or E.fbm((x, y, 8), 0.4) < -0.1:
            continue
        E.instance(RNG.choice(tufts), f"tuft_i{placed}", (x, y, shore_height(x, y)), RNG.uniform(0.6, 1.3),
                   (0, 0, RNG.uniform(0, 6.3)))
        placed += 1
    for i, (x, y, h) in enumerate([(-9.6, 1.5, 6.5), (-11.5, 3.5, 8.0), (-12.5, -1.0, 5.5), (8.4, 2.6, 4.6),
                                   (10.2, 1.0, 7.2), (11.8, 4.2, 6.0)]):
        E.instance(pines[i % 3], f"pine_frame_{i}", (x, y, shore_height(x, y) - 0.15), (h, h, h), (0, 0, i * 1.7))
    n = 0
    for _ in range(2000):   # near pines frame both sides of the shot
        x = RNG.choice((-1, 1)) * RNG.uniform(8.5, 34.0)
        y = RNG.uniform(-4.0, 22.0)
        if abs(x) < 8.5 + max(0.0, y) * 0.25 or shoreline(x) - y < 1.0 or E.fbm((x, y, 5), 0.1) < -0.05:
            continue
        h = RNG.uniform(2.6, 7.0)
        E.instance(RNG.choice(pines), f"pine_near_{n}", (x, y, shore_height(x, y) - 0.15),
                   (h * RNG.uniform(0.85, 1.15),) * 2 + (h,), (0, 0, RNG.uniform(0, 6.3)))
        n += 1
        if n >= 56:
            break
    n = 0
    for _ in range(60000):
        x, y = RNG.uniform(-210.0, 210.0), RNG.uniform(20.0, 300.0)
        z = land_height(x, y)
        if abs(x) > 40 + y * 0.9 or z < 0.5 or z > 34 or abs(land_height(x + 1.5, y) - z) > 1.7:
            continue
        h = RNG.uniform(3.0, 6.2)
        E.instance(RNG.choice(far), f"pine_far_{n}", (x, y, z - 0.4), (h, h, h),
                   (0, 0, math.atan2(-x, y + 7.0)))
        n += 1
        if n >= 2600:
            break
    print(f"far pines {n}", flush=True)
    return m, {"shore": [near] + built, "land": land, "water": [water]}


def water_uv(obj) -> None:
    """More texels near the shore, one island, as for the distant land."""
    layer = obj.data.uv_layers.new(name="bake")
    obj.data.uv_layers.active = layer
    spread = math.atan(170 / 20)
    coords = []
    for loop in obj.data.loops:
        x, y, _ = obj.data.vertices[loop.vertex_index].co
        u = 0.5 + 0.5 * math.atan(x / (y + 18)) / spread
        v = math.log((y + 12) / 14) / math.log(227 / 14)
        coords += (0.002 + 0.996 * u, 0.002 + 0.996 * v)
    layer.data.foreach_set("uv", coords)


def reflection_viewer() -> None:
    """Bake the water as the visitor sees it: from between the two camera stops."""
    (a, _), (b, _) = VIEWS["shore"], VIEWS["flags"]
    E.camera(E.blender([(p * 0.6 + q * 0.4) for p, q in zip(a, b)]), (0.0, 30.0, 2.0), 28)


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=EXPOSURE)
    build()
    for view in args.views.split(","):
        if view == "hero":
            view = "shore"
        position, target = VIEWS[view]
        E.camera(E.blender(position), E.blender(target), 28)
        suffix = "" if view == "shore" else f"-{view}"
        E.render(E.REPORTS / f"p5b-horizon-blender{suffix}{args.tag}.png")


if __name__ == "__main__":
    main()

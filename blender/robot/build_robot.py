#!/usr/bin/env python3
"""Build Aayush Jr. and local review renders with Blender 4.5.

    blender --background --python blender/robot/build_robot.py
"""

from __future__ import annotations

import math
import struct
import sys
import zlib
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT_GLB = ROOT / "public" / "models" / "aayush-jr.glb"
FACE_DIR = ROOT / "blender" / "robot" / "face"
RENDERS = Path(r"C:\Users\Student\orca\projects\finding-aayush\.firstmate\deliverables\v7\robot-model")
WIDTH = 512
HEIGHT = 512
TILE = WIDTH // 3
EXPRESSIONS = ("neutral", "smile", "talk-open", "talk-mid", "oo", "blink", "think")

INK = (0.035, 0.12, 0.16, 1.0)
CYAN = (0.22, 0.82, 0.94, 1.0)
WHITE = (0.91, 0.99, 1.0, 1.0)


def new_image(name: str, pixels: list[float], path: Path) -> bpy.types.Image:
    image = bpy.data.images.new(name, width=WIDTH, height=HEIGHT, alpha=True)
    image.pixels.foreach_set(pixels)
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    return image


def canvas() -> list[float]:
    return [0.0] * (WIDTH * HEIGHT * 4)


def pixel(buf: list[float], x: int, y: int, color: tuple[float, ...]) -> None:
    if 0 <= x < WIDTH and 0 <= y < HEIGHT:
        p = (y * WIDTH + x) * 4
        a = color[3]
        if a >= 1:
            buf[p : p + 4] = color
        else:
            old = buf[p : p + 4]
            blend = a + old[3] * (1 - a)
            if blend:
                buf[p : p + 3] = [(color[i] * a + old[i] * old[3] * (1 - a)) / blend for i in range(3)]
                buf[p + 3] = blend


def ellipse(buf, cx, cy, rx, ry, color, inner=None):
    x0, x1 = max(0, int(cx - rx - 1)), min(WIDTH, int(cx + rx + 2))
    y0, y1 = max(0, int(cy - ry - 1)), min(HEIGHT, int(cy + ry + 2))
    for y in range(y0, y1):
        for x in range(x0, x1):
            d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if d <= 1:
                pixel(buf, x, y, inner if inner and d < 0.72 else color)


def stroke(buf, points, radius, color):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        dx, dy = x1 - x0, y1 - y0
        steps = max(1, int(math.hypot(dx, dy) * 1.4))
        for i in range(steps + 1):
            t = i / steps
            ellipse(buf, x0 + dx * t, y0 + dy * t, radius, radius, color)


def polygon(buf, points, color):
    y0 = max(0, int(min(y for _, y in points)))
    y1 = min(HEIGHT, int(max(y for _, y in points)) + 1)
    for y in range(y0, y1):
        xs = []
        for (x0, ya), (x1, yb) in zip(points, points[1:] + points[:1]):
            if (ya <= y < yb) or (yb <= y < ya):
                xs.append(x0 + (y - ya) * (x1 - x0) / (yb - ya))
        xs.sort()
        for left, right in zip(xs[::2], xs[1::2]):
            for x in range(max(0, int(left)), min(WIDTH, int(right) + 1)):
                pixel(buf, x, y, color)


def tile_origin(index: int) -> tuple[int, int]:
    return (index % 3) * TILE, (2 - index // 3) * TILE


def face_art(index: int, kind: str) -> list[float]:
    buf = canvas()
    ox, oy = tile_origin(index)
    def at(x, y):
        return ox + x, oy + y

    if kind == "eyes":
        # A compact side-swept fringe, brows and lively eyes, traced as a clean vector likeness.
        polygon(buf, [at(32, 67), at(39, 45), at(62, 33), at(96, 36), at(123, 49), at(137, 67),
                     at(119, 56), at(105, 64), at(92, 51), at(75, 67), at(56, 57)], INK)
        stroke(buf, [at(42, 48), at(65, 38), at(95, 41)], 1.2, CYAN)
        if EXPRESSIONS[index] == "think":
            stroke(buf, [at(44, 77), at(56, 72), at(69, 75)], 2.6, CYAN)
            stroke(buf, [at(103, 75), at(117, 72), at(129, 78)], 2.6, CYAN)
        else:
            stroke(buf, [at(44, 78), at(57, 72), at(70, 75)], 2.6, CYAN)
            stroke(buf, [at(102, 75), at(116, 72), at(129, 78)], 2.6, CYAN)
        if EXPRESSIONS[index] == "blink":
            stroke(buf, [at(44, 91), at(57, 97), at(70, 91)], 3.2, WHITE)
            stroke(buf, [at(102, 91), at(116, 97), at(130, 91)], 3.2, WHITE)
        elif EXPRESSIONS[index] == "think":
            ellipse(buf, *at(57, 91), 8, 15, CYAN, WHITE)
            ellipse(buf, *at(116, 87), 8, 15, CYAN, WHITE)
            ellipse(buf, *at(60, 87), 3.2, 8, INK)
            ellipse(buf, *at(119, 83), 3.2, 8, INK)
        else:
            ellipse(buf, *at(57, 91), 8, 15, CYAN, WHITE)
            ellipse(buf, *at(116, 91), 8, 15, CYAN, WHITE)
            ellipse(buf, *at(58, 93), 3.5, 9, INK)
            ellipse(buf, *at(117, 93), 3.5, 9, INK)
            ellipse(buf, *at(59, 89), 1.8, 3, WHITE)
            ellipse(buf, *at(118, 89), 1.8, 3, WHITE)
    else:
        # A faint nose bridge and a small moustache echo the captain's photo without photorealism.
        stroke(buf, [at(83, 48), at(80, 61), at(84, 65)], 1.4, (0.22, 0.65, 0.74, 0.75))
        polygon(buf, [at(55, 74), at(63, 68), at(74, 72), at(82, 68), at(90, 72),
                     at(101, 68), at(111, 73), at(103, 79), at(93, 77), at(83, 81),
                     at(73, 77), at(63, 80)], INK)
        state = EXPRESSIONS[index]
        if state == "smile":
            stroke(buf, [at(65, 96), at(73, 104), at(84, 107), at(96, 104), at(104, 96)], 2.5, CYAN)
            stroke(buf, [at(72, 101), at(84, 102), at(97, 100)], 1.0, WHITE)
        elif state in ("talk-open", "oo"):
            ellipse(buf, *at(84, 100), 12 if state == "talk-open" else 8, 15, CYAN)
            ellipse(buf, *at(84, 99), 7 if state == "talk-open" else 4, 8, INK)
        elif state == "talk-mid":
            ellipse(buf, *at(84, 100), 10, 7, CYAN)
            ellipse(buf, *at(84, 100), 6, 3, INK)
        elif state == "blink":
            stroke(buf, [at(70, 99), at(84, 102), at(98, 99)], 2.4, CYAN)
        elif state == "think":
            stroke(buf, [at(71, 103), at(83, 99), at(95, 103)], 2.4, CYAN)
        else:
            stroke(buf, [at(72, 100), at(84, 97), at(96, 100)], 2.4, CYAN)
        polygon(buf, [at(76, 119), at(84, 124), at(92, 119), at(89, 130), at(84, 133), at(79, 129)], INK)
    return buf


def svg_for(index: int) -> str:
    name = EXPRESSIONS[index]
    open_mouth = '<ellipse cx="84" cy="100" rx="10" ry="13" fill="#35d1ef"/>' if name == "talk-open" else ""
    mouth = {
        "smile": '<path d="M65 96 Q84 116 104 96 M72 101 Q84 105 97 100" fill="none" stroke="#35d1ef" stroke-width="3"/>',
        "talk-open": open_mouth,
        "talk-mid": '<ellipse cx="84" cy="100" rx="10" ry="6" fill="#35d1ef"/>',
        "oo": '<ellipse cx="84" cy="100" rx="7" ry="13" fill="#35d1ef"/>',
        "blink": '<path d="M70 99 Q84 104 98 99" fill="none" stroke="#35d1ef" stroke-width="3"/>',
        "think": '<path d="M71 103 Q83 96 95 103" fill="none" stroke="#35d1ef" stroke-width="3"/>',
        "neutral": '<path d="M72 100 Q84 98 96 100" fill="none" stroke="#35d1ef" stroke-width="3"/>',
    }[name]
    eye = '<path d="M32 67 Q39 34 76 44 L96 36 Q130 41 137 67 L119 56 L105 64 L92 51 L75 67 L56 57 Z" fill="#092630"/><path d="M42 48 Q67 36 95 41" fill="none" stroke="#38d1e8" stroke-width="2"/>'
    if name == "blink":
        eyes = '<path d="M44 91 Q57 101 70 91 M102 91 Q116 101 130 91" fill="none" stroke="#e8fbff" stroke-width="4"/>'
    else:
        eyes = '<g fill="#e8fbff" stroke="#38d1e8" stroke-width="3"><ellipse cx="57" cy="91" rx="8" ry="15"/><ellipse cx="116" cy="91" rx="8" ry="15"/></g><g fill="#092630"><ellipse cx="58" cy="93" rx="3.5" ry="9"/><ellipse cx="117" cy="93" rx="3.5" ry="9"/></g><g fill="#fff"><circle cx="59" cy="89" r="2"/><circle cx="118" cy="89" r="2"/></g>'
    brow = '<g fill="none" stroke="#38d1e8" stroke-width="5" stroke-linecap="round"><path d="M44 78 Q57 68 70 75"/><path d="M102 75 Q116 68 130 78"/></g>'
    moustache = '<path d="M55 74 Q68 66 82 75 Q95 66 111 73 Q101 83 84 80 Q68 83 55 74Z" fill="#092630"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="170" height="170" viewBox="0 0 170 170">'
        f'<g transform="translate(0 0)">{eye}{brow}{eyes}<path d="M83 48l-3 13 4 4" fill="none" stroke="#38aebb" stroke-width="2"/>'
        f'{moustache}{mouth}</g></svg>'
    )


def create_face_assets():
    FACE_DIR.mkdir(parents=True, exist_ok=True)
    eye_pixels, mouth_pixels, face_pixels = canvas(), canvas(), canvas()
    for index, name in enumerate(EXPRESSIONS):
        (FACE_DIR / f"{name}.svg").write_text(svg_for(index), encoding="utf-8")
        eye = face_art(index, "eyes")
        mouth = face_art(index, "mouth")
        ox, oy = tile_origin(index)
        for y in range(oy + 7, oy + TILE - 7):
            for x in range(ox + 7, ox + TILE - 7):
                pixel(face_pixels, x, y, (0.012, 0.025, 0.034, 1))
        for y in range(HEIGHT):
            row = y * WIDTH * 4
            for x in range(WIDTH):
                p = row + x * 4
                if eye[p + 3] > 0:
                    pixel(eye_pixels, x, y, tuple(eye[p : p + 4]))
                    pixel(face_pixels, x, y, tuple(eye[p : p + 4]))
                if mouth[p + 3] > 0:
                    pixel(mouth_pixels, x, y, tuple(mouth[p : p + 4]))
                    pixel(face_pixels, x, y, tuple(mouth[p : p + 4]))
    eyes = new_image("AayushJr_EyeAtlas", eye_pixels, FACE_DIR / "eyes-atlas.png")
    mouth = new_image("AayushJr_MouthAtlas", mouth_pixels, FACE_DIR / "mouth-atlas.png")
    RENDERS.mkdir(parents=True, exist_ok=True)
    new_image("AayushJr_FaceExpressions", face_pixels, RENDERS / "face-expressions.png")
    return eyes, mouth


def material(name, color, roughness=0.28, metallic=0.0, emission=None, image=None):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = 0
    if name == "Graphite & signal":
        vertex = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        vertex.layer_name = "Color"
        mat.node_tree.links.new(vertex.outputs["Color"], shader.inputs["Base Color"])
        mat.node_tree.links.new(vertex.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 0.18
    if emission:
        shader.inputs["Emission Color"].default_value = (*emission, 1)
        shader.inputs["Emission Strength"].default_value = 1.6
    if image:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.interpolation = "Linear"
        mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
        mat.node_tree.links.new(tex.outputs["Alpha"], shader.inputs["Alpha"])
        mat.surface_render_method = "DITHERED"
    return mat


def assign(obj, mat):
    obj.data.materials.append(mat)
    if mat.name == "Graphite & signal":
        set_vertex_color(obj, mat.diffuse_color)
    return obj


def set_vertex_color(obj, color):
    layer = obj.data.color_attributes.get("Color")
    if layer is None:
        layer = obj.data.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
    for item in layer.data:
        item.color = color


def bevel(obj, width=0.012, segments=3):
    mod = obj.modifiers.new("Soft radiused edges", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def cube(name, location, scale, mat, group, radius=0.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, mat)
    if radius:
        bevel(obj, min(radius, min(scale) * 0.48))
    group.append(obj)
    return obj


def sphere(name, location, scale, mat, group, segments=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=max(8, segments // 2), radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for face in obj.data.polygons:
        face.use_smooth = True
    assign(obj, mat)
    group.append(obj)
    return obj


def cylinder(name, location, radius, depth, mat, group, axis="Z"):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    if axis == "Y":
        obj.rotation_euler[0] = math.pi / 2
    elif axis == "X":
        obj.rotation_euler[1] = math.pi / 2
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    assign(obj, mat)
    bevel(obj, min(0.004, radius * 0.25), 2)
    group.append(obj)
    return obj


def rounded_panel(name, location, width, height, depth, mat, group, radius=0.02):
    return cube(name, location, (width, depth, height), mat, group, radius)


def face_plane(name, location, width, height, mat, group):
    x, y, z = location
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [(-width / 2, y, -height / 2), (width / 2, y, -height / 2),
         (width / 2, y, height / 2), (-width / 2, y, height / 2)],
        [], [(0, 1, 2, 3)],
    )
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location.x, obj.location.z = x, z
    uv = mesh.uv_layers.new(name="UVMap")
    for loop, co in zip(uv.data, ((0, 0), (1 / 3, 0), (1 / 3, 1 / 3), (0, 1 / 3))):
        loop.uv = co
    assign(obj, mat)
    group.append(obj)
    return obj


def create_armature():
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.object
    arm.name = "AayushJr"
    arm.data.name = "AayushJr_Rig"
    bones = arm.data.edit_bones
    root = bones[0]
    root.name = "root"
    root.head, root.tail = (0, 0, 0.03), (0, 0, 0.16)
    defs = {
        "body": ((0, 0, 0.13), (0, 0, 0.31), "root"),
        "head": ((0, 0, 0.30), (0, 0, 0.48), "body"),
        "arm.L": ((0.12, 0, 0.30), (0.20, 0, 0.24), "body"),
        "arm.R": ((-0.12, 0, 0.30), (-0.20, 0, 0.24), "body"),
        "FootL": ((0.065, 0, 0.10), (0.065, 0, 0.035), "root"),
        "FootR": ((-0.065, 0, 0.10), (-0.065, 0, 0.035), "root"),
        "antenna": ((0, 0, 0.46), (0, 0, 0.51), "head"),
    }
    made = {"root": root}
    for name, (head, tail, parent) in defs.items():
        bone = bones.new(name)
        bone.head, bone.tail = head, tail
        bone.parent = made[parent]
        bone.use_connect = False
        made[name] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def make_model(eyes_image, mouth_image):
    white = material("Porcelain", (0.83, 0.88, 0.89), roughness=0.2)
    graphite = material("Graphite & signal", (0.004, 0.008, 0.012), roughness=0.46, metallic=0.0)
    eyes_mat = material("Illustrated Eyes", (1, 1, 1), roughness=0.8, image=eyes_image)
    mouth_mat = material("Illustrated Mouth", (1, 1, 1), roughness=0.8, image=mouth_image)
    groups = {name: [] for name in ("body", "head", "arm.L", "arm.R", "FootL", "FootR", "antenna")}

    # Chest and floating waist read as layered armour, not a featureless egg.
    sphere("Torso shell", (0, 0, 0.295), (0.127, 0.082, 0.095), white, groups["body"])
    rounded_panel("Chest plate", (0, -0.073, 0.303), 0.145, 0.108, 0.018, white, groups["body"], 0.027)
    rounded_panel("Graphite waist", (0, -0.001, 0.214), 0.132, 0.059, 0.128, graphite, groups["body"], 0.018)
    for z in (0.204, 0.218, 0.232):
        rounded_panel(f"Waist rib {z:.3f}", (0, -0.067, z), 0.092, 0.006, 0.008, graphite, groups["body"], 0.002)
    cylinder("Chest light bezel", (0, -0.091, 0.313), 0.024, 0.014, graphite, groups["body"], "Y")
    chest_light = sphere("Chest light", (0, -0.103, 0.313), (0.014, 0.006, 0.014), graphite, groups["body"])
    set_vertex_color(chest_light, (0.12, 0.68, 0.78, 1))
    for x in (-0.047, 0.047):
        sphere("Chest fastener", (x, -0.087, 0.278), (0.004, 0.003, 0.004), graphite, groups["body"], 16)
    # Shoulder caps, segmented arms and tiny mitten hands.
    for side, sign in (("L", 1), ("R", -1)):
        sphere(f"Shoulder joint {side}", (0.132 * sign, 0, 0.31), (0.035, 0.038, 0.035), graphite, groups[f"arm.{side}"])
        sphere(f"Shoulder cap {side}", (0.144 * sign, -0.005, 0.313), (0.031, 0.036, 0.028), white, groups[f"arm.{side}"])
        cube(f"Upper arm {side}", (0.177 * sign, -0.004, 0.277), (0.043, 0.052, 0.069), white, groups[f"arm.{side}"], 0.017)
        cylinder(f"Elbow {side}", (0.19 * sign, -0.004, 0.237), 0.016, 0.03, graphite, groups[f"arm.{side}"])
        cube(f"Forearm {side}", (0.195 * sign, -0.011, 0.208), (0.047, 0.061, 0.056), white, groups[f"arm.{side}"], 0.018)
        sphere(f"Hand {side}", (0.197 * sign, -0.017, 0.171), (0.028, 0.03, 0.024), graphite, groups[f"arm.{side}"])
        # A thin cyan cuff gives each wrist a precise mechanical break.
        wrist = cube(f"Wrist accent {side}", (0.195 * sign, -0.012, 0.185), (0.048, 0.063, 0.009), graphite, groups[f"arm.{side}"], 0.004)
        set_vertex_color(wrist, (0.12, 0.68, 0.78, 1))

    # Short boots end in visibly open foot-thruster nozzles.
    for side, sign, bone in (("L", 1, "FootL"), ("R", -1, "FootR")):
        sphere(f"Hip joint {side}", (0.053 * sign, 0, 0.16), (0.027, 0.032, 0.029), graphite, groups["body"])
        cube(f"Leg {side}", (0.058 * sign, 0, 0.116), (0.047, 0.057, 0.076), white, groups["body"], 0.016)
        sphere(f"Knee {side}", (0.058 * sign, -0.002, 0.078), (0.025, 0.032, 0.024), graphite, groups["body"])
        cube(f"Boot shell {side}", (0.064 * sign, -0.014, 0.046), (0.073, 0.101, 0.039), white, groups[bone], 0.013)
        cube(f"Boot sole {side}", (0.064 * sign, -0.018, 0.025), (0.075, 0.105, 0.014), graphite, groups[bone], 0.005)
        cylinder(f"Thruster nozzle {side}", (0.064 * sign, -0.002, 0.012), 0.014, 0.022, graphite, groups[bone])
        rim = cylinder(f"Nozzle rim {side}", (0.064 * sign, -0.002, 0.005), 0.010, 0.006, graphite, groups[bone])
        set_vertex_color(rim, (0.12, 0.68, 0.78, 1))

    # Helmet: white shell, layered visor, flat-vector expression planes.
    sphere("Helmet shell", (0, 0.001, 0.405), (0.137, 0.109, 0.102), white, groups["head"], 32)
    rounded_panel("Visor gasket", (0, -0.093, 0.406), 0.218, 0.165, 0.018, graphite, groups["head"], 0.042)
    screen = rounded_panel("screen", (0, -0.105, 0.406), 0.198, 0.146, 0.008, graphite, groups["head"], 0.033)
    set_vertex_color(screen, (0.001, 0.002, 0.003, 1))
    # Face textures are drawn across 3x3 atlases; each expression is a traced vector placeholder.
    face_plane("eyes", (0, -0.112, 0.427), 0.162, 0.060, eyes_mat, groups["head"])
    face_plane("mouth", (0, -0.112, 0.374), 0.122, 0.053, mouth_mat, groups["head"])
    for sign, side in ((1, "L"), (-1, "R")):
        cylinder(f"Ear graphite cup {side}", (0.139 * sign, 0.005, 0.405), 0.052, 0.038, graphite, groups["head"], "X")
        ring = cylinder(f"Headphone ring {side}", (0.16 * sign, 0.005, 0.405), 0.039, 0.012, graphite, groups["head"], "X")
        set_vertex_color(ring, (0.12, 0.68, 0.78, 1))
        cylinder(f"Headphone shell {side}", (0.169 * sign, 0.005, 0.405), 0.032, 0.017, white, groups["head"], "X")
        sphere(f"Ear pad {side}", (0.18 * sign, 0.005, 0.405), (0.007, 0.023, 0.023), graphite, groups["head"])
    # Twin antennae, one short aerial and a bead capped signal rod.
    for x, height in ((-0.046, 0.047), (0.046, 0.035)):
        cylinder("Antenna stem", (x, 0, 0.502 + height / 2), 0.003, height, graphite, groups["antenna"])
        tip = sphere("Antenna tip", (x, 0, 0.502 + height), (0.007, 0.007, 0.007), graphite, groups["antenna"], 16)
        set_vertex_color(tip, (0.12, 0.68, 0.78, 1))
    # Back shell and vents add a clear rear silhouette.
    cube("Backpack", (0, 0.089, 0.29), (0.113, 0.035, 0.092), graphite, groups["body"], 0.014)
    for z in (0.268, 0.281, 0.294, 0.307):
        vent = cube("Back vent", (0, 0.111, z), (0.061, 0.004, 0.004), graphite, groups["body"], 0.001)
        if z == 0.294:
            set_vertex_color(vent, (0.12, 0.68, 0.78, 1))
    return groups


def join_and_bind(groups, arm):
    def decimate(obj):
        modifier = obj.modifiers.new("Triangle budget", "DECIMATE")
        modifier.ratio = 0.75
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)

    def bind(obj, bone):
        world_matrix = obj.matrix_world.copy()
        obj.parent = arm
        obj.matrix_parent_inverse = arm.matrix_world.inverted()
        obj.matrix_world = world_matrix
        group = obj.vertex_groups.new(name=bone)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new("Aayush Jr. skin", "ARMATURE")
        mod.object = arm

    for bone, parts in groups.items():
        keep = [part for part in parts if part.name in {"screen", "eyes", "mouth"}]
        merge = [part for part in parts if part not in keep]
        if merge:
            bpy.ops.object.select_all(action="DESELECT")
            for part in merge:
                part.select_set(True)
            bpy.context.view_layer.objects.active = merge[0]
            bpy.ops.object.join()
            obj = bpy.context.object
            obj.name = {"body": "body", "head": "head", "antenna": "antenna"}.get(bone, bone)
            decimate(obj)
            bind(obj, bone)
            obj.select_set(False)
        for obj in keep:
            bind(obj, bone)
            obj.select_set(False)
    arm.select_set(False)


def animate(arm):
    scene = bpy.context.scene
    scene.render.fps = 24
    definitions = {
        "Idle": (True, {1: (0, 0, 0), 13: (0.007, 0.025, 0), 25: (0, 0, 0)}),
        "Hover": (True, {1: (0, 0, 0), 13: (0.012, 0.015, 0), 25: (0, 0, 0)}),
        "Fly": (True, {1: (0, 0, 0), 13: (0.035, -0.11, 0), 25: (0, 0, 0)}),
        "Talk": (True, {1: (0, 0, 0), 7: (0.006, 0, 0), 13: (0, 0, 0), 19: (0.006, 0, 0), 25: (0, 0, 0)}),
        "Wave": (False, {1: (0, 0, 0), 7: (0.004, 0, 0), 13: (0, 0, 0), 19: (0.004, 0, 0), 25: (0, 0, 0)}),
        "Point": (False, {1: (0, 0, 0), 12: (0, 0, -0.12), 25: (0, 0, -0.12)}),
        "Listen": (True, {1: (0, 0, 0), 13: (0.002, 0, 0.12), 25: (0, 0, 0)}),
        "Think": (True, {1: (0, 0, 0), 13: (0, 0, -0.16), 25: (0, 0, -0.12)}),
        "Look": (False, {1: (0, 0, 0), 13: (0, 0, 0.25), 25: (0, 0, 0)}),
    }
    arm_motion = {
        "Wave": {1: 0.0, 7: -0.7, 13: 0.25, 19: -0.7, 25: 0.0},
        "Point": {1: 0.0, 12: -0.55, 25: -0.55},
    }
    for name, (looping, keys) in definitions.items():
        scene.frame_set(1)
        action = bpy.data.actions.new(name)
        arm.animation_data_create()
        arm.animation_data.action = action
        for frame, (body_bob, body_roll, head_tilt) in keys.items():
            scene.frame_set(frame)
            body = arm.pose.bones["body"]
            head = arm.pose.bones["head"]
            body.location.z = body_bob
            body.rotation_euler = (0, 0, body_roll)
            head.rotation_euler = (head_tilt, 0, 0)
            arm.pose.bones["arm.R"].rotation_euler[1] = arm_motion.get(name, {}).get(frame, 0.0)
            for bone in ("body", "head", "arm.R"):
                arm.pose.bones[bone].keyframe_insert(data_path="location", frame=frame, group=bone)
                arm.pose.bones[bone].keyframe_insert(data_path="rotation_euler", frame=frame, group=bone)
        if arm.animation_data.action:
            track = arm.animation_data.nla_tracks.new()
            track.name = name
            strip = track.strips.new(name, 1, action)
            strip.name = name
            strip.action_frame_start = 1
            strip.action_frame_end = 25
        arm.animation_data.action = None
        for curve in action.fcurves:
            for key in curve.keyframe_points:
                key.interpolation = "BEZIER"
        if looping:
            for curve in action.fcurves:
                curve.modifiers.new("CYCLES")
    scene.frame_set(1)
    return definitions


def lighting_and_camera():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 720
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    world = scene.world
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("Review studio")
    world.color = (0.12, 0.12, 0.12)
    scene.world = world
    for name, location, energy, size, color in (
        ("Key softbox", (1.2, -1.5, 1.2), 240, 1.0, (1.0, 0.82, 0.67)),
        ("Cool fill", (-1.0, -1.0, 0.7), 110, 0.8, (0.55, 0.78, 1.0)),
        ("Rim", (0.2, 0.7, 1.0), 260, 0.6, (0.45, 0.85, 1.0)),
    ):
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.shape, data.size, data.color = energy, "DISK", size, color
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = location
        obj.rotation_euler = (Vector((0, 0, 0.27)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    ground_mesh = bpy.data.meshes.new("Studio floor mesh")
    ground_mesh.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new("Studio floor", ground_mesh)
    scene.collection.objects.link(ground)
    floor = material("Studio warm grey", (0.16, 0.18, 0.19), roughness=0.86)
    ground.data.materials.append(floor)
    data = bpy.data.cameras.new("Review camera")
    cam = bpy.data.objects.new("Review camera", data)
    scene.collection.objects.link(cam)
    data.type = "ORTHO"
    data.ortho_scale = 0.72
    scene.camera = cam
    return cam, ground


def camera_at(cam, position, target=(0, 0, 0.26)):
    cam.location = position
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def render_review(cam, ground):
    RENDERS.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    world = scene.world
    scene.render.resolution_x = 720
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    views = {
        "front": ((0, -1.6, 0.45), (0, 0, 0.26)),
        "three-quarter": ((-1.0, -1.5, 0.48), (0, 0, 0.26)),
        "side": ((-1.8, 0, 0.45), (0, 0, 0.26)),
        "back": ((0, 1.6, 0.45), (0, 0, 0.26)),
    }
    for name, (pos, target) in views.items():
        camera_at(cam, pos, target)
        scene.render.filepath = str(RENDERS / f"{name}.png")
        bpy.ops.render.render(write_still=True)
    for obj in bpy.context.scene.objects:
        if obj != ground and obj.type in {"LIGHT", "CAMERA"}:
            obj.hide_render = True
    ground.hide_render = True
    scene.render.resolution_x, scene.render.resolution_y = 900, 400
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(RENDERS / "silhouette.png")
    scene.render.resolution_y = 720
    cam.data.ortho_scale = 0.8
    camera_at(cam, (0, -1.5, 0.38), (0, 0, 0.27))
    # Lighting is hidden for a genuine black silhouette check.
    model_names = {"body", "head", "arm.L", "arm.R", "FootL", "FootR", "antenna", "screen", "eyes", "mouth"}
    saved_materials = []
    silhouette = material("Silhouette review", (0.002, 0.004, 0.006), roughness=1)
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.name in model_names:
            saved_materials.append((obj, list(obj.data.materials)))
            obj.data.materials.clear()
            obj.data.materials.append(silhouette)
    scene.render.film_transparent = False
    world.color = (0.035, 0.045, 0.055)
    bpy.ops.render.render(write_still=True)
    for obj, saved in saved_materials:
        obj.data.materials.clear()
        for mat in saved:
            obj.data.materials.append(mat)
    for obj in bpy.context.scene.objects:
        if obj.type in {"LIGHT", "CAMERA"}:
            obj.hide_render = False
    ground.hide_render = False
    scene.render.film_transparent = True
    world.color = (0.12, 0.12, 0.12)


def export_glb(arm, groups):
    # Keep only robot nodes in the exported selection; review camera, lights and ground stay local.
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for name in ("body", "head", "arm.L", "arm.R", "FootL", "FootR", "antenna", "screen", "eyes", "mouth"):
        obj = bpy.data.objects.get(name)
        if obj:
            obj.select_set(True)
    # Stage each clip as an NLA strip so the exporter writes named clips, not one flattened take.
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_anim_single_armature=True,
        export_skins=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    print(f"EXPORTED {OUT_GLB} ({OUT_GLB.stat().st_size} bytes)", flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    eyes_image, mouth_image = create_face_assets()
    arm = create_armature()
    groups = make_model(eyes_image, mouth_image)
    join_and_bind(groups, arm)
    animate(arm)
    cam, ground = lighting_and_camera()
    render_review(cam, ground)
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    export_glb(arm, groups)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.name in {"body", "head", "arm.L", "arm.R", "FootL", "FootR", "antenna", "screen", "eyes", "mouth"}]
    for obj in meshes:
        obj.data.calc_loop_triangles()
    print("BONES", len(arm.data.bones), "TRIS", sum(len(obj.data.loop_triangles) for obj in meshes), flush=True)


if __name__ == "__main__":
    main()

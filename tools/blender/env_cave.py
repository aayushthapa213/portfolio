#!/usr/bin/env python3
"""Build a sculpted cave mouth whose warm opening frames the Lamjung valley."""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))

from env_common import (  # noqa: E402
    anchor,
    arguments,
    bake_atlas,
    cube,
    cylinder,
    export_glb,
    ico,
    material,
    mesh,
    orient_y_up,
    render_still,
    render_stops,
    reset_scene,
    set_studio,
)


RNG = random.Random(8041)


def cave_shell(collection: bpy.types.Collection, rock: bpy.types.Material) -> None:
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    depth_steps, arc_steps, wall_steps, floor_steps = 56, 64, 8, 24
    z_front, z_back = 15.0, -7.0
    floor_y = -0.42
    radius = 6.7
    center_y = 1.4
    profile: list[tuple[float, float, str]] = []
    for step in range(arc_steps + 1):
        angle = math.pi * step / arc_steps
        profile.append((math.cos(angle), math.sin(angle), "arch"))
    for step in range(1, wall_steps + 1):
        y = center_y + (floor_y - center_y) * step / wall_steps
        profile.append((-1.0, (y - center_y) / radius, "wall"))
    for step in range(1, floor_steps + 1):
        x = -1.0 + 2.0 * step / floor_steps
        profile.append((x, (floor_y - center_y) / radius, "floor"))
    for step in range(1, wall_steps):
        y = floor_y + (center_y - floor_y) * step / wall_steps
        profile.append((1.0, (y - center_y) / radius, "wall"))

    for row in range(depth_steps + 1):
        z = z_front + (z_back - z_front) * row / depth_steps
        depth_factor = (z_front - z) / (z_front - z_back)
        section_radius = radius - 0.32 * math.sin(depth_factor * math.pi) + 0.22 * math.sin(z * 0.41)
        for col, (nx, ny, surface) in enumerate(profile):
            ripple = (
                0.2 * math.sin(col * 0.73 + z * 0.63)
                + 0.11 * math.sin(col * 1.91 - z * 1.17)
                + 0.07 * math.sin(row * 0.57 + col * 1.31)
            )
            x = nx * section_radius + (ripple if surface == "wall" else nx * ripple)
            y = center_y + ny * section_radius + (ripple * 0.35 if surface == "floor" else 0.0)
            vertices.append((x, y, z))
    stride = len(profile)
    for row in range(depth_steps):
        for col in range(stride):
            i = row * stride + col
            next_col = (col + 1) % stride
            faces.append((i, row * stride + next_col, (row + 1) * stride + next_col, (row + 1) * stride + col))
    shell = mesh("Continuous_Sculpted_Cave_Shell", vertices, faces, rock, collection, smooth=True)
    for texture_type, scale, strength in (("CLOUDS", 0.58, 0.24), ("VORONOI", 1.8, 0.12)):
        texture = bpy.data.textures.new(f"Cave {texture_type.title()} relief", type=texture_type)
        texture.noise_scale = scale
        if texture_type == "CLOUDS":
            texture.noise_depth = 2
        else:
            texture.distance_metric = "DISTANCE"
        modifier = shell.modifiers.new(f"{texture_type.title()} sculpt", "DISPLACE")
        modifier.texture = texture
        modifier.texture_coords = "LOCAL"
        modifier.strength = strength
        modifier.mid_level = 0.5
        bpy.context.view_layer.objects.active = shell
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def arch_and_outcrops(collection: bpy.types.Collection, stone: bpy.types.Material) -> None:
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    sections = 96
    for col in range(sections + 1):
        angle = math.pi * col / sections
        warp = 0.07 * math.sin(col * 0.14) + 0.045 * math.sin(col * 0.31)
        for depth, radius_x, radius_y in [(0.0, 7.2, 5.6), (0.7, 6.25, 4.85)]:
            x = math.cos(angle) * (radius_x + warp)
            y = 1.5 + math.sin(angle) * (radius_y + warp)
            vertices.append((x, y, -6.6 - depth))
    for col in range(sections):
        i = col * 2
        faces.append((i, i + 1, i + 3, i + 2))
    mesh("Cave_Mouth_Stone_Arch", vertices, faces, stone, collection, smooth=True)


def add_cave_ao(mat: bpy.types.Material) -> None:
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    base_link = next(link for link in shader.inputs["Base Color"].links)
    base_color = base_link.from_socket
    links.remove(base_link)
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 2.4
    multiply = nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 0.7
    links.new(base_color, multiply.inputs[1])
    links.new(ao.outputs["Color"], multiply.inputs[2])
    links.new(multiply.outputs["Color"], shader.inputs["Base Color"])


def exterior_height(x: float, z: float) -> float:
    shoulder = max(0.0, abs(x) - 4.5) * 0.22
    shape = 0.2 + 0.8 * abs(math.sin(x * 0.17 + z * 0.025)) ** 0.55
    ridge_one = 7.0 * math.exp(-((z + 43) / 8.5) ** 2) * shape
    ridge_two = 15.0 * math.exp(-((z + 69) / 10.0) ** 2) * (0.2 + 0.8 * abs(math.sin(x * 0.13 + 1.2)) ** 0.55)
    ridge_three = 24.0 * math.exp(-((z + 98) / 12.0) ** 2) * (0.2 + 0.8 * abs(math.sin(x * 0.11 + 0.6)) ** 0.55)
    relief = 0.16 * math.sin(x * 0.39 + z * 0.21) + 0.09 * math.sin(x * 0.83 - z * 0.14)
    return max(-0.25, shoulder + ridge_one + ridge_two + ridge_three + relief)


def exterior_view(
    collection: bpy.types.Collection,
    earth: bpy.types.Material,
    ridge: bpy.types.Material,
    far_ridge: bpy.types.Material,
    pine: bpy.types.Material,
) -> None:
    # A quiet, receding valley floor with two broken Himalayan ridgelines beyond the mouth.
    nx, nz = 84, 104
    x_min, x_max, z_min, z_max = -48.0, 48.0, -8.0, -130.0
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    face_materials: list[int] = []
    for row in range(nz + 1):
        z = z_min + (z_max - z_min) * row / nz
        for col in range(nx + 1):
            x = x_min + (x_max - x_min) * col / nx
            vertices.append((x, exterior_height(x, z), z))
    stride = nx + 1
    for row in range(nz):
        z = z_min + (z_max - z_min) * (row + 0.5) / nz
        material_index = 2 if z < -61 else 1 if z < -34 else 0
        for col in range(nx):
            i = row * stride + col
            faces.append((i, i + 1, i + stride + 1, i + stride))
            face_materials.append(material_index)
    terrain = mesh("Valley_Ridgeline_Beyond_Entrance", vertices, faces, earth, collection, smooth=True)
    terrain.data.materials.append(ridge)
    terrain.data.materials.append(far_ridge)
    for polygon, material_index in zip(terrain.data.polygons, face_materials):
        polygon.material_index = material_index

    for index in range(58):
        x = RNG.choice((-1, 1)) * RNG.uniform(6.5, 25.0)
        z = RNG.uniform(-118.0, -24.0)
        h = RNG.uniform(2.0, 4.4)
        y = exterior_height(x, z)
        cylinder(f"Entrance_Pine_{index:02d}_Trunk", (x, y + h * 0.22, z), 0.09, h * 0.44, pine, collection, 7, 0.06)
        for layer in range(3):
            cylinder(f"Entrance_Pine_{index:02d}_Crown_{layer}",
                     (x, y + h * (0.43 + layer * 0.19), z),
                     h * (0.18 - layer * 0.035), h * 0.42, pine, collection, 8, 0.015)


def entrance_details(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    # Irregular flagstones and the small cairn with the familiar red signal.
    for index in range(15):
        z = 5.0 - index * 0.82
        x = math.sin(index * 0.73) * 0.75
        size = 0.62 + 0.11 * math.sin(index)
        ico(f"Threshold_Flagstone_{index:02d}", (x, -0.19, z), (size, 0.13, size * 0.76),
            mats["path"], collection, 1)
    for height, radius, thickness in [(0.2, 0.62, 0.4), (0.56, 0.46, 0.32), (0.86, 0.32, 0.26)]:
        cylinder(f"Signal_Cairn_{height}", (2.4, -0.22 + height, -2.6), radius, thickness, mats["stone"], collection, 7)
    signal = bpy.data.materials.new("Signal vermilion emissive")
    signal.diffuse_color = (0.8, 0.045, 0.025, 1)
    signal.use_nodes = True
    shader = signal.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (0.8, 0.045, 0.025, 1)
    shader.inputs["Emission Color"].default_value = (0.8, 0.045, 0.025, 1)
    shader.inputs["Emission Strength"].default_value = 2.0
    ico("Signal_Beacon", (2.4, 1.13, -2.6), (0.2, 0.2, 0.2), signal, collection, 1)


def add_entrance_light(lighting: bpy.types.Collection) -> None:
    data = bpy.data.lights.new("Warm light from the valley", "AREA")
    data.energy = 3000
    data.color = (1.0, 0.62, 0.32)
    data.shape = "DISK"
    data.size = 7.5
    obj = bpy.data.objects.new("Warm light from the valley", data)
    lighting.objects.link(obj)
    obj.location = (0.0, 4.5, -12.0)
    obj.rotation_euler = (math.radians(240), 0.0, 0.0)


def build(output: Path, preview_dir: Path, skip_bake: bool) -> None:
    environment, lighting = reset_scene()
    mats = {
        "rock": material("Cool charcoal limestone", (0.19, 0.22, 0.25, 1), noise_scale=24),
        "stone": material("Warm fractured cave stone", (0.34, 0.31, 0.27, 1), noise_scale=32),
        "dark": material("Deep cave recess", (0.105, 0.13, 0.16, 1), noise_scale=18),
        "floor": material("Cave floor slate", (0.23, 0.25, 0.26, 1), noise_scale=36),
        "path": material("Threshold worn stone", (0.42, 0.37, 0.3, 1), noise_scale=28),
        "earth": material("Sunlit valley floor", (0.34, 0.43, 0.23, 1), noise_scale=10),
        "ridge": material("Middle valley ridges", (0.25, 0.36, 0.32, 1), noise_scale=12),
        "far_ridge": material("Hazy distant ridges", (0.31, 0.43, 0.49, 1), noise_scale=10),
        "pine": material("Dark alpine pine", (0.08, 0.16, 0.11, 1), noise_scale=14),
    }

    add_cave_ao(mats["rock"])
    cave_shell(environment, mats["rock"])
    arch_and_outcrops(environment, mats["stone"])
    exterior_view(environment, mats["earth"], mats["ridge"], mats["far_ridge"], mats["pine"])
    entrance_details(environment, mats)

    anchor("anchor_trail_1", (-1.7, -0.2, 1.2), environment)
    anchor("anchor_trail_2", (1.8, -0.2, -1.8), environment)
    anchor("anchor_terrace", (0.0, -0.1, -13.3), environment)
    anchor("anchor_kiri_mouth", (0.9, 0.62, -1.4), environment)
    anchor("anchor_kiri_signal", (0.9, 0.62, -1.4), environment)
    anchor("anchor_kiri_entrance", (0.1, -0.2, -6.0), environment)
    stops = [
        ("mouth", (-0.2, 2.3, 11.0), (0.2, 0.9, 0.0)),
        ("signal", (-0.5, 1.7, 3.4), (1.3, 1.0, -2.0)),
        ("entrance", (0.0, 2.0, -0.5), (0.0, 2.2, -14.0)),
    ]
    for name, position, target in stops:
        anchor(f"cam_{name}", position, environment)
        anchor(f"cam_{name}_target", target, environment)

    camera = set_studio(lighting)
    add_entrance_light(lighting)
    orient_y_up(environment, lighting)
    render_stops(camera, stops, preview_dir, "cave")
    render_still(camera, stops[0][1], stops[0][2], preview_dir / "p4-world-hero.png")
    if not skip_bake:
        groups = [
            ("Cave_Rock_Atlas", 1024, {"Cool charcoal limestone", "Warm fractured cave stone", "Deep cave recess"}),
            ("Cave_Floor_Atlas", 1024, {"Cave floor slate", "Threshold worn stone", "Sunlit valley floor",
                                         "Middle valley ridges", "Hazy distant ridges", "Dark alpine pine",
                                         "Signal vermilion emissive"}),
        ]
        for name, size, names in groups:
            objects = [obj for obj in environment.objects if obj.type == "MESH" and any(
                slot.material and slot.material.name in names for slot in obj.material_slots
            )]
            bake_atlas(objects, name, size, output.parent)
    else:
        print("WARNING: --skip-bake leaves procedural materials in the GLB")

    triangles, size = export_glb(output, environment)
    if triangles > 150_000:
        raise RuntimeError(f"Cave triangle budget exceeded: {triangles:,} > 150,000")
    print(f"SUMMARY cave triangles={triangles} bytes={size}")


if __name__ == "__main__":
    args = arguments(__doc__ or "Build cave environment", "cave")
    build(args.output, args.preview_dir, args.skip_bake)

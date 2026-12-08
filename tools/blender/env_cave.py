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
    render_still,
    render_stops,
    reset_scene,
    set_studio,
)


RNG = random.Random(8041)


def cave_shell(collection: bpy.types.Collection, rock: bpy.types.Material, floor_mat: bpy.types.Material) -> None:
    # The roof is a displaced half-cylinder; the side walls bow inward toward the mouth.
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    rings, depth_steps = 52, 48
    z_front, z_back = 15.0, -7.0
    for row in range(depth_steps + 1):
        z = z_front + (z_back - z_front) * row / depth_steps
        depth_factor = (z_front - z) / (z_front - z_back)
        radius = 6.7 - 0.35 * math.sin(depth_factor * math.pi) + 0.22 * math.sin(z * 0.41)
        for col in range(rings + 1):
            angle = math.pi * col / rings
            ripple = (
                0.22 * math.sin(angle * 17 + z * 0.7)
                + 0.12 * math.sin(angle * 31 - z * 1.2)
                + 0.08 * math.sin(col * 1.91 + row * 0.57)
            )
            r = radius + ripple
            x = math.cos(angle) * r
            y = 1.4 + math.sin(angle) * r
            vertices.append((x, y, z))
    stride = rings + 1
    for row in range(depth_steps):
        for col in range(rings):
            i = row * stride + col
            faces.append((i, i + 1, i + stride + 1, i + stride))
    mesh("Sculpted_Cave_Ceiling", vertices, faces, rock, collection, smooth=True)

    # Side walls are triangulated and displaced rather than assembled from flat blocks.
    for side in (-1, 1):
        wall_vertices: list[tuple[float, float, float]] = []
        wall_faces: list[tuple[int, int, int, int]] = []
        for row in range(53):
            z = z_front + (z_back - z_front) * row / 52
            for col in range(19):
                y = -0.4 + 0.37 * col
                displacement = 0.23 * math.sin(row * 1.31 + col * 1.9) + 0.13 * math.sin(row * 0.61 - col * 1.1)
                x = side * (6.0 + 0.35 * math.sin((z + 4) * 0.33) + displacement)
                wall_vertices.append((x, y, z))
        wall_stride = 19
        for row in range(52):
            for col in range(18):
                i = row * wall_stride + col
                if side < 0:
                    wall_faces.append((i, i + 1, i + wall_stride + 1, i + wall_stride))
                else:
                    wall_faces.append((i, i + wall_stride, i + wall_stride + 1, i + 1))
        mesh(f"Cave_Wall_{side}", wall_vertices, wall_faces, rock, collection, smooth=True)

    # The broken floor carries subtle displacement and a rough, pebbled lip.
    floor_vertices: list[tuple[float, float, float]] = []
    floor_faces: list[tuple[int, int, int, int]] = []
    nx, nz = 72, 48
    for row in range(nz + 1):
        z = z_front + (z_back - z_front) * row / nz
        for col in range(nx + 1):
            x = -6.0 + 12.0 * col / nx
            y = -0.42 + 0.12 * math.sin(x * 1.2 + z * 0.7) + 0.06 * math.sin(x * 2.8 - z)
            floor_vertices.append((x, y, z))
    stride = nx + 1
    for row in range(nz):
        for col in range(nx):
            i = row * stride + col
            floor_faces.append((i, i + stride, i + stride + 1, i + 1))
    mesh("Cave_Floor_Rock", floor_vertices, floor_faces, floor_mat, collection, smooth=True)


def arch_and_outcrops(collection: bpy.types.Collection, stone: bpy.types.Material, dark: bpy.types.Material) -> None:
    # An irregular stone arch frames the broad opening at the cave threshold.
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    sections = 48
    for col in range(sections + 1):
        angle = math.pi * col / sections
        warp = 0.17 * math.sin(col * 1.7) + 0.1 * math.sin(col * 3.9)
        for depth, radius_x, radius_y in [(0, 7.5, 6.1), (0.18, 5.65, 4.35)]:
            x = math.cos(angle) * (radius_x + warp)
            y = 1.5 + math.sin(angle) * (radius_y + warp)
            vertices.append((x, y, -6.6 - depth))
    for col in range(sections):
        i = col * 2
        faces.append((i, i + 1, i + 3, i + 2))
    mesh("Cave_Mouth_Stone_Arch", vertices, faces, stone, collection)

    # Exposed, angular ledges and fractured blocks along both lower jambs.
    for index in range(64):
        angle = RNG.uniform(0.0, math.pi)
        radius = RNG.uniform(5.2, 8.5)
        x = math.cos(angle) * radius
        y = 1.2 + math.sin(angle) * radius * 0.72
        z = -6.7 + RNG.uniform(-0.9, 0.65)
        size = RNG.uniform(0.45, 1.35)
        ico(f"Arch_Boulder_{index:02d}", (x, y, z),
            (size * RNG.uniform(0.8, 1.4), size * RNG.uniform(0.7, 1.1), size),
            stone if index % 3 else dark, collection, 2)

    # Stalagmitic rubble clusters fade into the cooler darkness.
    for index in range(50):
        side = -1 if index % 2 else 1
        x = side * RNG.uniform(4.1, 6.0)
        z = RNG.uniform(-5.3, 13.5)
        size = RNG.uniform(0.25, 0.95)
        ico(f"Interior_Rubble_{index:02d}", (x, -0.12 + size * 0.28, z),
            (size * 1.2, size * 0.72, size * 0.85), dark if index % 4 == 0 else stone, collection, 1)


def exterior_view(collection: bpy.types.Collection, earth: bpy.types.Material, ridge: bpy.types.Material) -> None:
    # Low, layered slopes beyond the mouth make the exit read as open air, not a flat backdrop.
    vertices = [(-36, -0.25, -7), (36, -0.25, -7), (36, -0.25, -54), (-36, -0.25, -54)]
    mesh("Valley_Ground_Beyond_Entrance", vertices, [(0, 3, 2, 1)], earth, collection)
    for index, (x, z, width, height) in enumerate([
        (-13, -31, 15, 11), (12, -35, 17, 13), (-25, -50, 19, 20), (22, -55, 22, 23), (0, -69, 24, 17),
    ]):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(x, height * 0.42, z))
        obj = bpy.context.object
        obj.name = f"Far_Ridge_{index:02d}"
        obj.scale = (width, height, 15 + index * 2)
        obj.data.materials.append(ridge)
        for users in list(obj.users_collection):
            users.objects.unlink(obj)
        collection.objects.link(obj)
    for index in range(32):
        x = RNG.uniform(-23, 23)
        z = RNG.uniform(-31, -15)
        size = RNG.uniform(0.35, 1.2)
        bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=size, radius2=0.02, depth=size * 2.8,
                                       location=(x, size * 1.4, z))
        tree = bpy.context.object
        tree.name = f"Entrance_Pine_{index:02d}"
        tree.data.materials.append(earth)
        for users in list(tree.users_collection):
            users.objects.unlink(tree)
        collection.objects.link(tree)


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
    data.energy = 1800
    data.color = (1.0, 0.62, 0.32)
    data.shape = "DISK"
    data.size = 7.5
    obj = bpy.data.objects.new("Warm light from the valley", data)
    lighting.objects.link(obj)
    obj.location = (0.0, 4.5, -12.0)
    obj.rotation_euler = (math.radians(22), 0.0, 0.0)


def build(output: Path, preview_dir: Path, skip_bake: bool) -> None:
    environment, lighting = reset_scene()
    mats = {
        "rock": material("Cool charcoal limestone", (0.19, 0.22, 0.25, 1), noise_scale=24),
        "stone": material("Warm fractured cave stone", (0.34, 0.31, 0.27, 1), noise_scale=32),
        "dark": material("Deep cave recess", (0.105, 0.13, 0.16, 1), noise_scale=18),
        "floor": material("Cave floor slate", (0.23, 0.25, 0.26, 1), noise_scale=36),
        "path": material("Threshold worn stone", (0.42, 0.37, 0.3, 1), noise_scale=28),
        "earth": material("Sunlit valley floor", (0.34, 0.43, 0.23, 1), noise_scale=10),
        "ridge": material("Hazy blue green ridges", (0.30, 0.42, 0.48, 1), noise_scale=12),
    }

    cave_shell(environment, mats["rock"], mats["floor"])
    arch_and_outcrops(environment, mats["stone"], mats["dark"])
    exterior_view(environment, mats["earth"], mats["ridge"])
    entrance_details(environment, mats)

    anchor("anchor_trail_1", (-1.7, -0.2, 1.2), environment)
    anchor("anchor_trail_2", (1.8, -0.2, -1.8), environment)
    anchor("anchor_terrace", (0.0, -0.1, -13.3), environment)
    anchor("anchor_kiri_mouth", (0.9, 0.62, -1.4), environment)
    anchor("anchor_kiri_signal", (0.9, 0.62, -1.4), environment)
    anchor("anchor_kiri_entrance", (0.1, -0.2, -6.0), environment)
    stops = [
        ("mouth", (-0.2, 2.3, 11.0), (0.2, 2.1, 0.0)),
        ("signal", (-0.5, 1.7, 3.4), (1.3, 1.0, -2.0)),
        ("entrance", (0.0, 2.0, -0.5), (0.0, 2.2, -14.0)),
    ]
    for name, position, target in stops:
        anchor(f"cam_{name}", position, environment)
        anchor(f"cam_{name}_target", target, environment)

    camera = set_studio(lighting, (0.29, 0.38, 0.55))
    add_entrance_light(lighting)
    if not skip_bake:
        groups = [
            ("Cave_Rock_Atlas", 1024, {"Cool charcoal limestone", "Warm fractured cave stone", "Deep cave recess"}),
            ("Cave_Floor_Atlas", 1024, {"Cave floor slate", "Threshold worn stone", "Sunlit valley floor",
                                         "Hazy blue green ridges", "Signal vermilion emissive"}),
        ]
        for name, size, names in groups:
            objects = [obj for obj in environment.objects if obj.type == "MESH" and any(
                slot.material and slot.material.name in names for slot in obj.material_slots
            )]
            bake_atlas(objects, name, size, output.parent)
    else:
        print("WARNING: --skip-bake leaves procedural materials in the GLB")

    render_stops(camera, stops, preview_dir, "cave")
    render_still(camera, stops[0][1], stops[0][2], preview_dir / "p4-world-hero.png")
    triangles, size = export_glb(output, environment)
    if triangles > 150_000:
        raise RuntimeError(f"Cave triangle budget exceeded: {triangles:,} > 150,000")
    print(f"SUMMARY cave triangles={triangles} bytes={size}")


if __name__ == "__main__":
    args = arguments(__doc__ or "Build cave environment", "cave")
    build(args.output, args.preview_dir, args.skip_bake)

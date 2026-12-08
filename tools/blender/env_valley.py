#!/usr/bin/env python3
"""Build a baked-light Lamjung valley with terraced slopes and three Gurung-style homes."""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))

from env_common import (
    ROOT,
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
    render_stops,
    reset_scene,
    set_studio,
)


RNG = random.Random(24018)


def terrain_height(x: float, z: float) -> float:
    ax = abs(x)
    if ax < 2.9:
        terraces = 0.0
    else:
        bands = (ax - 2.9) / 2.2
        terrace = math.floor(bands) * 0.58
        riser = max(0.0, (bands - math.floor(bands) - 0.78) / 0.22) * 0.58
        terraces = terrace + riser
    ridges = 1.8 * math.exp(-((z + 32) / 17) ** 2) + 1.4 * math.exp(-((z + 62) / 14) ** 2)
    rough = 0.12 * math.sin(x * 0.31 + z * 0.19) + 0.08 * math.sin(x * 0.71 - z * 0.26)
    path_cut = 0.18 * math.exp(-((x - 0.3 * math.sin(z * 0.1)) / 1.45) ** 2)
    return max(-0.2, terraces + ridges + rough - path_cut)


def terrain_mesh(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    nx, nz = 132, 118
    x_min, x_max, z_min, z_max = -38.0, 38.0, -46.0, 20.0
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    for row in range(nz + 1):
        z = z_min + (z_max - z_min) * row / nz
        for col in range(nx + 1):
            x = x_min + (x_max - x_min) * col / nx
            vertices.append((x, terrain_height(x, z), z))
    stride = nx + 1
    for row in range(nz):
        for col in range(nx):
            i = row * stride + col
            faces.append((i, i + 1, i + stride + 1, i + stride))
    terrain = mesh("Terraced Lamjung hillside", vertices, faces, mats["terrain"], collection, smooth=True)
    terrain.data.materials.append(mats["millet"])
    terrain.data.materials.append(mats["terrace_wall"])
    for polygon in terrain.data.polygons:
        x0 = x_min + (polygon.index % nx) * (x_max - x_min) / nx
        x1 = x0 + (x_max - x_min) / nx
        z = z_min + (polygon.index // nx + 0.5) * (z_max - z_min) / nz
        band = (abs((x0 + x1) * 0.5) - 2.9) / 2.2
        if band < 0:
            continue
        fraction = band - math.floor(band)
        if fraction >= 0.78:
            polygon.material_index = 2
        elif int(band) % 2 == 0:
            polygon.material_index = 1


def ridge_height(x: float, z: float) -> float:
    relief = 0.25 * math.sin(x * 0.21 + z * 0.11) + 0.16 * math.sin(x * 0.47 - z * 0.08)
    near_peaks = abs(math.sin(x * 0.075 + z * 0.018)) ** 0.55
    middle_peaks = abs(math.sin(x * 0.061 + 1.1)) ** 0.55
    far_peaks = abs(math.sin(x * 0.052 + 0.4)) ** 0.55
    near = 7.0 * math.exp(-((z + 57) / 8.5) ** 2) * (0.2 + 0.8 * near_peaks)
    middle = 14.0 * math.exp(-((z + 82) / 10.5) ** 2) * (0.2 + 0.8 * middle_peaks)
    far = 24.0 * math.exp(-((z + 107) / 12.5) ** 2) * (0.2 + 0.8 * far_peaks)
    return max(-0.2, relief + near + middle + far)


def distant_ridges(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    nx, nz = 112, 112
    x_min, x_max, z_min, z_max = -58.0, 58.0, -122.0, -44.0
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    for row in range(nz + 1):
        z = z_min + (z_max - z_min) * row / nz
        for col in range(nx + 1):
            x = x_min + (x_max - x_min) * col / nx
            vertices.append((x, ridge_height(x, z), z))
    stride = nx + 1
    for row in range(nz):

        material_index = 2 if z < -93 else 1 if z < -68 else 0
        for col in range(nx):
            i = row * stride + col
            faces.append((i, i + 1, i + stride + 1, i + stride))
    ridge = mesh("Three Hazy Lamjung Ridgelines", vertices, faces, mats["ridge_near"], collection, smooth=True)
    ridge.data.materials.append(mats["ridge_far"])
    ridge.data.materials.append(mats["ridge_haze"])
    for polygon in ridge.data.polygons:
        row = polygon.index // nx
        z = z_min + (row + 0.5) * (z_max - z_min) / nz
        polygon.material_index = 2 if z < -93 else 1 if z < -68 else 0


def roof(name: str, center: tuple[float, float, float], width: float, length: float, rise: float,
         tile_mat: bpy.types.Material, beam_mat: bpy.types.Material, collection: bpy.types.Collection) -> None:
    x, y, z = center
    half = width / 2
    # Two pitched planes with exposed fascia and a heavy ridge cap.
    vertices = [
        (x - half, y, z - length / 2), (x, y + rise, z - length / 2),
        (x + half, y, z - length / 2), (x - half, y, z + length / 2),
        (x, y + rise, z + length / 2), (x + half, y, z + length / 2),
    ]
    mesh(f"{name}_SlateRoof", vertices, [(0, 1, 4, 3), (1, 2, 5, 4)], tile_mat, collection)
    cube(f"{name}_RidgeCap", (x, y + rise + 0.07, z), (0.18, 0.18, length + 0.3), beam_mat, collection, 0.04)
    pitch = math.atan2(rise, half)
    tile_w, tile_d = 0.46, 0.55
    rows = max(2, int(length / tile_d))
    cols = max(3, int(half / tile_w))
    for side in (-1, 1):
        angle = -side * pitch
        for row in range(rows):
            tz = z - length / 2 + (row + 0.5) * length / rows
            for col in range(cols):
                distance = half - (col + 0.5) * half / cols
                tx = x + side * distance
                ty = y + rise * (1 - distance / half) + 0.035
                cube(
                    f"{name}_Slate_{side}_{row}_{col}",
                    (tx, ty, tz + (0.08 if col % 2 else -0.06)),
                    (half / cols * 0.95, 0.08, length / rows * 0.93),
                    tile_mat,
                    collection,
                    0.025,
                    (0.0, 0.0, angle),
                )
    for side in (-1, 1):
        cube(
            f"{name}_Fascia_{side}",
            (x + side * half, y + 0.08, z),
            (0.15, 0.22, length + 0.35),
            beam_mat,
            collection,
            0.04,
        )


def house(index: int, x: float, z: float, collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    name = f"House_{index:02d}"
    ground = terrain_height(x, z)
    w, d, wall_h = 4.2, 3.7, 2.65
    cube(f"{name}_StoneFoundation", (x, ground + 0.22, z), (w + 0.5, 0.48, d + 0.5), mats["foundation"], collection, 0.1)
    cube(f"{name}_StoneWalls", (x, ground + 0.48 + wall_h / 2, z), (w, wall_h, d), mats["stone"], collection, 0.08)
    # Recessed windows with timber frames, lintels, and shutters on the valley-facing wall.
    for side in (-1, 1):
        for wx in (-1.25, 1.25):
            cube(f"{name}_WindowRecess_{side}_{wx}", (x + wx, ground + 1.65, z + side * (d / 2 + 0.015)),
                 (0.7, 0.82, 0.08), mats["dark_wood"], collection, 0.035)
            for dx in (-0.4, 0.4):
                cube(f"{name}_WindowJamb_{side}_{wx}_{dx}", (x + wx + dx, ground + 1.65, z + side * (d / 2 + 0.09)),
                     (0.1, 0.96, 0.12), mats["wood"], collection, 0.018)
            for dy in (-0.47, 0.47):
                cube(f"{name}_WindowTrim_{side}_{wx}_{dy}", (x + wx, ground + 1.65 + dy, z + side * (d / 2 + 0.09)),
                     (0.88, 0.11, 0.13), mats["wood"], collection, 0.018)
            cube(f"{name}_WindowMullion_{side}_{wx}", (x + wx, ground + 1.65, z + side * (d / 2 + 0.14)),
                 (0.07, 0.72, 0.07), mats["wood"], collection, 0.012)
            for shutter_side in (-1, 1):
                cube(f"{name}_Shutter_{side}_{wx}_{shutter_side}",
                     (x + wx + shutter_side * 0.25, ground + 1.65, z + side * (d / 2 + 0.16)),
                     (0.13, 0.6, 0.06), mats["weathered_wood"], collection, 0.012)
    # Door, stone lintel and heavy corner quoins on the entrance side.
    cube(f"{name}_Door", (x, ground + 1.15, z - d / 2 - 0.08), (0.85, 1.85, 0.14), mats["wood"], collection, 0.035)
    cube(f"{name}_DoorInset", (x, ground + 1.18, z - d / 2 - 0.16), (0.64, 1.58, 0.06), mats["dark_wood"], collection, 0.025)
    cube(f"{name}_DoorLintel", (x, ground + 2.12, z - d / 2 - 0.1), (1.12, 0.16, 0.22), mats["foundation"], collection, 0.03)
    for cx in (-1, 1):
        for cz in (-1, 1):
            for row in range(5):
                cube(f"{name}_Quoin_{cx}_{cz}_{row}",
                     (x + cx * (w / 2 + 0.04), ground + 0.45 + row * 0.47, z + cz * (d / 2 + 0.04)),
                     (0.28, 0.42, 0.28), mats["foundation"], collection, 0.045,
                     (0.0, RNG.uniform(-0.05, 0.05), RNG.uniform(-0.05, 0.05)))
    roof(name, (x, ground + 3.08, z), w + 0.5, d + 0.6, 1.25, mats["slate"], mats["wood"], collection)
    # Exposed rafters and a small covered stoop.
    for side in (-1, 1):
        for rafter_z in (-1.55, 0.0, 1.55):
            cube(f"{name}_Rafter_{side}_{rafter_z}",
                 (x + side * 1.15, ground + 2.82, z + rafter_z),
                 (0.11, 0.75, 0.12), mats["wood"], collection, 0.025,
                 (0.0, 0.0, -side * 0.48))
    for px in (-1.1, 1.1):
        cylinder(f"{name}_StoopPost_{px}", (x + px, ground + 1.1, z - 2.15), 0.075, 2.15, mats["wood"], collection, 8)
    cube(f"{name}_StoopCanopy", (x, ground + 2.15, z - 2.1), (2.8, 0.16, 1.1), mats["weathered_wood"], collection, 0.035)
    # Individual cut-stone courses keep the wall scale legible at camera distance.
    for row in range(3):
        for col in range(7):
            bx = x - 1.8 + col * 0.58 + (0.22 if row % 2 else 0.0)
            cube(f"{name}_Masonry_{row}_{col}", (bx, ground + 0.73 + row * 0.66, z + d / 2 + 0.07),
                 (0.52, 0.52, 0.12), mats["stone_detail"], collection, 0.035)
    # Low enclosed courtyard with a stone threshold and a wood stack.
    for side in (-1, 1):
        cube(f"{name}_CourtyardWall_{side}", (x + side * 3.25, ground + 0.5, z - 0.2),
             (0.22, 0.9, 4.6), mats["foundation"], collection, 0.06)
    cube(f"{name}_CourtyardWall_Front", (x, ground + 0.5, z - 2.55), (6.7, 0.9, 0.22), mats["foundation"], collection, 0.06)
    for stack in range(3):
        cylinder(f"{name}_Firewood_{stack}", (x + 2.55, ground + 0.12 + stack * 0.13, z - 0.2),
                 0.09, 1.35, mats["weathered_wood"], collection, 8)


def trees(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    def prototype_data(name: str, mat: bpy.types.Material, radius_top: float | None) -> bpy.types.Mesh:
        prototype = cylinder(f"Prototype_{name}", (0, 0, 0), 1.0, 1.0, mat, collection, 8, radius_top)
        bpy.context.view_layer.objects.active = prototype
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        data = prototype.data
        bpy.data.objects.remove(prototype, do_unlink=True)
        return data

    trunk_meshes = [
        prototype_data("Pine_Trunk_A", mats["bark"], 0.62),
        prototype_data("Pine_Trunk_B", mats["bark"], 0.78),
    ]
    crown_meshes = [
        prototype_data("Pine_Crown_A", mats["pine"], 0.02),
        prototype_data("Pine_Crown_B", mats["pine"], 0.08),
    ]

    def add_pine(name: str, x: float, base: float, z: float, height: float) -> None:
        yaw = RNG.uniform(-math.pi, math.pi)
        variant = RNG.randrange(len(trunk_meshes))
        trunk = bpy.data.objects.new(f"{name}_Trunk", trunk_meshes[variant])
        collection.objects.link(trunk)
        trunk.location = (x, base + height * 0.27, z)
        trunk.scale = (0.17, height * 0.54, 0.17)
        trunk.rotation_euler[1] = yaw
        crown_variant = RNG.randrange(len(crown_meshes))
        radius = height * RNG.uniform(0.19, 0.25)
        for layer in range(3):
            crown = bpy.data.objects.new(f"{name}_Crown_{layer}", crown_meshes[crown_variant])
            collection.objects.link(crown)
            crown.location = (x, base + height * (0.38 + layer * 0.2), z)
            crown_radius = radius * (1.0 - layer * 0.22)
            crown.scale = (crown_radius, height * 0.24, crown_radius)
            crown.rotation_euler[1] = yaw + RNG.uniform(-0.15, 0.15)

    candidates: list[tuple[float, float]] = []
    for _ in range(220):
        x = RNG.choice((-1, 1)) * RNG.uniform(7.5, 31)
        z = RNG.uniform(-42, 14)
        if any((x - hx) ** 2 + (z - hz) ** 2 < 7.5**2 for hx, hz in [(-9, -15), (11, -25), (-7, -33)]):
            continue
        if abs(x) < 7 and z > -16:
            continue
        candidates.append((x, z))
    for index, (x, z) in enumerate(candidates[:128]):
        base = terrain_height(x, z)
        h = RNG.uniform(2.4, 5.2)
        add_pine(f"Pine_{index:03d}", x, base, z, h)

    for index in range(48):
        x = RNG.choice((-1, 1)) * RNG.uniform(8.0, 48.0)
        z = RNG.uniform(-117.0, -49.0)
        base = ridge_height(x, z)
        h = RNG.uniform(1.0, 2.8)
        add_pine(f"Ridge_Pine_{index:03d}", x, base, z, h)
    # Rhododendron groves: irregular multi-stem crowns and small flower clusters.
    for index in range(22):
        x = RNG.choice((-1, 1)) * RNG.uniform(8.5, 24)
        z = RNG.uniform(-38, 9)
        if any((x - hx) ** 2 + (z - hz) ** 2 < 6.0**2 for hx, hz in [(-9, -15), (11, -25), (-7, -33)]):
            continue
        base = terrain_height(x, z)
        h = RNG.uniform(1.7, 2.8)
        cylinder(f"Rhododendron_{index:02d}_Stem", (x, base + h * 0.33, z), 0.12, h * 0.66, mats["bark"], collection, 7)
        ico(f"Rhododendron_{index:02d}_Crown", (x, base + h * 0.78, z), (h * 0.56, h * 0.34, h * 0.53),
            mats["rhododendron"], collection, 2)
        for flower in range(4):
            dx, dz = RNG.uniform(-0.4, 0.4), RNG.uniform(-0.4, 0.4)
            ico(f"Rhododendron_{index:02d}_Flower_{flower}",
                (x + dx, base + h * 0.8 + RNG.uniform(-0.16, 0.16), z + dz),
                (0.12, 0.09, 0.12), mats["flower"], collection, 1)


def rocks_and_path(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    for index in range(72):
        x = RNG.choice((-1, 1)) * RNG.uniform(4.0, 24.0)
        z = RNG.uniform(-40, 16)
        if any((x - hx) ** 2 + (z - hz) ** 2 < 5.5**2 for hx, hz in [(-9, -15), (11, -25), (-7, -33)]):
            continue
        y = terrain_height(x, z)
        size = RNG.uniform(0.28, 1.0)
        ico(f"Outcrop_{index:02d}", (x, y + size * 0.37, z),
            (size * RNG.uniform(0.8, 1.6), size * 0.72, size), mats["rock"], collection, 2)
    # Worn flagstone path from the cave threshold, through the trail, to the terrace.
    for index in range(46):
        z = 9.0 - index * 0.52
        x = 0.32 * math.sin(z * 0.17) + RNG.uniform(-0.42, 0.42)
        y = terrain_height(x, z) + 0.045
        size = RNG.uniform(0.54, 0.86)
        cube(f"Trail_Flagstone_{index:02d}", (x, y, z),
             (size, 0.13, RNG.uniform(0.4, 0.76)), mats["path"], collection, 0.06,
             (RNG.uniform(-0.04, 0.04), RNG.uniform(-0.2, 0.2), RNG.uniform(-0.04, 0.04)))
    # A terrace bench and lookout platform beside the telescope anchor.
    deck_y = terrain_height(0.0, -13.3) + 0.18
    cube("Lookout_Platform", (0.0, deck_y, -13.3), (4.8, 0.28, 3.3), mats["wood"], collection, 0.08)
    for row in range(8):
        cube(f"Lookout_DeckBoard_{row}", (0.0, deck_y + 0.16, -14.65 + row * 0.39),
             (4.55, 0.08, 0.34), mats["weathered_wood"], collection, 0.025)
    for side in (-1, 1):
        for z in (-14.4, -13.1, -11.8):
            cylinder(f"Lookout_RailPost_{side}_{z}", (side * 2.15, deck_y + 0.73, z), 0.065, 1.25, mats["wood"], collection, 8)
        cube(f"Lookout_Rail_{side}", (side * 2.15, deck_y + 1.28, -13.1), (0.12, 0.13, 3.3), mats["weathered_wood"], collection, 0.03)
    # Stone steps tie the rising path into the platform.
    for step in range(7):
        z = -9.0 - step * 0.48
        y = terrain_height(0.0, z) + 0.12 + step * 0.06
        cube(f"Lookout_StoneStep_{step}", (0, y, z), (2.1, 0.2 + step * 0.03, 0.58), mats["path"], collection, 0.045)
    # A small traditional water spout beside the houses.
    cylinder("Stone_WaterSpout_Basin", (-9.0, terrain_height(-9.0, -15.0) + 0.45, -12.4),
             0.6, 0.34, mats["foundation"], collection, 10)
    cube("Stone_WaterSpout_Channel", (-9.0, terrain_height(-9.0, -15.0) + 1.02, -14.3),
         (0.22, 0.18, 1.45), mats["foundation"], collection, 0.05, (math.radians(16), 0, 0))


def build(output: Path, preview_dir: Path, skip_bake: bool) -> None:
    environment, lighting = reset_scene()
    mats = {
        "terrain": material("Terrace earth and millet grass", (0.24, 0.34, 0.18, 1), noise_scale=9),
        "millet": material("Sunlit millet terrace", (0.48, 0.39, 0.17, 1), noise_scale=12),
        "terrace_wall": material("Terrace retaining earth", (0.34, 0.25, 0.15, 1), noise_scale=20),
        "ridge_near": material("Near pine ridge", (0.19, 0.30, 0.24, 1), noise_scale=10),
        "ridge_far": material("Blue middle ridge haze", (0.27, 0.39, 0.39, 1), noise_scale=8),
        "ridge_haze": material("Pale distant ridge haze", (0.39, 0.48, 0.49, 1), noise_scale=7),
        "foundation": material("Moss-dark fieldstone", (0.29, 0.28, 0.23, 1), noise_scale=23),
        "stone": material("Hand-laid grey stone", (0.39, 0.37, 0.31, 1), noise_scale=29),
        "stone_detail": material("Warm cut stone", (0.47, 0.43, 0.35, 1), noise_scale=26),
        "slate": material("Weathered slate shingles", (0.19, 0.22, 0.25, 1), noise_scale=37),
        "wood": material("Sun-warmed timber", (0.32, 0.18, 0.085, 1), noise_scale=16),
        "weathered_wood": material("Weathered cedar", (0.43, 0.29, 0.15, 1), noise_scale=24),
        "dark_wood": material("Shadowed window recess", (0.065, 0.075, 0.067, 1), noise_scale=12),
        "pine": material("Himalayan pine needles", (0.105, 0.19, 0.12, 1), noise_scale=11),
        "rhododendron": material("Rhododendron leaves", (0.22, 0.31, 0.18, 1), noise_scale=14),
        "flower": material("Rhododendron bloom", (0.58, 0.16, 0.19, 1), roughness=0.72),
        "bark": material("Pine bark", (0.21, 0.13, 0.075, 1), noise_scale=28),
        "rock": material("Granite outcrop", (0.31, 0.32, 0.31, 1), noise_scale=31),
        "path": material("Worn path slate", (0.39, 0.36, 0.29, 1), noise_scale=32),
    }

    terrain_mesh(environment, mats)
    distant_ridges(environment, mats)
    house(1, -9.0, -15.0, environment, mats)
    house(2, 11.0, -25.0, environment, mats)
    house(3, -7.0, -33.0, environment, mats)
    trees(environment, mats)
    rocks_and_path(environment, mats)

    # Named transform-only anchors are consumed by the React scene and match the render stops.
    anchor("anchor_trail_1", (-1.7, terrain_height(-1.7, 1.2), 1.2), environment)
    anchor("anchor_trail_2", (1.8, terrain_height(1.8, -1.8), -1.8), environment)
    anchor("anchor_terrace", (0.0, terrain_height(0.0, -13.3) + 0.22, -13.3), environment)
    anchor("anchor_kiri_valley", (0.5, terrain_height(0.5, 2.5) + 0.38, 2.5), environment)
    anchor("anchor_kiri_terrace", (-1.05, terrain_height(0.0, -13.3) + 0.76, -12.2), environment)
    anchor("anchor_kiri_village", (7.4, terrain_height(7.4, -20.5) + 0.38, -20.5), environment)
    for name, pos, target in [
        ("valley", (0.0, 2.8, 9.0), (0.0, 1.2, -3.0)),
        ("terrace", (0.8, 4.4, -6.4), (0.0, 4.0, -38.0)),
        ("village", (6.2, 4.7, -12.7), (10.6, 2.1, -25.0)),
    ]:
        anchor(f"cam_{name}", pos, environment)
        anchor(f"cam_{name}_target", target, environment)

    camera = set_studio(lighting)
    orient_y_up(environment, lighting)
    preview_stops = [
        ("valley", (0.0, 3.4, 14.0), (0.0, 2.3, -4.0)),
        ("terrace", (0.8, 4.4, -6.4), (0.0, 4.0, -38.0)),
        ("village", (6.2, 4.7, -12.7), (10.6, 2.1, -25.0)),
    ]
    render_stops(camera, preview_stops, preview_dir, "valley")
    if not skip_bake:
        for name, size, names in [
            ("Valley_Terrain_Atlas", 1024, {"Terrace earth and millet grass", "Sunlit millet terrace",
                                             "Terrace retaining earth"}),
            ("Valley_Ridge_Atlas", 1024, {"Near pine ridge", "Blue middle ridge haze",
                                           "Pale distant ridge haze"}),
            ("Valley_Houses_Atlas", 1024, {"Moss-dark fieldstone", "Hand-laid grey stone", "Warm cut stone",
                                           "Weathered slate shingles", "Sun-warmed timber", "Weathered cedar",
                                           "Shadowed window recess"}),
            ("Valley_Props_Atlas", 768, {"Himalayan pine needles", "Rhododendron leaves", "Rhododendron bloom",
                                         "Pine bark", "Granite outcrop", "Worn path slate"}),
        ]:
            group = [obj for obj in environment.objects if obj.type == "MESH" and any(
                slot.material and slot.material.name in names for slot in obj.material_slots
            )]
            bake_atlas(group, name, size, output.parent)
    else:
        # Useful only for geometry iteration; final exports are always baked.
        print("WARNING: --skip-bake leaves procedural materials in the GLB")

    triangles, size = export_glb(output, environment)
    if triangles > 400_000:
        raise RuntimeError(f"Valley triangle budget exceeded: {triangles:,} > 400,000")
    print(f"SUMMARY valley triangles={triangles} bytes={size}")


if __name__ == "__main__":
    args = arguments(__doc__ or "Build valley environment", "valley")
    build(args.output, args.preview_dir, args.skip_bake)

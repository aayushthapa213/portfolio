#!/usr/bin/env python3
"""Rebuild Kiri's rigged glTF asset and studio previews with Blender."""

from __future__ import annotations

import argparse
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector


FPS = 24
DARK_STONE = (0.164, 0.139, 0.114, 1.0)
BODY = (0.279, 0.242, 0.202, 1.0)
COPPER = (0.52, 0.25, 0.13, 1.0)
IVORY = (0.88, 0.86, 0.79, 1.0)
INK = (0.075, 0.035, 0.02, 1.0)
SIGNAL = (0.784, 0.065, 0.044, 1.0)
VOID = (0.0024, 0.0033, 0.006, 1.0)


def parse_args() -> argparse.Namespace:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    root = Path(__file__).resolve().parents[2]
    parser.add_argument("--output", type=Path, default=root / "public" / "models" / "kiri.glb")
    parser.add_argument(
        "--preview-dir",
        type=Path,
        default=Path.home() / "orca" / "projects" / "finding-aayush" / ".firstmate" / "reports",
    )
    return parser.parse_args(args)


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in list(bpy.data.collections):
        if collection.name != "Collection":
            bpy.data.collections.remove(collection)
    scene = bpy.context.scene
    collection = bpy.data.collections.get("Collection")
    if collection is None:
        collection = bpy.data.collections.new("Collection")
        scene.collection.children.link(collection)
    collection.name = "Kiri"
    scene.collection.children.unlink(collection) if collection.name in scene.collection.children else None
    scene.collection.children.link(collection)
    studio = bpy.data.collections.new("Kiri_Studio")
    scene.collection.children.link(studio)


def set_collection(collection: bpy.types.Collection) -> None:
    layer = bpy.context.view_layer.layer_collection.children.get(collection.name)
    if layer:
        bpy.context.view_layer.active_layer_collection = layer


def srgb_to_linear(channel: float) -> float:
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def generated_roughness_image() -> bpy.types.Image:
    size = 128
    image = bpy.data.images.new("Kiri_MetallicRoughness", width=size, height=size, alpha=True)
    image.colorspace_settings.name = "Non-Color"
    randomizer = random.Random(731)
    cell_size = 2
    cells_per_row = size // cell_size
    speckles = [0.25 + 0.75 * randomizer.random() for _ in range(cells_per_row**2)]
    raw_roughness = []
    for y in range(size):
        for x in range(size):
            grain = (
                math.sin(x * 0.13 + y * 0.17)
                + math.sin(x * 0.11 - y * 0.07)
                + math.sin(x * 0.25 + y * 0.09)
            ) / 3.0
            raw_roughness.append(grain)
    low, high = min(raw_roughness), max(raw_roughness)
    pixels = []
    for index, grain in enumerate(raw_roughness):
        cell = (index // size // cell_size) * cells_per_row + (index % size // cell_size)
        speckle = speckles[cell]
        roughness = 0.55 + (grain - low) / (high - low) * 0.30
        pixels.extend((speckle, roughness, 0.72, 1.0))
    image.pixels.foreach_set(pixels)
    image.pack()
    return image


def material(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float,
    metallic: float,
    mr_image: bpy.types.Image | None,
    emission: float = 0.0,
    vertex_colors: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    if vertex_colors:
        vertex_color = nodes.new("ShaderNodeVertexColor")
        vertex_color.layer_name = "Color"
        links.new(vertex_color.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if mr_image:
        texture = nodes.new("ShaderNodeTexImage")
        texture.name = "Packed metallic-roughness variation"
        texture.image = mr_image
        texture.interpolation = "Linear"
        separate = nodes.new("ShaderNodeSeparateColor")
        separate.mode = "RGB"
        links.new(texture.outputs["Color"], separate.inputs["Color"])
        links.new(separate.outputs["Green"], shader.inputs["Roughness"])
    if emission > 0.0:
        shader.inputs["Emission Color"].default_value = color
        shader.inputs["Emission Strength"].default_value = emission
    return mat


def mesh_object(
    name: str,
    vertices: list[tuple[float, float, float]],
    faces: list[tuple[int, ...]],
    materials: list[bpy.types.Material],
    bone_weights: dict[str, list[tuple[int, float]]] | None = None,
    face_materials: list[int] | None = None,
    subdiv: int = 0,
    color_values: list[tuple[float, float, float, float]] | None = None,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.clear()
    for mat in materials:
        mesh.materials.append(mat)
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for polygon in mesh.polygons:
        for loop_index in polygon.loop_indices:
            vertex = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uv_layer.data[loop_index].uv = ((vertex.x + 0.28) / 0.56, vertex.z / 0.65)
        if face_materials:
            polygon.material_index = face_materials[polygon.index]
        polygon.use_smooth = True
    if color_values:
        colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for index, color in enumerate(color_values):
            colors.data[index].color = color
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.children.get("Kiri").objects.link(obj)
    if bone_weights:
        for group_name, weights in bone_weights.items():
            group = obj.vertex_groups.new(name=group_name)
            for index, weight in weights:
                if weight > 0.0:
                    group.add([index], weight, "REPLACE")
    if subdiv:
        modifier = obj.modifiers.new("Applied smooth surface", "SUBSURF")
        modifier.levels = subdiv
        modifier.render_levels = subdiv
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.select_set(False)
    return obj


def uv_sphere(
    name: str,
    center: tuple[float, float, float],
    radius: tuple[float, float, float],
    mat: bpy.types.Material,
    bone: str,
    segments: int = 16,
    rings: int = 10,
) -> bpy.types.Object:
    vertices = []
    faces = []
    for ring in range(rings + 1):
        phi = math.pi * ring / rings
        for segment in range(segments):
            theta = math.tau * segment / segments
            wobble = 1.0 + 0.018 * math.sin(theta * 3.0 + phi * 2.0)
            vertices.append(
                (
                    center[0] + radius[0] * math.sin(phi) * math.cos(theta) * wobble,
                    center[1] + radius[1] * math.sin(phi) * math.sin(theta) * wobble,
                    center[2] + radius[2] * math.cos(phi) * wobble,
                )
            )
    for ring in range(rings):
        for segment in range(segments):
            a = ring * segments + segment
            b = ring * segments + (segment + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    weights = {bone: [(index, 1.0) for index in range(len(vertices))]}
    return mesh_object(name, vertices, faces, [mat], weights)


def add_arm_tip_material(obj: bpy.types.Object, mat: bpy.types.Material, direction: int) -> None:
    center_x = sum(vertex.co.x for vertex in obj.data.vertices) / len(obj.data.vertices)
    radius = max(abs(vertex.co.x - center_x) for vertex in obj.data.vertices)
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        x = sum(obj.data.vertices[index].co.x for index in polygon.vertices) / len(polygon.vertices)
        if direction * (x - center_x) > radius * 0.55:
            polygon.material_index = 1


def body_mesh(stone: bpy.types.Material, mr_image: bpy.types.Image) -> bpy.types.Object:
    profile = [
        (0.000, 0.038, 0.033),
        (0.045, 0.071, 0.061),
        (0.095, 0.116, 0.088),
        (0.155, 0.145, 0.105),
        (0.215, 0.158, 0.113),
        (0.260, 0.151, 0.108),
        (0.300, 0.132, 0.099),
        (0.340, 0.123, 0.093),
        (0.375, 0.117, 0.086),
        (0.410, 0.098, 0.075),
        (0.432, 0.060, 0.052),
        (0.444, 0.018, 0.017),
    ]
    steps = 20
    vertices = []
    for z, rx, ry in profile:
        for step in range(steps):
            angle = math.tau * step / steps
            side = math.cos(angle)
            front = math.sin(angle)
            asymmetry = 1.0 + 0.055 * math.sin(2.0 * angle + z * 8.0)
            x = rx * side * asymmetry + 0.011 * math.sin(z * 9.0)
            y = ry * front * (1.0 + 0.045 * math.cos(angle * 3.0)) + 0.006
            vertices.append((x, y, z))
    faces = []
    for ring in range(len(profile) - 1):
        for step in range(steps):
            a = ring * steps + step
            b = ring * steps + (step + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    faces.extend((tuple(reversed(range(steps))), tuple(range((len(profile) - 1) * steps, len(profile) * steps))))
    weights: dict[str, list[tuple[int, float]]] = {"root": [], "body": [], "head": []}
    for ring, (z, _, _) in enumerate(profile):
        for step in range(steps):
            index = ring * steps + step
            if z < 0.085:
                weights["root"].append((index, 1.0))
            elif z < 0.285:
                weights["body"].append((index, 1.0))
            else:
                weights["head"].append((index, 1.0))
    body = mesh_object(
        "Kiri_Body",
        vertices,
        faces,
        [stone],
        weights,
        subdiv=1,
        color_values=[BODY] * len(vertices),
    )
    pixels = mr_image.pixels
    size = mr_image.size[0]
    colors = body.data.color_attributes["Color"]
    for index, vertex in enumerate(body.data.vertices):
        u = min(size - 1, max(0, int((vertex.co.x + 0.28) / 0.56 * size)))
        v = min(size - 1, max(0, int(vertex.co.z / 0.65 * size)))
        speckle = pixels[(v * size + u) * 4]
        multiplier = 0.66 + 0.34 * speckle
        colors.data[index].color = (BODY[0] * multiplier, BODY[1] * multiplier, BODY[2] * multiplier, 1.0)
    return body


def curved_tube(
    name: str,
    path: list[tuple[float, float, float]],
    radii: list[float],
    mat: bpy.types.Material,
    bone: str,
    cap_start: bool = True,
    tip_material: bpy.types.Material | None = None,
    tip_from: float = 0.76,
    subdiv: int = 1,
) -> bpy.types.Object:
    sides = 10
    vertices = []
    faces = []
    face_materials = []
    for point, radius in zip(path, radii):
        center = Vector(point)
        tangent = Vector((0.0, 0.0, 1.0))
        idx = path.index(point)
        if idx < len(path) - 1:
            tangent = (Vector(path[idx + 1]) - center).normalized()
        elif idx:
            tangent = (center - Vector(path[idx - 1])).normalized()
        side = tangent.cross(Vector((0.0, 1.0, 0.0))).normalized()
        if side.length < 0.1:
            side = Vector((1.0, 0.0, 0.0))
        other = tangent.cross(side).normalized()
        for step in range(sides):
            angle = math.tau * step / sides
            p = center + radius * (math.cos(angle) * side + math.sin(angle) * other)
            vertices.append(tuple(p))
    if cap_start:
        vertices.append(path[0])
        first_center = len(vertices) - 1
    else:
        first_center = -1
    vertices.append(path[-1])
    last_center = len(vertices) - 1
    for ring in range(len(path) - 1):
        for step in range(sides):
            a = ring * sides + step
            b = ring * sides + (step + 1) % sides
            faces.append((a, b, b + sides, a + sides))
            face_materials.append(1 if tip_material and ring / (len(path) - 1) >= tip_from else 0)
    for step in range(sides):
        faces.append((first_center, (step + 1) % sides, step))
        face_materials.append(0)
        a = (len(path) - 1) * sides + step
        b = (len(path) - 1) * sides + (step + 1) % sides
        faces.append((last_center, a, b))
        face_materials.append(1 if tip_material else 0)
    all_mats = [mat, tip_material] if tip_material else [mat]
    weights = {bone: [(index, 1.0) for index in range(len(vertices))]}
    return mesh_object(name, vertices, faces, all_mats, weights, face_materials, subdiv=subdiv)


def torus(
    name: str,
    center: tuple[float, float, float],
    major: float,
    minor: float,
    mat: bpy.types.Material,
    bone: str,
    vertical: bool = False,
    front_gap: bool = False,
) -> bpy.types.Object:
    major_steps = 32
    minor_steps = 8
    vertices = []
    faces = []
    for major_step in range(major_steps):
        angle = math.tau * major_step / major_steps
        for minor_step in range(minor_steps):
            tube_angle = math.tau * minor_step / minor_steps
            if vertical:
                x = center[0] + (major + minor * math.cos(tube_angle)) * math.cos(angle)
                y = center[1] + minor * math.sin(tube_angle)
                z = center[2] + (major + minor * math.cos(tube_angle)) * math.sin(angle)
            else:
                x = center[0] + (major + minor * math.cos(tube_angle)) * math.cos(angle)
                y = center[1] + (major + minor * math.cos(tube_angle)) * math.sin(angle)
                z = center[2] + minor * math.sin(tube_angle)
            vertices.append((x, y, z))
    for major_step in range(major_steps):
        for minor_step in range(minor_steps):
            angle = math.tau * major_step / major_steps
            if front_gap and math.tau * 0.62 < angle < math.tau * 0.88:
                continue
            a = major_step * minor_steps + minor_step
            b = major_step * minor_steps + (minor_step + 1) % minor_steps
            c = ((major_step + 1) % major_steps) * minor_steps + (minor_step + 1) % minor_steps
            d = ((major_step + 1) % major_steps) * minor_steps + minor_step
            faces.append((a, b, c, d))
    weights = {bone: [(index, 1.0) for index in range(len(vertices))]}
    return mesh_object(name, vertices, faces, [mat], weights)


def build_rig(root: bpy.types.Object) -> bpy.types.Object:
    armature_data = bpy.data.armatures.new("Kiri_Skeleton")
    armature = bpy.data.objects.new("Kiri_Rig", armature_data)
    bpy.context.scene.collection.children.get("Kiri").objects.link(armature)
    armature.parent = root
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bones = {
        "root": ((0, 0, 0.0), (0, 0, 0.08), None),
        "body": ((0, 0, 0.07), (0, 0, 0.29), "root"),
        "head": ((0, 0, 0.27), (0, 0, 0.43), "body"),
        "ear.L": ((-0.085, 0, 0.39), (-0.15, 0, 0.53), "head"),
        "ear.R": ((0.082, 0, 0.39), (0.12, 0, 0.48), "head"),
        "tail": ((0, 0.07, 0.13), (0, 0.15, 0.18), "body"),
    }
    for name, (head, tail, parent) in bones.items():
        bone = armature_data.edit_bones.new(name)
        bone.head = head
        bone.tail = tail
        bone.use_connect = False
        if parent:
            bone.parent = armature_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    armature.select_set(False)
    return armature


def bind_meshes(armature: bpy.types.Object, root: bpy.types.Object) -> None:
    for obj in bpy.data.collections["Kiri"].objects:
        if obj in (root, armature):
            continue
        obj.parent = armature
        modifier = obj.modifiers.new("Kiri skin", "ARMATURE")
        modifier.object = armature


def key_pose(
    armature: bpy.types.Object,
    action_name: str,
    frames: list[int],
    values: dict[str, list[tuple[float, float, float]]],
    property_name: str,
) -> None:
    action = bpy.data.actions.new(action_name)
    armature.animation_data_create()
    armature.animation_data.action = action
    for bone_name, keyed_values in values.items():
        pose_bone = armature.pose.bones[bone_name]
        if property_name == "rotation_euler":
            pose_bone.rotation_mode = "XYZ"
        for frame, value in zip(frames, keyed_values):
            setattr(pose_bone, property_name, value)
            pose_bone.keyframe_insert(data_path=property_name, frame=frame, group=bone_name)


def animate(armature: bpy.types.Object) -> None:
    key_pose(
        armature,
        "Idle",
        [1, 16, 31, 42, 44, 46, 61],
        {
            "body": [
                (1, 1, 1),
                (1.015, 1.01, 1.025),
                (1, 1, 1),
                (1.015, 1.01, 1.025),
                (1, 1, 1),
            ],
            "ear.L": [(0, 0, 0), (0.0, 0.0, 0.035), (0, 0, 0), (0, 0, 0.015), (0, 0, 0)],
            "tail": [(0, 0, 0), (0.02, 0, 0), (0, 0, 0), (-0.01, 0, 0), (0, 0, 0)],
            "head": [
                (1, 1, 1),
                (1, 1, 1),
                (1, 1, 1),
                (1, 1, 1),
                (1, 0.12, 1),
                (1, 1, 1),
                (1, 1, 1),
            ],
        },
        "scale",
    )
    key_pose(
        armature,
        "Look",
        [1, 37, 73],
        {"head": [(0, 0, 0), (0, 0.28, 0), (0, 0, 0)]},
        "rotation_euler",
    )
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 73
    bpy.context.scene.frame_set(1)


def create_studio() -> None:
    studio = bpy.data.collections["Kiri_Studio"]
    set_collection(studio)
    world = bpy.data.worlds.new("Void black studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*VOID[:3], 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.42

    ground_mat = bpy.data.materials.new("Studio ground")
    ground_mat.diffuse_color = (0.002, 0.003, 0.007, 1)
    ground_mat.use_nodes = True
    ground_shader = ground_mat.node_tree.nodes.get("Principled BSDF")
    ground_shader.inputs["Base Color"].default_value = ground_mat.diffuse_color
    ground_shader.inputs["Roughness"].default_value = 0.78
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.008))
    ground = bpy.context.object
    ground.name = "Studio ground"
    ground.data.materials.append(ground_mat)
    ground.hide_render = True

    def aim(obj: bpy.types.Object, point: tuple[float, float, float]) -> None:
        obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()

    def area_light(name: str, loc: tuple[float, float, float], energy: float, color: tuple[float, float, float], size: float) -> None:
        data = bpy.data.lights.new(name, type="AREA")
        data.energy = energy
        data.color = color
        data.shape = "DISK"
        data.size = size
        obj = bpy.data.objects.new(name, data)
        studio.objects.link(obj)
        obj.location = loc
        aim(obj, (0, 0, 0.27))

    area_light("Warm soft key", (-1.5, -2.0, 2.1), 120, (1.0, 0.72, 0.49), 1.5)
    area_light("Cool fill", (1.4, -1.4, 0.8), 48, (0.45, 0.62, 1.0), 1.4)
    area_light("Copper rim", (0.2, 1.0, 1.5), 95, (1.0, 0.35, 0.18), 1.0)

    camera_data = bpy.data.cameras.new("Kiri preview camera")
    camera = bpy.data.objects.new("Kiri preview camera", camera_data)
    studio.objects.link(camera)
    bpy.context.scene.camera = camera
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 0.78
    camera_data.lens = 50
    bpy.context.scene.render.resolution_x = 1024
    bpy.context.scene.render.resolution_y = 1024
    bpy.context.scene.render.resolution_percentage = 100
    bpy.context.scene.render.image_settings.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA"
    bpy.context.scene.view_settings.view_transform = "AgX"
    bpy.context.scene.render.film_transparent = False
    bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT"
    bpy.context.scene.eevee.taa_render_samples = 48
    bpy.context.scene.camera.data.dof.use_dof = False


def render_previews(preview_dir: Path) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    cameras = [
        ("front", (0, -1.8, 0.30), (0, 0, 0.28)),
        ("34", (-0.82, -1.55, 0.33), (0, 0, 0.28)),
        ("side", (1.8, 0.0, 0.30), (0, 0, 0.28)),
    ]
    preview_dir.mkdir(parents=True, exist_ok=True)
    original_visibility = {obj: obj.hide_render for obj in bpy.data.collections["Kiri_Studio"].objects}
    ground = bpy.data.objects["Studio ground"]
    for obj in bpy.data.collections["Kiri_Studio"].objects:
        if obj.type in {"LIGHT", "CAMERA"}:
            obj.hide_render = False
    try:
        for suffix, location, target in cameras:
            scene.camera.location = location
            scene.camera.rotation_euler = (Vector(target) - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = str(preview_dir / f"p3-kiri-{suffix}.png")
            try:
                bpy.ops.render.render(write_still=True)
            except Exception:
                scene.render.engine = "CYCLES"
                scene.cycles.device = "CPU"
                scene.cycles.samples = 12
                bpy.ops.render.render(write_still=True)

        materials = {obj: [slot.material for slot in obj.material_slots] for obj in bpy.data.objects if obj.type == "MESH"}
        silhouette = bpy.data.materials.new("Temporary silhouette")
        silhouette.use_nodes = True
        nodes = silhouette.node_tree.nodes
        nodes.clear()
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        output = nodes.new("ShaderNodeOutputMaterial")
        silhouette.node_tree.links.new(emission.outputs["Emission"], output.inputs["Surface"])
        for obj in bpy.data.collections["Kiri"].objects:
            if obj.type == "MESH":
                for slot in obj.material_slots:
                    slot.material = silhouette
        ground.hide_render = True
        scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.18, 0.18, 0.18, 1)
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1
        scene.camera.location = cameras[0][1]
        scene.camera.rotation_euler = (Vector(cameras[0][2]) - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(preview_dir / "p3-kiri-silhouette.png")
        bpy.ops.render.render(write_still=True)
        for obj, slots in materials.items():
            for index, mat in enumerate(slots):
                obj.material_slots[index].material = mat
        bpy.data.materials.remove(silhouette)
    finally:
        for obj, hidden in original_visibility.items():
            obj.hide_render = hidden


def mesh_triangle_count(objects: list[bpy.types.Object]) -> int:
    total = 0
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        evaluated.to_mesh_clear()
    return total


def add_emissive_strength_extension(output: Path, strength: float) -> None:
    data = output.read_bytes()
    json_length = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20 : 20 + json_length].decode("utf-8").rstrip())
    core = next(material for material in document["materials"] if material["name"] == "Signal red core")
    core["emissiveFactor"] = list(SIGNAL[:3])
    core.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {
        "emissiveStrength": strength
    }
    extensions = document.setdefault("extensionsUsed", [])
    if "KHR_materials_emissive_strength" not in extensions:
        extensions.append("KHR_materials_emissive_strength")
    json_chunk = json.dumps(document, separators=(",", ":")).encode("utf-8")
    json_chunk += b" " * ((-len(json_chunk)) % 4)
    remainder = data[20 + json_length :]
    total_length = 12 + 8 + len(json_chunk) + len(remainder)
    output.write_bytes(
        struct.pack("<4sII", b"glTF", 2, total_length)
        + struct.pack("<II", len(json_chunk), 0x4E4F534A)
        + json_chunk
        + remainder
    )


def export_glb(output: Path) -> int:
    output.parent.mkdir(parents=True, exist_ok=True)
    collection = bpy.data.collections["Kiri"]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in collection.objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = bpy.data.objects["Kiri"]
    triangles = mesh_triangle_count(list(collection.objects))
    if triangles > 8000:
        raise RuntimeError(f"Kiri has {triangles} triangles; maximum is 8000")
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_skins=True,
        export_cameras=False,
        export_lights=False,
        export_image_format="AUTO",
    )
    add_emissive_strength_extension(output, 1.6)
    size = output.stat().st_size
    if size > 300 * 1024:
        raise RuntimeError(f"Kiri GLB is {size} bytes; maximum is {300 * 1024}")
    return triangles


def build(output: Path, preview_dir: Path) -> None:
    clear_scene()
    kiri_collection = bpy.data.collections["Kiri"]
    set_collection(kiri_collection)
    mr_image = generated_roughness_image()
    stone = material("Warm stone accents", BODY, 0.66, 0.0, mr_image)
    speckled_stone = material("Speckled warm stone", BODY, 0.66, 0.0, mr_image, vertex_colors=True)
    dark_stone = material("Darker stone accents", DARK_STONE, 0.72, 0.0, mr_image)
    copper = material("Soft aged copper", COPPER, 0.36, 0.65, mr_image)
    ivory = material("Warm ivory eyes", IVORY, 0.27, 0.0, mr_image)
    ink = material("Deep umber pupils", INK, 0.23, 0.0, mr_image)
    glint = material("Eye glints", (1.0, 0.96, 0.84, 1), 0.16, 0.0, mr_image)
    signal = material("Signal red core", SIGNAL, 0.28, 0.0, None, emission=1.6)

    root = bpy.data.objects.new("Kiri", None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.04
    kiri_collection.objects.link(root)
    body_mesh(speckled_stone, mr_image)
    uv_sphere("Kiri_Foot_Left", (-0.052, -0.003, 0.025), (0.038, 0.043, 0.025), dark_stone, "root", 12, 8)
    uv_sphere("Kiri_Foot_Right", (0.052, -0.003, 0.025), (0.038, 0.043, 0.025), dark_stone, "root", 12, 8)
    arm_left = uv_sphere("Kiri_Arm_Left", (-0.150, -0.005, 0.190), (0.041, 0.045, 0.031), stone, "body", 12, 8)
    arm_right = uv_sphere("Kiri_Arm_Right", (0.150, -0.005, 0.190), (0.041, 0.045, 0.031), stone, "body", 12, 8)
    add_arm_tip_material(arm_left, dark_stone, -1)
    add_arm_tip_material(arm_right, dark_stone, 1)

    curved_tube(
        "Kiri_Ear_Left",
        [(-0.085, 0.005, 0.372), (-0.108, 0.008, 0.414), (-0.145, 0.014, 0.466), (-0.166, 0.012, 0.510), (-0.149, 0.006, 0.548)],
        [0.038, 0.034, 0.026, 0.017, 0.004],
        stone,
        "ear.L",
        tip_material=copper,
        tip_from=0.73,
    )
    curved_tube(
        "Kiri_Ear_Right",
        [(0.081, 0.006, 0.378), (0.102, 0.012, 0.408), (0.126, 0.015, 0.439), (0.132, 0.010, 0.463)],
        [0.031, 0.026, 0.017, 0.003],
        stone,
        "ear.R",
        tip_material=copper,
        tip_from=0.77,
    )
    curved_tube(
        "Kiri_Tail",
        [
            (0.0, 0.092, 0.115),
            (-0.055, 0.115, 0.138),
            (-0.120, 0.142, 0.168),
            (-0.185, 0.166, 0.220),
            (-0.205, 0.184, 0.274),
            (-0.175, 0.190, 0.300),
        ],
        [0.027, 0.024, 0.020, 0.015, 0.009, 0.003],
        stone,
        "tail",
    )

    torus("Kiri_Collar", (0.0, 0.006, 0.145), 0.100, 0.007, copper, "body", front_gap=True)
    for side, x, scale, outer_direction in (("L", -0.051, 1.0, -1), ("R", 0.052, 0.91, 1)):
        uv_sphere("Kiri_Eye_" + side, (x, -0.073, 0.333), (0.045 * scale, 0.027, 0.051 * scale), ivory, "head")
        uv_sphere("Kiri_Pupil_" + side, (x + 0.004, -0.096, 0.334), (0.023 * scale, 0.010, 0.029 * scale), ink, "head")
        uv_sphere("Kiri_Glint_" + side, (x - 0.004, -0.105, 0.349), (0.007, 0.004, 0.008), glint, "head")
        curved_tube(
            "Kiri_Upper_Lid_" + side,
            [
                (x + outer_direction * 0.042, -0.092, 0.353),
                (x + outer_direction * 0.032, -0.098, 0.361),
                (x + outer_direction * 0.015, -0.101, 0.364),
                (x - outer_direction * 0.010, -0.101, 0.363),
                (x - outer_direction * 0.031, -0.097, 0.359),
                (x - outer_direction * 0.042, -0.091, 0.354),
            ],
            [0.003, 0.006, 0.007, 0.007, 0.006, 0.003],
            stone,
            "head",
            subdiv=0,
        )

    torus("Kiri_Core_Ring", (0.0, -0.096, 0.145), 0.018, 0.003, copper, "body", vertical=True)
    uv_sphere("Kiri_Core", (0.0, -0.099, 0.145), (0.011, 0.005, 0.011), signal, "body")

    armature = build_rig(root)
    bind_meshes(armature, root)
    animate(armature)
    create_studio()
    triangles = export_glb(output)
    render_previews(preview_dir)
    print(f"Kiri export: {output} ({output.stat().st_size} bytes, {triangles} triangles)")
    print("Kiri previews:", preview_dir)


if __name__ == "__main__":
    arguments = parse_args()
    build(arguments.output.resolve(), arguments.preview_dir.resolve())

#!/usr/bin/env python3
"""Shared deterministic helpers for the authored environment GLBs."""

from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
REPORTS = Path.home() / "orca" / "projects" / "finding-aayush" / ".firstmate" / "reports"


def arguments(description: str, stem: str) -> argparse.Namespace:
    values = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--output", type=Path, default=ROOT / "public" / "models" / "env" / f"{stem}.glb")
    parser.add_argument("--preview-dir", type=Path, default=REPORTS)
    parser.add_argument("--skip-bake", action="store_true")
    return parser.parse_args(values)


def reset_scene() -> tuple[bpy.types.Collection, bpy.types.Collection]:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)
    scene = bpy.context.scene
    environment = bpy.data.collections.new("Environment")
    lighting = bpy.data.collections.new("Lighting")
    scene.collection.children.link(environment)
    scene.collection.children.link(lighting)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[environment.name]
    return environment, lighting


def material(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float = 0.9,
    noise_scale: float = 18.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = roughness
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 4.0
    noise.inputs["Roughness"].default_value = 0.72
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = tuple(v * 0.72 for v in color[:3]) + (1.0,)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = tuple(min(v * 1.18, 1.0) for v in color[:3]) + (1.0,)
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.13
    bump.inputs["Distance"].default_value = 0.035
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def mesh(
    name: str,
    vertices: list[tuple[float, float, float]],
    faces: list[tuple[int, ...]],
    mat: bpy.types.Material,
    collection: bpy.types.Collection,
    smooth: bool = False,
) -> bpy.types.Object:
    data = bpy.data.meshes.new(f"{name}_Mesh")
    data.from_pydata(vertices, [], faces)
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    for polygon in data.polygons:
        polygon.use_smooth = smooth
    return obj


def cube(
    name: str,
    position: tuple[float, float, float],
    scale: tuple[float, float, float],
    mat: bpy.types.Material,
    collection: bpy.types.Collection,
    bevel: float = 0.0,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=position)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    obj.rotation_euler = rotation
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    for collection_item in list(obj.users_collection):
        collection_item.objects.unlink(obj)
    collection.objects.link(obj)
    if bevel > 0.0:
        modifier = obj.modifiers.new("Soft worn edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def cylinder(
    name: str,
    position: tuple[float, float, float],
    radius: float,
    depth: float,
    mat: bpy.types.Material,
    collection: bpy.types.Collection,
    vertices: int = 12,
    radius_top: float | None = None,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius,
        radius2=radius if radius_top is None else radius_top,
        depth=depth,
        location=position,
    )
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler[0] = -math.pi / 2
    obj.data.materials.append(mat)
    for collection_item in list(obj.users_collection):
        collection_item.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def ico(
    name: str,
    position: tuple[float, float, float],
    scale: tuple[float, float, float],
    mat: bpy.types.Material,
    collection: bpy.types.Collection,
    subdivisions: int = 2,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1.0, location=position)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    for collection_item in list(obj.users_collection):
        collection_item.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def anchor(name: str, position: tuple[float, float, float], collection: bpy.types.Collection) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.35
    obj.location = position
    collection.objects.link(obj)
    return obj


def aim(obj: bpy.types.Object, point: tuple[float, float, float]) -> None:
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def y_up_to_blender(point: tuple[float, float, float]) -> tuple[float, float, float]:
    return (point[0], -point[2], point[1])


def set_studio(lighting: bpy.types.Collection) -> bpy.types.Object:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.9
    scene.render.image_settings.color_mode = "RGBA"
    world = bpy.data.worlds.new("Soft alpine sky") if not bpy.data.worlds else bpy.data.worlds[0]
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    sky = world.node_tree.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "NISHITA"
    sky.sun_elevation = math.radians(22)
    sky.sun_rotation = math.radians(215)
    sky.air_density = 1.1
    sky.dust_density = 2.0
    sky.ozone_density = 1.0
    world.node_tree.links.new(sky.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = 0.32

    sun_data = bpy.data.lights.new("Late afternoon sun", "SUN")
    sun_data.energy = 3.5
    sun_data.color = (1.0, 0.68, 0.38)
    sun_data.angle = math.radians(20.0)
    sun = bpy.data.objects.new("Late afternoon sun", sun_data)
    lighting.objects.link(sun)
    sun.rotation_euler = Vector((0.52, -0.375, -0.77)).to_track_quat("-Z", "Y").to_euler()
    sun_data.use_shadow = True

    fill_data = bpy.data.lights.new("Cool sky fill", "AREA")
    fill_data.energy = 1400
    fill_data.color = (0.5, 0.66, 1.0)
    fill_data.shape = "DISK"
    fill_data.size = 32
    fill = bpy.data.objects.new("Cool sky fill", fill_data)
    lighting.objects.link(fill)
    fill.location = (0, 32, -20)
    aim(fill, (0, 0, -18))

    camera_data = bpy.data.cameras.new("Environment render camera")
    camera = bpy.data.objects.new("Environment render camera", camera_data)
    lighting.objects.link(camera)
    camera_data.lens = 38
    camera_data.dof.use_dof = False
    scene.camera = camera
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 48
    return camera


def orient_y_up(environment: bpy.types.Collection, lighting: bpy.types.Collection) -> None:
    root = bpy.data.objects.new("Y_Up_Environment", None)
    root.empty_display_type = "PLAIN_AXES"
    root.rotation_euler[0] = math.radians(90)
    environment.objects.link(root)
    for obj in list(environment.objects):
        if obj is not root:
            obj.parent = root
    for obj in list(lighting.objects):
        if obj is not root and obj.type != "CAMERA":
            obj.parent = root


def bake_atlas(objects: list[bpy.types.Object], atlas_name: str, size: int, output_dir: Path) -> float:
    if not objects:
        return 0.0
    started = time.perf_counter()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = atlas_name
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.012, angle_limit=math.radians(66))
    bpy.ops.object.mode_set(mode="OBJECT")

    image = bpy.data.images.new(atlas_name, width=size, height=size, alpha=True)
    image.colorspace_settings.name = "sRGB"
    for mat in obj.data.materials:
        if mat is None or not mat.use_nodes:
            continue
        nodes = mat.node_tree.nodes
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = "Baked environment atlas"
        tex.image = image
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = obj.data.uv_layers.active.name
        mat.node_tree.links.new(uv.outputs["UV"], tex.inputs["Vector"])
        nodes.active = tex
        for node in nodes:
            node.select = node == tex

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.bake.margin = 8
    scene.render.bake.use_pass_color = True
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.cycles.bake_type = "DIFFUSE"
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="DIFFUSE")
    output_dir.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(output_dir / f"{atlas_name}.png")
    image.file_format = "PNG"
    image.save()
    image.pack()
    Path(image.filepath_raw).unlink()

    for mat in obj.data.materials:
        if mat is None or not mat.use_nodes:
            continue
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        tex = next(node for node in nodes if node.name == "Baked environment atlas")
        shader = nodes.get("Principled BSDF")
        if shader is not None:
            for link in list(shader.inputs["Base Color"].links):
                links.remove(link)
            links.new(tex.outputs["Color"], shader.inputs["Base Color"])
            shader.inputs["Roughness"].default_value = 0.95
            for node in list(nodes):
                if node.type in {"TEX_NOISE", "VALTORGB", "BUMP"}:
                    nodes.remove(node)
    elapsed = time.perf_counter() - started
    print(f"BAKE {atlas_name}: {size}px in {elapsed:.1f}s")
    return elapsed


def triangle_count(objects: list[bpy.types.Object]) -> int:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    count = 0
    for obj in objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh_data = evaluated.to_mesh()
        mesh_data.calc_loop_triangles()
        count += len(mesh_data.loop_triangles)
        evaluated.to_mesh_clear()
    return count


def render_stops(
    camera: bpy.types.Object,
    stops: list[tuple[str, tuple[float, float, float], tuple[float, float, float]]],
    preview_dir: Path,
    prefix: str,
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 48
    preview_dir.mkdir(parents=True, exist_ok=True)
    for index, (suffix, position, target) in enumerate(stops, start=1):
        camera.location = y_up_to_blender(position)
        aim(camera, y_up_to_blender(target))
        scene.render.filepath = str(preview_dir / f"p4-world-{prefix}-{index}.png")
        bpy.ops.render.render(write_still=True)
        print(f"RENDER {scene.render.filepath}")


def render_still(camera: bpy.types.Object, position: tuple[float, float, float],
                 target: tuple[float, float, float], output: Path) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 48
    camera.location = y_up_to_blender(position)
    aim(camera, y_up_to_blender(target))
    output.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)
    print(f"RENDER {output}")


def export_glb(output: Path, collection: bpy.types.Collection) -> tuple[int, int]:
    output.parent.mkdir(parents=True, exist_ok=True)
    objects = list(collection.objects)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    if objects:
        bpy.context.view_layer.objects.active = next((obj for obj in objects if obj.type == "MESH"), objects[0])
    triangles = triangle_count(objects)
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_image_format="AUTO",
    )
    size = output.stat().st_size
    print(f"EXPORT {output}: {triangles:,} tris, {size / 1024 / 1024:.2f} MiB")
    return triangles, size

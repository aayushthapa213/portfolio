#!/usr/bin/env python3
"""Bake lighting into atlases, give instanced props portable materials, and export the GLB.

Colour management: Cycles bakes scene-linear radiance. Each atlas is baked to a float image, then
denoised and passed through the *same* AgX view, look and exposure as the stills by a compositor
render, so an unlit sRGB texture in the browser matches the Blender frame.

Material names are the contract with the web code:
  BAKED_*    unlit, already tone mapped, no fog
  LIT_*      instanced props, lit in the browser
  FOLIAGE_*  alpha-tested cards (needles are lit, impostors are unlit)
"""

from __future__ import annotations

import math
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import env_common as E

BAKE_SAMPLES = 32


def log(message: str) -> None:
    print(f"ENV {message}", flush=True)


# --------------------------------------------------------------------------------------- tone map

def tonemap(source: bpy.types.Image, path: Path, denoise: bool, tint=None, size=None) -> bpy.types.Image:
    """Compositor-only render: denoise the linear image, apply the main scene's view transform, save PNG."""
    main = bpy.context.scene
    scene = bpy.data.scenes.new("tonemap")
    width, height = size or source.size
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.view_settings.view_transform = main.view_settings.view_transform
    scene.view_settings.look = main.view_settings.look
    scene.view_settings.exposure = main.view_settings.exposure
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.use_nodes = True
    nodes, links = scene.node_tree.nodes, scene.node_tree.links
    nodes.clear()
    img = nodes.new("CompositorNodeImage")
    img.image = source
    out = img.outputs["Image"]
    if denoise:
        node = nodes.new("CompositorNodeDenoise")
        node.use_hdr = True
        links.new(out, node.inputs["Image"])
        out = node.outputs["Image"]
    if tint:
        node = nodes.new("CompositorNodeMixRGB")
        node.blend_type = "MULTIPLY"
        links.new(out, node.inputs[1])
        node.inputs[2].default_value = (*tint, 1.0)
        out = node.outputs["Image"]
    if size and tuple(source.size) != size:
        node = nodes.new("CompositorNodeScale")
        node.space = "RENDER_SIZE"
        links.new(out, node.inputs["Image"])
        out = node.outputs["Image"]
    composite = nodes.new("CompositorNodeComposite")
    links.new(out, composite.inputs["Image"])
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.scenes.remove(scene)
    return bpy.data.images.load(str(path))


# --------------------------------------------------------------------------------------- export materials

def simple_material(name: str, image=None, color=(1, 1, 1), alpha=False, double=True) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = 1.0
    if image is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        links.new(tex.outputs["Color"], shader.inputs["Base Color"])
        if alpha:
            cut = nodes.new("ShaderNodeMath")
            cut.operation = "GREATER_THAN"
            cut.inputs[1].default_value = 0.4
            links.new(tex.outputs["Alpha"], cut.inputs[0])
            links.new(cut.outputs[0], shader.inputs["Alpha"])
    mat.use_backface_culling = not double
    return mat


def pixels(img: bpy.types.Image) -> np.ndarray:
    w, h = img.size
    data = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(data)
    return data.reshape(h, w, 4)


def new_image(name: str, rgba: np.ndarray, path: Path) -> bpy.types.Image:
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    return img


def downscale(source: bpy.types.Image, size: int, name: str, tint=(1, 1, 1)) -> bpy.types.Image:
    img = source.copy()
    img.scale(size, size)
    rgba = pixels(img)
    rgba[..., :3] *= np.array(tint, dtype=np.float32)
    return new_image(name, rgba, E.OUT / f"{name}.png")


def needle_card(tint=(0.9, 1.0, 0.75)) -> bpy.types.Image:
    diffuse = pixels(E.image("fir_tree_01_twig_diff.png"))
    alpha = pixels(E.image("fir_tree_01_twig_alpha.png", data=True))
    rgba = diffuse.copy()
    rgba[..., :3] *= np.array(tint, dtype=np.float32)
    rgba[..., 3] = np.clip(alpha[..., 0] * 1.5, 0, 1)   # boost so mips do not thin the needles away
    img = new_image("needles", rgba, E.OUT / "needles.png")
    img.scale(512, 512)
    img.save()
    return img


def impostor_card(path: Path, name: str) -> bpy.types.Image:
    """Tone map the premultiplied EXR impostor and keep its alpha."""
    source = bpy.data.images.load(str(path), check_existing=True)
    rgba = pixels(source).copy()
    alpha = np.clip(rgba[..., 3], 0, 1)
    straight = rgba.copy()
    straight[..., :3] /= np.maximum(alpha, 1e-3)[..., None]
    straight[..., :3] = np.where(alpha[..., None] > 0.05, straight[..., :3], 0.03)
    straight[..., 3] = 1.0
    h, w = alpha.shape
    linear = bpy.data.images.new(f"{name}_linear", w, h, alpha=True, float_buffer=True)
    linear.pixels.foreach_set(straight.astype(np.float32).ravel())
    toned = tonemap(linear, E.OUT / f"{name}_rgb.png", denoise=False)
    out = pixels(toned).copy()
    out[..., 3] = np.clip(alpha * 1.7, 0, 1)   # keeps distant crowns from thinning out in the mips
    return new_image(name, out, E.OUT / f"{name}.png")


# --------------------------------------------------------------------------------------- bake

def join(name: str, objects: list) -> bpy.types.Object:
    for obj in objects:
        obj.data = obj.data.copy()     # instances become real, individually lit geometry
        for layer in list(obj.data.uv_layers):
            layer.name = "source"
            break
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return obj


def drop_undersides(objects: list) -> None:
    """Faces that only look at the ground are never seen from a camera stop and would waste atlas space."""
    for obj in objects:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.normal_update()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.93], context="FACES")
        bm.to_mesh(obj.data)
        bm.free()


def unwrap(obj: bpy.types.Object, viewers: list[Vector], cell: float, near: float,
           margin: float) -> None:
    """Unique UVs, with texels spent according to how close a surface is to a camera stop."""
    # Splitting for UVs must not change shading, or every cut shows as a lighting seam.
    normals = [tuple(n.vector) for n in obj.data.corner_normals]
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    key = lambda f: tuple(int(math.floor(c / cell)) for c in f.calc_center_median()[:2])
    cuts = [e for e in bm.edges if len(e.link_faces) == 2 and key(e.link_faces[0]) != key(e.link_faces[1])]
    bmesh.ops.split_edges(bm, edges=cuts)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.normals_split_custom_set(normals)

    layer = obj.data.uv_layers.new(name="bake")
    if "source" in obj.data.uv_layers:
        obj.data.uv_layers["source"].active_render = True
    obj.data.uv_layers.active = layer
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.0, angle_limit=math.radians(66))
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv["bake"]
    seen: set[int] = set()
    bm.faces.ensure_lookup_table()
    for face in bm.faces:
        if face.index in seen:
            continue
        stack, island = [face], []
        seen.add(face.index)
        while stack:
            f = stack.pop()
            island.append(f)
            for edge in f.edges:
                for other in edge.link_faces:
                    if other.index not in seen:
                        seen.add(other.index)
                        stack.append(other)
        centre = sum((f.calc_center_median() for f in island), Vector()) / len(island)
        distance = min((centre - v).length for v in viewers)
        weight = min(1.8, max(0.28, near / max(distance, 1.0)))
        loops = [l for f in island for l in f.loops]
        middle = sum((l[uv].uv.copy() for l in loops), Vector((0, 0))) / len(loops)
        for l in loops:
            l[uv].uv = middle + (l[uv].uv - middle) * weight
    bm.to_mesh(obj.data)
    bm.free()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(name: str, objects: list, size: int, viewers: list[Vector], cell: float, near: float,
         margin: float = 0.0025, uv=None) -> bpy.types.Object:
    """`uv` replaces the automatic unwrap for a mesh that has a natural, seamless one."""
    started = time.perf_counter()
    obj = join(name, objects)
    if uv:
        uv(obj)
    else:
        unwrap(obj, viewers, cell, near, margin)
    log(f"unwrap {name}: {time.perf_counter() - started:.0f}s")
    target = bpy.data.images.new(f"{name}_linear", size, size, alpha=True, float_buffer=True)
    for mat in obj.data.materials:
        nodes = mat.node_tree.nodes
        node = nodes.get("bake_target") or nodes.new("ShaderNodeTexImage")
        node.name = "bake_target"
        node.image = target
        for other in nodes:
            other.select = False
        node.select = True
        nodes.active = node
    scene = bpy.context.scene
    scene.cycles.samples = BAKE_SAMPLES
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.sample_clamp_indirect = 6.0
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="COMBINED", margin=10, use_clear=True)
    baked = tonemap(target, E.OUT / f"{name}.png", denoise=True)
    elapsed = time.perf_counter() - started
    log(f"BAKE {name}: {size}px, {BAKE_SAMPLES} samples, {elapsed:.0f}s")
    return obj


def finalize(obj: bpy.types.Object) -> None:
    """Swap the authoring materials for the one baked texture (done after every bake has run)."""
    name = obj.name
    img = bpy.data.images.load(str(E.OUT / f"{name}.png"), check_existing=True)
    mesh = obj.data
    for layer in [l.name for l in mesh.uv_layers if l.name != "bake"]:
        mesh.uv_layers.remove(mesh.uv_layers[layer])
    for attribute in [a.name for a in mesh.attributes if a.name == "fields"]:
        mesh.attributes.remove(mesh.attributes[attribute])
    mesh.materials.clear()
    mesh.materials.append(simple_material(f"BAKED_{name}", img))
    mesh.polygons.foreach_set("material_index", np.zeros(len(mesh.polygons), dtype=np.int32))


# --------------------------------------------------------------------------------------- sky, anchors, export

def sky_dome(name: str, radius: float = 900.0) -> bpy.types.Object:
    """Panorama render of the world alone (same view transform), wrapped on an inward dome."""
    scene = bpy.context.scene
    hidden = [o for o in scene.collection.objects if o.type in {"MESH", "LIGHT"} and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    data = bpy.data.cameras.new("pano")
    data.type = "PANO"
    data.panorama_type = "EQUIRECTANGULAR"
    cam = E.link(bpy.data.objects.new("pano", data))
    cam.rotation_euler = (math.pi / 2, 0, 0)    # looks along +Y; image centre is +Y
    keep = (scene.camera, scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 2048, 1024, 8
    path = E.OUT / f"{name}.png"
    E.render(path)
    scene.camera, scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = keep
    bpy.data.objects.remove(cam)
    for o in hidden:
        o.hide_render = False

    across, up = 48, 14
    low, high = math.radians(-12), math.radians(90)
    verts, faces, uvs = [], [], []
    for j in range(up + 1):
        el = low + (high - low) * j / up
        for i in range(across + 1):
            az = -math.pi + math.tau * i / across    # 0 = +Y, positive to the right (+X)
            verts.append((radius * math.cos(el) * math.sin(az), radius * math.cos(el) * math.cos(az),
                          radius * math.sin(el)))
    for j in range(up):
        for i in range(across):
            v = j * (across + 1) + i
            faces.append((v, v + across + 1, v + across + 2, v + 1))
            u0, u1 = i / across, (i + 1) / across
            w0 = 0.5 + (low + (high - low) * j / up) / math.pi
            w1 = 0.5 + (low + (high - low) * (j + 1) / up) / math.pi
            uvs.append([(u0, w0), (u0, w1), (u1, w1), (u1, w0)])
    mat = simple_material(f"BAKED_{name}", bpy.data.images.load(str(path)))
    return E.mesh_object(name, verts, faces, mat, uvs)


def anchor(name: str, three_point) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    obj.location = E.blender(three_point)
    return E.link(obj)


def triangles(objects) -> int:
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects if o.type == "MESH")


def export(path: Path, objects: list) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.hide_set(False)
        obj.select_set(True)
    log(f"rendered triangles {triangles(objects):,} in {len(objects)} nodes")
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_cameras=False, export_lights=False, export_gpu_instances=True, export_normals=True,
        export_attributes=False, export_image_format="AUTO",
    )
    log(f"raw {path.name} {path.stat().st_size / 1e6:.2f} MB")

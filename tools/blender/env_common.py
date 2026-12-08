#!/usr/bin/env python3
"""Shared helpers for the environment builds.

Everything is authored in Blender's Z-up space. A three.js point (x, y, z) is Blender (x, -z, y);
the glTF exporter converts back, so anchors land exactly on the web camera stops.
"""

from __future__ import annotations

import argparse
import math
import os
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSETS = HERE / "assets"
OUT = HERE / "out"
REPORTS = Path.home() / "orca" / "projects" / "finding-aayush" / ".firstmate" / "reports"

sys.path.insert(0, str(HERE))
import fetch_assets  # noqa: E402


def blender(point):
    """three.js Y-up -> Blender Z-up."""
    return Vector((point[0], -point[2], point[1]))


def arguments() -> argparse.Namespace:
    values = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--stage", choices=["look", "bake"], default="look")
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--samples", type=int, default=96)
    p.add_argument("--tag", default="")
    p.add_argument("--views", default="hero")
    return p.parse_args(values)


# --------------------------------------------------------------------------------------- scene

def reset(width: int, samples: int, exposure: float = 0.0) -> None:
    fetch_assets.fetch()
    OUT.mkdir(exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"   # half the cores: another build may share this machine
    scene.render.threads = max(1, (os.cpu_count() or 2) // 2)
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 3
    scene.cycles.transparent_max_bounces = 24
    scene.render.resolution_x = width
    scene.render.resolution_y = round(width * 9 / 16)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = exposure


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def world_hdri(strength: float, sun_toward: Vector) -> None:
    """HDRI sky and fill, rotated so its brightest patch sits in the `sun_toward` compass direction."""
    image = bpy.data.images.load(str(ASSETS / "hdri" / "kloppenheim_06_puresky.hdr"))
    w, h = image.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    luminance = pixels.reshape(h, w, 4)[..., :3].mean(axis=2)
    column = int(np.argmax(luminance.max(axis=0)))
    # Blender's equirectangular lookup: u = 0.5 - atan2(y, x) / 2pi
    found = (0.5 - (column + 0.5) / w) * math.tau
    wanted = math.atan2(sun_toward.y, sun_toward.x)
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value[2] = found - wanted
    env = nodes.new("ShaderNodeTexEnvironment")
    env.image = image
    # The disc itself is clamped: the sun lamp provides the direct light and the shadows.
    clamp = nodes.new("ShaderNodeVectorMath")
    clamp.operation = "MINIMUM"
    clamp.inputs[1].default_value = (6.0, 5.0, 4.0)
    links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], env.inputs["Vector"])
    links.new(env.outputs["Color"], clamp.inputs[0])
    links.new(clamp.outputs["Vector"], nodes["Background"].inputs["Color"])
    nodes["Background"].inputs["Strength"].default_value = strength


def sun(toward: Vector, energy: float, color, angle: float = 1.2):
    data = bpy.data.lights.new("sun", "SUN")
    data.energy = energy
    data.color = color
    data.angle = math.radians(angle)
    obj = link(bpy.data.objects.new("sun", data))
    obj.rotation_euler = (-toward).to_track_quat("-Z", "Y").to_euler()
    return obj


def area(name, position, target, energy, color, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = link(bpy.data.objects.new(name, data))
    obj.location = position
    obj.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()
    obj.visible_camera = False
    return obj


def camera(position, target, lens: float = 35.0):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    data.sensor_width = 36.0
    data.clip_end = 3000
    obj = link(bpy.data.objects.new("camera", data))
    obj.location = position
    obj.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = obj
    return obj


def render(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print(f"RENDER {path}", flush=True)


# --------------------------------------------------------------------------------------- materials

_images: dict[str, bpy.types.Image] = {}
HAZE = {"color": (0.56, 0.50, 0.50), "start": 30.0, "range": 260.0, "max": 0.88, "viewer": (0.0, -10.0, 3.0)}


def image(name: str, data: bool = False) -> bpy.types.Image:
    path = ASSETS / "tex" / name
    img = bpy.data.images.load(str(path), check_existing=True)
    if data:
        img.colorspace_settings.name = "Non-Color"
    return img


class Graph:
    """Tiny wrapper so a material reads as expressions instead of link bookkeeping."""

    def __init__(self, name: str):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nodes = self.mat.node_tree.nodes
        self.nodes.clear()
        self.links = self.mat.node_tree.links
        self.out = self.nodes.new("ShaderNodeOutputMaterial")

    def node(self, kind: str, inputs=None, **props):
        n = self.nodes.new(kind)
        for key, value in props.items():
            setattr(n, key, value)
        for key, value in (inputs or {}).items():
            if isinstance(value, bpy.types.NodeSocket):
                self.links.new(value, n.inputs[key])
            else:
                n.inputs[key].default_value = value
        return n

    def math(self, op: str, a, b=0.0, clamp=False):
        return self.node("ShaderNodeMath", {0: a, 1: b}, operation=op, use_clamp=clamp).outputs[0]

    def vec(self, op: str, a, b=None):
        n = self.node("ShaderNodeVectorMath", {0: a} if b is None else {0: a, 1: b}, operation=op)
        return n.outputs["Value"] if op in {"LENGTH", "DISTANCE", "DOT_PRODUCT"} else n.outputs["Vector"]

    def mix(self, factor, a, b, blend="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        for socket, value in ((n.inputs[0], factor), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(value, bpy.types.NodeSocket):
                self.links.new(value, socket)
            else:
                socket.default_value = value if not isinstance(value, tuple) else (*value[:3], 1.0)
        return n.outputs[2]

    def position(self):
        return self.node("ShaderNodeNewGeometry").outputs["Position"]

    def box_texture(self, name: str, metres: float, offset=0.0):
        mapping = self.node("ShaderNodeMapping", {"Vector": self.position()})
        mapping.inputs["Scale"].default_value = (1 / metres,) * 3
        mapping.inputs["Location"].default_value = (offset, offset * 0.7, offset * 0.3)
        tex = self.node("ShaderNodeTexImage", {"Vector": mapping.outputs["Vector"]}, projection="BOX", projection_blend=0.25)
        tex.image = image(name)
        return tex.outputs["Color"]

    def luminance(self, color):
        return self.node("ShaderNodeRGBToBW", {0: color}).outputs[0]

    def noise(self, scale: float, detail: float = 3.0):
        return self.node("ShaderNodeTexNoise", {"Vector": self.position(), "Scale": scale, "Detail": detail}).outputs["Fac"]

    def ramp(self, value, low: float, high: float):
        return self.node("ShaderNodeMapRange", {0: value, 1: low, 2: high}, clamp=True, interpolation_type="SMOOTHSTEP").outputs[0]

    def principled(self, color, roughness=0.85, height=None, bump=0.5, distance=0.08, **inputs):
        values = {"Base Color": color, "Roughness": roughness, "Specular IOR Level": 0.25, **inputs}
        if height is not None:
            values["Normal"] = self.node("ShaderNodeBump", {"Height": height, "Strength": bump, "Distance": distance}).outputs[0]
        return self.node("ShaderNodeBsdfPrincipled", values).outputs[0]

    def finish(self, shader, haze: bool = True, alpha=None):
        if haze:
            d = self.vec("DISTANCE", self.position(), HAZE["viewer"])
            past = self.math("MAXIMUM", self.math("SUBTRACT", d, HAZE["start"]), 0.0)
            transmit = self.math("POWER", math.e, self.math("DIVIDE", past, -HAZE["range"]))
            factor = self.math("MINIMUM", self.math("SUBTRACT", 1.0, transmit), HAZE["max"])
            glow = self.node("ShaderNodeEmission", {"Color": (*HAZE["color"], 1.0)}).outputs[0]
            shader = self.node("ShaderNodeMixShader", {0: factor, 1: shader, 2: glow}).outputs[0]
        if alpha is not None:
            clear = self.node("ShaderNodeBsdfTransparent").outputs[0]
            shader = self.node("ShaderNodeMixShader", {0: alpha, 1: clear, 2: shader}).outputs[0]
        self.links.new(shader, self.out.inputs["Surface"])
        return self.mat


def surface(name: str, texture: str, metres: float, tint=(1, 1, 1), bump=0.6, roughness=0.9,
            variation=0.35, haze=True, saturation=1.0, value=1.0):
    """Box-projected photo texture with large-scale tonal variation so tiling does not read."""
    g = Graph(name)
    base = g.box_texture(texture, metres)
    base = g.node("ShaderNodeHueSaturation", {"Color": base, "Saturation": saturation, "Value": value}).outputs[0]
    base = g.mix(1.0, base, tint, "MULTIPLY")
    patch = g.ramp(g.noise(0.28, 4.0), 0.35, 0.68)
    base = g.mix(g.math("MULTIPLY", patch, variation), base, g.mix(1.0, base, (0.45, 0.42, 0.38), "MULTIPLY"))
    return g.finish(g.principled(base, roughness, g.luminance(base), bump, 0.12), haze)


def flat(name: str, color, roughness=0.9, haze=True, emission=0.0):
    g = Graph(name)
    extra = {"Emission Color": (*color, 1.0), "Emission Strength": emission} if emission else {}
    return g.finish(g.principled((*color, 1.0), roughness, **extra), haze)


def foliage_material(name: str, diffuse: str, alpha: str, tint, haze=True, translucency=0.35):
    g = Graph(name)
    uv = g.node("ShaderNodeTexCoord").outputs["UV"]
    d = g.node("ShaderNodeTexImage", {"Vector": uv})
    d.image = image(diffuse)
    a = g.node("ShaderNodeTexImage", {"Vector": uv})
    a.image = image(alpha, data=True)
    random_tint = g.node("ShaderNodeObjectInfo").outputs["Random"]
    color = g.mix(1.0, d.outputs["Color"], tint, "MULTIPLY")
    color = g.mix(g.math("MULTIPLY", random_tint, 0.6), color, g.mix(1.0, color, (1.5, 1.25, 0.55), "MULTIPLY"))
    shader = g.principled(color, 0.75)
    through = g.node("ShaderNodeBsdfTranslucent", {"Color": g.mix(1.0, color, (1.8, 1.7, 0.7), "MULTIPLY")}).outputs[0]
    shader = g.node("ShaderNodeMixShader", {0: translucency, 1: shader, 2: through}).outputs[0]
    return g.finish(shader, haze, g.ramp(a.outputs["Color"], 0.25, 0.6))


# --------------------------------------------------------------------------------------- geometry

def mesh_object(name: str, vertices, faces, material=None, uvs=None, smooth=False, collection=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], faces)
    if material is not None:
        for m in material if isinstance(material, (list, tuple)) else [material]:
            data.materials.append(m)
    if uvs is not None:
        layer = data.uv_layers.new(name="UVMap")
        flat_uvs = [c for face in uvs for uv in face for c in uv]
        layer.data.foreach_set("uv", flat_uvs)
    if smooth:
        data.shade_smooth()
    data.update()
    obj = bpy.data.objects.new(name, data)
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


class Builder:
    """Accumulates boxes and quads into one mesh per material, which is far faster than bpy.ops."""

    def __init__(self):
        self.parts: dict[str, tuple[bpy.types.Material, list, list]] = {}

    def add(self, material, vertices, faces):
        _, vs, fs = self.parts.setdefault(material.name, (material, [], []))
        start = len(vs)
        vs.extend(vertices)
        fs.extend([tuple(i + start for i in f) for f in faces])

    def box(self, material, center, size, matrix: Matrix | None = None, jitter=0.0, rng=None, rotation=None):
        sx, sy, sz = (s / 2 for s in size)
        local = Matrix.Translation(center) @ (rotation or Matrix.Identity(4))
        full = (matrix or Matrix.Identity(4)) @ local
        corners = []
        for z in (-sz, sz):
            for x, y in ((-sx, -sy), (sx, -sy), (sx, sy), (-sx, sy)):
                p = Vector((x, y, z))
                if jitter:
                    p += Vector((rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter)))
                corners.append(full @ p)
        self.add(material, corners, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    def build(self, prefix: str, collection=None) -> list:
        return [mesh_object(f"{prefix}_{name}", vs, fs, mat, collection=collection)
                for name, (mat, vs, fs) in self.parts.items()]


def fbm(point, scale: float, octaves: int = 4) -> float:
    return noise.fractal(Vector(point) * scale, 1.0, 2.0, octaves, noise_basis="PERLIN_ORIGINAL")


def instance(proto: bpy.types.Mesh, name: str, position, scale=1.0, rotation=(0.0, 0.0, 0.0), collection=None):
    obj = bpy.data.objects.new(name, proto)
    obj.location = position
    obj.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    obj.rotation_euler = rotation
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def detach(obj) -> bpy.types.Mesh:
    """Keep an object's mesh as an instancing prototype and drop the object."""
    data = obj.data
    bpy.data.objects.remove(obj)
    return data


def pine_mesh(name: str, needles, bark, seed: int, whorls: int = 17, cards: int = 7) -> bpy.types.Mesh:
    """A 1 m tall conifer: tapered trunk plus drooping needle cards cut out by an alpha map."""
    rng = random.Random(seed)
    verts, faces, uvs, mats = [], [], [], []

    def quad(points, uv, mat):
        start = len(verts)
        verts.extend(points)
        faces.append(tuple(range(start, start + len(points))))
        uvs.append(uv)
        mats.append(mat)

    sides = 7
    for i in range(sides):
        a, b = math.tau * i / sides, math.tau * (i + 1) / sides
        r0, r1 = 0.028, 0.004
        quad([(math.cos(a) * r0, math.sin(a) * r0, -0.02), (math.cos(b) * r0, math.sin(b) * r0, -0.02),
              (math.cos(b) * r1, math.sin(b) * r1, 0.97), (math.cos(a) * r1, math.sin(a) * r1, 0.97)],
             [(i / sides, 0), ((i + 1) / sides, 0), ((i + 1) / sides, 4), (i / sides, 4)], 1)
    # Sprigs in the fir twig sheet: (u0, v0, u1, v1), stem at v0.
    sprigs = [(0.30, 0.21, 0.65, 0.61), (0.63, 0.17, 0.96, 0.56), (0.65, 0.63, 0.95, 0.97)]
    for w in range(whorls):
        t = w / (whorls - 1)
        height = 0.14 + 0.82 * t
        length = (0.27 * (1 - t) ** 0.75 + 0.065) * rng.uniform(0.85, 1.12)
        turn = rng.uniform(0, math.tau)
        for c in range(cards):
            a = turn + math.tau * c / cards + rng.uniform(-0.25, 0.25)
            out = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-out.y, out.x, 0))
            reach = length * rng.uniform(0.8, 1.15)
            z = height + rng.uniform(-0.025, 0.025)
            droop = reach * rng.uniform(0.25, 0.5) * (1 - 0.7 * t)
            roll = rng.uniform(-0.4, 0.4)
            half = side * reach * 0.46 + Vector((0, 0, roll * reach * 0.3))
            p0 = Vector((0, 0, z))
            p1 = out * reach * 0.55 + Vector((0, 0, z - droop * 0.75))
            p2 = out * reach * 1.05 + Vector((0, 0, z - droop * 0.8))
            u0, v0, u1, v1 = rng.choice(sprigs)
            vm = v0 + (v1 - v0) * 0.52
            quad([p0 - half, p0 + half, p1 + half, p1 - half], [(u0, v0), (u1, v0), (u1, vm), (u0, vm)], 0)
            quad([p1 - half, p1 + half, p2 + half, p2 - half], [(u0, vm), (u1, vm), (u1, v1), (u0, v1)], 0)
    for k in range(3):  # leader shoot
        a = math.pi * k / 3
        side = Vector((math.cos(a), math.sin(a), 0)) * 0.05
        u0, v0, u1, v1 = sprigs[1]
        quad([Vector((0, 0, 0.88)) - side, Vector((0, 0, 0.88)) + side, Vector((0, 0, 1.04)) + side,
              Vector((0, 0, 1.04)) - side], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], 0)
    obj = mesh_object(name, verts, faces, [needles, bark], uvs)
    obj.data.polygons.foreach_set("material_index", mats)
    return detach(obj)


def tuft_mesh(name: str, material, seed: int, blades: int = 22, spread: float = 0.16, height: float = 0.3):
    """A clump of tapered, bent blades (3 triangles each)."""
    rng = random.Random(seed)
    verts, faces = [], []
    for _ in range(blades):
        a, r = rng.uniform(0, math.tau), spread * math.sqrt(rng.random())
        base = Vector((math.cos(a) * r, math.sin(a) * r, -0.02))
        lean = Vector((math.cos(a), math.sin(a), 0)) * rng.uniform(0.03, 0.16)
        h = height * rng.uniform(0.6, 1.25)
        side = Vector((-math.sin(a), math.cos(a), 0)) * rng.uniform(0.007, 0.014)
        mid = base + lean * 0.35 + Vector((0, 0, h * 0.65))
        tip = base + lean + Vector((0, 0, h * rng.uniform(0.82, 1.0)))
        s = len(verts)
        verts.extend([base - side, base + side, mid + side * 0.65, mid - side * 0.65, tip])
        faces.extend([(s, s + 1, s + 2, s + 3), (s + 3, s + 2, s + 4)])
    return detach(mesh_object(name, verts, faces, material))


def scanned_rock(asset: str, triangles: int, haze: bool = True, variant: int = 0, tint=None) -> bpy.types.Mesh:
    """Import a Poly Haven rock, keep one piece, decimate it, and centre it at unit width."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / "models" / asset / f"{asset}.gltf"))
    added = [o for o in bpy.data.objects if o not in before]
    meshes = sorted((o for o in added if o.type == "MESH"), key=lambda o: o.name)
    obj = meshes[variant % len(meshes)]
    matrix = obj.matrix_world.copy()
    obj.parent = None
    obj.data.transform(matrix)
    obj.matrix_world = Matrix.Identity(4)
    for other in added:
        if other is not obj:
            bpy.data.objects.remove(other)
    bm = bmesh.new()   # glTF splits vertices at every seam, which stops the collapse decimator early
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(obj.dimensions) * 2e-4)
    bm.to_mesh(obj.data)
    bm.free()
    count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if count > triangles:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = triangles / count
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    data = obj.data
    xs = np.array([v.co[:] for v in data.vertices])
    low, high = xs.min(axis=0), xs.max(axis=0)
    width = max(high[0] - low[0], high[1] - low[1])
    data.transform(Matrix.Scale(1 / width, 4) @ Matrix.Translation((-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2,
                                                                      -(low[2] * 0.7 + high[2] * 0.3))))
    mat = data.materials[0]
    nodes = mat.node_tree.nodes
    base = next(n for n in nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
    g = Graph(f"{asset}_{variant}")
    uv = g.node("ShaderNodeTexCoord").outputs["UV"]
    tex = g.node("ShaderNodeTexImage", {"Vector": uv})
    tex.image = base.image
    color = tex.outputs["Color"] if tint is None else g.mix(1.0, tex.outputs["Color"], tint, "MULTIPLY")
    data.materials.clear()
    data.materials.append(g.finish(g.principled(color, 0.88, g.luminance(color), 0.5, 0.05), haze))
    return detach(obj)

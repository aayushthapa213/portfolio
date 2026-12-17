"""Build the linge ping (the Dashain bamboo swing) for the Ping ground.

    <blender>/blender.exe -b --factory-startup --python-exit-code 1 --python tools/blender/ping.py -- build
    <blender>/blender.exe -b --factory-startup --python-exit-code 1 --python tools/blender/ping.py -- preview <out.png>

`build` writes raw GLBs to tools/blender/out/ping/; build_ping.mjs runs it and compresses them into public/world2/ping/.
Textures are CC0 (see public/world2/ping/CREDITS.md), downloaded on first use and checked against their sha256.

All points below are written in three.js axes (y up, the rider swings along z); `B` turns them into Blender's.
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import random
import sys
import urllib.request
import zipfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SRC = HERE / 'out' / 'ping'
SOURCES = {
    'bamboo.jpg': ('https://ambientcg.com/get?file=Bamboo001A_1K-JPG.zip', 'Bamboo001A_1K-JPG_Color.jpg',
                   '2a4094110037a1d980215b9d5b9b812870e4b5b84b95cd99d88bc01740689859'),
    'rope.jpg': ('https://ambientcg.com/get?file=Rope001_1K-JPG.zip', 'Rope001_1K-JPG_Color.jpg',
                 '0f4daf2c2720b9bd910369cab753090b0ad6560435526ec5aaab293bae5fdbfc'),
    'grass004.jpg': ('https://ambientcg.com/get?file=Grass004_1K-JPG.zip', 'Grass004_1K-JPG_Color.jpg',
                     '4b63495f459db8481f4d5144e4e9069345c81cf898cc71f2216f5dd3bb344469'),
    'grass004_n.jpg': ('https://ambientcg.com/get?file=Grass004_1K-JPG.zip', 'Grass004_1K-JPG_NormalGL.jpg',
                       '4b63495f459db8481f4d5144e4e9069345c81cf898cc71f2216f5dd3bb344469'),
}

# The swing itself. src/world2/ping/pendulum.ts uses the same pivot height and rope length.
PIVOT = 6.55
ROPE = 5.78


def B(p):
    return Vector((p[0], -p[2], p[1]))


def source(name: str) -> Path:
    path = SRC / name
    if not path.exists():
        url, member, digest = SOURCES[name]
        SRC.mkdir(parents=True, exist_ok=True)
        data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'env-asset-fetch/1.0'}), timeout=120).read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise RuntimeError(f'{url}: sha256 is {hashlib.sha256(data).hexdigest()}')
        path.write_bytes(zipfile.ZipFile(io.BytesIO(data)).read(member) if member else data)
    return path


def pixels_of(image):
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def image_from(name, px):
    h, w, _ = px.shape
    image = bpy.data.images.new(name, w, h, alpha=True)
    image.pixels.foreach_set(np.ascontiguousarray(px, dtype=np.float32).ravel())
    image.file_format = 'PNG'
    image.pack()
    return image


def culm_image(w, h):
    """One culm out of the photographed bamboo panel, so a pole wraps in a single stem's skin."""
    src = bpy.data.images.load(str(source('bamboo.jpg')))
    px = pixels_of(src)
    strip = px[:, 434:464]
    ys = (np.arange(h) * strip.shape[0] / h).astype(int)
    xs = np.abs(((np.arange(w) / w * 2) % 2) - 1)  # mirrored, so the wrap has no seam
    out = strip[ys][:, (xs * (strip.shape[1] - 1)).astype(int)].copy()
    out[..., :3] *= np.array([0.86, 0.84, 0.70], dtype=np.float32)  # cut and a few days in the sun
    return image_from('bamboo culm', out)


def scaled(name, file, w, h, tint=(1, 1, 1)):
    image = bpy.data.images.load(str(source(file)))
    image.scale(w, h)
    px = pixels_of(image)
    px[..., :3] *= np.array(tint, dtype=np.float32)
    return image_from(name, px)


def leaf_image(w, h):
    """A drooping bamboo spray: thin twigs and long narrow leaves, drawn here (our own work, CC0)."""
    rng = random.Random(7)
    px = np.zeros((h, w, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    def leaf(x0, y0, angle, length, width, colour):
        c, s = math.cos(angle), math.sin(angle)
        u = (xx - x0) * c + (yy - y0) * s
        v = -(xx - x0) * s + (yy - y0) * c
        t = u / length
        inside = (t > 0) & (t < 1) & (np.abs(v - 0.10 * length * t * t) < width * np.sin(np.clip(t, 0, 1) ** 0.7 * math.pi))
        px[inside, :3] = colour
        px[inside, 3] = 1

    for k in range(7):  # twigs hang from the top edge; image row 0 is the bottom
        x = w * (0.18 + 0.64 * rng.random())
        y = h * 0.99
        bend = rng.uniform(-0.5, 0.5)
        drop = h * rng.uniform(0.5, 0.9)
        steps = 9
        for i in range(steps):
            f = i / steps
            a = -math.pi / 2 + bend * f
            nx, ny = x + math.cos(a) * drop / steps, y + math.sin(a) * drop / steps
            leaf(x, y, a, drop / steps * 1.05, 1.0, (0.30, 0.30, 0.10))
            for _ in range(3):
                la = -math.pi / 2 + rng.uniform(-0.95, 0.95)
                g = rng.uniform(0.75, 1.25)
                leaf(nx, ny, la, rng.uniform(0.13, 0.22) * h, rng.uniform(4.0, 6.5), (0.27 * g, 0.36 * g, 0.09 * g))
            x, y = nx, ny
    px[px[..., 3] == 0, :3] = (0.27, 0.34, 0.09)  # so mip levels do not darken the edges
    return image_from('bamboo leaves', px)


def material(name, image, rough, cutout=False, vertex=False, blend=False, normal=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not cutout
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes.get('Principled BSDF')
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = 0
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    if vertex:
        attr = nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        mix = nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        links.new(tex.outputs['Color'], mix.inputs[6])
        links.new(attr.outputs['Color'], mix.inputs[7])
        links.new(mix.outputs[2], p.inputs['Base Color'])
        if blend:
            links.new(attr.outputs['Alpha'], p.inputs['Alpha'])
    else:
        links.new(tex.outputs['Color'], p.inputs['Base Color'])
    if normal:
        bump = nodes.new('ShaderNodeTexImage')
        bump.image = normal
        normal.colorspace_settings.name = 'Non-Color'
        to_normal = nodes.new('ShaderNodeNormalMap')
        links.new(bump.outputs['Color'], to_normal.inputs['Color'])
        links.new(to_normal.outputs['Normal'], p.inputs['Normal'])
    if cutout:
        cut = nodes.new('ShaderNodeMath')
        cut.operation = 'GREATER_THAN'
        cut.inputs[1].default_value = 0.5
        links.new(tex.outputs['Alpha'], cut.inputs[0])
        links.new(cut.outputs[0], p.inputs['Alpha'])
    if blend:
        m.surface_render_method = 'BLENDED'
    return m


class Mesh:
    def __init__(self):
        self.v, self.f, self.uv, self.col, self.mat = [], [], [], [], []

    def tube(self, path, radii, sides, mat, shades=None, v_scale=0.55, u_scale=1.0, cap=False):
        """A tube along three.js points. UVs: u once round (times u_scale), v by length, so textures keep their grain."""
        pts = [Vector(p) for p in path]
        rings, length, normal = [], 0.0, None
        for i, p in enumerate(pts):
            if i:
                length += (p - pts[i - 1]).length
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if normal is None:
                normal = t.cross(Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 0, 1))).normalized()
            else:  # carried along the path, so the tube does not twist
                normal = (normal - t * normal.dot(t)).normalized()
            side = t.cross(normal)
            start = len(self.v)
            for k in range(sides):
                a = 2 * math.pi * k / sides
                self.v.append(B(p + (normal * math.cos(a) + side * math.sin(a)) * radii[i]))
            rings.append((start, length, 1.0 if shades is None else shades[i]))
        for (a, la, sa), (b, lb, sb) in zip(rings, rings[1:]):
            for k in range(sides):
                j = (k + 1) % sides
                self.f.append((a + k, a + j, b + j, b + k))
                u0, u1 = k / sides * u_scale, (k + 1) / sides * u_scale
                self.uv.append(((u0, la * v_scale), (u1, la * v_scale), (u1, lb * v_scale), (u0, lb * v_scale)))
                self.col.append(((sa,) * 3 + (1,),) * 2 + ((sb,) * 3 + (1,),) * 2)
                self.mat.append(mat)
        if cap:
            for (s, _, shade), flip in ((rings[0], True), (rings[-1], False)):
                idx = [s + k for k in range(sides)]
                self.f.append(tuple(reversed(idx)) if flip else tuple(idx))
                self.uv.append(tuple((0.5 + 0.3 * math.cos(k), 0.5 + 0.3 * math.sin(k)) for k in range(sides)))
                self.col.append(((0.75, 0.68, 0.5, 1),) * sides)
                self.mat.append(mat)

    def object(self, name, materials, smooth=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        uv, col = me.uv_layers['UVMap'], me.color_attributes['Col']
        uv.data.foreach_set('uv', [c for face in self.uv for p in face for c in p])
        col.data.foreach_set('color', [c for face in self.col for p in face for c in p])
        me.color_attributes.active_color = col
        for m in materials:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', self.mat)
        me.polygons.foreach_set('use_smooth', [smooth] * len(self.f))
        me.update()
        obj = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(obj)
        return obj


def catmull(points, per):
    pts = [Vector(p) for p in points]
    pts = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        a, b, c, d = pts[i - 1:i + 3]
        for s in range(per):
            t = s / per
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - 3 * c + d - a) * t ** 3))
    out.append(pts[-2])
    return out


def resample(path, at):
    lengths = [0.0]
    for p, q in zip(path, path[1:]):
        lengths.append(lengths[-1] + (q - p).length)
    out = []
    for s in at:
        s = min(max(s, 0), lengths[-1])
        i = next(k for k in range(1, len(lengths)) if lengths[k] >= s)
        f = (s - lengths[i - 1]) / max(lengths[i] - lengths[i - 1], 1e-9)
        out.append(path[i - 1].lerp(path[i], f))
    return out, lengths[-1]


def pole_points(sx, sz, rng):
    """From a foot, bowed outward up to the lashing, then on over to the other side and down in a long droop."""
    j = lambda a: rng.uniform(-a, a)
    reach = 1 + j(0.08)
    return [
        (sx * 2.15, -0.25, sz * 4.75),
        (sx * 1.72, 2.2, sz * 3.55 + j(0.1)),
        (sx * 1.12, 4.55, sz * 1.95 + j(0.08)),
        (sx * 0.52, 6.62, sz * 0.02),
        (sx * 0.48, 8.35, -sz * 1.75),
        (sx * (0.58 + j(0.2)), 9.75, -sz * 3.7 * reach),
        (sx * (0.75 + j(0.3)), 10.2, -sz * 5.55 * reach),
        (sx * (0.95 + j(0.4)), 9.55, -sz * 7.0 * reach),
        (sx * (1.1 + j(0.5)), 8.1, -sz * 7.85 * reach),
    ]


def frame_mesh(lite, leaves):
    m = Mesh()
    rng = random.Random(12)
    sides = 5 if lite else 6
    for sx in (-1, 1):
        for sz in (-1, 1):
            path = catmull(pole_points(sx, sz, rng), 14)
            _, total = resample(path, [0])
            # Rings: a tight pair at every node, which stands proud of the stem; nodes crowd closer toward the tip.
            at, radii, shades = [0.0], [], []
            marks = [(0.0, False)]
            s = rng.uniform(0.2, 0.45)
            while s < total - 0.15:
                low = s < total * 0.62
                if lite:
                    marks.append((s, False))
                    s += 0.85 if low else 1.25
                else:
                    if low:
                        marks += [(s - 0.035, False), (s, True), (s + 0.035, False)]
                    else:
                        marks.append((s, False))
                    s += rng.uniform(0.5, 0.62) if low else rng.uniform(0.75, 0.95)
            marks.append((total, False))
            at = [a for a, _ in marks]
            pts, _ = resample(path, at)
            for a, node in marks:
                f = a / total
                r = 0.082 * (1 - f) ** 0.75 + 0.010
                radii.append(r * (1.22 if node else 1.0))
                shades.append(0.55 if node else 1.0 - 0.18 * max(0, 1 - a / 1.2))
            m.tube(pts, radii, sides if not lite else 4, 0, shades)
            # Leaf sprays along the top third, hanging from the stem.
            count = 20 if lite else 40
            spots, _ = resample(path, [total * (0.70 + 0.30 * (i + rng.random()) / count) for i in range(count)])
            for p in spots:
                leaves.append([round(p.x + rng.uniform(-0.25, 0.25), 2), round(p.y + rng.uniform(-0.05, 0.15), 2),
                               round(p.z + rng.uniform(-0.25, 0.25), 2), round(rng.uniform(0, 6.283), 2),
                               round(rng.uniform(0.85, 1.5) * (1.25 if lite else 1), 2)])
    # The crossbar the ropes hang from.
    bar = [(x, PIVOT, 0) for x in (-0.95, -0.55, 0, 0.55, 0.95)]
    m.tube(bar, [0.062] * 5, sides + 1, 0, [1, 0.6, 1, 0.6, 1], cap=True)
    # Lashings: rope wound round each crossing, and round the crossbar where the ropes are tied.
    def coil(centre, axis, radius, turns, width, thick):
        a = Vector(axis).normalized()
        e1 = a.cross(Vector((0, 1, 0)) if abs(a.y) < 0.9 else Vector((1, 0, 0))).normalized()
        e2 = a.cross(e1)
        n = turns * (5 if lite else 8)
        pts = []
        for i in range(n + 1):
            t = i / n
            ang = t * turns * 2 * math.pi
            pts.append(Vector(centre) + a * (t - 0.5) * width + (e1 * math.cos(ang) + e2 * math.sin(ang)) * radius * (1 + 0.08 * math.sin(ang * 1.7)))
        m.tube(pts, [thick] * len(pts), 3, 1, v_scale=6)

    for sx in (-1, 1):
        coil((sx * 0.52, 6.62, 0), (0, 1, 0.25), 0.15, 3 if lite else 5, 0.34, 0.024)
    for x in (-0.3, 0.3):
        coil((x, PIVOT, 0), (1, 0, 0), 0.082, 3, 0.11, 0.02)
    return m


def swing_mesh(lite):
    """Ropes and footboard, hanging from the origin (the pivot)."""
    m = Mesh()
    n = 7 if lite else 13
    for side in (-1, 1):
        pts = []
        for i in range(n):
            t = i / (n - 1)
            sag = math.sin(t * math.pi)
            pts.append((side * (0.30 + 0.05 * t - 0.045 * sag), -ROPE * t, 0.035 * sag))
        m.tube(pts, [0.022] * n, 3 if lite else 5, 1, v_scale=5)
    for k, z in enumerate((-0.11, 0, 0.11)):
        xs = (-0.48, -0.16, 0.16, 0.48)
        m.tube([(x, -ROPE - 0.035, z) for x in xs], [0.052] * 4, 5 if lite else 6, 0, [1, 0.6, 1, 0.7], cap=True)
    for side in (-1, 1):
        ring = [(side * 0.35, -ROPE - 0.035 + 0.085 * math.cos(a), 0.19 * math.sin(a)) for a in [i / 10 * 2 * math.pi for i in range(11)]]
        m.tube(ring, [0.019] * 11, 3, 1, v_scale=6)
    return m


def patch_object(lite, mat):
    """The grass field round the ping, fading into the village earth at its edges and worn through where feet push off."""
    rings = [0.0, 1.3, 2.5, 4.0, 6.4, 9.4, 12.0, 14.2]
    sides = 28 if lite else 44
    verts, faces = [(0, 0, 0)], []
    for r in rings[1:]:
        for k in range(sides):
            a = 2 * math.pi * k / sides
            wob = 1 + 0.07 * math.sin(a * 3 + r) + 0.045 * math.sin(a * 7)
            verts.append((math.cos(a) * r * 0.98 * wob, math.sin(a) * r * wob, 0))
    for k in range(sides):
        faces.append((0, 1 + k, 1 + (k + 1) % sides))
    for i in range(len(rings) - 2):
        a, b = 1 + i * sides, 1 + (i + 1) * sides
        for k in range(sides):
            j = (k + 1) % sides
            faces.append((a + k, b + k, b + j, a + j))
    me = bpy.data.meshes.new('PING_grass')
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name='UVMap')
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    # Fetched again: adding a layer moves the others in memory.
    uv, col = me.uv_layers['UVMap'], me.color_attributes['Col']
    for loop in me.loops:
        x, y, _ = verts[loop.vertex_index]
        uv.data[loop.index].uv = (x / 3.4, y / 3.4)
        worn = math.exp(-((x / 1.25) ** 2 + (y / 3.2) ** 2))
        r = math.hypot(x / 0.98, y)
        fade = min(1.0, max(0.0, (14.0 - r) / 2.6))
        fade = fade * fade * (3 - 2 * fade) * (1 - 0.8 * worn)
        col.data[loop.index].color = (0.92, 1.0, 0.62, fade)
    me.materials.append(mat)
    obj = bpy.data.objects.new('PING_grass', me)
    obj.location.z = 0.12
    bpy.context.collection.objects.link(obj)
    return obj


def leaf_object(mat, leaves):
    """One spray card, bent once. The page draws it at every point in `leaves` as an instanced mesh."""
    w, h = 0.95, 1.55
    verts = [B(p) for p in ((-w / 2, 0.1, 0), (w / 2, 0.1, 0), (-w / 2, -h * 0.5, 0.16), (w / 2, -h * 0.5, 0.16), (-w / 2, -h, 0.05), (w / 2, -h, 0.05))]
    me = bpy.data.meshes.new('PING_leaf')
    me.from_pydata(verts, [], [(0, 2, 3, 1), (2, 4, 5, 3)])
    uv = me.uv_layers.new(name='UVMap')
    at = {0: (0, 1), 1: (1, 1), 2: (0, 0.5), 3: (1, 0.5), 4: (0, 0), 5: (1, 0)}
    for loop in me.loops:
        uv.data[loop.index].uv = at[loop.vertex_index]
    me.materials.append(mat)
    obj = bpy.data.objects.new('PING_leaf', me)
    obj['leaves'] = json.dumps(leaves, separators=(',', ':'))
    bpy.context.collection.objects.link(obj)
    return obj


def make(lite):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = 2 if lite else 1
    bamboo = material('ping bamboo', culm_image(64 // k, 512 // k), 0.62, vertex=True)
    rope = material('ping rope', scaled('ping rope skin', 'rope.jpg', 256 // k, 128 // k, (0.95, 0.88, 0.72)), 0.95, vertex=True)
    grass = material('ping grass', scaled('ping grass skin', 'grass004.jpg', 512 // k, 512 // k), 1.0, vertex=True, blend=True,
                     normal=None if lite else scaled('ping grass normal', 'grass004_n.jpg', 256, 256))
    leaf = material('ping leaves', leaf_image(256 // k, 512 // k), 0.9, cutout=True)
    leaves = []
    frame = frame_mesh(lite, leaves).object('PING_frame', [bamboo, rope])
    swing = swing_mesh(lite).object('PING_swing', [bamboo, rope])
    swing.location = B((0, PIVOT, 0))
    objs = [frame, swing, patch_object(lite, grass), leaf_object(leaf, leaves)]
    tris = sum(len(p.vertices) - 2 for o in objs[:3] for p in o.data.polygons) + 4 * len(leaves)
    print(f'ping{"@lite" if lite else ""}: {tris} triangles drawn, {len(leaves)} leaf sprays')
    return objs, leaves


def build():
    for lite in (False, True):
        make(lite)
        bpy.ops.export_scene.gltf(filepath=str(SRC / f'ping{"@lite" if lite else ""}.raw.glb'), export_format='GLB',
                                  export_yup=True, export_cameras=False, export_lights=False, export_extras=True,
                                  export_image_format='AUTO', export_apply=True)


def preview(out):
    objs, leaves = make(False)
    card = objs[3]
    for x, y, z, yaw, s in leaves:
        o = bpy.data.objects.new('spray', card.data)
        o.location = B((x, y, z))
        o.rotation_euler[2] = yaw
        o.scale = (s, s, s)
        bpy.context.collection.objects.link(o)
    bpy.data.objects.remove(card)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.70, 0.55, 1)
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(55), 0, math.radians(60))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = B((17, 2.2, 1.5))
    cam.rotation_euler = (B((0, 5.2, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 28
    scene.render.resolution_x, scene.render.resolution_y = 1200, 800
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    build() if args[0] == 'build' else preview(args[1])

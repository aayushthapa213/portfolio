#!/usr/bin/env python3
"""Build the World 2 village and export a raw GLB.

Run with Blender 4.5 (build_town.ps1 does this, then compresses):
  blender -b --python tools/blender/env_town.py -- --variant full|lite

Everything is modelled in the runtime's axes (x east, y up, z south, metres) and turned into Blender's
axes only when a mesh is created. Static geometry is one mesh per material, with world-scale box UVs and a
vertex colour that carries tint, macro variation, contact darkening and (on the ground) baked sun shadow.
Textures are CC0 from Poly Haven, fetched once into tools/blender/out/tex by pinned URL and sha256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
import urllib.request
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LAYOUT = ROOT / 'public/models/env/town.layout.json'
CACHE = HERE / 'out' / 'tex'
# Quaternius "Stylized Nature MegaKit" (CC0): unzip the Standard download so that this folder holds its .gltf files.
NATURE = HERE / 'out' / 'nature' / 'glTF'
RNG = random.Random(713)
LITE = False

PH = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_diff_1k.jpg'
TEXTURES = {
    'leafy_grass': 'cfa40bc9d9417d1852db8753a8d5917f110c40101179f63543c382e39bc05e4a',
    'rocky_trail': '7f20d83cd4a67f9c38abf72f39f5a3749a962e90bdc156998be027b1227a5bd6',
    'brown_mud_03': '6da4fbd6fc5d21044dcbdbd96e098fb464ed544b42c982e72ce8ccd1d53686c5',
    'cobblestone_floor_08': 'ec131f7a99a1e7f9df25d4725609c55a6dad1df487630685e9a66ecbf41ec33a',
    'brick_wall_006': '4af90c68ddaee080daaa41f3c3d974d47d7549fdf33014d756dd0d6d75622819',
    'painted_plaster_wall': '440310f05af089f2c93353167573403cbc3f805948203237b5d26431eeb9e19c',
    'weathered_brown_planks': '94833feda44e025a9139f7b5723ea84e4f0258d3b54939a79e1013c133085e29',
    'roof_slates_03': 'ad7caff0fae22a67c2429021129840d3d9247ec4370bafadc2c031e1693fe8a9',
    'corrugated_iron_02': '7a7b43099d015c1b08ebb175da5965caeae44b86de65a727b3fffa20a7c69a93',
    'ganges_river_pebbles': '8a52d8712e8fc184eee1f8fd4598f051c9d82dfa00371b1b88e1d2c7518faa56',
    'rustic_stone_wall_02': 'a091e04d73ddf7485d1b99a66d6cfe270e9ba36cdc26f98dbc17934427e43bc9',
    'bark_brown_02': '920fa0bed0c9d78c1d530e99795113afd532d7db746de440f4a85d7c83ed0f1a',
}


def texture(asset: str, size: int):
    path = CACHE / f'{asset}.jpg'
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(PH.format(asset), headers={'User-Agent': 'asset-fetch'})
        path.write_bytes(urllib.request.urlopen(request).read())
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != TEXTURES[asset]:
        raise SystemExit(f'{asset}: sha256 {digest} does not match the pinned file')
    image = bpy.data.images.load(str(path))
    image.scale(size, size)
    image.pack()
    return image


def nature_image(file: str, size: int):
    path = NATURE / file
    if not path.exists():
        raise SystemExit(f'{path} is missing: see "World 2 town" in tools/blender/CREDITS.md for the download')
    image = bpy.data.images.load(str(path), check_existing=True)
    if image.size[0] != size:
        image.scale(size, size)
    image.pack()
    return image


class Mat:
    def __init__(self, name, asset=None, tile=2.0, size=512, lite=256, color=(1, 1, 1), rough=0.92, metal=0.0, emit=0.0,
                 nature=None, cutout=False, tinted=True):
        self.name, self.tile = name, tile
        self.data = m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.use_backface_culling = not cutout
        nodes, links = m.node_tree.nodes, m.node_tree.links
        p = nodes.get('Principled BSDF')
        p.inputs['Roughness'].default_value = rough
        p.inputs['Metallic'].default_value = metal
        if emit:
            p.inputs['Emission Color'].default_value = (*color, 1)
            p.inputs['Emission Strength'].default_value = emit
        self.base = color
        tex = None
        if asset or nature:
            tex = nodes.new('ShaderNodeTexImage')
            px = lite if LITE else size
            tex.image = nature_image(nature, px) if nature else texture(asset, px)
        if cutout:  # Round on the alpha is what makes the glTF exporter write alphaMode MASK
            cut = nodes.new('ShaderNodeMath')
            cut.operation = 'ROUND'
            links.new(tex.outputs['Alpha'], cut.inputs[0])
            links.new(cut.outputs[0], p.inputs['Alpha'])
        if not tinted:
            links.new(tex.outputs['Color'], p.inputs['Base Color'])
            return
        attr = nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        if tex:
            mix = nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            links.new(tex.outputs['Color'], mix.inputs[6])
            links.new(attr.outputs['Color'], mix.inputs[7])
            links.new(mix.outputs[2], p.inputs['Base Color'])
        else:
            links.new(attr.outputs['Color'], p.inputs['Base Color'])


M: dict[str, Mat] = {}

# Height of one field terrace on the hillsides, in metres, and where the first level sits.
TERRACE_STEP = 2.7
TERRACE_BASE = 0.6


def terrace_image():
    """The standing crop on one paddy, in rows that run along the contour. Tiles both ways; drawn here."""
    size = 64 if LITE else 128
    image = bpy.data.images.new('terraced field', size, size)
    rng = random.Random(5)
    grain = [[rng.uniform(0.78, 1.16) for _ in range(size)] for _ in range(size)]
    pixels = []
    for row in range(size):
        v = row / size
        for col in range(size):
            rows = 0.5 + 0.5 * math.sin(v * 6.283 * 5 + 0.7 * math.sin(col / size * 6.283 * 2))
            c = mixc((0.27, 0.36, 0.10), (0.46, 0.58, 0.17), rows)
            g = grain[row][col]
            pixels += [c[0] * g, c[1] * g, c[2] * g, 1.0]
    image.pixels.foreach_set(pixels)
    image.file_format = 'PNG'
    image.pack()
    return image


def materials():
    M['grass'] = Mat('meadow ground', 'leafy_grass', 3.2, 768, 512)
    M['terrace'] = Mat('terraced hill', 'leafy_grass', 1.0, 64, 64, rough=1)
    next(n for n in M['terrace'].data.node_tree.nodes if n.type == 'TEX_IMAGE').image = terrace_image()
    M['dirt'] = Mat('dirt path', 'brown_mud_03', 2.6, 512, 384, rough=1)
    M['trail'] = Mat('rocky trail path', 'rocky_trail', 2.8, 768, 512, rough=1)
    M['cobble'] = Mat('square flagstone', 'cobblestone_floor_08', 2.4, 768, 384)
    M['pebble'] = Mat('river stones', 'ganges_river_pebbles', 2.5, 512, 256)
    M['stone'] = Mat('field stone', 'rustic_stone_wall_02', 2.2, 512, 384)
    M['brick'] = Mat('village brick', 'brick_wall_006', 1.9, 512, 384)
    M['plaster'] = Mat('lime plaster', 'painted_plaster_wall', 3.0, 512, 256)
    M['timber'] = Mat('weathered timber', 'weathered_brown_planks', 1.6, 512, 256)
    M['slate'] = Mat('slate roof', 'roof_slates_03', 2.2, 512, 256, rough=0.8)
    M['tin'] = Mat('tin roof', 'corrugated_iron_02', 2.0, 512, 256, rough=0.6, metal=0.25)
    M['bark'] = Mat('pipal bark', 'bark_brown_02', 1.8, 512, 256, rough=1)
    M['paint'] = Mat('painted props', rough=0.85)
    M['metal'] = Mat('board steel', rough=0.5, metal=0.6)
    M['water'] = Mat('river water', rough=0.12, metal=0.3)
    M['glow'] = Mat('lamp glass', color=(1.0, 0.58, 0.2), emit=2.6)
    M['cloth'] = Mat('flag cloth', rough=1)
    M['cloth'].data.use_backface_culling = False
    M['leaves'] = Mat('pipal leaves', nature='Leaves_NormalTree_C.png', size=512, lite=256, cutout=True, rough=1)


# ----------------------------------------------------------------- ground shape

def ridge(x, z):
    """Walkable height inside the village bounds. The collider uses exactly this."""
    return max(0.0, (abs(x) - 55) / 25 * 2.3, (-z - 43) / 17 * 2.7, (z - 45) / 15 * 1.2)


def fbm(x, z, f, seed=0.0):
    p = Vector((x * f, z * f, seed))
    return noise.noise(p) * 0.65 + noise.noise(p * 2.13) * 0.35


def river_x(z):
    return 69 + 1.2 * math.sin(z * 0.07)


def smooth(a, b, v):
    t = min(max((v - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def height(x, z):
    y = ridge(x, z)
    out = max(abs(x) - 82, abs(z) - 62, 0.0)
    if out > 0:
        t = min(out / 70, 1.0)
        y += t * t * (3 - 2 * t) * (20 + 16 * (fbm(x, z, 0.018, 4) + 0.5))
        # A saddle to the north: low fields only, so the snow range stands over them.
        north = smooth(60, 68, -z) * (1 - smooth(50, 112, abs(x)))
        y += (min(y, 3.2 + 0.05 * (-z - 62)) - y) * north
    else:
        y += 0.10 * fbm(x, z, 0.12, 2)
    d = abs(x - river_x(z))
    if d < 10.5 and out <= 0:  # the visible ground levels off into a channel; the collider keeps the plain ridge
        t = min(max((10.5 - d) / 3.5, 0.0), 1.0)
        y += (0.75 - y) * t * t * (3 - 2 * t)
        if d < 7:
            y -= (1 - (d / 7) ** 2) * 0.75
    return y


# ----------------------------------------------------------------- geometry builder

class Frame:
    """A local frame on the ground: origin plus a yaw, three.js convention (local +z turns toward +x)."""

    def __init__(self, x=0.0, y=0.0, z=0.0, yaw=0.0):
        self.x, self.y, self.z = x, y, z
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def __call__(self, p):
        x, y, z = p
        return (self.x + x * self.c + z * self.s, self.y + y, self.z - x * self.s + z * self.c)


WORLD = Frame()


class Builder:
    def __init__(self):
        self.parts: dict[str, dict] = {}

    def part(self, mat: str) -> dict:
        return self.parts.setdefault(mat, {'v': [], 'f': [], 'uv': [], 'c': []})

    def face(self, mat, points, frame=WORLD, color=(1, 1, 1), uv=None, colors=None, ao=True):
        part, tile = self.part(mat), M[mat].tile
        start = len(part['v'])
        world = [frame(p) for p in points]
        part['v'].extend(world)
        part['f'].append(tuple(range(start, start + len(points))))
        if uv is None:
            a, b, c = Vector(points[0]), Vector(points[1]), Vector(points[2])
            n = (b - a).cross(c - a)
            ax = max(range(3), key=lambda i: abs(n[i]))
            pick = [(2, 1), (0, 2), (0, 1)][ax]
            uv = [(p[pick[0]] / tile, p[pick[1]] / tile) for p in points]
        part['uv'].extend(uv)
        for i, w in enumerate(world):
            base = colors[i] if colors else color
            k = 1.0
            if ao:
                h = w[1] - ridge(w[0], w[2])
                k = 0.58 + 0.42 * min(max(h / 1.1, 0.0), 1.0)
            part['c'].append(tuple(base[j] * M[mat].base[j] * k for j in range(3)))

    def box(self, mat, centre, size, frame=WORLD, color=(1, 1, 1), skip=(), ao=True):
        """Axis-aligned in the frame. centre = (x, y_of_the_bottom, z)."""
        cx, y0, cz = centre
        sx, sy, sz = size
        x0, x1, y1, z0, z1 = cx - sx / 2, cx + sx / 2, y0 + sy, cz - sz / 2, cz + sz / 2
        sides = {
            'front': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            'back': [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
            'right': [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
            'left': [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
            'top': [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
            'bottom': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
        }
        for key, pts in sides.items():
            if key not in skip:
                self.face(mat, pts, frame, color, ao=ao)

    def tube(self, mat, path, radii, sides=8, frame=WORLD, color=(1, 1, 1), cap=True, lobes=None):
        """A tapered tube along a polyline. lobes(i, angle) scales the radius, for buttresses."""
        rings = []
        for i, p in enumerate(path):
            a = Vector(path[max(i - 1, 0)])
            b = Vector(path[min(i + 1, len(path) - 1)])
            d = (b - a).normalized()
            u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
            w = d.cross(u)
            ring = []
            for k in range(sides):
                t = 2 * math.pi * k / sides
                r = radii[i] * (lobes(i, t) if lobes else 1)
                ring.append(tuple(Vector(p) + (u * math.cos(t) + w * math.sin(t)) * r))
            rings.append(ring)
        tile = M[mat].tile
        run = 0.0
        for i in range(len(rings) - 1):
            step = (Vector(path[i + 1]) - Vector(path[i])).length
            wrap = max(1, round(2 * math.pi * radii[i] / tile))
            for k in range(sides):
                j = (k + 1) % sides
                u0, u1 = k / sides * wrap, (k + 1) / sides * wrap
                self.face(mat, [rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], frame, color,
                          uv=[(u0, run / tile), (u1, run / tile), (u1, (run + step) / tile), (u0, (run + step) / tile)])
            run += step
        if cap:
            self.face(mat, rings[-1], frame, color)

    def lathe(self, mat, centre, profile, sides=10, frame=WORLD, color=(1, 1, 1)):
        """profile: [(radius, height)] from the bottom up, around a vertical axis."""
        cx, cy, cz = centre
        path = [(cx, cy + h, cz) for _, h in profile]
        rings = [[(cx + r * math.cos(2 * math.pi * k / sides), p[1], cz - r * math.sin(2 * math.pi * k / sides))
                  for k in range(sides)] for (r, _), p in zip(profile, path)]
        for i in range(len(rings) - 1):
            for k in range(sides):
                j = (k + 1) % sides
                self.face(mat, [rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], frame, color)
        self.face(mat, rings[-1], frame, color)

    def occluder(self):
        verts, faces = [], []
        for key, part in self.parts.items():
            if key in ('grass', 'dirt', 'trail', 'cobble', 'water'):
                continue
            off = len(verts)
            verts.extend(part['v'])
            faces.extend(tuple(i + off for i in f) for f in part['f'])
        return BVHTree.FromPolygons(verts, faces)

    def emit(self):
        for key, part in self.parts.items():
            if key == 'shadow_only':
                continue
            name = 'terrain valley' if key == 'grass' else 'static_' + M[key].name.replace(' ', '_')
            make_object(name, part, [M[key]], merge=key == 'grass')


def make_object(name, part, mats, face_mats=None, merge=False):
    me = bpy.data.meshes.new(name)
    verts, faces, uvs, cols = part['v'], part['f'], part['uv'], part['c']
    if merge:  # weld grid vertices so the ground shades smoothly
        index, new_verts, remap = {}, [], []
        for p in verts:
            key = (round(p[0], 3), round(p[2], 3))
            if key not in index:
                index[key] = len(new_verts)
                new_verts.append(p)
            remap.append(index[key])
        faces = [tuple(remap[i] for i in f) for f in faces]
        verts = new_verts
    me.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    for mat in mats:
        me.materials.append(mat.data)
    if face_mats:
        me.polygons.foreach_set('material_index', face_mats)
    layer = me.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', [c for uv in uvs for c in uv])
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attr.data.foreach_set('color', [c for col in cols for c in (*col, 1.0)])
    me.color_attributes.active_color = attr
    if merge:
        me.polygons.foreach_set('use_smooth', [True] * len(faces))
    me.update()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


# ----------------------------------------------------------------- ground, paths, river

SUN = Vector((-55, 30, 14)).normalized()  # where Atmosphere.tsx puts the light
PATHS: list = []


def path_distance(x, z):
    best = 1e9
    for pts in PATHS:
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            dx, dz = bx - ax, bz - az
            t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1)))
            best = min(best, math.hypot(x - ax - dx * t, z - az - dz * t))
    return best


def sunlight(bvh, x, y, z):
    hits = 0
    for jx, jz in ((-0.35, -0.2), (0.35, 0.2), (0.0, 0.4)):
        if bvh.ray_cast(Vector((x + jx, y + 0.06, z + jz)), SUN, 45)[0] is not None:
            hits += 1
    return 1 - 0.5 * hits / 3


def mixc(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def ground_color(x, z, bvh):
    macro = fbm(x, z, 0.035, 7) + 0.5
    patch = fbm(x, z, 0.14, 9) + 0.5
    c = mixc((0.62, 0.78, 0.36), (1.12, 0.98, 0.50), macro)  # fresh green to dry gold
    c = tuple(v * (0.78 + 0.42 * patch) for v in c)
    worn = max(0.0, 1 - path_distance(x, z) / 4.5)
    c = mixc(c, (1.18, 0.88, 0.56), worn * 0.55)
    s = sunlight(bvh, x, height(x, z), z)
    return (c[0] * s, c[1] * s, c[2] * (s * 0.9 + 0.1))


def rect_hit(angle, half_x, half_z):
    c, s = abs(math.cos(angle)), abs(math.sin(angle))
    return min(half_x / c if c > 1e-9 else 1e9, half_z / s if s > 1e-9 else 1e9)


HILL_IN, HILL_OUT = (82, 62), (164, 144)


def hill_profile(angle):
    """Along one ray out of the valley: (start radius, end radius, ground height there, radius at which each level is full)."""
    c, s = math.cos(angle), math.sin(angle)
    r_in, r_out = rect_hit(angle, *HILL_IN), rect_hit(angle, *HILL_OUT)
    h0 = height(c * r_in, s * r_in)
    crossings, top, k, r = [], h0, 0, r_in
    while r < r_out:
        r = min(r + 0.7, r_out)
        top = max(top, height(c * r, s * r))  # a field never steps back down on the way up
        while top >= TERRACE_BASE + k * TERRACE_STEP:
            crossings.append(r if TERRACE_BASE + k * TERRACE_STEP > h0 else r_in)
            k += 1
    crossings.append(r_out)
    return r_in, r_out, h0, crossings


def terrace_height(x, z):
    """The height of the paddy under (x, z), for standing trees on."""
    angle, r = math.atan2(z, x), math.hypot(x, z)
    _, _, h0, crossings = hill_profile(angle)
    for k, edge in enumerate(crossings):
        if r <= edge:
            return max(TERRACE_BASE + k * TERRACE_STEP, h0)
    return max(TERRACE_BASE + (len(crossings) - 1) * TERRACE_STEP, h0)


def hill_terraces(b):
    count = 144 if LITE else 200
    angles = [-math.pi + 2 * math.pi * i / count for i in range(count)]
    for hx, hz in (HILL_IN, HILL_OUT):  # both rectangles keep their corners
        for sx in (-1, 1):
            for sz in (-1, 1):
                angles.append(math.atan2(sz * hz, sx * hx))
    angles.sort()
    angles.append(angles[0] + 2 * math.pi)
    rays = [hill_profile(a) for a in angles]
    levels = max(len(r[3]) for r in rays)

    def at(i, r, y):
        return (math.cos(angles[i]) * r, y, math.sin(angles[i]) * r)

    def emit(mat, corners, uvs, color):
        keep = [j for j in range(4) if (Vector(corners[j]) - Vector(corners[j - 1])).length > 0.02]
        if len(keep) < 3:
            return
        pts = [corners[j] for j in keep]
        area = sum(((Vector(pts[j]) - Vector(pts[0])).cross(Vector(pts[j + 1]) - Vector(pts[0]))).length for j in range(1, len(pts) - 1))
        if area < 0.05:
            return
        b.face(mat, pts, uv=[uvs[j] for j in keep], colors=[color] * len(pts), ao=False)

    for i in range(len(angles) - 1):
        j = i + 1
        for k in range(levels):
            edges, tops, bots = [], [], []
            for n in (i, j):
                r_in, r_out, h0, cr = rays[n]
                lo = r_in if k == 0 else (cr[k - 1] if k - 1 < len(cr) else r_out)
                hi = cr[k] if k < len(cr) else r_out
                edges.append((lo, hi))
                own = min(k, len(cr) - 1)  # a ray that has topped out stays at its own top field
                tops.append(max(TERRACE_BASE + own * TERRACE_STEP, h0))
                bots.append(tops[-1] if own < k else h0 if k == 0 else max(TERRACE_BASE + (k - 1) * TERRACE_STEP, h0))
            (a0, c0), (a1, c1) = edges
            mx, _, mz = at(i, (a0 + c0) / 2, 0)
            # One field is a run of a few rays on one level; its crop comes from where it is.
            field = random.Random(k * 7919 + (i + 3 * k) // (7 if LITE else 10))
            kind = field.random()
            wood = smooth(0.08, 0.3, fbm(mx, mz, 0.03, 17))
            if kind < 0.16 and wood < 0.3:
                mat, tint = 'water', (0.30, 0.43, 0.40)
            elif kind < 0.45:
                mat, tint = 'terrace', mixc((1.55, 1.22, 0.55), (1.30, 1.16, 0.60), field.random())
            else:
                mat, tint = 'terrace', mixc((0.82, 1.08, 0.66), (1.10, 1.20, 0.72), field.random())
            tint = mixc(tint, tuple(v * w for v, w in zip(tint, (0.62, 0.72, 0.62))), wood)
            arc0, arc1 = angles[i] * 100, angles[j] * 100
            emit(mat, [at(i, a0, tops[0]), at(j, a1, tops[1]), at(j, c1, tops[1]), at(i, c0, tops[0])],
                 [(arc0 / 7, a0 / 7), (arc1 / 7, a1 / 7), (arc1 / 7, c1 / 7), (arc0 / 7, c0 / 7)], tint)
            if max(t - b_ for t, b_ in zip(tops, bots)) < 0.05:  # no step here, so no wall
                continue
            stone = field.random() < 0.22
            wall = (0.95, 0.93, 0.78) if stone else (1.25, 1.08, 0.66)
            tile = M['stone' if stone else 'dirt'].tile
            lips = [t - min(1.05, 0.42 * (t - b_)) for t, b_ in zip(tops, bots)]
            emit('stone' if stone else 'dirt', [at(i, a0, bots[0] - 0.15), at(j, a1, bots[1] - 0.15), at(j, a1, lips[1]), at(i, a0, lips[0])],
                 [(arc0 / tile, bots[0] / tile), (arc1 / tile, bots[1] / tile), (arc1 / tile, lips[1] / tile), (arc0 / tile, lips[0] / tile)], wall)
            # The crop and grass on the bund hang over the top of the wall: from below, this is the green of each step.
            crop = tint if mat == 'terrace' else (0.92, 1.12, 0.66)
            emit('terrace', [at(i, a0 - 0.06, lips[0] - 0.12), at(j, a1 - 0.06, lips[1] - 0.12), at(j, a1 - 0.06, tops[1] + 0.08), at(i, a0 - 0.06, tops[0] + 0.08)],
                 [(arc0 / 7, 0), (arc1 / 7, 0), (arc1 / 7, 0.45), (arc0 / 7, 0.45)], crop)


def terrain(b, bvh):
    fine = 2.3 if LITE else 1.8
    nx, nz = round(2 * HILL_IN[0] / fine), round(2 * HILL_IN[1] / fine)
    xs = [-HILL_IN[0] + 2 * HILL_IN[0] * i / nx for i in range(nx + 1)]
    zs = [-HILL_IN[1] + 2 * HILL_IN[1] * i / nz for i in range(nz + 1)]
    heights = {(x, z): height(x, z) for x in xs for z in zs}
    colors = {(x, z): ground_color(x, z, bvh) for x in xs for z in zs}
    tile = M['grass'].tile
    for z0, z1 in zip(zs, zs[1:]):
        for x0, x1 in zip(xs, xs[1:]):
            q = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
            b.face('grass', [(x, heights[x, z], z) for x, z in q], uv=[(x / tile, z / tile) for x, z in q],
                   colors=[colors[p] for p in q], ao=False)
    hill_terraces(b)


def ribbon(b, bvh, mat, points, width, lift, tint, ragged=0.3, flat=None):
    """A path laid on the ground: resampled every metre, three lanes wide, with irregular edges."""
    tile = M[mat].tile
    samples = []
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        n = max(1, round(math.hypot(bx - ax, bz - az) / (2.4 if LITE else 1.2)))
        samples += [(ax + (bx - ax) * i / n, az + (bz - az) * i / n) for i in range(n)]
    samples.append(points[-1])
    for _ in range(3):  # round the corners
        samples = [samples[0]] + [((a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4)
                                  for a, p, c in zip(samples, samples[1:], samples[2:])] + [samples[-1]]
    lanes = (-0.5, -0.17, 0.17, 0.5)
    rows, run = [], 0.0
    for i, (x, z) in enumerate(samples):
        a, c = samples[max(i - 1, 0)], samples[min(i + 1, len(samples) - 1)]
        dx, dz = c[0] - a[0], c[1] - a[1]
        length = math.hypot(dx, dz) or 1
        nx, nz = -dz / length, dx / length
        if i:
            run += math.hypot(x - samples[i - 1][0], z - samples[i - 1][1])
        row = []
        for lane in lanes:
            w = width * (1 + (ragged * 2 * fbm(x + lane * 9, z, 0.33, 5) if abs(lane) == 0.5 else 0))
            px, pz = x + nx * w * lane, z + nz * w * lane
            py = flat if flat is not None else height(px, pz) + lift
            s = sunlight(bvh, px, py, pz)
            m = 0.82 + 0.4 * (fbm(px, pz, 0.11, 3) + 0.5)
            edge = 0.78 if abs(lane) == 0.5 else 1.0
            row.append(((px, py, pz), tuple(t * s * m * edge for t in tint), (lane * width / tile, run / tile)))
        rows.append(row)
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(3):
            q = [r0[k], r0[k + 1], r1[k + 1], r1[k]]
            b.face(mat, [p[0] for p in q], uv=[p[2] for p in q], colors=[p[1] for p in q], ao=False)


RIVER = [(river_x(z), float(z)) for z in range(-62, 63, 6)]


def paths_and_river(b, bvh, layout):
    paths = {p['id']: [(q[0], q[2]) for q in p['points']] for p in layout['paths']}
    plan = [('main', 'trail', 3.6, (1.15, 1.0, 0.82)), ('studio', 'dirt', 2.9, (1.55, 1.2, 0.88)),
            ('workshop', 'dirt', 2.9, (1.5, 1.14, 0.84)), ('ghat', 'trail', 2.7, (1.08, 0.98, 0.86)),
            ('bazaar_loop', 'cobble', 3.4, (1.12, 1.02, 0.9))]
    for i, (name, mat, width, tint) in enumerate(plan):
        ribbon(b, bvh, mat, paths[name], width, 0.05 + i * 0.012, tint)
    # The square inside the bazaar loop is flagstone.
    step = 2.0
    tile = M['cobble'].tile
    z = 13.0
    while z < 31.5:
        x = -15.0
        while x < 16.5:
            q = [(x, z + step), (x + step, z + step), (x + step, z), (x, z)]
            cols = []
            for px, pz in q:
                s = sunlight(bvh, px, 0.1, pz)
                m = 0.8 + 0.5 * (fbm(px, pz, 0.09, 11) + 0.5)
                cols.append((1.1 * s * m, 1.0 * s * m, 0.86 * s * m))
            b.face('cobble', [(px, height(px, pz) + 0.04, pz) for px, pz in q], uv=[(px / tile, pz / tile) for px, pz in q], colors=cols, ao=False)
            x += step
        z += step
    ribbon(b, bvh, 'pebble', RIVER, 14.5, 0.04, (1.05, 1.0, 0.9), ragged=0.12)
    ribbon(b, bvh, 'water', RIVER, 10.4, 0, (0.10, 0.33, 0.34), ragged=0.08, flat=0.43)


def collider():
    verts, faces = [], []
    for z in range(-60, 61, 4):
        for x in range(-80, 81, 4):
            verts.append((x, -z, ridge(x, z) + 0.025))
    nx = 41
    for j in range(30):
        for i in range(40):
            a = j * nx + i
            faces.append((a, a + nx, a + nx + 1, a + 1))
    me = bpy.data.meshes.new('walkable ground collision mesh')
    me.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new('COLLIDER_ground', me)
    bpy.context.collection.objects.link(obj)


# ----------------------------------------------------------------- buildings

class Within:
    """A frame inside another frame, for dressing the side walls of a house."""

    def __init__(self, outer, inner):
        self.outer, self.inner = outer, inner

    def __call__(self, p):
        return self.outer(self.inner(p))


WOOD = (0.62, 0.43, 0.28)
CARVED = (0.42, 0.27, 0.17)
DARK = (0.035, 0.026, 0.02)
SHUTTERS = [(0.10, 0.22, 0.27), (0.13, 0.25, 0.14), (0.33, 0.11, 0.06), (0.09, 0.16, 0.30)]


def trim(b, f, x, y, z, sx, sy, sz, color=CARVED, mat='timber'):
    b.box(mat, (x, y, z), (sx, sy, sz), f, color=color, skip=('back', 'bottom') if sy > 0.5 else ('back',))


def window(b, f, x, y, z, w, h, paint=None):
    """A Nepali window on a wall whose outer face is at z: deep frame, lattice, carved lintel that oversails."""
    b.face('paint', [(x - w / 2, y, z + 0.02), (x + w / 2, y, z + 0.02), (x + w / 2, y + h, z + 0.02), (x - w / 2, y + h, z + 0.02)], f, color=DARK, ao=False)
    for dx in (-1, 1):
        trim(b, f, x + dx * (w / 2 + 0.06), y, z + 0.07, 0.12, h, 0.14)
    trim(b, f, x, y - 0.12, z + 0.11, w + 0.42, 0.12, 0.22)
    trim(b, f, x, y + h, z + 0.09, w + 0.55, 0.14, 0.18)
    if LITE:
        return
    trim(b, f, x, y + h + 0.14, z + 0.13, w + 0.85, 0.11, 0.26, WOOD)
    for k in (1, 2):
        trim(b, f, x - w / 2 + w * k / 3, y, z + 0.045, 0.05, h, 0.05)
        trim(b, f, x, y + h * k / 3 - 0.025, z + 0.045, w, 0.05, 0.05)
    if paint:
        for dx in (-1, 1):
            trim(b, f, x + dx * (w * 0.75 + 0.16), y, z + 0.04, w / 2, h, 0.06, paint, 'paint')


def door(b, f, x, z, w=1.15, h=2.15, y=0.45):
    b.box('stone', (x, 0, z + 0.45), (w + 0.7, 0.24, 0.9), f, skip=('back', 'bottom'))
    b.box('stone', (x, 0, z + 0.25), (w + 0.5, y, 0.5), f, skip=('back', 'bottom'))
    for dx in (-1, 1):
        trim(b, f, x + dx * (w / 4), y, z + 0.035, w / 2 - 0.02, h, 0.07, WOOD)
        trim(b, f, x + dx * (w / 2 + 0.08), y, z + 0.09, 0.16, h, 0.18)
    trim(b, f, x, y + h, z + 0.11, w + 0.62, 0.17, 0.22)
    trim(b, f, x, y + h + 0.17, z + 0.15, w + 1.0, 0.12, 0.30, WOOD)


def balcony(b, f, w, z, y=2.95):
    deep = 1.05
    trim(b, f, 0, y, z + deep / 2, w, 0.12, deep, WOOD)
    trim(b, f, 0, y + 1.0, z + deep - 0.05, w, 0.09, 0.12)
    if LITE:
        trim(b, f, 0, y + 0.12, z + deep - 0.05, w, 0.88, 0.05, WOOD)
    else:
        n = int(w / 0.27)
        for i in range(n + 1):
            trim(b, f, -w / 2 + 0.06 + i * (w - 0.12) / n, y + 0.12, z + deep - 0.05, 0.075, 0.88, 0.06, WOOD)
    posts = max(2, round(w / 2.6))
    for i in range(posts + 1):
        x = -w / 2 + 0.09 + i * (w - 0.18) / posts
        trim(b, f, x, y + 0.12, z + deep - 0.1, 0.15, 2.45, 0.15)
        b.tube('timber', [(x, y - 0.85, z + 0.02), (x, y, z + deep - 0.2)], [0.07, 0.07], 4, f, color=CARVED, cap=False)


def shopfront(b, f, w, z, seed):
    ow = w - 1.5
    b.face('paint', [(-ow / 2, 0.5, z + 0.02), (ow / 2, 0.5, z + 0.02), (ow / 2, 2.6, z + 0.02), (-ow / 2, 2.6, z + 0.02)], f, color=DARK, ao=False)
    trim(b, f, 0, 2.6, z + 0.1, ow + 0.5, 0.18, 0.2)
    b.box('timber', (0, 0.45, z + 0.3), (ow * 0.72, 0.85, 0.6), f, color=WOOD)
    rng = random.Random(seed)
    goods = [(0.55, 0.12, 0.05), (0.72, 0.42, 0.06), (0.18, 0.34, 0.12), (0.75, 0.66, 0.48), (0.10, 0.22, 0.42)]
    for shelf in (1.65, 2.1):
        trim(b, f, 0, shelf, z + 0.14, ow * 0.9, 0.05, 0.25, WOOD)
        for i in range(4 if LITE else 9):
            gw = rng.uniform(0.18, 0.34)
            trim(b, f, -ow * 0.4 + i * ow * (0.2 if LITE else 0.1), shelf + 0.05, z + 0.14, gw, rng.uniform(0.18, 0.34), 0.2, rng.choice(goods), 'paint')
    paint = SHUTTERS[seed % 4]
    for dx in (-1, 1):
        for k in range(2):
            trim(b, f, dx * (ow / 2 + 0.2 + k * 0.28), 0.5, z + 0.05 + k * 0.03, 0.26, 2.1, 0.07, paint, 'paint')
        x = dx * (w / 2 - 0.15)
        trim(b, f, x, 0, z + 1.75, 0.12, 2.55, 0.12)
    y0, y1, reach = 2.55, 3.05, 1.95
    hw = w / 2 + 0.2
    b.face('tin', [(-hw, y0, z + reach), (hw, y0, z + reach), (hw, y1, z), (-hw, y1, z)], f, ao=False)
    b.face('timber', [(-hw, y1 - 0.06, z), (hw, y1 - 0.06, z), (hw, y0 - 0.06, z + reach), (-hw, y0 - 0.06, z + reach)], f, color=CARVED, ao=False)
    trim(b, f, 0, 3.15, z + 0.06, w * 0.55, 0.55, 0.08, paint, 'paint')


def house(b, x, z, yaw_deg, w, d, kind='home', seed=0):
    f = Frame(x, ridge(x, z), z, math.radians(yaw_deg))
    lower = 'plaster' if seed % 4 == 1 else 'brick'
    washes = [(1.0, 0.93, 0.8), (1.08, 0.84, 0.58), (0.98, 0.72, 0.58), (1.05, 0.98, 0.9)]
    upper = washes[seed % 4]
    b.box('stone', (0, -0.3, 0), (w + 0.4, 0.75, d + 0.4), f)
    b.box(lower, (0, 0.45, 0), (w, 2.45, d), f, color=(1.05, 0.55, 0.36) if lower == 'plaster' else (1.1, 0.98, 0.9), skip=('bottom', 'top'))
    b.box('plaster', (0, 2.9, 0), (w, 2.5, d), f, color=upper, skip=('bottom',))
    b.box('timber', (0, 2.82, 0), (w + 0.16, 0.16, d + 0.16), f, color=CARVED, ao=False)
    front = d / 2
    paint = SHUTTERS[seed % 4]
    bays = 3 if w > 7.6 else 2
    xs = [(-w / 2 + w * (i + 0.5) / bays) for i in range(bays)]
    if kind == 'shop':
        shopfront(b, f, w, front, seed)
        for wx in xs:
            window(b, f, wx, 3.95, front, 0.95, 0.95, paint)
    else:
        if kind == 'workshop':
            door(b, f, 0, front, 2.6, 2.3)
            for wx in (-w * 0.36, w * 0.36):
                window(b, f, wx, 1.25, front, 1.3, 1.1)
        else:
            door(b, f, 0, front)
            for wx in (-w * 0.32, w * 0.32):
                window(b, f, wx, 1.3, front, 1.0, 1.1, paint)
        balcony(b, f, w - 0.3, front)
        for wx in xs:
            window(b, f, wx, 3.55, front, 0.95, 1.15)
    for side in (1, -1):
        g = Within(f, Frame(side * w / 2, 0, 0, side * math.pi / 2))
        window(b, g, 0, 3.7, 0, 0.85, 0.95, None if LITE else paint)
        if not LITE:
            window(b, g, -d * 0.2 * side, 1.35, 0, 0.8, 0.9)
    if not LITE:
        g = Within(f, Frame(0, 0, -d / 2, math.pi))
        for wx in (-w * 0.25, w * 0.25):
            window(b, g, wx, 3.7, 0, 0.85, 0.95)
    roof(b, f, w, d, 5.4, 'tin' if kind == 'workshop' or seed % 3 == 0 else 'slate')


def roof(b, f, w, d, top, mat):
    over, rise = 0.75, d * 0.30
    hw, hd = w / 2 + over, d / 2 + over
    eave = top - rise * over / (d / 2)
    ridge_y = top + rise
    t = 0.14
    for side in (1, -1):
        a, c = (-hw * side, eave, hd * side), (hw * side, eave, hd * side)
        e, g = (hw * side, ridge_y, 0), (-hw * side, ridge_y, 0)
        b.face(mat, [a, c, e, g], f, ao=False)
        b.face('timber', [(p[0], p[1] - t, p[2]) for p in (g, e, c, a)], f, color=(0.55, 0.42, 0.32), ao=False)
        b.face('timber', [(a[0], a[1] - t, a[2]), (c[0], c[1] - t, c[2]), c, a], f, color=(0.6, 0.45, 0.32), ao=False)
    b.box('timber', (0, ridge_y - 0.05, 0), (hw * 2 + 0.05, 0.16, 0.24), f, color=(0.6, 0.45, 0.32), ao=False)
    for s in (1, -1):
        px = s * w / 2
        tri = [(px, top, d / 2 * s), (px, top, -d / 2 * s), (px, ridge_y, 0)]
        b.face('plaster', tri, f, color=(0.95, 0.86, 0.72), ao=False)


HOUSES = [
    # x, z, yaw (front turns from south toward east), width, depth, kind
    (-59, 18, 90, 10, 7, 'studio'), (-49, 28.6, 180, 8, 6, 'home'), (-49, 7.6, 0, 8, 6, 'home'),
    (-36.5, 28.2, 180, 7.5, 6, 'home'), (-32, 11.5, 0, 7, 6, 'home'), (-25, 30.5, 165, 7, 5.5, 'home'),
    (-10.5, 36.4, 180, 8, 4.6, 'shop'), (13.5, 36.2, 180, 8.5, 4.8, 'shop'), (23.6, 25, -90, 8, 5.6, 'shop'),
    (23.8, 13.5, -90, 7, 5.6, 'home'), (-22.5, 13.5, 90, 6.5, 5.5, 'home'),
    (-59.5, -28, 90, 11, 8, 'workshop'), (-50, -35.8, 0, 7, 5, 'home'), (-30.5, -20.5, -45, 7, 6, 'home'),
    (-11, -17.5, 45, 8, 6, 'home'), (25.5, -18.5, -30, 8, 6, 'home'),
    (47, -15.5, -15, 7, 6, 'home'), (45, 9.5, 195, 7, 6, 'home'),
    (-16.5, -47, 35, 7, 6, 'home'), (19.5, -48, -35, 7, 6, 'home'),
]


BOUNDARY_WALLS = [
    [-80, -60, 80, -60], [80, -60, 80, 60], [80, 60, -80, 60], [-80, 60, -80, -60],
    [-80, 39, -62, 39], [7, 39, 80, 39], [-80, -39, -62, -39], [9, -39, 80, -39],
    [63, -60, 63, -6], [63, 1, 63, 60], [75, -60, 75, -6], [75, 1, 75, 60],
    [-42, 39, -3, 39], [-42, -39, -2, -39],
]


def write_walls(layout):
    """Boundary walls plus one outline per house, per board and round the chautara. Rewritten on every full build."""
    walls = [list(w) for w in BOUNDARY_WALLS]

    def loop(points):
        for p, q in zip(points, points[1:] + points[:1]):
            walls.append([round(p[0], 2), round(p[1], 2), round(q[0], 2), round(q[1], 2)])

    for x, z, yaw, w, d, _ in HOUSES:
        f = Frame(x, 0, z, math.radians(yaw))
        loop([(f((sx * (w / 2 + 0.2), 0, sz * (d / 2 + 0.2)))[0], f((sx * (w / 2 + 0.2), 0, sz * (d / 2 + 0.2)))[2])
              for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for (ax, az), (cx, cz) in FIELD_WALLS:
        walls.append([ax, az, cx, cz])
    for x0, x1 in TERRACES:
        loop([(x0, 41.5), (x1, 41.5), (x1, 59.8), (x0, 59.8)])
    for dx in (-4.6, 4.6):
        loop([(2 + dx + sx * 0.58, 39 + sz * 0.58) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    t = Frame(-9.5, 0, 6.5, math.radians(20))
    loop([(t((sx * 1.6, 0, sz))[0], t((sx * 1.6, 0, sz))[2]) for sx, sz in ((-1, -1.4), (1, -1.4), (1, -0.5), (-1, -0.5))])
    loop([(-4.2, -58.3), (4.2, -58.3), (4.2, -54.3), (-4.2, -54.3)])
    loop([(8 + 5.75 * math.cos(k * math.pi / 6), -4 + 5.75 * math.sin(k * math.pi / 6)) for k in range(12)])
    for anchor in layout['anchors']:
        if anchor['kind'] == 'board' and '_' not in anchor['id']:
            f = Frame(anchor['position'][0], 0, anchor['position'][2], anchor['yaw'])
            a, c = f((-2.25, 0, -0.16)), f((2.25, 0, -0.16))
            walls.append([round(a[0], 2), round(a[2], 2), round(c[0], 2), round(c[2], 2)])
    layout['walls'] = walls
    LAYOUT.write_text(json.dumps(layout, indent=2) + '\n', encoding='utf-8', newline='\n')


def buildings(b):
    for i, (x, z, yaw, w, d, kind) in enumerate(HOUSES):
        house(b, x, z, yaw, w, d, kind, seed=i)


def board(b, anchor):
    """Frame and posts stand behind the anchor plane: the page draws the 4 x 2.25 m screen 3 cm in front of it."""
    x, y, z = anchor['position']
    f = Frame(x, 0, z, anchor['yaw'])
    b.box('metal', (0, y - 1.30, -0.16), (4.5, 2.6, 0.22), f, color=(0.09, 0.10, 0.10), ao=False)
    for dx in (-1.75, 1.75):
        b.box('metal', (dx, -0.2, -0.20), (0.16, y - 1.0, 0.16), f, color=(0.09, 0.10, 0.10))
        b.box('stone', (dx, -0.2, -0.20), (0.6, 0.55, 0.6), f)
    b.box('timber', (0, y + 1.30, -0.02), (4.9, 0.14, 0.75), f, color=(0.75, 0.55, 0.38), ao=False)
    screen = Builder()
    screen.box('paint', (0, y - 1.125, -0.028), (4.0, 2.25, 0.02), f, color=(0.02, 0.02, 0.02), ao=False)
    make_object('SCREEN_' + anchor['id'], screen.parts['paint'], [M['paint']])


def bridge(b):
    """The deck follows the walkable surface, which climbs gently to the east bank."""
    x0, x1, zc, half = 60.5, 77.5, -3.0, 1.3
    n = 6
    def top(x):
        return ridge(x, zc) + 0.07
    for i in range(n):
        a, c = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        ya, yc = top(a), top(c)
        b.face('timber', [(a, ya, zc + half), (c, yc, zc + half), (c, yc, zc - half), (a, ya, zc - half)], color=(0.95, 0.75, 0.55), ao=False)
        for side in (1, -1):
            zz = zc + half * side
            pts = [(a, ya - 0.22, zz), (c, yc - 0.22, zz), (c, yc, zz), (a, ya, zz)]
            b.face('timber', pts if side > 0 else pts[::-1], color=CARVED, ao=False)
            b.box('timber', (a, 0.0, zz), (0.16, ya + 1.0, 0.16), color=(0.7, 0.52, 0.36), ao=False)
            b.tube('timber', [(a, ya + 0.95, zz), (c, yc + 0.95, zz)], [0.055, 0.055], 4, color=(0.7, 0.52, 0.36), cap=False)


# ----------------------------------------------------------------- set dressing

FLAGS = [(0.10, 0.25, 0.62), (0.92, 0.89, 0.80), (0.72, 0.07, 0.04), (0.10, 0.42, 0.14), (0.93, 0.62, 0.05)]
FLAG_LINES = [
    ((-10.5, 5.3, 33.9), (13.5, 5.3, 33.8)), ((-13.5, 5.3, 34.0), (-21.0, 5.2, 16.0)), ((16.5, 5.3, 33.8), (21.2, 5.2, 16.0)),
    ((-49, 5.3, 25.5), (-49, 5.3, 10.7)), ((-36.5, 5.3, 25.1), (-32, 5.3, 14.6)),
    ((-48, 5.3, -33.2), (-31.5, 5.3, -18.5)), ((-4.2, 5.15, -53.9), (4.2, 5.15, -53.9)),
    ((8, 7.4, -4), (-7, 4.3, 8)), ((8, 7.4, -4), (22, 4.3, 6)),
    ((60.3, 4.3, -19), (60.3, 4.3, 5)), ((61, 4.0, -4.6), (77, 5.0, -4.6)), ((61, 4.0, -1.4), (77, 5.0, -1.4)),
]
FLAG_POLES = [(-7, 8, 4.4), (22, 6, 4.4), (60.3, -19, 4.4), (60.3, 5, 4.4), (61, -4.6, 4.0), (61, -1.4, 4.0), (77, -4.6, 5.0), (77, -1.4, 5.0)]
LAMPS = [(4.3, 45), (-0.5, 38.2), (4.6, 34.3), (-15.2, 11.2), (16.6, 11.2), (-2.9, 1.5), (2.6, -17.5), (3.4, -31), (-2.8, -43),
         (-20, 26.3), (-41, 16.8), (-16, 3.2), (-36.5, -7.5), (30, -3.2), (50, -5.2)]
FIELD_WALLS = [
    ((-56, -15), (-44.5, -15)), ((30, -25), (42, -23)), ((30, 4.5), (39, 4.5)), ((-35, -31), (-21, -32)), ((12.5, -31), (27, -33)),
    ((-33, 6), (-25, 7.5)), ((28, 20), (40, 24)), ((28, 20), (27.5, 33)),
]
TERRACES = [(-76, -13), (17, 61)]  # x ranges; four steps climb south from z = 41.5


def terrace_at(x, z, margin=0.0):
    return z > 41.3 - margin and any(x0 - margin < x < x1 + margin for x0, x1 in TERRACES)


def terraces(b, rng):
    for x0, x1 in TERRACES:
        for k in range(4):
            z0 = 41.5 + k * 4.6
            depth = 4.6 if k < 3 else 60 - z0
            top = 0.55 + k * 0.62
            cx = (x0 + x1) / 2
            b.box('stone', (cx, -0.3, z0 + depth / 2), (x1 - x0, top + 0.3, depth), color=(1.02, 0.96, 0.86), skip=('bottom', 'top'))
            b.box('dirt', (cx, top, z0 + depth / 2), (x1 - x0, 0.02, depth), color=(1.25, 0.95, 0.68), skip=('bottom',), ao=False)
            crop = [(0.72, 1.05, 0.38), (1.25, 1.0, 0.32), (0.55, 0.9, 0.3), (1.1, 1.08, 0.4)][k]
            rows = 3 if LITE else 4
            step = 3.0 if LITE else 1.45
            for r in range(rows):
                z = z0 + 0.6 + r * (depth - 1.1) / (rows - 1)
                x = x0 + 0.8
                while x < x1 - 0.6:
                    h = rng.uniform(0.6, 0.95)
                    a = rng.uniform(0, math.pi)
                    dx, dz = math.cos(a) * 0.55, math.sin(a) * 0.55
                    shade = rng.uniform(0.75, 1.1)
                    pts = [(x - dx, top, z - dz), (x + dx, top, z + dz), (x + dx, top + h, z + dz), (x - dx, top + h, z - dz)]
                    b.face('leaves', pts, color=tuple(c * shade for c in crop), uv=[(0, 0.08), (1, 0.08), (1, 0.95), (0, 0.95)], ao=False)
                    x += step * rng.uniform(0.8, 1.2)


def flags(b, rng):
    for x, z, h in FLAG_POLES:
        b.tube('timber', [(x, height(x, z) - 0.2, z), (x, h + 0.15, z)], [0.08, 0.055], 5, color=WOOD)
    for a, c in FLAG_LINES:
        a, c = Vector(a), Vector(c)
        span = (c - a).length
        sag = span * 0.055

        def at(t):
            p = a.lerp(c, t)
            p.y -= sag * 4 * t * (1 - t)
            return p

        n = max(4, int(span / (0.9 if LITE else 0.48)))
        along = (c - a).normalized()
        for i in range(n):
            p = at((i + 0.5) / n)
            wide = along * 0.17
            drop = Vector((rng.uniform(-0.09, 0.09), -0.36, rng.uniform(-0.09, 0.09)))
            b.face('cloth', [tuple(p - wide), tuple(p + wide), tuple(p + wide + drop), tuple(p - wide + drop)], color=FLAGS[i % 5], ao=False)
        for i in range(6):
            p, q = at(i / 6), at((i + 1) / 6)
            up = Vector((0, 0.025, 0))
            b.face('cloth', [tuple(p), tuple(q), tuple(q + up), tuple(p + up)], color=(0.08, 0.06, 0.04), ao=False)


def lamps(b):
    for x, z in LAMPS:
        f = Frame(x, ridge(x, z), z)
        b.tube('timber', [(0, -0.1, 0), (0, 2.45, 0)], [0.085, 0.065], 5, f, color=CARVED, cap=False)
        b.box('glow', (0, 2.45, 0), (0.24, 0.32, 0.24), f, skip=('bottom', 'top'), ao=False)
        b.lathe('paint', (0, 2.77, 0), [(0.30, 0), (0.04, 0.22)], 4, f, color=(0.06, 0.045, 0.03))
        b.box('paint', (0, 2.40, 0), (0.32, 0.06, 0.32), f, color=(0.06, 0.045, 0.03), ao=False)


def pots(b, rng):
    for i, (x, z, yaw, w, d, kind) in enumerate(HOUSES):
        f = Frame(x, ridge(x, z), z, math.radians(yaw))
        for k in range(1 if LITE else 2):
            px = (w / 2 - 0.55 - k * 0.62) * (1 if i % 2 else -1)
            clay = (rng.uniform(0.32, 0.5), rng.uniform(0.1, 0.16), 0.05)
            sz = rng.uniform(0.8, 1.15)
            b.lathe('paint', (px, 0, d / 2 + 0.55), [(0.13 * sz, 0), (0.27 * sz, 0.2 * sz), (0.24 * sz, 0.42 * sz), (0.14 * sz, 0.53 * sz)], 7, f, color=clay)


def cart(b, x, z, yaw):
    f = Frame(x, ridge(x, z), z, yaw)
    b.box('timber', (0, 0.62, 0), (1.15, 0.09, 2.0), f, color=WOOD)
    for dx in (-0.53, 0.53):
        b.box('timber', (dx, 0.71, 0), (0.07, 0.32, 2.0), f, color=CARVED)
        b.box('timber', (dx * 0.8, 0.62, 1.55), (0.07, 0.08, 1.15), f, color=CARVED)
    for side in (-1, 1):
        ring = [(side * 0.7, 0.48 + 0.48 * math.sin(k * math.pi / 6), 0.48 * math.cos(k * math.pi / 6)) for k in range(12)]
        b.face('paint', ring if side < 0 else ring[::-1], f, color=(0.06, 0.04, 0.025), ao=False)
        b.face('paint', ring[::-1] if side < 0 else ring, f, color=(0.06, 0.04, 0.025), ao=False)
    b.box('plaster', (-0.15, 0.71, -0.45), (0.6, 0.5, 0.75), f, color=(0.85, 0.66, 0.36))
    b.box('plaster', (0.2, 0.71, 0.45), (0.55, 0.42, 0.7), f, color=(0.9, 0.72, 0.42))


def tea_stall(b):
    f = Frame(-9.5, 0, 6.5, math.radians(20))
    for px in (-2.1, 2.1):
        for pz, h in ((-1.4, 2.75), (1.4, 2.25)):
            b.tube('timber', [(px, -0.1, pz), (px, h, pz)], [0.07, 0.06], 5, f, color=WOOD, cap=False)
    stripes = 8
    for i in range(stripes):
        x0, x1 = -2.45 + i * 4.9 / stripes, -2.45 + (i + 1) * 4.9 / stripes
        col = (0.86, 0.40, 0.04) if i % 2 else (0.93, 0.86, 0.68)
        b.face('cloth', [(x0, 2.17, 1.85), (x1, 2.17, 1.85), (x1, 2.84, -1.65), (x0, 2.84, -1.65)], f, color=col, ao=False)
        b.face('cloth', [(x0, 1.87, 1.88), (x1, 1.87, 1.88), (x1, 2.17, 1.85), (x0, 2.17, 1.85)], f, color=col, ao=False)
    b.box('brick', (0, 0, -0.95), (3.0, 0.95, 0.7), f)
    b.box('timber', (0, 0.95, -0.95), (3.2, 0.08, 0.9), f, color=WOOD)
    b.lathe('paint', (-0.8, 1.03, -0.95), [(0.16, 0), (0.22, 0.12), (0.19, 0.27), (0.07, 0.35)], 8, f, color=(0.45, 0.28, 0.07))
    for i in range(5):
        b.lathe('paint', (0.25 + i * 0.22, 1.03, -0.9), [(0.05, 0), (0.06, 0.13)], 6, f, color=(0.75, 0.55, 0.3))
    for bx in (-1.25, 1.25):
        b.box('timber', (bx, 0.42, 0.9), (1.6, 0.07, 0.38), f, color=WOOD)
        for dx in (-0.65, 0.65):
            b.box('timber', (bx + dx, 0, 0.9), (0.09, 0.42, 0.32), f, color=CARVED)


def village_gate(b):
    f = Frame(2, ridge(2, 39), 39)
    for dx in (-4.6, 4.6):
        b.box('stone', (dx, -0.2, 0), (1.15, 2.0, 1.15), f)
        b.box('brick', (dx, 1.8, 0), (0.95, 1.95, 0.95), f, color=(1.1, 0.98, 0.9))
    b.box('timber', (0, 3.75, 0), (11.0, 0.35, 0.5), f, color=CARVED, ao=False)
    b.box('timber', (0, 3.4, 0), (8.4, 0.2, 0.34), f, color=WOOD, ao=False)
    for side in (1, -1):
        b.face('slate', [(-5.9 * side, 4.05, 1.25 * side), (5.9 * side, 4.05, 1.25 * side), (5.9 * side, 4.95, 0), (-5.9 * side, 4.95, 0)], f, ao=False)
        b.face('timber', [(-5.9 * side, 4.93, 0), (5.9 * side, 4.93, 0), (5.9 * side, 4.03, 1.25 * side), (-5.9 * side, 4.03, 1.25 * side)], f, color=CARVED, ao=False)


def pavilion(b):
    """A pati, the open rest house at the end of the climb."""
    f = Frame(0, ridge(0, -56.3) + 0.25, -56.3)
    w, d = 8.4, 4.0
    b.box('stone', (0, -1.6, 0), (w, 1.6, d), f, skip=('bottom',))
    b.box('stone', (0, -1.6, d / 2 + 0.4), (w * 0.5, 1.2, 0.8), f, skip=('bottom', 'back'))
    for x in (-3.9, -1.3, 1.3, 3.9):
        for z in (-1.7, 1.7):
            trim(b, f, x, 0, z, 0.22, 2.75, 0.22)
        trim(b, f, x, 2.4, 1.9, 0.75, 0.22, 0.14, WOOD)
    b.box('brick', (0, 0, -1.85), (w - 0.3, 2.75, 0.3), f, color=(1.1, 0.98, 0.9))
    trim(b, f, 0, 0.45, -1.45, w - 0.8, 0.08, 0.5, WOOD)
    b.box('timber', (0, 2.75, 0), (w + 0.1, 0.25, d), f, color=CARVED, ao=False)
    roof(b, f, w, d, 3.0, 'slate')


def walls_and_fences(b):
    for (ax, az), (cx, cz) in FIELD_WALLS:
        length = math.hypot(cx - ax, cz - az)
        yaw = math.atan2(-(cz - az), cx - ax)
        n = max(1, round(length / 2.5))
        for i in range(n):
            t = (i + 0.5) / n
            x, z = ax + (cx - ax) * t, az + (cz - az) * t
            h = 0.72 + 0.14 * fbm(x, z, 0.4, 1)
            b.box('stone', (0, -0.25, 0), (length / n + 0.02, h + 0.25, 0.48), Frame(x, height(x, z), z, yaw), skip=('bottom',))
    for z0, z1 in ((-31, -7.5), (2.5, 33)):
        n = int((z1 - z0) / (4.4 if LITE else 2.2))
        for i in range(n + 1):
            z = z0 + i * (z1 - z0) / n
            y = height(62.3, z)
            b.box('timber', (62.3, y - 0.15, z), (0.13, 1.2, 0.13), color=WOOD)
            if i < n:
                zn = z + (z1 - z0) / n
                yn = height(62.3, zn)
                for rail in (0.5, 0.88):
                    b.tube('timber', [(62.3, y + rail, z), (62.3, yn + rail, zn)], [0.045, 0.045], 4, color=CARVED, cap=False)


def dressing(b):
    rng = random.Random(41)
    terraces(b, rng)
    flags(b, rng)
    lamps(b)
    pots(b, rng)
    cart(b, 8.6, 33.9, math.radians(75))
    cart(b, -52.6, -21.5, math.radians(15))
    tea_stall(b)
    village_gate(b)
    pavilion(b)
    walls_and_fences(b)


# ----------------------------------------------------------------- vegetation (instanced)

# Source material name in the kit -> (texture, full px, lite px, alpha-tested)
KIT = {
    'Bark_NormalTree': (None, 256, 128, False),  # takes the pipal's bark; the kit's own reads pink in this light
    'Leaves_NormalTree': ('Leaves_NormalTree_C.png', 512, 256, True),
    'Leaves_TwistedTree': ('Leaves_NormalTree_C.png', 512, 256, True),
    'Leaves_Pine': ('Leaf_Pine_C.png', 512, 256, True),
    'Grass': ('Grass.png', 256, 128, True),
    'Rocks': ('Rocks_Diffuse.png', 256, 128, False),
    'Flowers': ('Flowers.png', 256, 128, True),
    'Leaves': ('Leaves.png', 256, 128, True),
}
KIT_MATS: dict = {}


def prototype(file, height_m, bark_keep=1.0, drop_bark=False):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(NATURE / f'{file}.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in new:
        if o != obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='MATERIAL')
    bpy.ops.object.mode_set(mode='OBJECT')
    pieces = list(bpy.context.selected_objects)
    kept = []
    for piece in pieces:
        source = piece.data.materials[piece.data.polygons[0].material_index].name.split('.')[0]
        bark = source.startswith('Bark')
        if bark and drop_bark:
            bpy.data.objects.remove(piece, do_unlink=True)
            continue
        keep = bark_keep * (0.55 if LITE else 1)
        if bark and keep < 1:
            bpy.context.view_layer.objects.active = piece
            mod = piece.modifiers.new('thin', 'DECIMATE')
            mod.ratio = keep
            bpy.ops.object.modifier_apply(modifier=mod.name)
        if source not in KIT_MATS:
            tex, size, lite, cut = KIT[source]
            KIT_MATS[source] = Mat('kit ' + source, nature=tex, asset=None if tex else 'bark_brown_02', size=size, lite=lite, cutout=cut, tinted=False, rough=1)
        piece.data.materials.clear()
        piece.data.materials.append(KIT_MATS[source].data)
        for poly in piece.data.polygons:
            poly.material_index = 0
        while piece.data.color_attributes:
            piece.data.color_attributes.remove(piece.data.color_attributes[0])
        kept.append(piece)
    bpy.ops.object.select_all(action='DESELECT')
    for piece in kept:
        piece.select_set(True)
    bpy.context.view_layer.objects.active = kept[0]
    if len(kept) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    zs = [v.co.z for v in obj.data.vertices]
    k = height_m / (max(zs) - min(zs))
    for v in obj.data.vertices:
        v.co.z -= min(zs)
        v.co *= k
    obj.name = 'PROTO_' + file
    for coll in list(obj.users_collection):
        coll.objects.unlink(obj)
    return obj.data


def clear_of(x, z, margin, layout):
    for hx, hz, yaw, w, d, _ in HOUSES:
        a = math.radians(yaw)
        lx = (x - hx) * math.cos(a) - (z - hz) * math.sin(a)
        lz = (x - hx) * math.sin(a) + (z - hz) * math.cos(a)
        if abs(lx) < w / 2 + margin and abs(lz) < d / 2 + margin:
            return False
    for anchor in layout['anchors']:
        ax, _, az = anchor['position']
        keep = {'board': 3.6, 'chapter_cam': 3.0, 'robot_wait': 1.5}.get(anchor['kind'], 0)
        if keep and math.hypot(x - ax, z - az) < keep + margin:
            return False
    if math.hypot(x - 8, z + 4) < 7.6 + margin:
        return False
    if -15.5 - margin < x < 17 + margin and 12 - margin < z < 32.5 + margin:
        return False
    if margin > 1 and 1.5 < x < 17.5 and -61 < z < -36:  # trees: Hill view looks north through here at the snow range
        return False
    if terrace_at(x, z, margin + 0.5) or math.hypot(x + 9.5, z - 6.5) < 3.6 + margin:
        return False
    return True


def plan_vegetation(layout):
    """[(kind, x, z, yaw, scale)], decided before the ground is shaded so that trees can cast onto it."""
    out = []
    rng = random.Random(29)

    def scatter(kinds, count, region, margin, path_gap, scale=(0.82, 1.2), tries=40):
        made = 0
        for _ in range(count * tries):
            if made >= count:
                break
            x, z = region(rng)
            if abs(x - river_x(z)) < 5.6 or path_distance(x, z) < path_gap or not clear_of(x, z, margin, layout):
                continue
            out.append((rng.choice(kinds), x, z, rng.uniform(0, 6.283), rng.uniform(*scale)))
            made += 1

    def inside(r):
        return r.uniform(-79, 79), r.uniform(-59, 59)

    def rim(r):
        if r.random() < 0.55:
            return r.choice((-1, 1)) * r.uniform(56, 80), r.uniform(-58, 58)
        return r.uniform(-79, 79), r.choice((-1, 1)) * r.uniform(42, 60)

    def hills(r):
        while True:
            x, z = r.uniform(-146, 146), r.uniform(-126, 126)
            # In clumps, thickest where the ground colour says forest.
            if z < -60 and abs(x) < 46:  # the saddle stays open: that is the view of the snow range
                continue
            if (abs(x) > 92 or abs(z) > 72) and r.random() < 0.18 + smooth(0.0, 0.25, fbm(x, z, 0.03, 17)):
                return x, z

    scatter(['tree_a', 'tree_b'], 6 if LITE else 14, inside, 2.2, 4.5)
    scatter(['tree_a', 'tree_b', 'pine'], 7 if LITE else 18, rim, 1.8, 4.0, (0.9, 1.35))
    scatter(['slope_pine'], 110 if LITE else 190, hills, 0, 0, (0.55, 1.05))
    scatter(['tree_b', 'pine'], 4 if LITE else 6, lambda r: (r.uniform(-42, 44), r.uniform(-59, -37)), 1.5, 3.2, (0.95, 1.4))
    scatter(['bush', 'bush_flower'], 9 if LITE else 18, inside, 0.6, 2.6, (0.75, 1.25))
    scatter(['rock'], 14 if LITE else 34, inside, 0.3, 2.0, (0.5, 1.5))

    # Grass tufts and stones hug the path edges; boulders sit on the river banks.
    edge = random.Random(31)
    total = 45 if LITE else 80
    made = 0
    for _ in range(total * 30):
        if made >= total:
            break
        pts = edge.choice(PATHS[:4])
        i = edge.randrange(len(pts) - 1)
        t = edge.random()
        (ax, az), (bx, bz) = pts[i], pts[i + 1]
        length = math.hypot(bx - ax, bz - az) or 1
        off = edge.choice((-1, 1)) * edge.uniform(1.65, 3.6)
        x = ax + (bx - ax) * t - (bz - az) / length * off
        z = az + (bz - az) * t + (bx - ax) / length * off
        if path_distance(x, z) < 1.5 or abs(x - river_x(z)) < 5 or not clear_of(x, z, 0.1, layout):
            continue
        kind = edge.choices(['grass', 'grass_tall', 'rock'], [6, 3, 1.3])[0]
        out.append((kind, x, z, edge.uniform(0, 6.283), edge.uniform(0.35, 0.7) if kind == 'rock' else edge.uniform(0.8, 1.35)))
        made += 1
    for _ in range(10 if LITE else 26):
        z = edge.uniform(-58, 58)
        if -7 < z < 2:
            continue
        out.append(('rock', river_x(z) + edge.choice((-1, 1)) * edge.uniform(3.4, 5.8), z, edge.uniform(0, 6.283), edge.uniform(0.6, 1.9)))
    return out


def shade_vegetation(b, plants):
    """Stand-in crowns for the shadow bake only; they are never exported."""
    proxies = Builder()
    for kind, x, z, _, scale in plants:
        if kind.startswith(('tree', 'pine')) and kind != 'pine_far':
            h = (7.6 if kind != 'pine' else 9.0) * scale
            r = h * (0.30 if kind != 'pine' else 0.2)
            proxies.lathe('paint', (x, height(x, z) + h * 0.38, z), [(r * 0.5, 0), (r, h * 0.2), (r * 0.8, h * 0.42), (0.1, h * 0.6)], 7)
    part = proxies.part('paint')
    target = b.part('shadow_only')
    off = len(target['v'])
    target['v'].extend(part['v'])
    target['f'].extend(tuple(i + off for i in f) for f in part['f'])


def slope_tree(file, height_m, cards, grow, flatten=0.0):
    """The lowest level of detail of a kit tree, for the hillsides: a few of its own leaf cards, each drawn larger."""
    mesh = prototype(file, height_m, drop_bark=True)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    seen, islands = set(), []
    for face in bm.faces:
        if face in seen:
            continue
        island, stack = [], [face]
        seen.add(face)
        while stack:
            f = stack.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g)
                        stack.append(g)
        islands.append(island)
    islands.sort(key=lambda isl: sum(f.calc_center_median().z for f in isl) / len(isl))
    stride = len(islands) / min(cards, len(islands))
    keep = {int((n + 0.5) * stride) for n in range(min(cards, len(islands)))}
    drop = [f for n, isl in enumerate(islands) if n not in keep for f in isl]
    for n in keep:
        verts = {v for f in islands[n] for v in f.verts}
        centre = sum((v.co for v in verts), Vector()) / len(verts)
        for v in verts:
            v.co = centre + (v.co - centre) * grow
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    if flatten:  # a bough seen from a hundred metres does not need its bends
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(flatten), verts=bm.verts, edges=bm.edges, delimit={'UV'})
        bmesh.ops.triangulate(bm, faces=bm.faces)
    low = min(v.co.z for v in bm.verts)
    for v in bm.verts:  # the cards that were kept may start above the ground
        v.co.z -= low
    bm.to_mesh(mesh)
    bm.free()
    mesh.name = 'PROTO_slope_' + file
    print(file, 'islands', len(islands), 'kept', len(keep), 'triangles', sum(len(p.vertices) - 2 for p in mesh.polygons))
    return mesh


def plant(plants):
    meshes = {
        'slope_pine': slope_tree('Pine_3', 9.0, 9, 1.4, flatten=40),
        'tree_a': prototype('CommonTree_3', 7.6, 0.28),
        'tree_b': prototype('CommonTree_5', 7.2, 0.45),
        'pine': prototype('Pine_1', 9.0, 0.5),
        'bush': prototype('Bush_Common', 1.25),
        'bush_flower': prototype('Bush_Common_Flowers', 1.2),
        'grass': prototype('Grass_Common_Short', 0.42),
        'grass_tall': prototype('Grass_Common_Tall', 0.72),
        'rock': prototype('Rock_Medium_2', 0.75),
    }
    for kind, x, z, yaw, scale in plants:
        obj = bpy.data.objects.new('INSTANCE_' + kind, meshes[kind])
        bpy.context.collection.objects.link(obj)
        sink = 0.12 * scale if kind == 'rock' else 0.04
        ground = terrace_height(x, z) if kind.startswith('slope_') else height(x, z)
        obj.location = (x, -z, ground - sink)
        obj.rotation_euler[2] = yaw
        obj.scale = (scale, scale, scale)


# ----------------------------------------------------------------- assemble

def main():
    global LITE
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--variant', choices=('full', 'lite'), default='full')
    args = ap.parse_args(argv)
    LITE = args.variant == 'lite'

    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials()
    layout = json.loads(LAYOUT.read_text(encoding='utf-8-sig'))
    if not LITE:
        write_walls(layout)

    sys.path.insert(0, str(HERE))
    import env_chautara
    env = sys.modules[__name__]
    b = Builder()
    buildings(b)
    for anchor in layout['anchors']:
        if anchor['kind'] == 'board' and '_' not in anchor['id']:
            board(b, anchor)
    bridge(b)
    env_chautara.add(env, b)
    dressing(b)
    PATHS.extend([(q[0], q[2]) for q in p['points']] for p in layout['paths'])
    plants = plan_vegetation(layout)
    shade_vegetation(b, plants)
    shadows = b.occluder()
    terrain(b, shadows)
    paths_and_river(b, shadows, layout)
    b.emit()
    plant(plants)
    collider()

    bpy.ops.object.select_all(action='SELECT')
    raw = HERE / 'out' / f'town.{args.variant}.raw.glb'
    raw.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_cameras=False, export_lights=False,
                              export_image_format='AUTO', export_jpeg_quality=82)
    print('EXPORTED', raw)


if __name__ == '__main__':
    main()

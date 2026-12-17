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

import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LAYOUT = ROOT / 'public/models/env/town.layout.json'
CACHE = HERE / 'out' / 'tex'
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


class Mat:
    def __init__(self, name, asset=None, tile=2.0, size=512, lite=256, color=(1, 1, 1), rough=0.92, metal=0.0, emit=0.0):
        self.name, self.tile = name, tile
        self.data = m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.use_backface_culling = True
        nodes, links = m.node_tree.nodes, m.node_tree.links
        p = nodes.get('Principled BSDF')
        p.inputs['Roughness'].default_value = rough
        p.inputs['Metallic'].default_value = metal
        if emit:
            p.inputs['Emission Color'].default_value = (*color, 1)
            p.inputs['Emission Strength'].default_value = emit
        attr = nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        if asset:
            tex = nodes.new('ShaderNodeTexImage')
            tex.image = texture(asset, lite if LITE else size)
            mix = nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            links.new(tex.outputs['Color'], mix.inputs[6])
            links.new(attr.outputs['Color'], mix.inputs[7])
            links.new(mix.outputs[2], p.inputs['Base Color'])
        else:
            links.new(attr.outputs['Color'], p.inputs['Base Color'])
        self.base = color


M: dict[str, Mat] = {}


def materials():
    M['grass'] = Mat('meadow ground', 'leafy_grass', 3.2, 768, 512)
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


# ----------------------------------------------------------------- ground shape

def ridge(x, z):
    """Walkable height inside the village bounds. The collider uses exactly this."""
    return max(0.0, (abs(x) - 55) / 25 * 2.3, (-z - 43) / 17 * 2.7, (z - 45) / 15 * 1.2)


def fbm(x, z, f, seed=0.0):
    p = Vector((x * f, z * f, seed))
    return noise.noise(p) * 0.65 + noise.noise(p * 2.13) * 0.35


def river_x(z):
    return 69 + 1.2 * math.sin(z * 0.07)


def height(x, z):
    y = ridge(x, z)
    out = max(abs(x) - 82, abs(z) - 62, 0.0)
    if out > 0:
        t = min(out / 70, 1.0)
        y += t * t * (3 - 2 * t) * (20 + 16 * (fbm(x, z, 0.018, 4) + 0.5))
    else:
        y += 0.10 * fbm(x, z, 0.12, 2)
    d = abs(x - river_x(z))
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

    def part(self, mat):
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


def axis(lo, hi, inner, coarse, lo_in, hi_in):
    out, t = [], lo
    while t < hi - 1e-6:
        out.append(t)
        t += inner if lo_in <= t < hi_in else coarse
    out.append(hi)
    return out


def terrain(b, bvh):
    fine = 2.0 if LITE else 1.0
    xs = axis(-164, 164, fine, 10.25, -82, 82)
    zs = axis(-144, 144, fine, 10.25, -62, 62)
    heights = {(x, z): height(x, z) for x in xs for z in zs}
    colors = {(x, z): ground_color(x, z, bvh) for x in xs for z in zs}
    tile = M['grass'].tile
    for z0, z1 in zip(zs, zs[1:]):
        for x0, x1 in zip(xs, xs[1:]):
            q = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
            b.face('grass', [(x, heights[x, z], z) for x, z in q], uv=[(x / tile, z / tile) for x, z in q],
                   colors=[colors[p] for p in q], ao=False)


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
    PATHS.extend(paths.values())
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
    ribbon(b, bvh, 'water', RIVER, 7.2, 0, (0.12, 0.30, 0.30), ragged=0.08, flat=-0.38)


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

def house(b, x, z, yaw_deg, w, d, kind='home', seed=0):
    f = Frame(x, ridge(x, z), z, math.radians(yaw_deg))
    b.box('stone', (0, -0.3, 0), (w + 0.4, 0.75, d + 0.4), f)
    b.box('brick', (0, 0.45, 0), (w, 2.45, d), f, skip=('bottom', 'top'))
    b.box('plaster', (0, 2.9, 0), (w, 2.5, d), f, color=(1.0, 0.93, 0.8), skip=('bottom',))
    roof(b, f, w, d, 5.4, 'slate' if seed % 3 else 'tin')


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


def buildings(b):
    for i, (x, z, yaw, w, d, kind) in enumerate(HOUSES):
        house(b, x, z, yaw, w, d, kind, seed=i)


def board(b, anchor):
    """Frame and posts stand behind the anchor plane: Track P draws the 4 x 2.25 m screen 3 cm in front of it."""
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
    f = Frame(69, 0, -3)
    b.box('timber', (0, 0.22, 0), (17, 0.18, 2.6), f, color=(0.95, 0.75, 0.55), ao=False)
    for side in (-1.2, 1.2):
        b.box('timber', (0, 1.1, side), (17, 0.1, 0.1), f, color=(0.7, 0.52, 0.36), ao=False)
        for i in range(7):
            b.box('timber', (-8.2 + i * 2.73, 0.25, side), (0.14, 0.95, 0.14), f, color=(0.7, 0.52, 0.36), ao=False)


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
    shadows = b.occluder()
    terrain(b, shadows)
    paths_and_river(b, shadows, layout)
    b.emit()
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

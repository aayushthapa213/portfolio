"""Build the three chautara villagers from Quaternius's CC0 base characters (see public/world2/villagers/CREDITS.md).

    <blender>/blender.exe -b --factory-startup --python-exit-code 1 --python tools/blender/villagers.py -- build
    <blender>/blender.exe -b --factory-startup --python-exit-code 1 --python tools/blender/villagers.py -- preview <out.png>

Sources go in tools/blender/out/chars/. `build` writes raw GLBs to tools/blender/out/chars/raw/; build_villagers.mjs then
compresses them into public/world2/villagers/. `preview` renders a contact sheet instead.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SRC = HERE / 'out' / 'chars'
RAW = SRC / 'raw'
BODIES = {'male': 'Superhero_Male_FullBody.gltf', 'female': 'Superhero_Female_FullBody.gltf'}
CLIPS = ('Sitting_Idle_Loop', 'Sitting_Talking_Loop')


def srgb(hex_: str):
    out = []
    for i in (1, 3, 5):
        v = int(hex_[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# A garment is (colour, how far it stands off the body in metres). None means bare skin.
def baje(x, y, z):
    ax = abs(x)
    if ax > 0.69 and z > 1.3:
        return None
    if z > 1.515 and ax < 0.12:
        return None
    if z < 0.105:
        return '#3b2a20', 0.008
    if z < 0.66 and ax < 0.3:
        return '#cfc3a6', 0.011
    open_v = y < 0.02 and z > 1.27 and ax < (z - 1.27) * 0.42
    if 0.98 < z < 1.49 and ax < 0.205 and not open_v:
        return '#3f4048', 0.027
    return '#e7dcc3', 0.016


def didi(x, y, z):
    ax = abs(x)
    if ax > 0.415 and z > 1.25:
        return None
    if z > 1.435 and ax < 0.115:
        return None
    if z < 0.062:
        return '#6b3b24', 0.006
    if z < 0.105 and ax < 0.3:
        return None
    if z < 0.50 and ax < 0.3:
        return '#1d5b4a', 0.010
    # The shawl crosses from the left shoulder to the right hip, front and back.
    ax0, az0, bx, bz = 0.15, 1.45, -0.17, 0.98
    t = max(0.0, min(1.0, ((x - ax0) * (bx - ax0) + (z - az0) * (bz - az0)) / ((bx - ax0) ** 2 + (bz - az0) ** 2)))
    if ax < 0.24 and math.hypot(x - ax0 - t * (bx - ax0), z - az0 - t * (bz - az0)) < 0.078:
        return '#e3a020', 0.036
    return '#a3242c', 0.020


def shawl_edges(half=0.078):
    (ax0, az0), (bx, bz) = (0.15, 1.45), (-0.17, 0.98)
    length = math.hypot(bx - ax0, bz - az0)
    nx, nz = -(bz - az0) / length * half, (bx - ax0) / length * half
    return tuple(((ax0 + k * nx, az0 + k * nz), (bx + k * nx, bz + k * nz)) for k in (1, -1))


def youth(x, y, z):
    ax = abs(x)
    if ax > 0.585 and z > 1.3:
        return None
    if z > 1.515 and ax < 0.115:
        return None
    if z < 0.10:
        return '#e6e0d3', 0.010
    if z < 0.985 and ax < 0.3:
        return '#2f4466', 0.010
    if 1.265 < z < 1.32 and ax < 0.25:
        return '#ece6d8', 0.016
    return '#1d6a4c', 0.016


PEOPLE = {
    'baje': dict(body='male', garment=baje, skin=(0.90, 0.80, 0.74), hair=[('Hair_Buzzed', '#c9c5bd'), ('Hair_Beard', '#d8d4cc')],
                 brows='#b9b4aa', topi=True, height=0.955,
                 cuts=dict(z=(0.105, 0.66, 0.98, 1.49, 1.515), x=(0.205, 0.69),
                           lines=(((0, 1.27), (0.09, 1.485)), ((0, 1.27), (-0.09, 1.485))))),
    'didi': dict(body='female', garment=didi, skin=(1.02, 0.91, 0.82), hair=[('Hair_Long', '#15100e')],
                 brows='#191210', tika=True, height=0.985,
                 cuts=dict(z=(0.062, 0.105, 0.50, 1.435), x=(0.415,), lines=shawl_edges())),
    'youth': dict(body='male', garment=youth, skin=(0.99, 0.89, 0.81), hair=[('Hair_SimpleParted', '#110d0b')],
                  brows='#17110e', height=0.975,
                  cuts=dict(z=(0.10, 0.985, 1.265, 1.32, 1.515), x=(0.585,))),
}
# Triangles to keep, per part: (desktop, phone).
BUDGET = {'body': (5000, 2100), 'head_weight': None, 'eyes': (260, 140), 'brows': (220, 110), 'hair': (900, 660)}


def material(name, image=None, tint=(1, 1, 1), rough=0.85):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes.get('Principled BSDF')
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = 0
    if image:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        mix = nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        links.new(tex.outputs['Color'], mix.inputs[6])
        mix.inputs[7].default_value = (*tint, 1)
        links.new(mix.outputs[2], p.inputs['Base Color'])
    else:
        attr = nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        links.new(attr.outputs['Color'], p.inputs['Base Color'])
    return m


def texture(file, size):
    image = bpy.data.images.load(str(SRC / file))
    image.scale(size, size)
    image.pack()
    return image


def import_gltf(file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / file))
    return [o for o in bpy.data.objects if o not in before]


def only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def weld(obj):
    """Join the vertices the glTF split at UV seams; thinning a split mesh tears it open."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(obj.data)
    bm.free()


def decimate(obj, target, keep_head=False):
    have = triangles(obj)
    if have <= target:
        return
    only(obj)
    mod = obj.modifiers.new('thin', 'DECIMATE')
    if keep_head:
        # The face carries the person: it gives up far fewer triangles than the clothes do.
        group = obj.vertex_groups.new(name='_thin')
        for v in obj.data.vertices:
            group.add([v.index], 0.12 if v.co.z > 1.49 and abs(v.co.x) < 0.13 else 1.0, 'REPLACE')
        mod.vertex_group = group.name
        mod.vertex_group_factor = 4.0
    mod.ratio = target / have
    while obj.modifiers[0] != mod:
        bpy.ops.object.modifier_move_up(modifier=mod.name)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    if keep_head:
        obj.vertex_groups.remove(obj.vertex_groups['_thin'])


def paint(obj, colour):
    me = obj.data
    while me.color_attributes:
        me.color_attributes.remove(me.color_attributes[0])
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attr.data.foreach_set('color', [c for _ in me.loops for c in (*srgb(colour), 1.0)])
    me.color_attributes.active_color = attr


def dress(obj, spec, skin, cloth):
    me = obj.data
    # Slots first: clearing them later would put every face back in slot 0.
    me.materials.clear()
    me.materials.append(skin)
    me.materials.append(cloth)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # Cut the surface where one garment ends and the next begins, so hems and cuffs are straight.
    for axis, values in (('z', spec['cuts']['z']), ('x', spec['cuts']['x'])):
        for value in values:
            for sign in ((1,) if axis == 'z' else (1, -1)):
                co = (0, 0, value) if axis == 'z' else (sign * value, 0, 0)
                no = (0, 0, 1) if axis == 'z' else (1, 0, 0)
                bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=co, plane_no=no, dist=1e-5)
    # Slanted edges (a neckline, a shawl): cut only the faces around them.
    for (x0, z0), (x1, z1) in spec['cuts'].get('lines', ()):
        lo_x, hi_x, lo_z, hi_z = min(x0, x1) - 0.06, max(x0, x1) + 0.06, min(z0, z1) - 0.06, max(z0, z1) + 0.06
        faces = [f for f in bm.faces if lo_x < f.calc_center_median().x < hi_x and lo_z < f.calc_center_median().z < hi_z]
        geom = {*faces, *(e for f in faces for e in f.edges), *(v for f in faces for v in f.verts)}
        bmesh.ops.bisect_plane(bm, geom=list(geom), plane_co=(x0, 0, z0), plane_no=Vector((z1 - z0, 0, x0 - x1)).normalized(), dist=1e-5)
    layer = bm.loops.layers.float_color.new('Col')
    stand, touching = {}, {}
    for face in bm.faces:
        g = spec['garment'](*face.calc_center_median())
        for v in face.verts:
            touching.setdefault(v, set()).add(g[0] if g else None)
        face.material_index = 1 if g else 0
        colour = (*srgb(g[0]), 1.0) if g else (1, 1, 1, 1)
        for loop in face.loops:
            loop[layer] = colour
        for v in face.verts:
            stand[v] = max(stand.get(v, 0.0), g[1] if g else 0.0)
    # Cloth does not follow every muscle: relax it, then stand it off the body.
    covered = [v for v, d in stand.items() if d > 0 and len(touching[v]) == 1 and v.co.z > 0.12]
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=covered, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    moves = {v: v.normal * d for v, d in stand.items() if d > 0}
    for v, move in moves.items():
        v.co += move
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.color_attributes.active_color = me.color_attributes['Col']


def bind(obj, arm, bone):
    obj.vertex_groups.clear()
    group = obj.vertex_groups.new(name=bone)
    group.add(range(len(obj.data.vertices)), 1.0, 'REPLACE')
    obj.parent = arm
    obj.modifiers.new('Armature', 'ARMATURE').object = arm


def mesh_object(name, verts, faces, colours):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attr.data.foreach_set('color', [c for p in me.polygons for _ in p.vertices for c in (*srgb(colours[p.index]), 1.0)])
    me.color_attributes.active_color = attr
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def topi(body, lite):
    """A dhaka topi: a soft cap, higher on one side, woven in diamonds."""
    top = max(v.co.z for v in body.data.vertices)
    crown = [v.co for v in body.data.vertices if top - 0.085 < v.co.z < top - 0.065]
    cx, cy = 0.0, sum(c.y for c in crown) / len(crown)
    rx = max(abs(c.x) for c in crown) + 0.014
    ry = (max(c.y for c in crown) - min(c.y for c in crown)) / 2 + 0.014
    sides, rings = (20, 4) if lite else (32, 6)
    weave = ('#8e1f1c', '#d9772a', '#1d1a18', '#efe3c8', '#8e1f1c', '#2d5b4c')
    verts, faces, colours = [], [], []
    for r in range(rings + 1):
        h = r / rings
        for s in range(sides):
            a = 2 * math.pi * s / sides
            height = 0.100 + 0.030 * math.cos(a - 0.5)
            pinch = 1 - 0.10 * h * h
            verts.append((cx + rx * pinch * math.cos(a), cy + ry * pinch * math.sin(a), top - 0.062 + h * height))
    for r in range(rings):
        for s in range(sides):
            faces.append((r * sides + s, r * sides + (s + 1) % sides, (r + 1) * sides + (s + 1) % sides, (r + 1) * sides + s))
            u = s % 8 if not lite else s % 5
            colours.append(weave[(abs(u - 3) + abs(r - rings // 2)) % len(weave)])
    verts.append((cx, cy, top + 0.047))
    for s in range(sides):
        faces.append((rings * sides + s, rings * sides + (s + 1) % sides, len(verts) - 1))
        colours.append('#8e1f1c')
    return mesh_object('topi', verts, faces, colours)


def tika(body, eyes):
    """A red dot between and a little above the brows, laid on the skin."""
    z = max(v.co.z for v in eyes.data.vertices) + 0.026
    near = [v.co for v in body.data.vertices if abs(v.co.x) < 0.012 and abs(v.co.z - z) < 0.012 and v.co.y < 0]
    y = min(c.y for c in near) - 0.0025
    n, r = 14, 0.0085
    verts = [(0, y, z)] + [(r * math.cos(2 * math.pi * k / n), y + 0.0006, z + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    faces = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    return mesh_object('tika', verts, faces, ['#c1121f'] * n)


def make(name, lite):
    spec = PEOPLE[name]
    tier = 1 if lite else 0
    objs = import_gltf(BODIES[spec['body']])
    arm = next(o for o in objs if o.type == 'ARMATURE')
    meshes = {o.name.split('.')[0].lower(): o for o in objs if o.type == 'MESH' and o.parent == arm}
    for o in objs:
        if o.type == 'MESH' and o.parent != arm:
            bpy.data.objects.remove(o, do_unlink=True)
    body = next(o for k, o in meshes.items() if 'superhero' in k)
    eyes, brows = meshes['eyes'], meshes['eyebrows']

    key = 'Male_Dark.png' if spec['body'] == 'male' else 'Female_Dark_BaseColor.png'
    skin = material(f'{name} skin', texture(f'T_Superhero_{key}', 256 if lite else 512), spec['skin'], 0.7)
    cloth = material(f'{name} cloth', rough=0.9)
    eye_mat = material(f'{name} eyes', texture('T_Eye_Brown.png', 64 if lite else 128), rough=0.35)

    # Thin first, dress second: hems cut into the light mesh stay straight.
    weld(body)
    decimate(body, BUDGET['body'][tier], keep_head=True)
    dress(body, spec, skin, cloth)
    decimate(eyes, BUDGET['eyes'][tier])
    eyes.data.materials.clear()
    eyes.data.materials.append(eye_mat)
    decimate(brows, BUDGET['brows'][tier])
    brows.data.materials.clear()
    brows.data.materials.append(cloth)
    paint(brows, spec['brows'])
    parts = [eyes, brows]

    for file, colour in spec['hair']:
        extra = import_gltf(f'{file}.gltf')
        hair = next(o for o in extra if o.type == 'MESH' and o.parent and o.parent.type == 'ARMATURE')
        world = hair.matrix_world.copy()
        hair.parent = None
        hair.matrix_world = world
        for o in extra:
            if o != hair:
                bpy.data.objects.remove(o, do_unlink=True)
        only(hair)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        hair.modifiers.clear()
        decimate(hair, BUDGET['hair'][tier])
        hair.data.materials.clear()
        hair.data.materials.append(cloth)
        paint(hair, colour)
        bind(hair, arm, 'Head')
        parts.append(hair)
    if spec.get('topi'):
        hat = topi(body, lite)
        hat.data.materials.append(cloth)
        bind(hat, arm, 'Head')
        parts.append(hat)
    if spec.get('tika'):
        dot = tika(body, eyes)
        dot.data.materials.append(cloth)
        bind(dot, arm, 'Head')
        parts.append(dot)

    only(body)
    for p in parts:
        for attr in [a for a in p.data.color_attributes if a.name != 'Col']:
            p.data.color_attributes.remove(attr)
        if 'Col' not in p.data.color_attributes:
            paint(p, '#ffffff')
        if not p.data.uv_layers:
            p.data.uv_layers.new(name=body.data.uv_layers[0].name)
        else:
            p.data.uv_layers[0].name = body.data.uv_layers[0].name
        p.select_set(True)
    bpy.ops.object.join()
    body.name = body.data.name = name
    arm.name = f'{name}_rig'
    arm.scale = (spec['height'],) * 3
    return arm, body


def export(path, objects, animations=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_cameras=False, export_lights=False, export_animations=animations,
                              export_animation_mode='ACTIONS', export_image_format='AUTO', export_tangents=False,
                              export_normals=True, export_skins=True, export_morph=False)


def build():
    RAW.mkdir(parents=True, exist_ok=True)
    for lite in (False, True):
        for name in PEOPLE:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            arm, body = make(name, lite)
            print(f'{name}{"@lite" if lite else ""}: {triangles(body)} triangles')
            export(RAW / f'{name}{"@lite" if lite else ""}.glb', [arm, body])
    # The two clips on their own, for all three to share: joint rotations, and the hips' travel.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = import_gltf('UAL1_Standard.glb')
    arm = next(o for o in objs if o.type == 'ARMATURE')
    for o in objs:
        if o != arm:
            bpy.data.objects.remove(o, do_unlink=True)
    if arm.animation_data:
        for track in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(track)
        arm.animation_data.action = None
    kept = []
    for action in list(bpy.data.actions):
        clip = next((c for c in CLIPS if action.name == c or action.name.startswith(c + '_Armature')), None)
        if not clip:
            bpy.data.actions.remove(action)
            continue
        action.name = clip
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in list(bag.fcurves):
                        rotation = curve.data_path.endswith('rotation_quaternion')
                        hips = curve.data_path == 'pose.bones["pelvis"].location'
                        if not (rotation or hips):
                            bag.fcurves.remove(curve)
        kept.append(action)
    assert len(kept) == len(CLIPS), [a.name for a in bpy.data.actions]
    arm.animation_data_create()
    for action in kept:
        track = arm.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, int(action.frame_range[0]), action)
    export(RAW / 'clips.glb', [arm], animations=True)


def preview(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = []
    for i, name in enumerate(PEOPLE):
        arm, body = make(name, False)
        arm.location.x = i * 0.85
        for side, sign in (('l', 1), ('r', -1)):  # arms down, so the three fit side by side
            bone = arm.pose.bones[f'upperarm_{side}']
            bone.rotation_mode = 'XYZ'
            bone.rotation_euler = (0, 0, math.radians(-72 * sign))
        made.append(arm)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.60, 0.66, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3
    sun.rotation_euler = (math.radians(55), 0, math.radians(-30))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    for suffix, z, scale, w, h in (('', 0.93, 2.75, 1200, 860), ('-faces', 1.62, 2.55, 1400, 330)):
        cam.location = (0.85, -5, z)
        cam.rotation_euler = (math.pi / 2, 0, 0)
        cam.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = out.replace('.png', f'{suffix}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    build() if args[0] == 'build' else preview(args[1])

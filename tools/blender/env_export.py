#!/usr/bin/env python3
"""Bake and export public/models/env/{cave,valley,gallery,props,workshop,chamber}.glb (raw; build_env.sh compresses them).

    blender -b --factory-startup --python tools/blender/env_export.py -- valley|cave|gallery|props|workshop|chamber
"""

from __future__ import annotations

import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_bake as B  # noqa: E402
import env_cave  # noqa: E402
import env_chamber  # noqa: E402
import env_common as E  # noqa: E402
import env_finale  # noqa: E402
import env_gallery  # noqa: E402
import env_horizon  # noqa: E402
import env_props  # noqa: E402
import env_valley  # noqa: E402
import env_workshop  # noqa: E402


def meshes() -> list:
    return [o for o in bpy.context.scene.collection.objects if o.type == "MESH"]


def swap(prototypes: dict) -> None:
    """Replace the materials of every instanced prototype mesh with its portable web material."""
    for data in {o.data for o in meshes()}:
        for i, mat in enumerate(data.materials):
            if mat and mat.name in prototypes:
                data.materials[i] = prototypes[mat.name]


def anchors(stops: dict, extra: dict) -> list:
    made = []
    for name, (position, target) in stops.items():
        made += [B.anchor(f"cam_{name}", position), B.anchor(f"cam_{name}_target", target)]
    made += [B.anchor(name, point) for name, point in extra.items()]
    return made


def flat_lit(source: str, color) -> bpy.types.Material:
    return B.simple_material(f"LIT_{source}", color=color)


def rock_material(prefix: str, tint) -> dict:
    """Portable material for each decimated scanned rock: its own texture at 512 px."""
    out = {}
    for mat in list(bpy.data.materials):
        if mat.name.startswith(prefix) and mat.use_nodes:
            tex = next((n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and n.name != "bake_target"), None)
            if tex:
                img = B.downscale(tex.image, 512, f"{prefix}_albedo", tint)
                out[mat.name] = B.simple_material(f"LIT_{mat.name}", img, double=False)
    return out


def haze_hex(linear) -> None:
    """Print the horizon haze as the browser will see it, for the scene's fog colour."""
    img = bpy.data.images.new("haze", 4, 4, alpha=True, float_buffer=True)
    img.pixels.foreach_set([c for _ in range(16) for c in (*linear, 1.0)])
    rgb = B.pixels(B.tonemap(img, E.OUT / "haze.png", denoise=False))[0, 0, :3]
    B.log("haze #" + "".join(f"{round(float(c) * 255):02x}" for c in rgb))


def build_valley() -> list:
    env_valley.WEB = True
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.15)
    env_valley.light()
    m, groups = env_valley.build()
    viewers = [E.blender(env_valley.VIEWS[v][0]) for v in ("hero", "terrace")]
    baked_sets = [groups["terrain"], groups["houses"], groups["land"]]
    B.drop_undersides(groups["houses"])
    baked = [B.bake("valley_terrain", baked_sets[0], 2048, viewers, 5.0, 13.0),
             B.bake("valley_houses", baked_sets[1], 2048, viewers, 4.0, 18.0, margin=0.0006),
             B.bake("valley_land", baked_sets[2], 2048, viewers, 40.0, 120.0, uv=env_valley.land_uv)]
    for obj in baked:
        B.finalize(obj)

    web = {"pine_needles": B.simple_material("FOLIAGE_needles", B.needle_card(), alpha=True),
           "pine_bark": B.simple_material("LIT_bark", B.downscale(E.image("pine_bark_diff.jpg"), 256, "bark", (0.7, 0.55, 0.45))),
           "paddy_blades": flat_lit("paddy", (0.16, 0.24, 0.04)),
           "moss_blades": flat_lit("moss", (0.09, 0.15, 0.03)),
           "dry_blades": flat_lit("dry", (0.32, 0.25, 0.08)),
           "millet_blades": flat_lit("millet", (0.55, 0.32, 0.06)),
           "rhododendron_bloom": flat_lit("bloom", (0.55, 0.015, 0.03))}
    for i in range(3):
        card = B.impostor_card(E.OUT / f"impostor_{i}.exr", f"impostor_{i}_card")
        web[f"impostor_{i}"] = B.simple_material(f"FOLIAGE_impostor_{i}", card, alpha=True)
    web.update(rock_material("rock_moss_set_01", (0.9, 0.86, 0.76)))
    swap(web)

    sky = B.sky_dome("valley_sky")
    haze_hex(E.HAZE["color"])
    extra = anchors(
        {"valley": env_valley.VIEWS["hero"], "terrace": env_valley.VIEWS["terrace"]},
        {"anchor_trail_1": (-1.7, 0.0, 1.2), "anchor_trail_2": (1.8, 0.0, -1.8), "anchor_terrace": (0.0, 0.89, -13.8),
         "anchor_kiri_valley": (0.5, 0.45, -0.6), "anchor_kiri_terrace": (-1.05, 1.3, -12.9)},
    )
    return meshes() + extra if sky else []


def build_cave() -> list:
    env_cave.WEB = True
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.25)
    env_cave.light()
    m, parts = env_cave.build()
    viewers = [E.blender(p) for p, _ in env_cave.VIEWS.values()]
    baked = [B.bake("cave_shell", parts["shell"], 2048, viewers, 3.0, 11.0),
             B.bake("cave_ground", parts["floor"] + parts["boulders"] + parts["cairn"],
                    2048, viewers, 3.0, 8.0)]
    for obj in baked:
        B.finalize(obj)

    web = {"mouth_grass": flat_lit("grass", (0.14, 0.2, 0.03)), "mouth_straw": flat_lit("straw", (0.42, 0.26, 0.05)),
           "signal_red": B.simple_material("LIT_signal", color=(0.8, 0.01, 0.005))}
    web.update(rock_material("rock_moss_set_01", (0.5, 0.45, 0.4)))
    swap(web)

    card = parts["vista"][0]
    picture = bpy.data.images.load(str(E.OUT / "vista.exr"), check_existing=True)
    picture = B.tonemap(picture, E.OUT / "cave_vista.png", denoise=False, tint=(0.975, 0.92, 0.856), size=(1280, 720))
    card.data.materials[0] = B.simple_material("BAKED_cave_vista", picture)
    sky = B.sky_dome("cave_sky")
    extra = anchors(
        {"mouth": env_cave.VIEWS["hero"], "signal": env_cave.VIEWS["signal"]},
        {"anchor_kiri_mouth": (0.9, 0.62, -1.4), "anchor_kiri_signal": (0.9, 0.62, -1.4),
         "anchor_signal": (2.4, 1.35, -2.6)},
    )
    return meshes() + extra if sky else []


def build_gallery() -> list:
    B.BAKE_SAMPLES = 48
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.75)
    m, groups = env_gallery.build()
    table = env_gallery.stops()
    viewers = [E.blender(p) for p, _ in table]
    clear = [o for o in meshes() if o.active_material.name in {"gallery_glass", "lens_glass", "pet_shell"}]
    grout = [o for o in meshes() if o.active_material.name == "grout"]
    opaque = {name: [o for o in objects if o not in clear and o not in grout] for name, objects in groups.items()}
    B.drop_undersides([o for o in opaque["floor"] if o.name.startswith("floor_")])
    baked = [B.bake("gallery_floor", opaque["floor"], 2048, viewers, 3.0, 4.5, margin=0.001),
             B.bake("gallery_hall", opaque["hall"], 2048, viewers, 3.0, 4.5, margin=0.0006),
             B.bake("gallery_vault", opaque["vault"], 1024, viewers, 5.0, 7.0),
             B.bake("gallery_exhibits", opaque["exhibits"], 2048, viewers, 1.6, 2.8, margin=0.0006)]
    for obj in baked:
        B.finalize(obj)
    web = {"grout": B.simple_material("UNLIT_grout", color=(0.006, 0.0055, 0.005)),
           "gallery_glass": B.simple_material("GLASS_case", color=(0.55, 0.7, 0.8)),
           "lens_glass": B.simple_material("GLASS_lens", color=(0.6, 0.75, 0.85)),
           "pet_shell": B.simple_material("GLASS_pet", color=(0.42, 0.68, 0.95), double=False)}
    swap(web)

    sky = B.sky_dome("gallery_sky")
    extra = anchors({f"gallery_{n}": shot for n, shot in enumerate(table)},
                    {f"anchor_kiri_gallery_{n}": env_gallery.kiri_spot(n) for n in range(len(table))})
    for i, slug in enumerate(env_gallery.SLUGS):
        side, y = env_gallery.bay(i)
        extra.append(B.anchor(f"anchor_exhibit_{slug}", env_gallery.three(side * 2.75, y, env_gallery.PLINTH)))
    return meshes() + extra if sky else []


def build_props() -> list:
    B.BAKE_SAMPLES = 64
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.15)
    m = env_props.materials()
    gap = env_props.SPACING
    lights = env_props.valley_light()
    env_props.ground(m)
    parts = {"prop_marker": env_props.marker(m, Vector((0, 0, 0))),
             "prop_telescope": env_props.telescope(m, Vector((gap, 0, 0)))}
    body, core = env_props.lantern(m, Vector((gap * 2, 0, 0)))
    viewers = [Vector((0, -4, 2)), Vector((gap, -4, 2)), Vector((gap * 2, -2, 1))]
    out = [B.bake(name, objects, 1024, viewers, 50.0, 4.0, margin=0.003) for name, objects in parts.items()]
    for obj in lights:
        bpy.data.objects.remove(obj)
    env_props.cave_light(Vector((gap * 2, 0, 0)))
    bpy.context.scene.view_settings.exposure = 0.25
    out.append(B.bake("prop_lantern", body, 1024, viewers, 50.0, 4.0, margin=0.003))
    for obj in out:
        B.finalize(obj)
    glow = B.join("prop_lantern_core", core)
    glow.data.materials.clear()
    glow.data.materials.append(B.simple_material("LIT_signal_core", color=env_props.SIGNAL))
    # every prop goes back to the origin: the web code places it
    for obj, at in zip(out + [glow], (0, gap, gap * 2, gap * 2)):
        obj.data.transform(Matrix.Translation((-at, 0, 0)))
    return out + [glow]


def build_workshop() -> list:
    B.BAKE_SAMPLES = 48
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.6)
    m, groups = env_workshop.build()
    table = env_workshop.stops()
    viewers = [E.blender(p) for p, _ in table]
    B.drop_undersides([o for o in groups["room"] if o.name.startswith("room_floor_plank")])
    baked = [B.bake("workshop_room", groups["room"], 2048, viewers, 3.0, 4.0, margin=0.001),
             B.bake("workshop_furniture", groups["furniture"], 2048, viewers, 2.0, 3.0, margin=0.0005),
             B.bake("workshop_objects", groups["objects"], 2048, viewers, 1.6, 2.8, margin=0.0005)]
    for obj in baked:
        B.finalize(obj)
    return meshes() + anchors({f"workshop_{n}": shot for n, shot in enumerate(table)}, env_workshop.anchor_points())


def build_chamber() -> list:
    B.BAKE_SAMPLES = 48
    E.reset(1920, B.BAKE_SAMPLES, exposure=0.4)
    m, groups = env_chamber.build()
    table = env_chamber.stops()
    viewers = [E.blender(p) for p, _ in table]
    baked = [B.bake("chamber_floor", groups["floor"], 2048, viewers, 3.0, 4.5, margin=0.001),
             B.bake("chamber_shell", groups["shell"], 1024, viewers, 5.0, 8.0),
             B.bake("chamber_forms", groups["forms"], 1024, viewers, 2.0, 5.0, margin=0.001)]
    for obj in baked:
        B.finalize(obj)
    return meshes() + anchors({f"chamber_{n}": shot for n, shot in enumerate(table)}, env_chamber.anchor_points())


def outdoor_web(needle_tint, rock_tint) -> dict:
    """Portable materials for the instanced pines, tufts and rocks of an outdoor scene."""
    web = {"pine_needles": B.simple_material("FOLIAGE_needles", B.needle_card(needle_tint), alpha=True),
           "pine_bark": B.simple_material("LIT_bark", B.downscale(E.image("pine_bark_diff.jpg"), 256, "bark", (0.7, 0.55, 0.45))),
           "moss_blades": flat_lit("moss", (0.09, 0.15, 0.04)),
           "dry_blades": flat_lit("dry", (0.32, 0.25, 0.08))}
    for i in range(3):
        card = B.impostor_card(E.OUT / f"impostor_{i}.exr", f"impostor_{i}_card")
        web[f"impostor_{i}"] = B.simple_material(f"FOLIAGE_impostor_{i}", card, alpha=True)
    web.update(rock_material("rock_moss_set_01", rock_tint))
    return web


def outdoor_finish(module, name: str) -> list:
    swap_to = outdoor_web((0.8, 0.9, 0.72), (0.85, 0.78, 0.7))
    swap(swap_to)
    sky = B.sky_dome(f"{name}_sky")
    haze_hex(E.HAZE["color"])
    extra = anchors({f"{name}_{n}": shot for n, shot in enumerate(module.VIEWS.values())},
                    {f"anchor_kiri_{name}_{n}": point for n, point in enumerate(module.KIRI)})
    return meshes() + extra if sky else []


def build_horizon() -> list:
    E.reset(1920, B.BAKE_SAMPLES, exposure=env_horizon.EXPOSURE)
    m, groups = env_horizon.build()
    viewers = [E.blender(p) for p, _ in env_horizon.VIEWS.values()]
    B.drop_undersides(groups["shore"][1:])
    baked = [B.bake("horizon_shore", groups["shore"], 2048, viewers, 4.0, 7.0, margin=0.001),
             B.bake("horizon_land", groups["land"], 2048, viewers, 40.0, 120.0, uv=env_valley.land_uv)]
    for obj in baked:
        B.finalize(obj)
    # The browser mirrors the scene under a see-through lake, so nothing may lie hidden below the water.
    for obj in baked:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < -0.15 for v in f.verts)], context="FACES")
        bm.to_mesh(obj.data)
        bm.free()
    water = groups["water"][0]
    water.data.materials[0] = B.simple_material("UNLIT_water", color=(0.014, 0.014, 0.036))
    return outdoor_finish(env_horizon, "horizon")


def build_finale() -> list:
    E.reset(1920, B.BAKE_SAMPLES, exposure=env_finale.EXPOSURE)
    m, groups = env_finale.build()
    viewers = [E.blender(p) for p, _ in env_finale.VIEWS.values()]
    B.drop_undersides([o for o in groups["pavilion"] if o.active_material.name == "plinth_stone"])
    baked = [B.bake("finale_pavilion", groups["pavilion"], 2048, viewers, 3.0, 6.0, margin=0.0006),
             B.bake("finale_ridge", groups["ridge"], 1024, viewers, 6.0, 9.0),
             B.bake("finale_land", groups["land"], 2048, viewers, 40.0, 120.0, uv=env_valley.land_uv)]
    for obj in baked:
        B.finalize(obj)
    return outdoor_finish(env_finale, "finale")


def main() -> None:
    name = sys.argv[sys.argv.index("--") + 1]
    objects = {"valley": build_valley, "cave": build_cave, "gallery": build_gallery, "props": build_props,
               "workshop": build_workshop, "chamber": build_chamber,
               "horizon": build_horizon, "finale": build_finale}[name]()
    B.export(E.OUT / f"{name}.raw.glb", objects)


if __name__ == "__main__":
    main()

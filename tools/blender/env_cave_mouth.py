#!/usr/bin/env python3
"""The landing hero's foreground: the cave of env_cave.py seen from inside, with nothing beyond its mouth.

Rendered on a transparent film. The page draws it over a frame captured from world2 (the village gate and the range),
so what shows through the mouth is the world a visitor walks into.

    blender -b --python tools/blender/env_cave_mouth.py -- --views desktop,phone --samples 96
"""

from __future__ import annotations

import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_cave as C  # noqa: E402
import env_common as E  # noqa: E402

# name: (width, height, camera position, target, lens, shift_x, shift_y); positions are y-up, as in env_cave.VIEWS.
VIEWS = {
    "desktop": (1920, 960, (-0.2, 2.1, 6.4), (0.2, 1.25, -7.0), 25, 0.0, -0.045),
    "phone": (750, 1250, (0.1, 2.05, 6.2), (0.2, 1.3, -7.0), 29, 0.0, 0.0),
}


def main():
    args = E.arguments()
    scale = args.width / 1920
    E.reset(args.width, args.samples, exposure=0.1)
    C.light()
    m = C.make_materials()
    C.shell(m["rock"])
    C.floor(m["ground"])
    parts = C.rocks_and_plants(m)
    for obj in [*parts["cairn"], *parts["beacon"], bpy.data.objects["signal_glow"]]:
        bpy.data.objects.remove(obj)
    scene = bpy.context.scene
    scene.render.film_transparent = True
    E.OUT.mkdir(exist_ok=True)
    for view in args.views.split(","):
        width, height, position, target, lens, sx, sy = VIEWS[view]
        E.camera(E.blender(position), E.blender(target), lens)
        cam = scene.camera.data
        cam.sensor_fit = "HORIZONTAL" if width > height else "VERTICAL"
        cam.shift_x, cam.shift_y = sx, sy
        scene.render.resolution_x, scene.render.resolution_y = round(width * scale), round(height * scale)
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.filepath = str(E.OUT / f"cave-mouth-{view}{args.tag}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()

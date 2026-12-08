#!/usr/bin/env python3
"""The Gallery: an exhibition hall carved into the same mountain as the cave, with six project bays.

No lettering anywhere: every exhibit is a model, and names and status live in the HTML.

    blender -b --factory-startup --python tools/blender/env_gallery.py -- --width 1280 --samples 48 \
        --views hall,buildmypc --tag=-r1
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import env_common as E  # noqa: E402

RNG = random.Random(2718)
SLUGS = ["buildmypc", "lamjung-drop", "shopit-nepal", "ird-coupon-checker", "face-attendance-prototype",
         "ml-data-experiments"]

HALF = 4.3                     # half width of the hall
WALL = 3.3                     # springing height of the rock vault
APEX = 5.6
Y0, Y1 = -9.0, 20.0            # Blender y runs into the hall (three.js -z)
PLINTH = 0.86                  # top of the plinths
SKYLIGHTS = [(1.6, 4.4), (9.6, 12.4)]


def bay(i: int) -> tuple[float, float]:
    """(side, y) of bay i: the walk alternates left and right."""
    return (-1.0 if i % 2 == 0 else 1.0), 1.2 + 2.8 * i


def three(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Blender Z-up -> three.js Y-up."""
    return (round(x, 3), round(z, 3), round(-y, 3))


def stops() -> list[tuple[tuple, tuple]]:
    """Camera (position, target) in three.js space: the establishing view, then one per bay."""
    out = [(three(0.0, -6.6, 2.35), three(0.0, 6.0, 1.35))]
    for i in range(6):
        side, y = bay(i)
        out.append((three(side * 0.25, y - 1.9, 2.05), three(side * 2.72, y + 0.02, 1.24)))
    return out


def facing(i: int) -> float:
    """Yaw that turns an exhibit's front (-Y) towards its camera stop."""
    side, y = bay(i)
    dx, dy = side * 0.25 - side * 2.75, -1.9
    return math.atan2(dx, -dy) * 0.8


# --------------------------------------------------------------------------------------- shapes

class Shapes(E.Builder):
    """E.Builder plus the round things the exhibits need. Everything goes through one placement matrix."""

    def __init__(self, matrix: Matrix | None = None):
        super().__init__()
        self.matrix = matrix or Matrix.Identity(4)

    def cube(self, mat, center, size, turn=(0.0, 0.0, 0.0), jitter=0.0):
        rotation = Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        self.box(mat, center, size, self.matrix, jitter, RNG, rotation)

    def poly(self, mat, points, faces):
        self.add(mat, [self.matrix @ Vector(p) for p in points], faces)

    def lathe(self, mat, profile, center=(0, 0, 0), segments=24, turn: Matrix | None = None):
        """Surface of revolution; profile is [(radius, height), ...] from bottom to top."""
        local = Matrix.Translation(center) @ (turn or Matrix.Identity(4))
        points, faces = [], []
        for r, z in profile:
            for i in range(segments):
                a = math.tau * i / segments
                points.append(local @ Vector((r * math.cos(a), r * math.sin(a), z)))
        for j in range(len(profile) - 1):
            for i in range(segments):
                a, b = j * segments + i, j * segments + (i + 1) % segments
                faces.append((a, b, b + segments, a + segments))
        self.poly(mat, points, faces)

    def rod(self, mat, a, b, radius, segments=10):
        a, b = Vector(a), Vector(b)
        turn = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        self.lathe(mat, [(0.0, 0.0), (radius, 0.0), (radius, (b - a).length), (0.0, (b - a).length)], a, segments, turn)

    def wire(self, mat, points, radius, segments=8):
        for a, b in zip(points, points[1:]):
            self.rod(mat, a, b, radius, segments)

    def ball(self, mat, center, radius, segments=12, squash=1.0):
        rings = max(5, segments // 2 + 1)
        profile = [(radius * math.sin(math.pi * k / rings), -radius * squash * math.cos(math.pi * k / rings))
                   for k in range(rings + 1)]
        self.lathe(mat, profile, center, segments)

    def ring(self, mat, center, radius, thickness, turn: Matrix | None = None, segments=40):
        local = Matrix.Translation(center) @ (turn or Matrix.Identity(4))
        points = [local @ Vector((radius * math.cos(math.tau * i / segments), 0.0,
                                  radius * math.sin(math.tau * i / segments))) for i in range(segments + 1)]
        self.wire(mat, points, thickness)

    def finish(self, prefix: str) -> list:
        made = self.build(prefix)
        for obj in made:
            obj.data.shade_smooth()
            obj.data.set_sharp_from_angle(angle=math.radians(40))
        return made


# --------------------------------------------------------------------------------------- materials

def wood(name, tint, metres=1.3, roughness=0.5):
    g = E.Graph(name)
    color = g.box_texture("weathered_brown_planks_diff.jpg", metres)
    color = g.mix(1.0, color, tint, "MULTIPLY")
    return g.finish(g.principled(color, roughness, g.luminance(color), 0.5, 0.02), haze=False)


def stone(name, texture, tint, metres, roughness=0.85, bump=0.8, saturation=0.8):
    g = E.Graph(name)
    color = g.box_texture(texture, metres)
    color = g.node("ShaderNodeHueSaturation", {"Color": color, "Saturation": saturation}).outputs[0]
    color = g.mix(1.0, color, tint, "MULTIPLY")
    color = g.mix(g.ramp(g.noise(0.45, 4.0), 0.42, 0.66), color, g.mix(1.0, color, (1.4, 1.1, 0.8), "MULTIPLY"))
    return g.finish(g.principled(color, roughness, g.luminance(color), bump, 0.05), haze=False)


def paint(name, color, roughness=0.55, metallic=0.0, emission=0.0):
    g = E.Graph(name)
    extra = {"Metallic": metallic, "Specular IOR Level": 0.5}
    if emission:
        extra.update({"Emission Color": (*color, 1.0), "Emission Strength": emission})
    return g.finish(g.principled((*color, 1.0), roughness, **extra), haze=False)


def glass(name, opacity=0.08, tint=(0.75, 0.88, 0.95)):
    """Thin clear sheet. Exported as GLASS_*: a transparent material in the browser, never baked."""
    g = E.Graph(name)
    clear = g.node("ShaderNodeBsdfTransparent").outputs[0]
    shine = g.node("ShaderNodeBsdfGlossy", {"Color": (*tint, 1.0), "Roughness": 0.05}).outputs[0]
    mat = g.finish(g.node("ShaderNodeMixShader", {0: opacity, 1: clear, 2: shine}).outputs[0], haze=False)
    return mat


def make_materials() -> dict:
    return {
        "wall": stone("gallery_wall", "rustic_stone_wall_02_diff.jpg", (0.75, 0.68, 0.6), 2.6),
        "rock": stone("gallery_rock", "rock_face_03_diff.jpg", (0.72, 0.66, 0.6), 3.4, 0.85, 1.0),
        "slate": [stone(f"slate_{i}", "rock_face_03_diff.jpg", tint, 2.2 + i * 0.4, 0.3, 0.12, 0.25)
                  for i, tint in enumerate([(0.22, 0.24, 0.27), (0.28, 0.28, 0.29), (0.19, 0.2, 0.22)])],
        "grout": paint("grout", (0.012, 0.011, 0.01), 0.9),
        "plinth": stone("plinth_stone", "rock_face_03_diff.jpg", (1.5, 1.38, 1.22), 1.6, 0.6, 0.25, 0.3),
        "timber": wood("sal_timber", (0.62, 0.34, 0.2)),
        "carved": wood("carved_timber", (0.95, 0.52, 0.28), 0.9, 0.42),
        "shadow": wood("niche_back", (0.2, 0.13, 0.1), 1.8, 0.8),
        "brass": paint("brass", (0.62, 0.4, 0.14), 0.32, 1.0),
        "copper": paint("copper", (0.68, 0.28, 0.14), 0.35, 1.0),
        "steel": paint("steel", (0.42, 0.44, 0.47), 0.34, 1.0),
        "dark": paint("dark_plastic", (0.014, 0.015, 0.018), 0.42),
        "black": paint("matte_black", (0.006, 0.006, 0.007), 0.65),
        "pcb": paint("pcb", (0.006, 0.05, 0.042), 0.4),
        "gold": paint("contacts", (0.8, 0.55, 0.18), 0.3, 1.0),
        "led": paint("led_teal", (0.05, 0.8, 0.75), 0.4, 0.0, 2.2),
        "water": paint("jar_blue", (0.08, 0.34, 0.6), 0.16),
        "waterlight": paint("jar_shoulder", (0.38, 0.64, 0.8), 0.14),
        "cap": paint("jar_cap", (0.02, 0.09, 0.3), 0.35),
        "hill0": paint("hill_far", (0.13, 0.22, 0.33), 0.85),
        "hill1": paint("hill_mid", (0.05, 0.17, 0.12), 0.85),
        "hill2": paint("hill_near", (0.09, 0.2, 0.045), 0.85),
        "snow": paint("snow", (0.8, 0.82, 0.86), 0.6),
        "crimson": paint("cloth_crimson", (0.38, 0.02, 0.025), 0.9),
        "cream": paint("cloth_cream", (0.72, 0.6, 0.4), 0.9),
        "jute": paint("jute", (0.33, 0.22, 0.09), 0.95),
        "tomato": paint("tomato", (0.55, 0.03, 0.012), 0.35),
        "orange": paint("orange", (0.8, 0.28, 0.01), 0.5),
        "leaf": paint("leafy", (0.07, 0.24, 0.025), 0.7),
        "aubergine": paint("aubergine", (0.07, 0.012, 0.09), 0.3),
        "grain": paint("grain", (0.65, 0.45, 0.13), 0.8),
        "paper": paint("paper", (0.78, 0.76, 0.7), 0.85),
        "ink": paint("ink_grey", (0.07, 0.07, 0.075), 0.8),
        "screen": paint("screen", (0.35, 0.45, 0.55), 0.2, 0.0, 0.55),
        "teal": paint("data_teal", (0.015, 0.3, 0.32), 0.3),
        "amber": paint("data_amber", (0.85, 0.34, 0.02), 0.3),
        "ivory": paint("data_ivory", (0.7, 0.66, 0.56), 0.4),
        "glass": glass("gallery_glass"),
        "lens": glass("lens_glass", 0.07),
        "lamp": paint("lamp_glow", (1.0, 0.62, 0.3), 0.5, 0.0, 9.0),
    }


# --------------------------------------------------------------------------------------- architecture

def floor(b: Shapes, m) -> None:
    b.cube(m["grout"], (0, (Y0 + Y1) / 2, -0.09), (HALF * 2 + 0.4, Y1 - Y0, 0.1))
    y, row = Y0, 0
    while y < Y1:
        depth = RNG.choice((0.8, 1.0, 1.2))
        x = -HALF
        while x < HALF - 0.05:
            width = min(RNG.choice((0.9, 1.2, 1.5, 1.8)), HALF - x)
            b.cube(RNG.choice(m["slate"]), (x + width / 2, y + depth / 2, -0.04 + RNG.uniform(-0.002, 0.002)),
                   (width - 0.014, depth - 0.014, 0.08))
            x += width
        y += depth
        row += 1
    # A brass inlay leads the eye down the walk.
    for x in (-0.72, 0.72):
        b.cube(m["brass"], (x, (Y0 + Y1) / 2, 0.002), (0.035, Y1 - Y0, 0.006))


def vault_point(x_frac: float, y: float) -> Vector:
    """x_frac in [0, 1] sweeps the arch from the left springing to the right one."""
    a = math.pi * (1.0 - x_frac)
    c, s = math.cos(a), math.sin(a)
    p = Vector(((HALF + 0.35) * math.copysign(abs(c) ** 0.8, c), y, WALL - 0.15 + (APEX - WALL) * abs(s) ** 0.85))
    relief = 0.24 * E.fbm(p, 0.55, 3) + 0.07 * E.fbm(p, 2.2, 3)
    chisel = 0.09 * math.floor(E.fbm(p, 1.3, 2) * 4) / 4
    return p + Vector((c * 0.5, 0, s)) * (relief + chisel)


def vault(m) -> list:
    across, deep = 64, 180
    verts, faces = [], []
    ys = [Y0 + (Y1 - Y0) * j / deep for j in range(deep + 1)]
    for y in ys:
        verts += [vault_point(i / across, y) for i in range(across + 1)]
    for j in range(deep):
        mid = (ys[j] + ys[j + 1]) / 2
        for i in range(across):
            if any(a < mid < b for a, b in SKYLIGHTS) and 0.43 < (i + 0.5) / across < 0.57:
                continue
            v = j * (across + 1) + i
            faces.append((v, v + 1, v + across + 2, v + across + 1))   # normals look down into the hall
    return [E.mesh_object("gallery_vault", verts, faces, m["rock"])]


def skylights(b: Shapes, m) -> None:
    for a, z in SKYLIGHTS:
        mid, half_x = (a + z) / 2, 1.2
        for side in (-1, 1):
            b.cube(m["timber"], (side * half_x, mid, APEX - 0.02), (0.24, z - a + 0.35, 0.34))
            b.cube(m["rock"], (side * (half_x + 0.22), mid, APEX + 0.75), (0.24, z - a + 0.4, 1.3))
        for y in (a, z):
            b.cube(m["timber"], (0, y, APEX - 0.02), (half_x * 2 + 0.2, 0.24, 0.34))
            b.cube(m["rock"], (0, y + (0.2 if y == z else -0.2), APEX + 0.75), (half_x * 2 + 0.6, 0.2, 1.3))
        for k in range(1, 4):
            b.cube(m["carved"], (0, a + (z - a) * k / 4, APEX + 0.02), (half_x * 2, 0.08, 0.1))
        b.cube(m["carved"], (0, mid, APEX + 0.04), (0.08, z - a, 0.08))


def capital(b: Shapes, m, x, y, top, along_y=True) -> None:
    """A stepped bracket capital, the Newari and Gurung timber habit, kept plain."""
    for k, (reach, height) in enumerate([(0.3, 0.09), (0.46, 0.08), (0.66, 0.1)]):
        size = (0.26 + 0.03 * k, reach, height) if along_y else (reach, 0.26 + 0.03 * k, height)
        b.cube(m["carved"] if k % 2 == 0 else m["timber"], (x, y, top - 0.26 + 0.09 * k), size)


def post(b: Shapes, m, x, y, top) -> None:
    b.cube(m["plinth"], (x, y, 0.11), (0.38, 0.38, 0.22))
    b.cube(m["timber"], (x, y, top / 2 + 0.05), (0.23, 0.23, top - 0.1))
    for z, r in [(0.36, 0.16), (0.46, 0.14), (top - 0.5, 0.15), (top - 0.4, 0.17)]:
        b.lathe(m["carved"], [(0, -0.035), (r, -0.035), (r + 0.015, 0), (r, 0.035), (0, 0.035)], (x, y, z), 8)
    # carved lozenges down the face turned to the hall
    inward = -math.copysign(1.0, x)
    for k in range(4):
        b.cube(m["carved"], (x + inward * 0.118, y, 0.85 + 0.34 * k), (0.02, 0.1, 0.1), (math.pi / 4, 0, 0))


def lattice(b: Shapes, m, x, y, z, width, height, step=0.19) -> None:
    """A diagonal timber lattice in a frame (a nod to the tiki-jhya window), in the plane x = const."""
    n = int((width + height) / step)
    for k in range(1, n):
        d = -width / 2 - height / 2 + k * step
        for slope in (-1, 1):
            u0, u1 = max(-width / 2, d - height / 2), min(width / 2, d + height / 2)
            if u1 - u0 < 0.05:
                continue
            length = (u1 - u0) * math.sqrt(2)
            u = (u0 + u1) / 2
            b.cube(m["carved"], (x, y + u, z + slope * (u - d)), (0.035, length, 0.032), (slope * math.pi / 4, 0, 0))
    for dz in (-height / 2, height / 2):
        b.cube(m["timber"], (x, y, z + dz), (0.09, width + 0.12, 0.09))
    for dy in (-width / 2, width / 2):
        b.cube(m["timber"], (x, y + dy, z), (0.09, 0.09, height))


def walls(b: Shapes, m) -> None:
    for side in (-1, 1):
        b.cube(m["wall"], (side * (HALF + 0.25), (Y0 + Y1) / 2, WALL / 2), (0.5, Y1 - Y0, WALL))
        b.cube(m["timber"], (side * (HALF - 0.04), (Y0 + Y1) / 2, WALL - 0.02), (0.2, Y1 - Y0, 0.22))
        b.cube(m["plinth"], (side * (HALF - 0.03), (Y0 + Y1) / 2, 0.09), (0.08, Y1 - Y0, 0.18))
        y = Y0
        while y < Y1:   # dentils under the wall plate
            b.cube(m["carved"], (side * (HALF - 0.1), y, WALL - 0.19), (0.1, 0.11, 0.11))
            y += 0.3
    for i in range(6):
        side, y = bay(i)
        x = side * (HALF - 0.12)
        b.cube(m["shadow"], (side * (HALF - 0.02), y, 1.55), (0.06, 2.0, 2.7))
        for dy in (-1.12, 1.12):
            post(b, m, x - side * 0.06, y + dy, 2.92)
            capital(b, m, x - side * 0.06, y + dy, 3.02)
        b.cube(m["timber"], (x - side * 0.06, y, 3.12), (0.3, 2.75, 0.2))
        b.cube(m["carved"], (x - side * 0.1, y, 3.27), (0.36, 2.9, 0.08))
        lattice(b, m, side * (HALF - 0.1), y, 2.5, 1.75, 0.62)
    # Entrance-side posts so the first view is framed.
    for side in (-1, 1):
        for y in (-3.0, 18.4):
            post(b, m, side * (HALF - 0.2), y, 2.92)
            capital(b, m, side * (HALF - 0.2), y, 3.02)
    # Cross beams between the bays carry the lamps.
    for i in range(7):
        y = -0.2 + 2.8 * i
        if any(a - 0.3 < y < z + 0.3 for a, z in SKYLIGHTS):
            continue
        b.cube(m["timber"], (0, y, 3.98), (HALF * 2 + 0.1, 0.2, 0.26))
        for side in (-1, 1):
            b.rod(m["carved"], (side * (HALF - 0.08), y, 3.05), (side * (HALF - 0.85), y, 3.88), 0.07, 6)
    # Far end: a tall lattice screen with daylight behind it.
    b.cube(m["wall"], (0, Y1 + 0.2, 3.0), (HALF * 2 + 1.2, 0.4, 6.4))
    b.cube(m["lamp"], (0, Y1 - 0.02, 1.9), (2.1, 0.02, 2.9))
    for k in range(-5, 6):
        b.cube(m["timber"], (k * 0.21, Y1 - 0.12, 1.9), (0.055, 0.07, 2.9))
    for k in range(0, 9):
        b.cube(m["timber"], (0, Y1 - 0.12, 0.5 + 0.36 * k), (2.2, 0.07, 0.055))
    for x in (-1.25, 1.25):
        b.cube(m["carved"], (x, Y1 - 0.18, 1.8), (0.28, 0.24, 3.4))
    b.cube(m["carved"], (0, Y1 - 0.2, 3.55), (3.4, 0.3, 0.26))
    b.cube(m["timber"], (0, Y1 - 0.22, 3.78), (3.9, 0.34, 0.14))
    # Near wall behind the visitor, so the bake has something to bounce from.
    b.cube(m["wall"], (0, Y0 - 0.2, 3.0), (HALF * 2 + 1.2, 0.4, 6.4))


def plinths(b: Shapes, m) -> None:
    for i in range(6):
        side, y = bay(i)
        x = side * 2.75
        turn = (0, 0, facing(i))
        b.cube(m["plinth"], (x, y, 0.06), (1.42, 1.12, 0.12), turn)
        b.cube(m["plinth"], (x, y, 0.44), (1.2, 0.9, 0.66), turn)
        b.cube(m["brass"], (x, y, 0.775), (1.23, 0.93, 0.025), turn)
        b.cube(m["plinth"], (x, y, PLINTH - 0.036), (1.36, 1.06, 0.072), turn)


# --------------------------------------------------------------------------------------- exhibits

def fan(s: Shapes, m, x, y, z, r) -> None:
    """A fan facing -Y: ring, hub and nine blades."""
    s.ring(m["dark"], (x, y, z), r, 0.012)
    s.rod(m["steel"], (x, y - 0.014, z), (x, y + 0.02, z), r * 0.26)
    for k in range(9):
        a = math.tau * k / 9
        s.cube(m["black"], (x + math.cos(a) * r * 0.6, y, z + math.sin(a) * r * 0.6),
               (r * 0.62, 0.006, r * 0.3), (0.45, -a - 0.35, 0))


def pc_build(s: Shapes, m) -> None:
    """An open-frame build: board, tower cooler, memory, graphics card, supply and cables. No marks."""
    s.cube(m["steel"], (0, 0.0, 0.025), (1.05, 0.6, 0.03))
    for x in (-0.5, 0.5):
        s.cube(m["steel"], (x, 0.16, 0.43), (0.03, 0.05, 0.8))
        s.rod(m["steel"], (x, -0.26, 0.03), (x, 0.16, 0.5), 0.012)
    s.cube(m["steel"], (0, 0.16, 0.82), (1.03, 0.05, 0.03))
    s.cube(m["pcb"], (-0.05, 0.14, 0.45), (0.76, 0.025, 0.66))
    for _ in range(80):   # surface components
        x, z = RNG.uniform(-0.41, 0.31), RNG.uniform(0.15, 0.75)
        s.cube(m[RNG.choice(("dark", "dark", "steel", "gold"))], (x, 0.12, z),
               (RNG.uniform(0.01, 0.05), 0.014, RNG.uniform(0.008, 0.025)))
    for k in range(4):   # memory
        x = 0.14 + 0.045 * k
        s.cube(m["black"], (x, 0.085, 0.53), (0.022, 0.085, 0.32))
        s.cube(m["led"], (x, 0.038, 0.53), (0.012, 0.008, 0.3))
    for k in range(18):  # cooler fins
        s.cube(m["steel"], (-0.14, 0.02, 0.43 + 0.0145 * k), (0.25, 0.17, 0.006))
    for x in (-0.22, -0.18, -0.1, -0.06):
        s.rod(m["copper"], (x, 0.02, 0.4), (x, 0.02, 0.72), 0.01)
    s.cube(m["dark"], (-0.14, -0.082, 0.555), (0.27, 0.03, 0.27))
    fan(s, m, -0.14, -0.106, 0.555, 0.118)
    s.cube(m["dark"], (-0.4, 0.09, 0.53), (0.09, 0.08, 0.44))   # port shroud
    s.cube(m["steel"], (0.17, 0.1, 0.26), (0.13, 0.04, 0.12))   # chipset sink
    s.cube(m["dark"], (-0.06, -0.01, 0.235), (0.68, 0.29, 0.085))   # graphics card
    s.cube(m["steel"], (-0.06, -0.01, 0.286), (0.68, 0.29, 0.012))
    s.cube(m["led"], (-0.06, -0.158, 0.262), (0.56, 0.006, 0.01))
    for x in (-0.24, 0.12):
        fan(s, m, x, -0.162, 0.21, 0.068)
    s.cube(m["black"], (0.24, 0.0, 0.115), (0.42, 0.34, 0.15))   # supply
    for k in range(7):
        s.cube(m["steel"], (0.12 + 0.04 * k, -0.172, 0.115), (0.012, 0.006, 0.11))
    for k in range(7):   # sleeved cables
        x = 0.05 + 0.017 * k
        mat = m["black"] if k % 3 else m["crimson"]
        s.wire(mat, [(x + 0.2, -0.12, 0.19), (x + 0.3, -0.14, 0.3), (x + 0.3, -0.05, 0.4), (x + 0.24, 0.11, 0.42)], 0.007, 6)


def hill_panel(s: Shapes, m) -> None:
    """Three cut-out ridge layers and one snow peak: the Lamjung skyline behind the jars."""
    def ridge(mat, y, base, bumps):
        pts = []
        n = 48
        for i in range(n + 1):
            u = i / n
            x = -0.58 + 1.16 * u
            h = base + sum(a * math.exp(-((u - c) / w) ** 2) for c, w, a in bumps) + 0.008 * math.sin(u * 31 + y * 40)
            pts.append((x, h))
        verts, faces = [], []
        for x, h in pts:
            verts += [(x, y, 0.0), (x, y, h), (x, y + 0.025, h), (x, y + 0.025, 0.0)]
        for i in range(n):
            a = i * 4
            faces += [(a, a + 4, a + 5, a + 1), (a + 1, a + 5, a + 6, a + 2), (a + 2, a + 6, a + 7, a + 3)]
        s.poly(mat, verts, faces)
        return pts

    ridge(m["hill0"], 0.3, 0.42, [(0.28, 0.13, 0.2), (0.62, 0.14, 0.34), (0.92, 0.1, 0.12)])
    s.poly(m["snow"], [(0.06, 0.296, 0.68), (0.14, 0.296, 0.762), (0.22, 0.296, 0.69), (0.175, 0.296, 0.7),
                       (0.14, 0.296, 0.675), (0.1, 0.296, 0.7)], [(0, 1, 5), (1, 4, 5), (1, 3, 4), (1, 2, 3)])
    ridge(m["hill1"], 0.25, 0.27, [(0.15, 0.17, 0.22), (0.55, 0.2, 0.1), (0.85, 0.15, 0.2)])
    ridge(m["hill2"], 0.2, 0.13, [(0.35, 0.18, 0.15), (0.75, 0.2, 0.09)])


def jar(s: Shapes, m, x, y, k=1.0) -> None:
    def prof(points):
        return [(r * k, z * k) for r, z in points]

    s.lathe(m["water"], prof([(0, 0.004), (0.13, 0.004), (0.15, 0.03), (0.15, 0.1), (0.14, 0.115), (0.15, 0.13),
                              (0.15, 0.25), (0.14, 0.265), (0.15, 0.28), (0.15, 0.32)]), (x, y, 0), 28)
    s.lathe(m["waterlight"], prof([(0.15, 0.32), (0.147, 0.37), (0.12, 0.42), (0.06, 0.455), (0.045, 0.48),
                                   (0.045, 0.5)]), (x, y, 0), 28)
    s.lathe(m["cap"], prof([(0.055, 0.495), (0.055, 0.545), (0.045, 0.555), (0, 0.555)]), (x, y, 0), 20)
    for z, mat, wave, amp in [(0.19, "hill1", 3, 0.028), (0.165, "hill2", 4, 0.018)]:   # painted hill band
        pts = [(x + 0.152 * k * math.cos(math.tau * i / 40), y + 0.152 * k * math.sin(math.tau * i / 40),
                (z + amp * abs(math.sin(math.tau * i / 40 * wave))) * k) for i in range(41)]
        s.wire(m[mat], pts, 0.012 * k, 6)


def bottle(s: Shapes, m, x, y) -> None:
    s.lathe(m["waterlight"], [(0, 0.002), (0.042, 0.002), (0.045, 0.02), (0.045, 0.17), (0.036, 0.2), (0.017, 0.23),
                              (0.017, 0.25)], (x, y, 0), 18)
    s.lathe(m["water"], [(0.046, 0.075), (0.046, 0.135)], (x, y, 0), 18)
    s.lathe(m["cap"], [(0.021, 0.248), (0.021, 0.272), (0, 0.272)], (x, y, 0), 14)


def water_jars(s: Shapes, m) -> None:
    """The Lamjung Drop supplies drinking water: jars and bottles before the hills."""
    hill_panel(s, m)
    jar(s, m, -0.28, 0.03, 1.08)
    jar(s, m, 0.06, 0.08, 1.12)
    jar(s, m, 0.34, -0.02, 0.88)
    for i, x in enumerate((-0.16, -0.05, 0.06, 0.17)):
        bottle(s, m, x, -0.24 + 0.02 * (i % 2))


def market_stall(s: Shapes, m) -> None:
    for x in (-0.52, 0.52):
        s.rod(m["timber"], (x, -0.24, 0), (x, -0.24, 0.79), 0.022)
        s.rod(m["timber"], (x, 0.24, 0), (x, 0.24, 0.95), 0.022)
    s.cube(m["timber"], (0, 0.24, 0.4), (1.04, 0.025, 0.72))
    for k in range(6):
        s.cube(m["carved"], (-0.435 + 0.174 * k, 0.222, 0.4), (0.012, 0.012, 0.72))
    for k in range(10):   # striped awning with a scalloped edge
        x = -0.55 + 0.11 * k + 0.055
        mat = m["crimson"] if k % 2 == 0 else m["cream"]
        s.cube(mat, (x, -0.02, 0.89), (0.11, 0.6, 0.016), (math.atan2(0.17, 0.52), 0, 0))
        s.cube(mat, (x, -0.31, 0.763), (0.108, 0.012, 0.055))
        s.rod(mat, (x, -0.316, 0.736), (x, -0.304, 0.736), 0.054, 14)
    s.cube(m["timber"], (0, -0.08, 0.27), (1.06, 0.36, 0.035))
    for x in (-0.48, 0.48):
        s.cube(m["timber"], (x, -0.08, 0.13), (0.04, 0.32, 0.26))
    goods = ["tomato", "orange", "leaf", "aubergine"]
    for k, name in enumerate(goods):   # produce crates
        cx = -0.385 + 0.257 * k
        for dx in (-0.108, 0.108):
            s.cube(m["carved"], (cx + dx, -0.1, 0.33), (0.014, 0.27, 0.085))
        for dy in (-0.135, 0.135):
            s.cube(m["carved"], (cx, -0.1 + dy, 0.33), (0.23, 0.014, 0.085))
        for layer, count in enumerate((4, 3)):
            for i in range(count):
                for j in range(count + 1):
                    r = 0.027 if name != "leaf" else 0.032
                    s.ball(m[name], (cx - 0.075 + 0.05 * i + 0.025 * layer + RNG.uniform(-0.005, 0.005),
                                     -0.2 + 0.2 / count * j + RNG.uniform(-0.005, 0.005),
                                     0.325 + 0.038 * layer), r, 8, 1.35 if name == "aubergine" else 0.92)
    for x, fill in [(-0.36, "grain"), (0.34, "tomato")]:   # sacks in front
        s.lathe(m["jute"], [(0, 0), (0.09, 0.0), (0.115, 0.04), (0.105, 0.14), (0.085, 0.18), (0.1, 0.2)], (x, -0.37, 0), 14)
        s.lathe(m[fill], [(0.094, 0.185), (0.05, 0.215), (0, 0.225)], (x, -0.37, 0), 14)
    s.rod(m["brass"], (0.05, -0.34, 0.288), (0.05, -0.34, 0.33), 0.012)   # a small balance
    s.rod(m["brass"], (-0.07, -0.34, 0.33), (0.17, -0.34, 0.33), 0.006)
    for x in (-0.07, 0.17):
        s.lathe(m["brass"], [(0, 0.295), (0.045, 0.3), (0.055, 0.313)], (x, -0.34, 0), 14)


def bill_checker(s: Shapes, m) -> None:
    """A phone photographing a bill, the bill itself, and a magnifier. Lines are plain bars, not text."""
    tilt = -0.2
    local = Matrix.Translation((-0.14, 0.08, 0.04)) @ Matrix.Rotation(tilt, 4, "X")
    keep, s.matrix = s.matrix, s.matrix @ local
    s.cube(m["dark"], (0, 0, 0.36), (0.38, 0.032, 0.72))
    s.cube(m["screen"], (0, -0.018, 0.36), (0.345, 0.004, 0.67))
    s.cube(m["paper"], (0, -0.022, 0.355), (0.27, 0.004, 0.56))
    for k, w in enumerate([0.16, 0.12, 0, 0.21, 0.19, 0.21, 0.15, 0, 0.2, 0.1]):
        if w:
            s.cube(m["ink"], (-0.105 + w / 2, -0.025, 0.59 - 0.042 * k), (w, 0.002, 0.013))
    s.cube(m["amber"], (0, -0.026, 0.14), (0.2, 0.002, 0.048))     # the region being read
    for k in range(8):
        s.cube(m["ink"], (-0.075 + 0.021 * k, -0.028, 0.14), (0.012, 0.002, 0.026))
    s.cube(m["black"], (0, -0.019, 0.708), (0.07, 0.003, 0.012))
    s.matrix = keep
    s.cube(m["timber"], (-0.14, 0.06, 0.03), (0.46, 0.16, 0.06))   # stand
    s.cube(m["brass"], (-0.14, -0.02, 0.065), (0.42, 0.012, 0.03))
    for k, (x, y, turn) in enumerate([(0.28, -0.14, 0.25), (0.31, -0.11, -0.12)]):   # paper bills
        z = 0.006 + 0.006 * k
        keep, s.matrix = s.matrix, s.matrix @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")
        s.cube(m["paper"], (0, 0, 0), (0.24, 0.42, 0.004))
        if k:
            for j, w in enumerate([0.12, 0.17, 0.14, 0.18, 0.1, 0.16]):
                s.cube(m["ink"], (-0.09 + w / 2, 0.15 - 0.055 * j, 0.004), (w, 0.014, 0.002))
        s.matrix = keep
    centre = Vector((0.22, -0.2, 0.2))
    turn = Matrix.Rotation(-0.55, 4, "X")
    s.ring(m["brass"], centre, 0.125, 0.017, turn)
    disc = Matrix.Rotation(math.pi / 2, 4, "X")
    s.lathe(m["lens"], [(0.115, 0.0), (0.06, 0.008), (0.0, 0.01)], centre, 32, turn @ disc)
    s.rod(m["carved"], centre + Vector((0.095, 0.0, -0.095)), (0.43, -0.28, 0.025), 0.024)
    s.rod(m["brass"], centre + Vector((0.083, 0.0, -0.083)), centre + Vector((0.12, -0.015, -0.115)), 0.027)


def face_camera(s: Shapes, m) -> None:
    """A desk-top experiment: a webcam on a short tripod looking at a face outline. Nothing installed."""
    s.cube(m["timber"], (0, -0.01, 0.025), (1.12, 0.66, 0.05))
    head = Vector((-0.34, -0.12, 0.34))     # camera
    for a in (0.5, 2.6, 4.7):
        s.rod(m["steel"], (head.x + 0.14 * math.cos(a), head.y + 0.14 * math.sin(a), 0.05), (head.x, head.y, 0.24), 0.012)
    s.rod(m["steel"], (head.x, head.y, 0.23), (head.x, head.y, 0.31), 0.016)
    aim = Vector((0.58, 0.18, 0.04)).normalized()
    turn = aim.to_track_quat("Z", "Y").to_matrix().to_4x4()
    s.lathe(m["dark"], [(0, -0.1), (0.065, -0.1), (0.082, -0.07), (0.082, 0.06), (0.065, 0.085), (0, 0.085)], head, 24, turn)
    s.lathe(m["steel"], [(0.052, 0.085), (0.052, 0.105), (0.036, 0.108)], head, 24, turn)
    s.lathe(m["black"], [(0.036, 0.108), (0.022, 0.118), (0, 0.121)], head, 24, turn)
    s.ball(m["led"], head + aim * 0.075 + Vector((0, -0.005, 0.07)), 0.01, 8)
    s.wire(m["black"], [head - aim * 0.1, (-0.5, 0.06, 0.2), (-0.5, 0.18, 0.06), (-0.3, 0.3, 0.056)], 0.008, 6)
    # the framed outline, turned a little towards the visitor
    keep, s.matrix = s.matrix, s.matrix @ Matrix.Translation((0.22, 0.04, 0.05)) @ Matrix.Rotation(-0.35, 4, "Z")
    s.cube(m["carved"], (0, 0, 0.02), (0.58, 0.14, 0.04))
    for x in (-0.26, 0.26):
        s.cube(m["carved"], (x, 0, 0.38), (0.04, 0.05, 0.72))
    s.cube(m["carved"], (0, 0, 0.74), (0.56, 0.05, 0.04))
    s.cube(m["cream"], (0, 0.018, 0.38), (0.48, 0.012, 0.68))
    oval = [(0.125 * math.sin(math.tau * i / 40) * (1.0 if math.cos(math.tau * i / 40) > 0 else
             1.0 - 0.18 * math.cos(math.tau * i / 40) ** 2), 0,
             0.47 + 0.165 * math.cos(math.tau * i / 40)) for i in range(41)]
    s.wire(m["copper"], oval, 0.011)
    shoulders = [(0.2 * math.cos(math.pi * i / 20), 0, 0.09 + 0.15 * math.sin(math.pi * i / 20)) for i in range(21)]
    s.wire(m["copper"], shoulders, 0.011)
    for sx in (-1, 1):   # corner brackets of a detection box
        for z, sz in ((0.68, -1), (0.27, 1)):
            s.wire(m["led"], [(sx * 0.175 - sx * 0.065, -0.02, z), (sx * 0.175, -0.02, z), (sx * 0.175, -0.02, z + sz * 0.065)], 0.007, 6)
    s.matrix = keep


def chart_case(s: Shapes, m) -> None:
    """Three abstract studies in a glass case: two point clouds, a forecast line and a pixel relief."""
    s.cube(m["timber"], (0, 0, 0.025), (1.18, 0.7, 0.05))
    for x in (-0.57, 0.57):
        for y in (-0.33, 0.33):
            s.cube(m["brass"], (x, y, 0.38), (0.018, 0.018, 0.66))
        s.cube(m["brass"], (x, 0, 0.71), (0.018, 0.678, 0.018))
        s.cube(m["glass"], (x, 0, 0.38), (0.004, 0.64, 0.65))
    for y in (-0.33, 0.33):
        s.cube(m["brass"], (0, y, 0.71), (1.158, 0.018, 0.018))
        s.cube(m["glass"], (0, y, 0.38), (1.12, 0.004, 0.65))
    # two classes of points above a divider
    for k in range(70):
        positive = k % 2
        c = Vector((-0.38 + (0.07 if positive else -0.07), 0.03, 0.38 + (0.09 if positive else -0.08)))
        p = c + Vector((RNG.gauss(0, 0.045), RNG.gauss(0, 0.06), RNG.gauss(0, 0.055)))
        s.rod(m["steel"], (p.x, p.y, 0.05), p, 0.0022, 5)
        s.ball(m["amber" if positive else "teal"], p, 0.019, 8)
    # a series with its forecast beyond
    pts = [(-0.18 + 0.027 * i, -0.17, 0.2 + 0.0105 * i + 0.075 * math.sin(i * 0.95) * (0.5 + i / 28)) for i in range(15)]
    s.wire(m["brass"], pts[:10], 0.009)
    for i, p in enumerate(pts):
        s.ball(m["brass" if i < 10 else "ivory"], p, 0.017 if i < 10 else 0.015, 8)
        if i % 3 == 0:
            s.rod(m["steel"], (p[0], p[1], 0.05), p, 0.003, 5)
    # a pixel relief: heights of a soft ring
    for i in range(7):
        for j in range(7):
            d = math.hypot(i - 3, (j - 3) * 0.8)
            h = 0.035 + 0.25 * math.exp(-(d - 2.0) ** 2) + RNG.uniform(0, 0.015)
            mat = m["ivory"] if h > 0.2 else (m["teal"] if h > 0.1 else m["dark"])
            s.cube(mat, (0.2 + 0.052 * i, -0.08 + 0.052 * j, 0.05 + h / 2), (0.043, 0.043, h))


EXHIBITS = {"buildmypc": pc_build, "lamjung-drop": water_jars, "shopit-nepal": market_stall,
            "ird-coupon-checker": bill_checker, "face-attendance-prototype": face_camera,
            "ml-data-experiments": chart_case}


# --------------------------------------------------------------------------------------- light

def lamp(kind, name, position, energy, color, **props):
    data = bpy.data.lights.new(name, kind)
    data.energy, data.color = energy, color
    for key, value in props.items():
        setattr(data, key, value)
    obj = E.link(bpy.data.objects.new(name, data))
    obj.location = position
    return obj


def light(m, b: Shapes) -> None:
    E.world_hdri(1.1, Vector((0.4, 0.6, 0.0)).normalized())
    for a, z in SKYLIGHTS:
        E.area(f"skylight_{a}", (0.0, (a + z) / 2, APEX + 0.6), (0.4, (a + z) / 2 + 0.6, 0.0), 420.0, (0.62, 0.76, 1.0), 2.0)
    for i in range(6):
        side, y = bay(i)
        position = Vector((side * 0.95, y - 0.75, 3.72))
        target = Vector((side * 2.85, y + 0.05, 1.05))
        spot = lamp("SPOT", f"spot_{i}", position + (target - position).normalized() * 0.05, 330.0, (1.0, 0.76, 0.5), spot_size=math.radians(46),
                    spot_blend=0.55, shadow_soft_size=0.09)
        aim = (target - position).normalized()
        spot.rotation_euler = aim.to_track_quat("-Z", "Y").to_euler()
        b.rod(m["dark"], position - aim * 0.2, position - aim * 0.02, 0.085, 12)
        b.rod(m["brass"], position - aim * 0.03, position, 0.092, 12)
        b.rod(m["dark"], position - aim * 0.12, (position.x - aim.x * 0.12, position.y - aim.y * 0.12, 4.9), 0.012, 6)
        # a soft front key so the exhibit reads from the walk, then a low warm wash up the lattice
        E.area(f"key_{i}", (side * 1.2, y - 1.5, 2.3), (side * 2.75, y, 1.15), 14.0, (1.0, 0.9, 0.8), 0.9)
        lamp("POINT", f"niche_{i}", (side * 3.82, y, 2.05), 16.0, (1.0, 0.55, 0.25), shadow_soft_size=0.15)
    for y in (-4.0, 5.4, 13.8):   # soft fills so the vault reads as carved rock
        E.area(f"vault_{y}", (0.0, y, 3.5), (0.0, y, 8.0), 75.0, (1.0, 0.68, 0.45), 2.5)
    E.area("entrance_fill", (0.0, -8.2, 3.2), (0.0, 2.0, 1.0), 220.0, (1.0, 0.8, 0.62), 4.0)
    E.area("far_glow", (0.0, Y1 - 0.5, 2.2), (0.0, 8.0, 1.0), 140.0, (1.0, 0.68, 0.4), 2.4)


# --------------------------------------------------------------------------------------- build

def build():
    m = make_materials()
    hall = Shapes()
    ground = Shapes()
    floor(ground, m)
    walls(hall, m)
    skylights(hall, m)
    stand = Shapes()
    plinths(stand, m)
    fixtures = Shapes()
    light(m, fixtures)
    groups = {"floor": ground.finish("floor") + stand.finish("plinth"), "hall": hall.finish("hall") + fixtures.finish("fixture"),
              "vault": vault(m), "exhibits": []}
    for i, slug in enumerate(SLUGS):
        side, y = bay(i)
        place = (Matrix.Translation((side * 2.75, y, PLINTH)) @ Matrix.Rotation(facing(i), 4, "Z")
                 @ Matrix.Scale(1.1, 4))
        s = Shapes(place)
        EXHIBITS[slug](s, m)
        made = s.finish(slug)
        count = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
        print(f"ENV tris {slug}: {count:,}", flush=True)
        groups["exhibits"] += made
    for name, objects in groups.items():
        count = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects)
        print(f"ENV tris group {name}: {count:,}", flush=True)
    return m, groups


def main():
    args = E.arguments()
    E.reset(args.width, args.samples, exposure=0.75)
    build()
    table = stops()
    names = ["hall"] + SLUGS
    for view in args.views.split(","):
        position, target = table[names.index(view)]
        E.camera(E.blender(position), E.blender(target), 28 if view == "hall" else 35)
        E.render(E.REPORTS / f"p4-gallery-look{args.tag}-{view}.png")


if __name__ == "__main__":
    main()

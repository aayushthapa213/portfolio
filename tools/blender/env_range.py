"""Bake the snow range from real elevation data: the Annapurna massif with Machapuchare.

Elevation: AWS Terrain Tiles (terrarium PNG), https://registry.opendata.aws/terrain-tiles/ ; see CREDITS.md.
Run with Blender's bundled Python (it has numpy):
    <blender>/4.5/python/bin/python.exe -I tools/blender/env_range.py fetch
    <blender>/4.5/python/bin/python.exe -I tools/blender/env_range.py bake
    <blender>/blender.exe -b --factory-startup --python tools/blender/env_range.py -- encode
`bake` writes out/range.png; `encode` turns it into public/models/env/range.webp.
"""
from __future__ import annotations

import hashlib
import math
import struct
import sys
import urllib.request
import zlib
from pathlib import Path

import numpy as np

# The village's view of it. These four match Range.tsx.
EYE = (28.400, 83.800, 1900)   # latitude, longitude, metres above the ground there
NORTH_AT = 54.1 + 4 / 1.5      # the survey bearing that becomes the village's north: puts the fishtail 4 degrees west of it
AZ_SCALE, EL_SCALE, EL_LIFT = 1.5, 2.2, 1.0
AZ_SPAN, EL_SPAN = 100, 34     # the texture covers +-AZ_SPAN degrees and 0..EL_SPAN degrees, as seen in the village

HERE = Path(__file__).resolve().parent
TILES = HERE / 'out' / 'dem'
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
Z = 12
WEST, EAST, SOUTH, NORTH = 83.55, 84.30, 28.20, 28.75
PINNED = '1874f96988573f8802a6648bd12e2955c5d3dac8d21e5a08f8c8268fa64c6500'
SUMMIT = (28.4950, 83.9493)  # Machapuchare


def tile_of(lat, lon):
    n = 2 ** Z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


X0, Y0 = (int(v) for v in tile_of(NORTH, WEST))
X1, Y1 = (int(v) for v in tile_of(SOUTH, EAST))


def read_png(data: bytes) -> np.ndarray:
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    pos, idat = 8, b''
    while pos < len(data):
        size, kind = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + size]
        if kind == b'IHDR':
            w, h, depth, colour, _, _, interlace = struct.unpack('>IIBBBBB', body)
            assert (w, h, depth, interlace) == (256, 256, 8, 0) and colour in (2, 6), 'unexpected tile format'
            ch = 3 if colour == 2 else 4
        elif kind == b'IDAT':
            idat += body
        pos += 12 + size
    raw = zlib.decompressobj().decompress(idat, h * (1 + w * ch))
    out = np.zeros((h, w * ch), np.uint8)
    prev = bytearray(w * ch)
    for row in range(h):
        kind = raw[row * (w * ch + 1)]
        line = bytearray(raw[row * (w * ch + 1) + 1:(row + 1) * (w * ch + 1)])
        if kind == 1:
            for i in range(ch, len(line)):
                line[i] = (line[i] + line[i - ch]) & 255
        elif kind == 2:
            line = bytearray(((np.frombuffer(bytes(line), np.uint8).astype(np.uint16) + np.frombuffer(bytes(prev), np.uint8)) & 255).astype(np.uint8).tobytes())
        elif kind == 3:
            for i in range(len(line)):
                line[i] = (line[i] + (((line[i - ch] if i >= ch else 0) + prev[i]) >> 1)) & 255
        elif kind == 4:
            for i in range(len(line)):
                a = line[i - ch] if i >= ch else 0
                b, c = prev[i], (prev[i - ch] if i >= ch else 0)
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out[row] = np.frombuffer(bytes(line), np.uint8)
        prev = line
    return out.reshape(h, w, ch)[:, :, :3]


def write_png(path, image: np.ndarray):
    h, w, ch = image.shape
    raw = b''.join(b'\0' + image[r].tobytes() for r in range(h))

    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))

    Path(path).write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2 if ch == 3 else 6, 0, 0, 0))
                           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def fetch():
    TILES.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    for y in range(Y0, Y1 + 1):
        for x in range(X0, X1 + 1):
            path = TILES / f'{Z}-{x}-{y}.png'
            if not path.exists():
                request = urllib.request.Request(URL.format(z=Z, x=x, y=y), headers={'User-Agent': 'asset-fetch'})
                path.write_bytes(urllib.request.urlopen(request, timeout=60).read())
            digest.update(path.read_bytes())
    found = digest.hexdigest()
    print('tiles', (X1 - X0 + 1) * (Y1 - Y0 + 1), 'sha256', found)
    if PINNED and found != PINNED:
        raise SystemExit('the tiles do not match the pinned set')


def load_dem() -> np.ndarray:
    cache = TILES / 'dem.npy'
    if cache.exists():
        return np.load(cache, allow_pickle=False)
    dem = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32)
    for y in range(Y0, Y1 + 1):
        for x in range(X0, X1 + 1):
            t = read_png((TILES / f'{Z}-{x}-{y}.png').read_bytes()).astype(np.float32)
            dem[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    np.save(cache, dem)
    return dem


class Ground:
    def __init__(self):
        self.dem = load_dem()
        self.px = 40075016.686 * math.cos(math.radians(28.5)) / (256 * 2 ** Z)  # metres per pixel here
        # Single-sample spikes are holes in the radar survey; they would stand up as needles on the skyline.
        p = np.pad(self.dem, 2, mode='edge')
        h, w = self.dem.shape
        median = np.median(np.stack([p[i:i + h, j:j + w] for i in range(5) for j in range(5)]), axis=0).astype(np.float32)
        self.dem = np.where(np.abs(self.dem - median) > 220, median, self.dem)
        self.restore_summit()
        # Gullies and ribs finer than the survey resolves, only where the ground is high and bare.
        high = smooth(3600, 5200, self.dem)
        self.dem += high * (ridged(self.dem.shape, 14, 3) * 150 + ridged(self.dem.shape, 5, 4) * 60)
        gy, gx = np.gradient(self.dem, self.px)
        self.gx, self.gy = gx.astype(np.float32), gy.astype(np.float32)

    def restore_summit(self):
        """The radar survey melts Machapuchare's twin summit into one dome about 125 m short. Put the two horns back."""
        ox, oy = self.origin(*SUMMIT)
        cx, cy = ox - 11, oy - 11  # the dome's highest sample
        r = 60
        ys, xs = np.mgrid[int(cy) - r:int(cy) + r, int(cx) - r:int(cx) + r]
        east, south = (xs - cx) * self.px, (ys - cy) * self.px
        ax, ay = math.sin(math.radians(145)), -math.cos(math.radians(145))  # the line through both horns
        along, across = east * ax + south * ay, -east * ay + south * ax
        win = self.dem[int(cy) - r:int(cy) + r, int(cx) - r:int(cx) + r]
        bearing = np.arctan2(across, along)
        for at, peak, turn in ((-300, 7130, 0.6), (330, 7030, 1.5)):
            a, c = along - at, across * 0.72
            theta = np.arctan2(c, a)
            # Four knife-edged ridges with hollow faces between them, not a cone.
            faces = 1 + 0.34 * (1 - np.abs(np.cos(2 * theta + turn))) + 0.10 * np.sin(5 * theta + 2 * turn)
            horn = peak - 2.05 * np.hypot(a, c) * faces
            np.maximum(win, horn, out=win)
        col = np.exp(-(along / 170) ** 2 - (across / 650) ** 2) * 190
        win -= col * smooth(6450, 6750, win)

    def origin(self, lat, lon):
        x, y = tile_of(lat, lon)
        return (x - X0) * 256, (y - Y0) * 256

    def sample(self, grid, x, y):
        h, w = grid.shape
        x = np.clip(x, 0, w - 1.001)
        y = np.clip(y, 0, h - 1.001)
        ix, iy = x.astype(np.int32), y.astype(np.int32)
        fx, fy = x - ix, y - iy
        a = grid[iy, ix] * (1 - fx) + grid[iy, ix + 1] * fx
        b = grid[iy + 1, ix] * (1 - fx) + grid[iy + 1, ix + 1] * fx
        return a * (1 - fy) + b * fy


def ridged(shape, cell, seed):
    """Smooth value noise folded into ridges, roughly -0.5..0.5."""
    rng = np.random.default_rng(seed)
    h, w = shape
    coarse = rng.random((h // cell + 2, w // cell + 2), np.float32)
    y, x = np.arange(h, dtype=np.float32) / cell, np.arange(w, dtype=np.float32) / cell
    iy, ix = y.astype(np.int32), x.astype(np.int32)
    fy, fx = (y - iy)[:, None], (x - ix)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a = coarse[iy][:, ix] * (1 - fx) + coarse[iy][:, ix + 1] * fx
    b = coarse[iy + 1][:, ix] * (1 - fx) + coarse[iy + 1][:, ix + 1] * fx
    return 0.5 - np.abs(2 * (a * (1 - fy) + b * fy) - 1)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def render(lat, lon, above, az0, az1, el0, el1, width, height):
    """Returns (rows top to bottom, columns, 4): light, snow, distance, coverage."""
    g = Ground()
    ox, oy = g.origin(lat, lon)
    eye = float(g.sample(g.dem, np.array([ox]), np.array([oy]))[0]) + above
    az = np.radians(np.linspace(az0, az1, width, dtype=np.float64))
    sin, cos = np.sin(az), np.cos(az)
    out = np.zeros((height, width, 4), np.float32)
    top = np.zeros(width, np.int32)  # rows already filled, counted from the bottom
    sun = np.array([-0.80, 0.42, 0.43])  # east, up, south: a low western sun
    sun /= np.linalg.norm(sun)
    rows = np.arange(height)[:, None]
    d = 2500.0
    while d < 48000:
        x, y = ox + sin * d / g.px, oy - cos * d / g.px
        hgt = g.sample(g.dem, x, y)
        drop = d * d / (2 * 6371000) * 0.87
        ang = np.degrees(np.arctan2(hgt - drop - eye, d))
        upto = np.clip(((ang - el0) / (el1 - el0) * height).astype(np.int32), 0, height)
        grow = upto > top
        if grow.any():
            cols = np.nonzero(grow)[0]
            gx, gy = g.sample(g.gx, x[cols], y[cols]), g.sample(g.gy, x[cols], y[cols])
            n = np.stack([-gx, np.ones_like(gx), -gy], -1)
            n /= np.linalg.norm(n, axis=-1, keepdims=True)
            light = np.clip(n @ sun, 0, 1)
            steep = 1 - n[:, 1]
            alt = hgt[cols]
            snow = smooth(4450, 5150, alt) * (1 - smooth(0.36, 0.52, steep) * (1 - smooth(6500, 7200, alt) * 0.55))
            value = np.stack([light, snow, np.full_like(light, min(d / 48000, 1)), np.ones_like(light)], -1)
            lo, hi = top[cols], upto[cols]
            sub = out[:, cols]
            mask = (rows >= lo[None]) & (rows < hi[None])
            sub[mask] = np.broadcast_to(value[None], sub.shape)[mask]
            out[:, cols] = sub
            top[cols] = hi
        d += max(g.px * 0.6, d * 0.0022)
    return out[::-1]


def colourise(img):
    light, snow, dist, a = (img[..., i] for i in range(4))
    rock = np.stack([0.16 + 0.42 * light, 0.17 + 0.36 * light, 0.21 + 0.30 * light], -1)
    white = np.stack([0.55 + 0.45 * light, 0.64 + 0.32 * light, 0.80 + 0.12 * light], -1)
    c = rock * (1 - snow[..., None]) + white * snow[..., None]
    haze = (0.15 + 0.55 * smooth(0.15, 0.85, dist))[..., None]
    c = c * (1 - haze) + np.array([0.66, 0.74, 0.82]) * haze
    sky = np.array([0.64, 0.71, 0.77])
    return (np.clip(c * a[..., None] + sky * (1 - a[..., None]), 0, 1) * 255).astype(np.uint8)


def bake(path):
    w, h, ss = 2048, 352, 2
    img = render(EYE[0], EYE[1], EYE[2], NORTH_AT - AZ_SPAN / AZ_SCALE, NORTH_AT + AZ_SPAN / AZ_SCALE,
                 -EL_LIFT / EL_SCALE, (EL_SPAN - EL_LIFT) / EL_SCALE, w * ss, h * ss)
    light, snow, dist, a = (img[..., i] for i in range(4))
    rock = np.stack([0.13 + 0.40 * light, 0.14 + 0.34 * light, 0.19 + 0.27 * light], -1)
    white = np.stack([0.50 + 0.50 * light, 0.60 + 0.38 * light, 0.78 + 0.17 * light], -1)
    c = rock * (1 - snow[..., None]) + white * snow[..., None]
    air = (0.10 + 0.42 * smooth(0.2, 0.9, dist))[..., None]
    c = c * (1 - air) + np.array([0.60, 0.70, 0.84]) * air
    pre = np.concatenate([c * a[..., None], a[..., None]], -1).reshape(h, ss, w, ss, 4).mean((1, 3))
    alpha = pre[..., 3:]
    colour = pre[..., :3] / np.maximum(alpha, 1e-4)
    # Clear pixels keep a mountain colour, so filtering does not draw a dark fringe along the skyline.
    colour = np.where(alpha > 1e-3, colour, np.array([0.66, 0.74, 0.84]))
    fade = smooth(0, 0.07, np.linspace(0, 1, w)) * smooth(0, 0.07, np.linspace(1, 0, w))
    alpha = alpha * fade[None, :, None]
    write_png(path, (np.clip(np.concatenate([colour, alpha], -1), 0, 1) * 255 + 0.5).astype(np.uint8))
    print('wrote', path)


def encode():
    import bpy
    out = HERE.parents[1] / 'public/models/env/range.webp'
    image = bpy.data.images.load(str(HERE / 'out' / 'range.png'))
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Standard'
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGBA', 72
    image.save_render(str(out), scene=scene)
    print('wrote', out, out.stat().st_size, 'bytes')


if __name__ == '__main__':
    cmd = 'encode' if 'encode' in sys.argv else sys.argv[1]
    if cmd == 'bake':
        bake(HERE / 'out' / 'range.png')
    elif cmd == 'encode':
        encode()
    elif cmd == 'fetch':
        fetch()
    elif cmd == 'preview':
        lat, lon = float(sys.argv[3]), float(sys.argv[4])
        above = float(sys.argv[5]) if len(sys.argv) > 5 else 100
        b = math.degrees(math.atan2((SUMMIT[1] - lon) * math.cos(math.radians(lat)), SUMMIT[0] - lat))
        img = render(lat, lon, above, b - 55, b + 55, -1, 30, 1430, 403)
        write_png(sys.argv[2], colourise(img))
        print('bearing', round(b, 1))

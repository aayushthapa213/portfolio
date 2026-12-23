// Usage: node scripts/face/make-points.mjs <photo.png> <out points.js> [light] [--desk=9000 --phone=4500 ...]; then pack it with pack-points.mjs. Needs pngjs (PKG_DIR=folder containing it). The generated file is NOT committed: only the packed .bin files are.
// Round 3: every tuning knob is a flag so new photos can be regenerated without editing code. Landmarks (mouth, eyes, nose, chest) are in LM below, in source pixels: re-measure them for a new photo.
// (older note) node tools/make-points.mjs <avatar.jpg> <out data/points.js>   (needs the "pngjs" package (the file is a PNG despite .jpg) on NODE_PATH)
// Turns the public GitHub avatar into a halftone point set: hex grid, size from darkness, colour from the photo.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PKG_DIR ? process.env.PKG_DIR + '/' : import.meta.url);
const { PNG } = require('pngjs');
const argv = process.argv.slice(2), flags = Object.fromEntries(argv.filter(a => a.startsWith('--')).map(a => a.slice(2).split('='))), pos = argv.filter(a => !a.startsWith('--'));
const [src, out, flag] = pos; const LIGHT = flag === "light";
const T = { strand: +(flags.strand || 7), jitter: +(flags.jitter ?? 0.1), desk: +(flags.desk || 9000), phone: +(flags.phone || 4500), shoulder: +(flags.shoulder || 0.7), white: +(flags.white || 214), bgChroma: +(flags.bgchroma || 34), bgLum: +(flags.bglum || 0.4), bgGrad: +(flags.bggrad || 0.1), edge: +(flags.edge ?? 3), blur: +(flags.blur || 3), gamma: +(flags.gamma || 0.8), sat: +(flags.sat || 1.75), dim: +(flags.dim || 0.72), hi: +(flags.hi || 1.0), cap: +(flags.cap || 212), wfloor: (flags.wfloor || "124,84,70").split(",").map(Number), floor: (flags.floor || "96,108,146").split(',').map(Number), contrast: +(flags.contrast || 3.6), min: +(flags.min || 0.42), max: +(flags.max || 0.82) };
const CROP = (flags.crop || '36,0,446,335').split(',').map(Number);
const LM = flags.lm ? JSON.parse(flags.lm) : { mouth: [243, 157], eyeL: [209, 105], eyeR: [259, 103], nose: [233, 132], chest: [240, 280] }; // default: dark-page palette (round 2)
const img = PNG.sync.read(fs.readFileSync(src));
const W = img.width, H = img.height;
const px = (x, y) => { const i = (y * W + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
// head and shoulders crop (source px)
const [CX0, CY0, CX1, CY1] = CROP, CW = CX1 - CX0, CH = CY1 - CY0;
// Depth for turning the head (scripts/face-depth): --depth=<depth.png> and, if this input is a crop of the original
// photo, --photorect=x0,y0,x1,y1 saying which part of it (original pixels; default the whole 1125x2000 photo).
const DEPTH = flags.depth ? PNG.sync.read(fs.readFileSync(flags.depth)) : null;
const PR = (flags.photorect || (DEPTH ? `0,0,${DEPTH.width},${DEPTH.height}` : '0,0,1,1')).split(',').map(Number);
const toPhoto = (x, y) => [PR[0] + x / W * (PR[2] - PR[0]), PR[1] + y / H * (PR[3] - PR[1])];
const depthByte = (X, Y) => DEPTH.data[(Math.max(0, Math.min(DEPTH.height - 1, Math.round(Y))) * DEPTH.width + Math.max(0, Math.min(DEPTH.width - 1, Math.round(X)))) * 4];
// Must match scripts/face-depth/common.mjs.
const Z_MIN = -650, Z_MAX = 300, PIVOT_Z = -170, PIVOT_Y = 1050, CENTRE_X = 530, NECK = [1220, 1600];
// --turn, --weight, --side (scripts/face-depth/make-turn.mjs): the measured surface, how much of the turn each place takes, and the dots of his sides.
const read = (f) => (f ? PNG.sync.read(fs.readFileSync(f)) : null), TURN = read(flags.turn) ?? DEPTH, WEIGHT = read(flags.weight), SIDE = flags.side ? JSON.parse(fs.readFileSync(flags.side)) : [], FOCAL = 1600;
const byteAt = (png, X, Y) => png.data[(Math.max(0, Math.min(png.height - 1, Math.round(Y))) * png.width + Math.max(0, Math.min(png.width - 1, Math.round(X)))) * 4];
const weightByte = (x, y) => (WEIGHT ? byteAt(WEIGHT, ...toPhoto(x, y)) : 255);
// --cutout=<mask.png> (scripts/face-depth, original photo pixels, 255 = him) replaces the flood fill. --inset: photo px kept clear of the outline.
const CUT = flags.cutout ? PNG.sync.read(fs.readFileSync(flags.cutout)) : null, EDGE = +(flags.inset || 5);
const FEAT = flags.features ? flags.features.split(',').map(Number) : null;
const inside = (x, y, INSET = EDGE) => { const [X, Y] = toPhoto(x, y); for (const [a, b] of [[0, 0], [INSET, 0], [-INSET, 0], [0, INSET], [0, -INSET]]) {
  const xx = Math.max(0, Math.min(CUT.width - 1, Math.round(X + a))), yy = Math.max(0, Math.min(CUT.height - 1, Math.round(Y + b))); if (CUT.data[(yy * CUT.width + xx) * 4] < 190) return false; } return true; };
// --oval=cx,cy,rx,ry (input px): the face itself gets a finer grid (--fine, a share of the spacing), so eyes, brows and beard stay readable.
const OVAL = flags.oval ? flags.oval.split(',').map(Number) : null, FINE = +(flags.fine || 0.76);
const inOval = (x, y, more = 0) => !!OVAL && ((x - OVAL[0]) / (OVAL[2] + more)) ** 2 + ((y - OVAL[1]) / (OVAL[3] + more)) ** 2 < 1;
function turnBytes(x, y) {
  const [X, Y] = toPhoto(x, y);
  // dz/dx, both in photo px; next to a jump (cheek to ear, jaw to neck) only the side that belongs to the same surface counts
  const here = byteAt(TURN, X, Y), k = (Z_MAX - Z_MIN) / 255 / 14, a = (here - byteAt(TURN, X - 14, Y)) * k, b = (byteAt(TURN, X + 14, Y) - here) * k, slope = Math.abs(a - b) > 2 ? (Math.abs(a) < Math.abs(b) ? a : b) : (a + b) / 2;
  return [here, Math.round((Math.max(-3, Math.min(3, slope)) + 3) / 6 * 255)];
}
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const L = new Float32Array(W * H), bg = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = px(x, y); L[y * W + x] = lum(r, g, b); }
// background = light, low-chroma pixels reachable from the border (flood fill); the enclosed white shirt stays
// Round 3b: the photo has a soft grey drop shadow behind head, neck and shoulders. Flood through low-chroma light-to-mid grey whose local
// gradient is small (a smooth shadow), so it stops at hair (dark), skin and blazer (chroma) and at any hard edge. Pure near-white always counts.
const grad = (x, y) => { const a = L[y * W + Math.min(W - 1, x + 2)] - L[y * W + Math.max(0, x - 2)], c = L[Math.min(H - 1, y + 2) * W + x] - L[Math.max(0, y - 2) * W + x]; return Math.abs(a) + Math.abs(c); };
const isBg = (x, y) => { const [r, g, b] = px(x, y); const ch = Math.max(r, g, b) - Math.min(r, g, b);
  if (Math.min(r, g, b) > T.white && ch < 26) return true;
  return ch < T.bgChroma && L[y * W + x] > T.bgLum && grad(x, y) < T.bgGrad; };
const stack = [];
for (let x = 0; x < W; x++) { stack.push([x, 0], [x, H - 1]); } for (let y = 0; y < H; y++) { stack.push([0, y], [W - 1, y]); }
while (stack.length) { const [x, y] = stack.pop(); if (x < 0 || y < 0 || x >= W || y >= H) continue; const k = y * W + x; if (bg[k] || !isBg(x, y)) continue; bg[k] = 1; stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
if (flags.mask) { const o = new PNG({ width: W, height: H }); for (let i = 0; i < W * H; i++) { const k = i * 4; o.data[k] = bg[i] ? 255 : img.data[k]; o.data[k + 1] = bg[i] ? 0 : img.data[k + 1]; o.data[k + 2] = bg[i] ? 255 : img.data[k + 2]; o.data[k + 3] = 255; } fs.writeFileSync(flags.mask, PNG.sync.write(o)); }
// box blur for local contrast (unsharp)
function blur(a, r) { const o = new Float32Array(W * H), t = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { t[y * W + x] = s / (2 * r + 1); s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = s / (2 * r + 1); s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } } return o; }
const B = blur(L, T.blur);
// drop dots within T.edge px of the removed background: those pixels are shadow/hair blends and read as a bright outline
const bgE = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bg[y * W + x]) { for (let a = -T.edge; a <= T.edge; a++) for (let b = -T.edge; b <= T.edge; b++) { const xx = x + a, yy = y + b; if (xx >= 0 && yy >= 0 && xx < W && yy < H) bgE[yy * W + xx] = 1; } }
const rnd = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(7);
const INK = [31, 42, 60], SK = { sat: +(flags.skinsat || 1.12), gain: +(flags.skingain || 1), size: +(flags.skinsize || 0.86) };

/**
 * Hair (--hairseed=x,y, a point in it, input px; --hairlow=y, where it ends; --hairthr). Black hair on a dark page: first an opaque
 * near-black mass, darker than the page, then strands. Strands are rows of dots that follow the hair's own direction in the photo
 * (structure tensor), taper at their ends, take their light from the photo and break out past the outline. A thin cool rim marks the edge.
 */
const HT = { thr: +(flags.hairthr || 0.3), low: +(flags.hairlow || 1e9), dark: (flags.hairdark || '27,29,36').split(',').map(Number), light: (flags.hairlight || '104,110,126').split(',').map(Number), rim: (flags.hairrim || '128,148,184').split(',').map(Number) };
/**
 * Light and skin (round 4). Two weights per dot, coloured later by the page: `key` (how much a soft lamp high on the right reaches it,
 * from the depth map; 0.5 is the average over his skin, so the lamp gives form and never makes him lighter) and `rim` (the thin edge
 * light on the other side). Skin takes its colour from a wide average of his own skin, so single pixels do not make it mottled.
 */
const box2 = (a, r) => blur(blur(a, r), r);
const him = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) him[y * W + x] = CUT ? +inside(x, y, 0) : +!bg[y * W + x];
const hairAt = flags.hairseed ? hairField(...flags.hairseed.split(',').map(Number)) : null;
const isSkin = (k) => { const i = k * 4, r = img.data[i], b = img.data[i + 2]; return him[k] === 1 && r - b > 20 && L[k] > 0.3 && !(hairAt && hairAt.map[k]); };
const SKIN = Float32Array.from(L, (_, k) => +isSkin(k)), part7 = box2(SKIN, 6), part2 = box2(SKIN, 2);
const wide = [0, 1, 2].map((n) => box2(SKIN.map((v, k) => v * img.data[k * 4 + n]), 6)), near2 = [0, 1, 2].map((n) => box2(SKIN.map((v, k) => v * img.data[k * 4 + n]), 2));
const L1 = blur(L, 1), LIGHTS = DEPTH ? lights() : null;
function lights() {
  const scale = (PR[2] - PR[0]) / W, z = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) z[y * W + x] = (depthByte(...toPhoto(x, y)) / 255) * (Z_MAX - Z_MIN) / scale;
  const Z = box2(z, 4), key = new Float32Array(W * H), rim = new Float32Array(W * H), M = box2(Float32Array.from(him), 5), l = [0.62, -0.5, 0.6];
  let sum = 0, n = 0;
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) { const k = y * W + x; if (!him[k]) continue; const a = -(Z[k + 3] - Z[k - 3]) / 6, b = -(Z[k + 3 * W] - Z[k - 3 * W]) / 6, d = Math.hypot(a, b, 1);
    key[k] = Math.max(0, (a * l[0] + b * l[1] + l[2]) / d); if (SKIN[k]) { sum += key[k]; n++; }
    const gx = M[k + 3] - M[k - 3], gy = M[k + 3 * W] - M[k - 3 * W], g = Math.hypot(gx, gy) || 1, away = (gx * 0.92 + gy * 0.38) / g; // the outline's inner side, facing left and up
    rim[k] = Math.max(0, Math.min(1, (0.93 - M[k]) / 0.3)) * Math.max(0.12, Math.min(1, away * 1.3)); }
  const mean = sum / n; for (let k = 0; k < W * H; k++) key[k] = Math.max(0, Math.min(1, 0.5 + (key[k] - mean) * 0.95));
  return { key: blur(key, 4), rim, M };
}
const lightBytes = (x, y) => { const k = Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x))); return LIGHTS ? [Math.round(LIGHTS.key[k] * 255), Math.round(LIGHTS.rim[k] * 255)] : [128, 0]; };

/** Eyes (--eyes=<json>): the lid lines and iris measured in the photo, input px. Each eye is drawn in its own fine dots with parts that can move. */
const EYES = flags.eyes ? JSON.parse(flags.eyes) : [], MOUTHR = flags.mouthr ? flags.mouthr.split(',').map(Number) : null;
const curve = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], t = (x - x0) / (x1 - x0), m = (j) => { const p = pts[Math.max(0, j - 1)], q = pts[Math.min(pts.length - 1, j + 1)]; return (q[1] - p[1]) / (q[0] - p[0]) * (x1 - x0); }, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m(i - 1) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * m(i); } return pts[pts.length - 1][1]; };
const eyeAt = (x, y) => EYES.find((e) => x > e.up[0][0] && x < e.up[e.up.length - 1][0] && y > curve(e.up, x) - 1 && y < curve(e.low, x) + 0.5);
const nearEye = (x, y, m = 0) => EYES.some((e) => { const a = e.up[0][0], b = e.up[e.up.length - 1][0]; return ((x - (a + b) / 2) / ((b - a) / 2 + 9 + m)) ** 2 + ((y - e.iris[1]) / (23 + m)) ** 2 < 1; });
const BROWS = flags.brows ? JSON.parse(flags.brows) : [], nearBrow = (x, y, m = 0) => BROWS.some(([a, b, c, d]) => ((x - a) / (c + m)) ** 2 + ((y - b) / (d + m)) ** 2 < 1);
const nearMouth = (x, y, m = 0) => !!MOUTHR && ((x - MOUTHR[0]) / (MOUTHR[2] + m)) ** 2 + ((y - MOUTHR[1]) / (MOUTHR[3] + m)) ** 2 < 1;
const PART = { iris: 1, lid: 2, lash: 3 }, TRAVEL = 40; // travel: how far a lid dot goes in a blink, input px, stored in 6 bits
const eyeByte = (kind, travel = 0) => (kind << 6) | Math.max(0, Math.min(63, Math.round(travel / TRAVEL * 63)));
function eyeDots(whole) {
  const s = Math.max(2.1, whole * 0.36), out = [], big = (size) => size * s / whole, put = (x, y, size, alpha, c, e = 0) => out.push([x, y, big(size), alpha, c, e]);
  for (const e of EYES) {
    const [ix, iy, ir] = e.iris, x0 = e.up[0][0], x1 = e.up[e.up.length - 1][0], grid = [];
    for (let r = 0, y = iy - 26; y < iy + 26; r++, y += s * 0.866) for (let x = x0 + (r % 2 ? s / 2 : 0); x < x1; x += s) if (eyeAt(x, y)) grid.push([x, y]);
    for (const [x, y] of grid) { const up = curve(e.up, x), low = curve(e.low, x), f = (y - up) / Math.max(1, low - up), side = Math.min(1, Math.min(x - x0, x1 - x) / 16), v = (0.6 + 0.4 * Math.min(1, f * 2.2)) * (0.72 + 0.28 * side); put(x, y, 1.25, 0.96, [138 * v, 121 * v, 113 * v]); } // white, in the shade of the lid
    for (let r = 0, y = iy - ir; y <= iy + ir; r++, y += s * 0.8) for (let x = ix - ir + (r % 2 ? s * 0.46 : 0); x <= ix + ir; x += s * 0.92) {
      const d = Math.hypot(x - ix, y - iy) / ir; if (d > 1 || y < curve(e.up, x) - 1.5 || y > curve(e.low, x) + 1) continue;
      const glow = Math.max(0, (y - iy) / ir) * (1 - Math.abs(d - 0.68) * 2.2), c = d < 0.45 ? [9, 8, 10] : d > 0.84 ? [20, 15, 16] : [36 + 46 * Math.max(0, glow), 25 + 26 * Math.max(0, glow), 21 + 13 * Math.max(0, glow)]; put(x, y, 1.42, 1, c, eyeByte(PART.iris)); }
    put(e.light[0], e.light[1], 1.55, 0.95, [214, 208, 200], eyeByte(PART.iris));
    for (let x = x0 + 5; x < x1 - 3; x += s * 0.8) put(x, curve(e.low, x) + 0.6, 1.0, 0.8, [84, 52, 44]);
    const q = (Math.round(iy - 19) * W + Math.round(ix)), skin = [0, 1, 2].map((n) => wide[n][q] / Math.max(0.05, part7[q]) * 0.68);
    for (const [x, y] of grid) { const up = curve(e.up, x); put(x, up, 1.08, 1, skin, eyeByte(PART.lid, Math.max(1, y - up))); }
    for (let x = x0; x <= x1; x += s * 0.55) { const up = curve(e.up, x), t = (x - x0) / (x1 - x0), out2 = e.outer < 0 ? 1 - t : t, thick = 0.95 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.8)) + 0.35 * out2, tr = Math.max(1, curve(e.low, x) - up); // lash line, heavier outside
      put(x, up - 0.4, thick, 0.97, [20, 15, 17], eyeByte(PART.lash, tr)); if (t > 0.12 && t < 0.92) put(x, up - 1.9, thick * 0.8, 0.85, [30, 21, 22], eyeByte(PART.lash, tr)); }
  }
  return out;
}
/** The under-layer: big soft dots that fill his outline (the cut-out mask), so the page's colour never shows between the dots of his skin. The page gives their colour. */
function underLayer(whole) {
  const out = [], s = whole * 2.3; if (CUT && EYES.length) for (let r = 0, y = 0; y < H + s; r++, y += s * 0.866) for (let x = r % 2 ? s / 2 : 0; x < W + s; x += s) if (inside(Math.min(W - 1, x), Math.min(H - 1, y), 27)) out.push([Math.min(W - 1, x), Math.min(H - 1, y), 1.26, 1, [20, 13, 10], 2]); // drawn four times this size
  return out;
}
/** Behind the lips: the dark, which the page stretches over the opening (its top row is the lip line, its last 11 px lower), and the upper teeth. */
function mouthInside(whole) {
  const out = [], s = whole * 0.5; if (!MOUTHR || !flags.lipline) return out; const half = +flags.lipline, [x0, y0] = LM.mouth, rows = 7;
  for (let r = 0; r < rows; r++) for (let x = x0 - half + (r % 2 ? s / 2 : 0); x < x0 + half; x += s) { const t = r / (rows - 1), tongue = Math.max(0, t - 0.55) * 1.6 * Math.max(0, 1 - ((x - x0) / half / 0.7) ** 2); out.push([x, y0 + t * 11, 0.72, 0.96, [24 + 44 * tongue, 10 + 17 * tongue, 13 + 18 * tongue], 1]); }
  const g = whole * 0.4; for (let r = 0, y = y0 - 4; y < y0 + 6; r++, y += g * 0.84) for (let x = x0 - 41 + (r % 2 ? g / 2 : 0); x < x0 + 41; x += g) { const far = ((x - x0) / 41) ** 2, side = 1 - 0.6 * far, shade = Math.min(1, 0.5 + 0.5 * (y - y0 + 4) / 7); if (y - y0 > 5 - 5.5 * far - (r % 2 ? 0.4 : 0)) continue; out.push([x, y, 0.42, 0.95, [150, 131, 118].map((v) => v * side * shade), 7]); }
  return out;
}

const hair = hairAt;
function hairField(sx, sy) {
  const map = new Uint8Array(W * H), todo = [[sx, sy]], wall = blur(L, 12);
  const ok = (x, y) => { const k = y * W + x, [r, , b] = px(x, y); if (y > HT.low || r - b > 26) return false; return CUT && !inside(x, y, 0) ? L[k] < wall[k] - 0.1 : L[k] < HT.thr; };
  while (todo.length) { const [x, y] = todo.pop(); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || map[y * W + x] || !ok(x, y)) continue; map[y * W + x] = 1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) todo.push([x + a, y + b]); }
  // direction: across the strongest change of light, averaged over a few px; light is clipped so the wall does not outvote the strands
  const S = blur(L.map((v) => Math.min(v, 0.26)), 1), xx = new Float32Array(W * H), yy = new Float32Array(W * H), xy = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x, gx = S[k + 1] - S[k - 1], gy = S[k + W] - S[k - W]; xx[k] = gx * gx; yy[k] = gy * gy; xy[k] = gx * gy; }
  const X = blur(xx, 6), Y = blur(yy, 6), Z = blur(xy, 6), dir = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) dir[k] = 0.5 * Math.atan2(2 * Z[k], X[k] - Y[k]) + Math.PI / 2;
  // light averaged over hair only, so the skin and the wall beside it do not turn the edge grey
  const own = blur(L.map((v, k) => (map[k] ? Math.min(v, 0.24) : 0)), 2), part = blur(Float32Array.from(map), 2), deep = blur(Float32Array.from(map), 5), shine = own.map((v, k) => v / Math.max(0.05, part[k])), cells = []; for (let k = 0; k < W * H; k++) if (map[k]) cells.push(k);
  const sorted = cells.filter((k) => deep[k] > 0.95).map((k) => shine[k]).sort((a, b) => a - b), at = (p) => sorted[Math.floor(p * (sorted.length - 1))];
  return { map, dir, shine, deep, cells, lo: at(0.25), hi: at(0.97) };
}
const isHair = (x, y) => { const a = Math.round(x), b = Math.round(y); return a >= 0 && b >= 0 && a < W && b < H && hair.map[b * W + a] === 1; };
const seeded = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
function hairMass(whole) {
  const out = [], step = whole * 1.05, r = whole * 0.9;
  for (let row = 0, y = 0; y < Math.min(H, HT.low); row++, y += step * 0.866) for (let x = row % 2 ? step / 2 : 0; x < W; x += step) {
    let n = 0; for (let a = 0; a < 8; a++) { const u = x + Math.cos(a * 0.785) * r, v = y + Math.sin(a * 0.785) * r; if (isHair(u, v) || (CUT && inside(u, v, 2))) n++; } // it may run on under the forehead's first dots, never past the outline
    if (n === 8 && isHair(x, y)) out.push([x, y, 1.7, 0.94, [9, 10, 14]]);
  }
  return out;
}
function hairDots(whole) {
  const R = seeded(11), out = [], gap = whole * 0.74, along = whole * 0.6, grid = new Map(), key = (x, y) => Math.floor(x / gap) + ',' + Math.floor(y / gap);
  const near = (x, y, id, d) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v, w] of grid.get(key(x + a * gap, y + b * gap)) ?? []) if (w !== id && Math.hypot(u - x, v - y) < d) return true; return false; };
  const seeds = hair.cells.filter(() => R() < 0.25); for (let i = seeds.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
  seeds.forEach((k, id) => {
    const x0 = k % W, y0 = Math.floor(k / W); if (near(x0, y0, -1, gap * 0.95)) return;
    const half = (sign) => { const line = []; let x = x0, y = y0, px0 = Math.cos(hair.dir[k]) * sign, py0 = Math.sin(hair.dir[k]) * sign, loose = R() < 0.4 ? 1 + Math.floor(R() * 3) : 0; const max = 5 + R() * 13;
      for (let i = 0; i < max; i++) {
        if (isHair(x, y)) { const q = Math.round(y) * W + Math.round(x); let dx = Math.cos(hair.dir[q]), dy = Math.sin(hair.dir[q]); if (dx * px0 + dy * py0 < 0) { dx = -dx; dy = -dy; } const bend = 0.6; px0 += (dx - px0) * bend; py0 += (dy - py0) * bend; const n = Math.hypot(px0, py0) || 1; px0 /= n; py0 /= n; }
        x += px0 * along; y += py0 * along;
        const free = !isHair(x, y); if (free && (loose-- <= 0 || y > HT.low - 60)) break; // a few strands end past the outline, or lie over the forehead
        if (near(x, y, id, gap * 0.8)) break;
        line.push([x, y, free && (CUT && inside(x, y, 0) ? 'skin' : 'wall')]);
      } return line; };
    const line = [...half(-1).reverse(), [x0, y0, false], ...half(1)], own = 0.55 + R() * 0.75;
    line.forEach(([x, y, free], i) => {
      const at = key(x, y); grid.set(at, [...(grid.get(at) ?? []), [x, y, id]]);
      const q = Math.min(H - 1, Math.round(y)) * W + Math.min(W - 1, Math.round(x)), taper = line.length < 3 ? 0.6 : Math.min(1, 0.45 + 0.3 * Math.min(i, line.length - 1 - i));
      const shine = Math.max(0, Math.min(1, (hair.shine[q] - hair.lo) / (hair.hi - hair.lo))) * Math.max(0, Math.min(1, (hair.deep[q] - 0.62) / 0.33)), // the outline's own pixels are mixed with the wall
        w = free === 'skin' ? 0.05 : free ? 0.4 : Math.min(1, (0.08 + 0.62 * shine * shine * Math.max(0.25, Math.min(1, (HT.low - 40 - y) / 60))) * own);
      const rim = free === 'skin' ? 0 : free ? 0.45 : CUT && y < HT.low - 30 && !inside(x, y, 5) ? 0.42 * own : CUT && !inside(x, y, 12) ? 0.12 : 0;
      const c = HT.dark.map((v, n) => Math.round((v + (HT.light[n] - v) * w) * (1 - rim) + HT.rim[n] * rim * (0.7 + 0.3 * own)));
      out.push([x, y, (rim > 0.2 ? 0.42 : 0.44 + 0.4 * w) * taper + 0.08, free === 'skin' ? 0.9 : free ? 0.55 : 0.8 + 0.18 * w, c, free === 'wall' || (free !== 'skin' && CUT && !inside(x, y, 9)) ? 8 : 0]);
    });
  });
  return out;
}
/** The fringe: thin dark wisps that leave the hairline and lie over the forehead. Drawn last, over the skin. */
function hairWisps(whole) {
  const R = seeded(5), out = [], roots = [];
  for (const k of hair.cells) { const x = k % W, y = Math.floor(k / W); if (y > HT.low - 70 || !inside(x, y + 7, 12) || isHair(x, y + 3) || L[k + 6 * W] < 0.3) continue; if (roots.every(([u, v]) => Math.hypot(u - x, v - y) > whole * 1.5)) roots.push([x, y]); }
  for (const [x0, y0] of roots) {
    if (R() < 0.25) continue;
    const q = Math.max(0, y0 - 4) * W + x0; let a = hair.dir[q]; if (Math.sin(a) < 0 || (Math.abs(Math.sin(a)) < 0.2 && Math.cos(a) > 0 && x0 < W * 0.55)) a += Math.PI;
    const down = Math.cos(a) < 0 ? -1 : 1, n = 5 + Math.floor(R() * 9); a += down * (0.3 + R() * 0.45);
    let x = x0 - Math.cos(a) * whole, y = y0 - Math.sin(a) * whole;
    for (let i = 0; i < n; i++) { a += down * 0.03; x += Math.cos(a) * whole * 0.5; y += Math.sin(a) * whole * 0.5; if (!inside(x, y, 4)) break; out.push([x, y, 0.8 - (0.4 * i) / n, 0.95, [16, 16, 21]]); }
  }
  return out;
}
/** The edge light: fine dots close together just inside his outline, only where it faces left and up. */
function rimLine(whole) {
  const out = [], s = Math.max(2.4, whole * 0.42), took = new Map(), at = (x, y) => Math.floor(x / s) + ',' + Math.floor(y / s); if (!LIGHTS) return out;
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) { const k = y * W + x, m = LIGHTS.M[k]; if (!him[k] || m < 0.6 || m > 0.86 || LIGHTS.rim[k] < 0.02) continue;
    const gx = LIGHTS.M[k + 3] - LIGHTS.M[k - 3], gy = LIGHTS.M[k + 3 * W] - LIGHTS.M[k - 3 * W], away = Math.max(0, (gx * 0.92 + gy * 0.38) / (Math.hypot(gx, gy) || 1)); if (away < 0.25) continue;
    let free = true; for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1; b++) for (const [u, v] of took.get(at(x + a * s, y + b * s)) ?? []) if (Math.hypot(u - x, v - y) < s) free = false; if (!free) continue;
    took.set(at(x, y), [...(took.get(at(x, y)) ?? []), [x, y]]); const i = k * 4; const soft = (m > 0.72 ? 0.35 : 1) * (0.55 + 0.45 * Math.sin(x * 0.05 + y * 0.083)) * Math.min(1, away) ** 1.5; if (soft < 0.08) continue; out.push([x, y, 0.3 + 0.12 * soft, 0.12 + 0.5 * soft, hair && isHair(x, y) ? HT.dark : [img.data[i] * 0.7, img.data[i + 1] * 0.7, img.data[i + 2] * 0.7], 0, Math.round(255 * Math.min(1, 0.35 + 0.6 * soft))]); }
  return out;
}
/** One hair dot as an output row. Its depth is read a little inside the head, because the outline itself has none. */
/** Dots only a turn shows: his ears and the strip in front of them, from the turned frames (4), and the neck behind the jaw (6). */
const sideAt = new Map(), sideHair = new Map();
/**
 * The hair at his side, in frame pixels: where it is (dark on average, so one odd pixel makes no hole), its light, and its direction, which
 * follows the outline and falls a little to the back. The video is too coarse to show single strands, so they are drawn like the front ones.
 */
function hairOf(rows, at) {
  if (sideHair.has(rows)) return sideHair.get(rows);
  const w = Math.max(...rows.map((r) => r[0])) + 1, h = Math.max(...rows.map((r) => r[1])) + 1, sum = (get, r) => { const o = new Float32Array(w * h), t = new Float32Array(w * h), a = Float32Array.from({ length: w * h }, (_, k) => get(k)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let d = -r; d <= r; d++) if (x + d >= 0 && x + d < w) t[y * w + x] += a[y * w + x + d]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let d = -r; d <= r; d++) if (y + d >= 0 && y + d < h) o[y * w + x] += t[(y + d) * w + x]; return o; };
  const px = (k) => at.get((k % w) + ',' + Math.floor(k / w)), n = sum((k) => +!!px(k), 2), l = sum((k) => { const q = px(k); return q ? lum(q[5], q[6], q[7]) : 0; }, 2), c = sum((k) => { const q = px(k); return q ? q[5] - q[7] : 0; }, 2);
  const is = Uint8Array.from(n, (v, k) => +(!!px(k) && l[k] / v < 0.36 && c[k] / v < 30 && px(k)[3] < 900)), wide = sum((k) => is[k], 7), light = Float32Array.from(l, (v, k) => v / Math.max(1, n[k]));
  const tones = [...light].filter((_, k) => is[k]).sort((a, b) => a - b), o = { w, h, is, light, wide, lo: tones[Math.floor(tones.length * 0.1)], hi: tones[Math.floor(tones.length * 0.97)] }; sideHair.set(rows, o); return o;
}
/** Dark mass first, then strands along the hair's direction. `unit`: frame pixels in one input pixel. */
function sideStrands(rows, at, whole, unit, dir) {
  const f = hairOf(rows, at), { w, h, is, wide } = f, R = seeded(31), mass = [], out = [], gap = whole * 0.74 * unit, along = whole * 0.6 * unit, taken = [], has = (x, y) => x >= 0 && y >= 0 && x < w && y < h && is[Math.floor(y) * w + Math.floor(x)] === 1;
  const place = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, me = at.get(a + ',' + b), r = at.get(a + 1 + ',' + b) ?? me, d = at.get(a + ',' + (b + 1)) ?? me; return [2, 3, 4].map((n) => me[n] + (Math.abs(r[4] - me[4]) < 30 ? (r[n] - me[n]) * u : 0) + (Math.abs(d[4] - me[4]) < 30 ? (d[n] - me[n]) * v : 0)); };
  const put = (list, x, y, size, alpha, c) => { const [X, Y, z] = place(x, y); list.push([(X - PR[0]) / (PR[2] - PR[0]) * W, (Y - PR[1]) / (PR[3] - PR[1]) * H, size, alpha, c, 4, undefined, z]); };
  const step = whole * 0.95 * unit, near = whole * 0.3 * unit, deep = (x, y) => [0, 1, 2, 3, 4, 5, 6, 7].every((a) => has(x + Math.cos(a * 0.785) * near * 1.7, y + Math.sin(a * 0.785) * near * 1.7)); // strands stay on the mass, so none stands beside him
  for (let j = 0, y = 0; y < h; j++, y += step * 0.866) for (let x = j % 2 ? step / 2 : 0; x < w; x += step) if (has(x, y) && [0, 1, 2, 3, 4, 5, 6, 7].every((a) => has(x + Math.cos(a * 0.785) * near, y + Math.sin(a * 0.785) * near))) put(mass, x, y, 1.5, 0.96, [10, 11, 15]);
  const aim = (x, y) => { const k = Math.floor(y) * w + Math.floor(x), gx = (wide[k + 3] ?? 0) - (wide[k - 3] ?? 0), gy = (wide[k + 3 * w] ?? 0) - (wide[k - 3 * w] ?? 0); let a = Math.hypot(gx, gy) < 6 ? Math.PI / 2 : Math.atan2(gx, -gy); if (Math.sin(a) < 0) a += Math.PI; return a * 0.65 + (Math.PI / 2 - dir * 0.3) * 0.35; };
  const seeds = []; for (let k = 0; k < w * h; k++) if (is[k]) for (let i = 0; i < 2; i++) seeds.push([k % w + R(), Math.floor(k / w) + R()]); for (let i = seeds.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
  const free = (x, y, id, d) => taken.every(([u, v, q]) => q === id || Math.abs(u - x) > d || Math.hypot(u - x, v - y) > d);
  seeds.forEach(([x0, y0], id) => { if (!deep(x0, y0) || !free(x0, y0, -1, gap * 0.95)) return; const half = (sign) => { const line = [], max = 4 + R() * 9; let x = x0, y = y0; for (let i = 0; i < max; i++) { const a = aim(x, y); x += Math.cos(a) * along * sign; y += Math.sin(a) * along * sign; if (!has(x, y) || !deep(x, y) || !free(x, y, id, gap * 0.8)) break; line.push([x, y]); } return line; };
    const line = [...half(-1).reverse(), [x0, y0], ...half(1)], own = 0.5 + R() * 0.8; line.forEach(([x, y], i) => { taken.push([x, y, id]); const k = Math.floor(y) * w + Math.floor(x), t = Math.max(0, Math.min(1, (f.light[k] - f.lo) / (f.hi - f.lo))), v = Math.min(1, (0.1 + 0.34 * t) * own), taper = line.length < 3 ? 0.6 : Math.min(1, 0.45 + 0.3 * Math.min(i, line.length - 1 - i));
      put(out, x, y, (0.46 + 0.4 * v) * taper + 0.08, 0.86 + 0.12 * v, HT.dark.map((c, n) => c + (HT.light[n] - c) * v)); }); });
  return [mass, out];
}
function sideDots(whole) {
  const out = [], mass = [], strands = [], tone = (c) => { const m = lum(...c) * 255; return c.map((v) => (m + (v - m) * SK.sat) * SK.gain); }; let R = seeded(21);
  for (const { scale, rows } of SIDE) { const s = whole * 0.8 * (PR[2] - PR[0]) / W * scale, at = sideAt.get(rows) ?? new Map(rows.map((r) => [r[0] + ',' + r[1], r])), hairy = hairOf(rows, at), w = Math.max(...rows.map((r) => r[0])), h = Math.max(...rows.map((r) => r[1]));
    for (let j = 0, y = s / 2; y < h; j++, y += s * 0.866) for (let x = j % 2 ? s / 2 : 0; x < w; x += s) { const u = Math.round(x + (R() - 0.5) * s * 0.15), v = Math.round(y + (R() - 0.5) * s * 0.15), me = at.get(u + ',' + v); if (!me || hairy.is[v * hairy.w + u]) continue;
      let c = [0, 0, 0], n = 0; sideAt.set(rows, at); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = at.get(u + a + ',' + (v + b)); if (q) { n++; c = c.map((o, i) => o + q[5 + i]); } } c = c.map((o) => o / n); if (me[3] < 860 && (c[0] - c[2] < 36 || hairy.wide[v * hairy.w + u] > 70)) continue; // beside his hair: mixed with the wall behind him
      out.push([(me[2] - PR[0]) / (PR[2] - PR[0]) * W, (me[3] - PR[1]) / (PR[3] - PR[1]) * H, 0.84 * SK.size, 0.97, tone(c), 4, undefined, me[4]]); }
    const [m, l] = sideStrands(rows, at, whole, (PR[2] - PR[0]) / W * scale, rows[0][2] < 530 ? 1 : -1); mass.push(...m); strands.push(...l); }
  if (WEIGHT && SIDE.length) { const s = whole * 0.9, k = Math.round(H * 0.79) * W + Math.round(W * 0.47), skin = [0, 1, 2].map((n) => wide[n][k] / Math.max(0.05, part7[k]) * 0.68);
    for (let j = 0, y = 0; y < H; j++, y += s * 0.866) for (let x = j % 2 ? s / 2 : 0; x < W; x += s) { const [X, Y] = toPhoto(x, y); if (Y < 1130 || X < 345 || X > 735 || byteAt(WEIGHT, X, Y) < 250 || byteAt(WEIGHT, X, Y + 75) > 250) continue; const t = (X - 537) / 218, deep = [1, 2, 3, 4, 5].findIndex((n) => byteAt(WEIGHT, X, Y + n * 15) < 250) / 5; // in the shade of the jaw, darker further up
      out.push([x, y, 1.05, 0.95, skin.map((v) => v * (1 - 0.4 * deep)), 6, undefined, -205 - 215 * (1 - Math.sqrt(1 - Math.min(1, t * t)))]); } }
  return [...mass, ...[...out, ...strands].sort((a, b) => a[7] - b[7])];
}
/** The place on his cheek beside an ear or the edge: the lamp reaches the side of his head as it does that. */
const inward = (x, y) => { let u = x, v = Math.min(y, H * 0.6); for (let i = 0; i < 40 && lightBytes(u, v)[1] + (inside(u, v, 34) ? 0 : 255) > 60; i++) u += (W * 0.47 - u) * 0.03; return [u, v]; };
function row([x, y, size, alpha, c, eye = 0, rim, deep]) {
  if (deep !== undefined) return [+((x - CX0) / CW * 1000).toFixed(2), +((y - CY0) / CH * 1000).toFixed(2), Math.round(size * 100), Math.round(alpha * 100), ...c.map((v) => Math.max(0, Math.min(255, Math.round(v)))), Math.round((deep - Z_MIN) / (Z_MAX - Z_MIN) * 255), 128, lightBytes(...(eye === 4 ? inward(x, y) : [x, y]))[0], 0, eye, eye === 4 ? 255 : 140];
  let ux = x, uy = y; for (let i = 0; CUT && i < 14 && !inside(ux, uy, 14); i++) { ux += (W * 0.47 - ux) * 0.06; uy += (H * 0.36 - uy) * 0.06; }
  return [+((x - CX0) / CW * 1000).toFixed(2), +((y - CY0) / CH * 1000).toFixed(2), Math.round(size * 100), Math.round(alpha * 100), ...c.map((v) => Math.max(0, Math.min(255, Math.round(v)))), ...(DEPTH ? [...(rim !== undefined && !(hair && isHair(x, y)) ? turnBytes(x, y) : turnBytes(ux, uy)), ...(rim !== undefined ? [128, rim] : eye && eye !== 8 ? [128, 0] : hair && isHair(x, y) ? [lightBytes(ux, uy)[0], Math.round(lightBytes(x, y)[1] * 0.35)] : lightBytes(x, y)), rim !== undefined ? 3 : eye, eye === 2 ? weightByte(x, y) : hair && isHair(x, y) ? 255 : weightByte(x, y)] : [])];
}
/** The ears as the front photo shows them; they give way to the measured ones as he turns. */
const isEar = (x, y) => { const [X, Y] = toPhoto(x, y); return SIDE.length > 0 && Y > 838 && Y < 1080 && (X < 230 + 24 * Math.min(1, (Y - 850) / 220) || X > 807 - 18 * Math.min(1, (Y - 850) / 200)); };
const nearEyeLine = (x, y) => EYES.some((e) => x > e.up[0][0] - 3 && x < e.up[e.up.length - 1][0] + 3 && y > curve(e.up, x) - 4 && y < curve(e.low, x) + 3);
function build(whole, last = false) {
  const pts = [], fine = new Map(), cell = (x, y) => `${Math.floor(x / whole)},${Math.floor(y / whole)}`;
  // The fine grid runs half a step past the oval, and the coarse one skips any place too close to it, so the seam shows no gap.
  const close = (x, y, reach = EYES.length ? 0.37 : 0.46) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v] of fine.get(cell(x + a * whole, y + b * whole)) ?? []) if (Math.hypot(u - x, v - y) < whole * reach) return true; return false; };
  const small = (x, y, m = 0) => nearEye(x, y, m) || nearMouth(x, y, m) || nearBrow(x, y, m);
  for (const part of OVAL ? [...(EYES.length ? ['small'] : []), 'face', 'rest'] : ['all']) { const share = part === 'small' ? FINE * 0.68 : part === 'face' ? FINE : 1, spacing = whole * share; const dy = spacing * 0.866;
  for (let row = 0, y = CY0 + 1; y < CY1; row++, y += dy) for (let x = CX0 + (row % 2 ? spacing / 2 : 0); x < CX1; x += spacing) {
    const jx = x + (rnd() - 0.5) * spacing * T.jitter, jy = y + (rnd() - 0.5) * spacing * T.jitter;
    const ix = Math.round(jx), iy = Math.round(jy); if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
    if (part === 'small' && (!small(jx, jy) || eyeAt(jx, jy))) continue;
    if (part === 'face' && (!inOval(jx, jy, whole * 0.5) || (EYES.length && (small(jx, jy) || close(jx, jy, 0.25))))) continue;
    if (part === 'rest' && (inOval(jx, jy) || close(jx, jy))) continue;
    if (part === 'face' || part === 'small') { const at = cell(jx, jy); fine.set(at, [...(fine.get(at) ?? []), [jx, jy]]); }
    // drop if the 3x3 neighbourhood is mostly background (clean silhouette)
    let nb = 0; for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) nb += bgE[Math.min(H - 1, Math.max(0, iy + b)) * W + Math.min(W - 1, Math.max(0, ix + a))]; if (CUT ? !inside(jx, jy) : nb > 4) continue;
    const k = iy * W + ix; if (hair && (hair.map[k] || (hair.deep[k] > 0.72 && jy < HT.low - 30))) continue; // nor in a small hole of the hair
    if (hair && jy < 353 && !SKIN[k] && L[k] > 0.5 && part7[k] < 0.5 && !small(jx, jy, 4)) continue; // the wall, seen through the edge of the hair
     let l = L[k] + T.contrast * 0.75 * (L[k] - B[k]); l = Math.min(1, Math.max(0, l));
    // shoulder: tame blown highlights (skin, white shirt) so the features inside them keep tone
    if (l > T.shoulder) l = T.shoulder + (l - T.shoulder) * 0.42;
    const [r, g, b] = px(ix, iy);
    let size, alpha, c;
    if (LIGHT) {
      let dark = Math.pow(1 - l, 0.85); dark = Math.min(1, Math.max(0, (dark - 0.04) * 1.25));
      const m = (r + g + b) / 3, sat = 1.35; const cc = [r, g, b].map(v => m + (v - m) * sat); const t = Math.min(1, Math.max(0, 0.15 + dark * 0.7));
      c = cc.map((v, i) => Math.round(Math.min(255, Math.max(0, v * (1 - t * 0.6) + INK[i] * t * 0.6))));
      size = 0.38 + 0.62 * Math.pow(dark, 0.7); alpha = 0.55 + 0.45 * Math.pow(dark, 0.6);
    } else {
      // dark page: brightness drives dot size and opacity, colour is the photo's, lifted and saturated so hair and blazer stay visible
      // dark page: tone (local-contrast luminance, gamma-lifted) drives size and opacity; colour is the photo's own, saturated, dimmed in the shadows
      // and floored at a dark slate so hair and eye sockets stay a visible mass instead of vanishing
      const tone = Math.pow(Math.min(1, l / 0.9), T.gamma);
      const m = (r + g + b) / 3; const cc = [r, g, b].map(v => m + (v - m) * T.sat); const k2 = T.dim + (T.hi - T.dim) * tone;
      const fl = (r > b + 12) ? T.wfloor : T.floor; c = cc.map((v, i) => Math.round(Math.min(T.cap, Math.max(fl[i], v * k2))));
      size = T.min + (T.max - T.min) * tone; alpha = 0.58 + 0.4 * tone;
      // Skin: his own colour, averaged; one dot size, so form comes from the light and not from the grid.
      if (EYES.length && (SKIN[k] || (LIGHTS.M[k] < 0.92 && L[k] > 0.3 && jy > 360 && jy < 575 && part7[k] > 0.12))) { // his outline too, where the photo's pixels are mixed with the wall: it takes the colour a little further in
        let k = iy * W + ix; if (!hair.map[k] && jy > 360 && jy < 575) for (let i = 0; i < 14 && LIGHTS.M[k] < 0.985; i++) k += jx < W * 0.47 ? 1 : -1;
         const lips = nearMouth(jx, jy), [src, w] = lips ? [near2, part2] : [wide, part7], base = [0, 1, 2].map((n) => src[n][k] / Math.max(0.05, w[k])), own = lum(...base), f = Math.max(0.62, Math.min(1.08, (L1[k] / own) ** 0.7)), m = lum(...base) * 255;
        c = base.map((v) => Math.round(Math.max(0, Math.min(255, (m + (v - m) * SK.sat) * f * SK.gain)))); size = SK.size; alpha = 0.97; }
      // Brows, eyes and beard (inside --oval): a dark neutral with the photo's own strands stretched, so they stay features and not holes.
      if (inOval(jx, jy) && (nearBrow(jx, jy) ? L1[k] < 0.4 && r - b < 38 : L[k] < 0.32 && r - b < 24)) {
        const w = Math.max(0, Math.min(1, L[k] * 1.5 - 0.06 + (L[k] - B[k]) * T.strand));
        c = [21, 18, 21].map((v, i) => Math.round(v + ([84, 68, 64][i] - v) * w)); size = EYES.length ? 1.02 : 0.52 + 0.36 * w; alpha = 0.96;
      }
    }
    // The whites of the eyes, a little quieter: one bright dot there reads as a spark, not as an eye.
    if (!LIGHT && FEAT && L[k] > 0.4 && r - b < 45 && [LM.eyeL, LM.eyeR].some(([ex, ey]) => Math.abs(jx - ex) < 42 && Math.abs(jy - ey) < 20)) c = c.map((v) => Math.round(v * 0.76));
    pts.push([+((jx - CX0) / CW * 1000).toFixed(2), +((jy - CY0) / CH * 1000).toFixed(2), Math.round(size * share * 100), Math.round(alpha * 100), c[0], c[1], c[2], ...(DEPTH ? [...turnBytes(jx, jy), lightBytes(jx, jy)[0], Math.round(lightBytes(jx, jy)[1] * 0.3), isEar(jx, jy) ? 5 : hair && jy < 353 && !small(jx, jy, 4) && part7[k] < 0.5 ? 8 : 0, weightByte(jx, jy)] : [])]);
  }
  }
  // Where two grids meet a dot can be missing: a small one closes the hole, in the colour of its neighbour.
  if (hair && last) { const s = whole * FINE, at = new Map(), all = pts.map((p) => [p[0] / 1000 * CW + CX0, p[1] / 1000 * CH + CY0, p]), cellOf = (x, y) => Math.floor(x / whole) + ',' + Math.floor(y / whole); for (const p of all) { const c = cellOf(p[0], p[1]); at.set(c, [...(at.get(c) ?? []), p]); }
    const nearest = (x, y) => { let best = 1e9, from; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of at.get(cellOf(x + a * whole, y + b * whole)) ?? []) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; from = p[2]; } } return [best, from]; }, holes = [];
    for (let y = H * 0.2; y < H * 0.84; y += s * 0.16) for (let x = W * 0.15; x < W * 0.8; x += s * 0.16) { const k = Math.round(y) * W + Math.round(x), need = whole * (inOval(x, y) ? (small(x, y, whole * 0.3) ? 0.36 : 0.46) : 0.615); if (!him[k] || part7[k] < (y > H * 0.65 ? 0.3 : 0.7) || (y > H * 0.65 && L1[k] < 0.2) || hair.map[k] || eyeAt(x, y) || nearEyeLine(x, y) || !inside(x, y, 14)) continue; const [d] = nearest(x, y); if (d >= need) holes.push([d, x, y, need, k]); }
    for (const [, x, y, need, k] of holes.sort((p, q) => q[0] - p[0])) { const [d, from] = nearest(x, y); if (d < need || !from) continue; // the widest holes first
      const tint = [0, 1, 2].map((n) => wide[n][k] / Math.max(0.05, part7[k])), m = lum(...tint) * 255, f = Math.max(0.62, Math.min(1.08, (L1[k] / (m / 255)) ** 0.7)), dot = [+((x - CX0) / CW * 1000).toFixed(2), +((y - CY0) / CH * 1000).toFixed(2), Math.round(100 * Math.max(0.3, Math.min(0.86, d / whole / 0.58 - from[2] / 100 * 1.05))), from[3], ...tint.map((v) => Math.round(Math.max(0, Math.min(255, (m + (v - m) * SK.sat) * f * SK.gain)))), ...from.slice(7)]; pts.push(dot); const c = cellOf(x, y); at.set(c, [...(at.get(c) ?? []), [x, y, dot]]); } }
  if (hair) pts.push(...hairDots(whole).map(row));
  if (DEPTH) pts.sort((a, b) => a[7] - b[7]); // back to front: the renderer has no depth test
  // the black mass behind the strands is drawn before everything else
  return hair ? [...underLayer(whole).map(row), ...hairMass(whole).map(row), ...mouthInside(whole).map(row), ...sideDots(whole).map(row), ...pts, ...eyeDots(whole).map(row), ...rimLine(whole).map(row), ...hairWisps(whole).map(row)] : pts;
}
function target(n) { let lo = 2, hi = 14, best; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; const p = build(mid); if (p.length > n) lo = mid; else hi = mid; best = mid; } return [best, build(best, true)]; }
const [s1, desk] = target(T.desk), [s2, phone] = target(T.phone);
const meta = { spacing: { desktop: s1, phone: s2 }, cropW: CW, cropH: CH, aspect: CW / CH,
  // landmarks in 0..1000 crop space (x) and 0..1000 (y), estimated from the avatar
  ...Object.fromEntries(['mouth', 'nose', 'chest'].map(n => [n, [Math.round((LM[n][0] - CX0) / CW * 1000), Math.round((LM[n][1] - CY0) / CH * 1000)]])),
  eyes: [LM.eyeL, LM.eyeR].map(p => [Math.round((p[0] - CX0) / CW * 1000), Math.round((p[1] - CY0) / CH * 1000)]) };
// y is stored in 0..1000 of crop height (not width), so the renderer multiplies by aspect.
if (DEPTH) {
  const wide = CW / W * (PR[2] - PR[0]), tall = CH / H * (PR[3] - PR[1]); // the crop's size in photo px
  const left = toPhoto(CX0, CY0);
  const u = (X) => (X - left[0]) / wide, v = (Y) => (Y - left[1]) / tall;
  const mouth = toPhoto(...LM.mouth);
  meta.travel = TRAVEL / CH;
  meta.turn = { zMin: Z_MIN / wide, zMax: Z_MAX / wide, pivotZ: PIVOT_Z / wide, centreX: u(CENTRE_X), pivotY: v(PIVOT_Y), neck: [v(NECK[0]), v(NECK[1])], focal: FOCAL / wide, eyeV: v(1000), mouthZ: (Z_MIN + byteAt(TURN, ...mouth) / 255 * (Z_MAX - Z_MIN)) / wide };
}
fs.writeFileSync(out, `// generated by tools/make-points.mjs from a portrait photo. Row: x, y (0..1000), size%, alpha%, r, g, b\nwindow.FACE_POINTS=${JSON.stringify({ meta, desktop: desk, phone })};\n`);
console.log('desktop', desk.length, 'spacing', s1.toFixed(2), 'phone', phone.length, 'spacing', s2.toFixed(2), 'bytes', fs.statSync(out).size);

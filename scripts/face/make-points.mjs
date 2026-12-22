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
// --cutout=<mask.png> (scripts/face-depth, original photo pixels, 255 = him) replaces the flood fill. --inset: photo px kept clear of the outline.
const CUT = flags.cutout ? PNG.sync.read(fs.readFileSync(flags.cutout)) : null, EDGE = +(flags.inset || 5);
const HAIR = (flags.hair || '30,40,72;112,132,184').split(';').map((c) => c.split(',').map(Number)), FEAT = flags.features ? flags.features.split(',').map(Number) : null;
const inside = (x, y, INSET = EDGE) => { const [X, Y] = toPhoto(x, y); for (const [a, b] of [[0, 0], [INSET, 0], [-INSET, 0], [0, INSET], [0, -INSET]]) {
  const xx = Math.max(0, Math.min(CUT.width - 1, Math.round(X + a))), yy = Math.max(0, Math.min(CUT.height - 1, Math.round(Y + b))); if (CUT.data[(yy * CUT.width + xx) * 4] < 190) return false; } return true; };
// --oval=cx,cy,rx,ry (input px): the face itself gets a finer grid (--fine, a share of the spacing), so eyes, brows and beard stay readable.
const OVAL = flags.oval ? flags.oval.split(',').map(Number) : null, FINE = +(flags.fine || 0.76);
const inOval = (x, y, more = 0) => !!OVAL && ((x - OVAL[0]) / (OVAL[2] + more)) ** 2 + ((y - OVAL[1]) / (OVAL[3] + more)) ** 2 < 1;
function turnBytes(x, y) {
  const [X, Y] = toPhoto(x, y);
  const slope = (depthByte(X + 14, Y) - depthByte(X - 14, Y)) / 255 * (Z_MAX - Z_MIN) / 28; // dz/dx, both in photo px
  return [depthByte(X, Y), Math.round((Math.max(-3, Math.min(3, slope)) + 3) / 6 * 255)];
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
const INK = [31, 42, 60];
function build(whole) {
  const pts = [], fine = new Map(), cell = (x, y) => `${Math.floor(x / whole)},${Math.floor(y / whole)}`;
  // The fine grid runs half a step past the oval, and the coarse one skips any place too close to it, so the seam shows no gap.
  const close = (x, y) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v] of fine.get(cell(x + a * whole, y + b * whole)) ?? []) if (Math.hypot(u - x, v - y) < whole * 0.46) return true; return false; };
  for (const part of OVAL ? ['face', 'rest'] : ['all']) { const share = part === 'face' ? FINE : 1, spacing = whole * share; const dy = spacing * 0.866;
  for (let row = 0, y = CY0 + 1; y < CY1; row++, y += dy) for (let x = CX0 + (row % 2 ? spacing / 2 : 0); x < CX1; x += spacing) {
    const jx = x + (rnd() - 0.5) * spacing * T.jitter, jy = y + (rnd() - 0.5) * spacing * T.jitter;
    const ix = Math.round(jx), iy = Math.round(jy); if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
    if (part === 'face' && !inOval(jx, jy, whole * 0.5)) continue;
    if (part === 'rest' && (inOval(jx, jy) || close(jx, jy))) continue;
    if (part === 'face') { const at = cell(jx, jy); fine.set(at, [...(fine.get(at) ?? []), [jx, jy]]); }
    // drop if the 3x3 neighbourhood is mostly background (clean silhouette)
    let nb = 0; for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) nb += bgE[Math.min(H - 1, Math.max(0, iy + b)) * W + Math.min(W - 1, Math.max(0, ix + a))]; if (CUT ? !inside(jx, jy) : nb > 4) continue;
    const k = iy * W + ix; let l = L[k] + T.contrast * 0.75 * (L[k] - B[k]); l = Math.min(1, Math.max(0, l));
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
      // Hair, brows and beard: the photo's strands, stretched, so dark hair shows its direction instead of one flat slate.
      // --hair=dark;light;rim colours, --features=cx,cy,rx,ry (input px): inside it dark dots are brows, eyes or beard, outside it hair.
      if (inOval(jx, jy) && L[k] < 0.32 && r - b < 24) {
        const strand = Math.max(0, Math.min(1, L[k] * 1.5 - 0.06 + (L[k] - B[k]) * T.strand)), face = FEAT && ((jx - FEAT[0]) / FEAT[2]) ** 2 + ((jy - FEAT[1]) / FEAT[3]) ** 2 < 1;
        const rim = !face && CUT && !inside(jx, jy, 22) ? 0.3 : 0, [lo, hi] = face ? [[34, 34, 52], [92, 86, 112]] : HAIR, w = Math.min(1, strand + rim);
        c = lo.map((v, i) => Math.round(v + (hi[i] - v) * w)); size = 0.52 + 0.36 * w; alpha = 0.72 + 0.26 * w;
      }
    }
    // The whites of the eyes, a little quieter: one bright dot there reads as a spark, not as an eye.
    if (!LIGHT && FEAT && L[k] > 0.4 && r - b < 45 && [LM.eyeL, LM.eyeR].some(([ex, ey]) => Math.abs(jx - ex) < 42 && Math.abs(jy - ey) < 20)) c = c.map((v) => Math.round(v * 0.76));
    pts.push([+((jx - CX0) / CW * 1000).toFixed(2), +((jy - CY0) / CH * 1000).toFixed(2), Math.round(size * share * 100), Math.round(alpha * 100), c[0], c[1], c[2], ...(DEPTH ? turnBytes(jx, jy) : [])]);
  }
  }
  if (DEPTH) pts.sort((a, b) => a[7] - b[7]); // back to front: the renderer has no depth test
  return pts;
}
function target(n) { let lo = 2, hi = 9, best; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; const p = build(mid); if (p.length > n) lo = mid; else hi = mid; best = [mid, p]; } return best; }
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
  meta.turn = { zMin: Z_MIN / wide, zMax: Z_MAX / wide, pivotZ: PIVOT_Z / wide, centreX: u(CENTRE_X), pivotY: v(PIVOT_Y), neck: [v(NECK[0]), v(NECK[1])], mouthZ: (Z_MIN + depthByte(...mouth) / 255 * (Z_MAX - Z_MIN)) / wide };
}
fs.writeFileSync(out, `// generated by tools/make-points.mjs from a portrait photo. Row: x, y (0..1000), size%, alpha%, r, g, b\nwindow.FACE_POINTS=${JSON.stringify({ meta, desktop: desk, phone })};\n`);
console.log('desktop', desk.length, 'spacing', s1.toFixed(2), 'phone', phone.length, 'spacing', s2.toFixed(2), 'bytes', fs.statSync(out).size);

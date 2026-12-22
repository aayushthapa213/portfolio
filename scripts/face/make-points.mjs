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
const T = { desk: +(flags.desk || 9000), phone: +(flags.phone || 4500), shoulder: +(flags.shoulder || 0.7), white: +(flags.white || 214), bgChroma: +(flags.bgchroma || 34), bgLum: +(flags.bglum || 0.4), bgGrad: +(flags.bggrad || 0.1), edge: +(flags.edge ?? 3), blur: +(flags.blur || 3), gamma: +(flags.gamma || 0.8), sat: +(flags.sat || 1.75), dim: +(flags.dim || 0.72), hi: +(flags.hi || 1.0), cap: +(flags.cap || 212), wfloor: (flags.wfloor || "124,84,70").split(",").map(Number), floor: (flags.floor || "96,108,146").split(',').map(Number), contrast: +(flags.contrast || 3.6), min: +(flags.min || 0.42), max: +(flags.max || 0.82) };
const CROP = (flags.crop || '36,0,446,335').split(',').map(Number);
const LM = flags.lm ? JSON.parse(flags.lm) : { mouth: [243, 157], eyeL: [209, 105], eyeR: [259, 103], nose: [233, 132], chest: [240, 280] }; // default: dark-page palette (round 2)
const img = PNG.sync.read(fs.readFileSync(src));
const W = img.width, H = img.height;
const px = (x, y) => { const i = (y * W + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
// head and shoulders crop (source px)
const [CX0, CY0, CX1, CY1] = CROP, CW = CX1 - CX0, CH = CY1 - CY0;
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
function build(spacing) {
  const pts = []; const dy = spacing * 0.866;
  for (let row = 0, y = CY0 + 1; y < CY1; row++, y += dy) for (let x = CX0 + (row % 2 ? spacing / 2 : 0); x < CX1; x += spacing) {
    const jx = x + (rnd() - 0.5) * spacing * 0.22, jy = y + (rnd() - 0.5) * spacing * 0.22;
    const ix = Math.round(jx), iy = Math.round(jy); if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
    // drop if the 3x3 neighbourhood is mostly background (clean silhouette)
    let nb = 0; for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) nb += bgE[Math.min(H - 1, Math.max(0, iy + b)) * W + Math.min(W - 1, Math.max(0, ix + a))]; if (nb > 4) continue;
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
    }
    pts.push([Math.round((jx - CX0) / CW * 1000), Math.round((jy - CY0) / CH * 1000), Math.round(size * 100), Math.round(alpha * 100), c[0], c[1], c[2]]);
  }
  return pts;
}
function target(n) { let lo = 2, hi = 9, best; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; const p = build(mid); if (p.length > n) lo = mid; else hi = mid; best = [mid, p]; } return best; }
const [s1, desk] = target(T.desk), [s2, phone] = target(T.phone);
const meta = { spacing: { desktop: s1, phone: s2 }, cropW: CW, cropH: CH, aspect: CW / CH,
  // landmarks in 0..1000 crop space (x) and 0..1000 (y), estimated from the avatar
  ...Object.fromEntries(['mouth', 'nose', 'chest'].map(n => [n, [Math.round((LM[n][0] - CX0) / CW * 1000), Math.round((LM[n][1] - CY0) / CH * 1000)]])),
  eyes: [LM.eyeL, LM.eyeR].map(p => [Math.round((p[0] - CX0) / CW * 1000), Math.round((p[1] - CY0) / CH * 1000)]) };
// y is stored in 0..1000 of crop height (not width), so the renderer multiplies by aspect.
fs.writeFileSync(out, `// generated by tools/make-points.mjs from the public GitHub avatar. Row: x, y (0..1000), size%, alpha%, r, g, b\nwindow.FACE_POINTS=${JSON.stringify({ meta, desktop: desk, phone })};\n`);
console.log('desktop', desk.length, 'spacing', s1.toFixed(2), 'phone', phone.length, 'spacing', s2.toFixed(2), 'bytes', fs.statSync(out).size);

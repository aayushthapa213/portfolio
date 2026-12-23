// The head as a true 3D surface, for turning it. Usage: PKG_DIR=<folder with pngjs> node scripts/face-depth/make-turn.mjs <face-depth folder> [preview.png]
// Reads (all private, never committed): mask.png, turn/model.json (his 478 landmarks in 3D and the camera of every video frame, fitted over
// three photos and 50 frames), turn/sweep.json (depth measured patch by patch against the video), turn/t3.9.png and t2.8.png (frames at +13 and -14 degrees).
// Writes there: turn.png (8-bit depth, same scale as depth.png), weight.png (how much of the turn each pixel takes, 255 = all) and
// side.json (dots for what a front photo cannot show: both ears and the strip in front of them, and the neck behind the jaw).
import fs from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const { PNG } = createRequire(process.env.PKG_DIR ? process.env.PKG_DIR + '/' : import.meta.url)('pngjs');
const [dir, preview] = process.argv.slice(2);
const png = (f) => PNG.sync.read(fs.readFileSync(join(dir, f))), json = (f) => JSON.parse(fs.readFileSync(join(dir, f)));
const mask = png('mask.png'), M = json('turn/model.json'), sweep = json('turn/sweep.json'), W = 1125, H = 2000;
const O = [530, 1050, -170], CX = 562.5, CY = 1000, Z_MIN = -650, Z_MAX = 300;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const isHim = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask.data[(Math.round(y) * W + Math.round(x)) * 4] > 128;

// Camera of a view: q = R (X - O) + O, then perspective. World points sit where the front photo shows them: x, y are photo px, z towards the viewer, 0 = eyes.
const rot = ([a, b, c]) => { const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)], mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return mul([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]], mul([[1, 0, 0], [0, cb, sb], [0, -sb, cb]], [[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])); };
const view = (n) => { const v = M.views.find((w) => w.n === n); return { p: v.p, R: rot(v.p) }; };
const project = (v, x, y, z) => { const k = (M.f - z) / M.f, d = [CX + (x - CX) * k - O[0], CY + (y - CY) * k - O[1], z - O[2]], q = v.R.map((r, i) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2] + O[i]), w = v.p[5] - q[2]; return [239 + M.fv * (q[0] - CX + v.p[3]) / w, 425 + M.fv * (q[1] - CY + v.p[4]) / w]; };
/** Where the front photo would show the point a frame shows at (u, v), if its depth is z. */
const unproject = (v, u, w, z) => { let x = 500, y = 900; for (let i = 0; i < 5; i++) { const [a, b] = project(v, x, y, z), [ax, bx] = project(v, x + 1, y, z), [ay, by] = project(v, x, y + 1, z), A = ax - a, B = ay - a, C = bx - b, D = by - b, det = A * D - B * C, eu = u - a, ew = w - b; x += (D * eu - B * ew) / det; y += (A * ew - C * eu) / det; } return [x, y]; };

// Which part a pixel belongs to. The jaw line follows the landmarks, a little lower at the chin because of the beard.
const JAW = [[150, 1090], [262, 1078], [275, 1112], [301, 1164], [329, 1203], [366, 1243], [398, 1275], [435, 1301], [478, 1322], [533, 1330], [586, 1324], [626, 1306], [659, 1280], [689, 1246], [723, 1203], [749, 1166], [772, 1114], [785, 1064], [980, 1070]];
const jawAt = (x) => { if (x <= JAW[0][0]) return JAW[0][1]; for (let i = 1; i < JAW.length; i++) if (x <= JAW[i][0]) return mix(JAW[i - 1][1], JAW[i][1], (x - JAW[i - 1][0]) / (JAW[i][0] - JAW[i - 1][0])); return JAW.at(-1)[1]; };
const EAR_L = (x, y) => y > 838 && y < 1080 && x < mix(230, 254, clamp((y - 850) / 220, 0, 1)), EAR_R = (x, y) => y > 838 && y < 1064 && x > mix(807, 789, clamp((y - 850) / 200, 0, 1));
const NECK_L = [[1150, 322], [1250, 326], [1350, 340], [1450, 385], [1530, 460], [1600, 540], [1660, 570]], NECK_R = [[1150, 752], [1250, 752], [1350, 748], [1450, 730], [1530, 690], [1600, 640], [1660, 590]];
const line = (p, y) => { if (y <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (y <= p[i][0]) return mix(p[i - 1][1], p[i][1], (y - p[i - 1][0]) / (p[i][0] - p[i - 1][0])); return p.at(-1)[1]; };
const isNeck = (x, y) => y > 1100 && x > line(NECK_L, y) && x < line(NECK_R, y);

// 1. Head: landmarks and the confident measurements hold a membrane, then it is smoothed. Grid of 5 photo px.
const S = 5, GX = 130, GY = 290, GW = 164, GH = 216, z = new Float32Array(GW * GH), hold = new Float32Array(GW * GH), want = new Float32Array(GW * GH);
const pin = (x, y, v, w) => { const i = Math.round((x - GX) / S), j = Math.round((y - GY) / S); if (i < 0 || j < 0 || i >= GW || j >= GH) return; const k = j * GW + i; want[k] = (want[k] * hold[k] + v * w) / (hold[k] + w); hold[k] += w; };
for (const [x, y, v] of M.X.slice(0, 468).map(([X, Y, Z]) => [CX + (X - CX) * M.f / (M.f - Z), CY + (Y - CY) * M.f / (M.f - Z), Z])) pin(x, y, v, 6);
// the outline of the face between its landmarks, so the edge of the cheek runs straight and not from dimple to dimple
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109].map((i) => M.X[i]).map(([X, Y, Z]) => [CX + (X - CX) * M.f / (M.f - Z), CY + (Y - CY) * M.f / (M.f - Z), Z]);
OVAL.forEach((p, i) => { const q = OVAL[(i + 1) % OVAL.length]; for (let t = 0.1; t < 0.95; t += 0.1) pin(mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t), 3); });
const inFace = (x, y) => y > 600 && x > 240 && x < 802 && y < jawAt(x);
for (let r = 0; r < sweep.rows; r++) for (let c = 0; c < sweep.cols; c++) { const k = r * sweep.cols + c, x = c * sweep.S + sweep.x0, y = r * sweep.S + sweep.y0, v = sweep.Z[k], w = sweep.C[k]; if (v == null || w < 0.12 || y > jawAt(x) || inFace(x, y) || EAR_L(x, y) || EAR_R(x, y)) continue;
  const near = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const q = (r + a) * sweep.cols + c + b; if (sweep.C[q] > 0.12 && sweep.Z[q] != null) near.push(sweep.Z[q]); } near.sort((a, b) => a - b); if (near.length < 5 || Math.abs(v - near[near.length >> 1]) > 60) continue; pin(x, y, v, w * 2.5); }
// The outline of the hair at the sides is the widest part of his skull, measured against the same outline in the turned frames.
for (let y = 520; y < 850; y += 5) { let a = 100, b = 1000; while (a < 500 && !isHim(a, y)) a++; while (b > 600 && !isHim(b, y)) b--; pin(a + 4, y, mix(-250, -340, clamp((y - 520) / 160, 0, 1)), 3); pin(b - 4, y, mix(-250, -400, clamp((y - 520) / 160, 0, 1)), 3); }
const soften = (a) => { const t = Float32Array.from(a); for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) { const k = j * GW + i; a[k] = (4 * t[k] + 2 * (t[k - 1] + t[k + 1] + t[k - GW] + t[k + GW]) + t[k - GW - 1] + t[k - GW + 1] + t[k + GW - 1] + t[k + GW + 1]) / 16; } };
const membrane = (goal) => { const o = new Float32Array(GW * GH); for (let n = 0; n < 1600; n++) for (let j = 0; j < GH; j++) for (let i = (j + n) & 1; i < GW; i += 2) { const k = j * GW + i; let v = 0, c = 0; if (i) { v += o[k - 1]; c++; } if (i < GW - 1) { v += o[k + 1]; c++; } if (j) { v += o[k - GW]; c++; } if (j < GH - 1) { v += o[k + GW]; c++; } o[k] += ((v + goal[k] * hold[k]) / (c + hold[k]) - o[k]) * 1.7; } return o; };
// smooth it, then give back what the smoothing took from the pinned places, three times: no dimples at the pins, and the nose keeps its height
for (let round = 0; round < 4; round++) { const more = membrane(want.map((v, k) => (hold[k] ? v - z[k] : 0))); for (let i = 0; i < 9 - round; i++) soften(more); for (let k = 0; k < z.length; k++) z[k] += more[k]; }
// Near the outline the depth depends on the distance to it, not on single pins: averaged along the edge, so the far cheek keeps an even line.
const edges = Array.from({ length: GH }, (_, j) => { const y = GY + j * S; let a = 100, b = 1000; while (a < 520 && !(isHim(a, y) && !EAR_L(a, y))) a++; while (b > 540 && !(isHim(b, y) && !EAR_R(b, y))) b--; return [a, b]; });
{ const raw = Float32Array.from(z), at = (x, j) => { const a = clamp((x - GX) / S, 0, GW - 1.001), i = a | 0; return mix(raw[j * GW + i], raw[j * GW + i + 1], a - i); };
  for (let j = 60; j < GH; j++) for (let i = 0; i < GW; i++) { const x = GX + i * S, [a, b] = edges[j], left = x < (a + b) / 2, d = left ? x - a : b - x, w = 1 - ease(60, 110, d); if (w <= 0) continue; let s = 0, n = 0; for (let k = -12; k <= 12; k++) { const jj = clamp(j + k, 0, GH - 1), e = edges[jj], g = Math.abs((left ? e[0] - a : e[1] - b)) > 10 + 3 * Math.abs(k) ? 0 : 1 - Math.abs(k) / 13; s += g * at(left ? e[0] + d : e[1] - d, jj); n += g; } z[j * GW + i] = mix(raw[j * GW + i], s / n, w); } }
const headZ = (x, y) => { const a = clamp((x - GX) / S, 0, GW - 1.001), b = clamp((y - GY) / S, 0, GH - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * GW + i; return mix(mix(z[k], z[k + 1], u), mix(z[k + GW], z[k + GW + 1], u), v); };
// 2. Neck: a cylinder. 3. Shirt: falls back from the collar to the shoulders. Both fitted to the measurements by hand.
const neckZ = (x, y) => -205 - 0.12 * (y - 1350) - 215 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, ((x - 537) / 218) ** 2)))), shirtZ = (x) => -205 - 340 * clamp((Math.abs(x - 545) - 120) / 400, 0, 1);
const earZ = (x, y) => (x < 500 ? mix(-480, -380, clamp((y - 860) / 200, 0, 1)) + clamp((x - 212) * 3, 0, 80) : mix(-540, -420, clamp((y - 860) / 190, 0, 1)) + clamp((838 - x) * 3, 0, 80));
const depthAt = (x, y) => (EAR_L(x, y) || EAR_R(x, y) ? earZ(x, y) : y < jawAt(x) ? headZ(x, y) : isNeck(x, y) ? neckZ(x, y) : shirtZ(x));
// The neck turns about half as far as the head, less towards the collar; the shirt a little.
const weightAt = (x, y) => (EAR_L(x, y) || EAR_R(x, y) || y < jawAt(x) ? 1 : isNeck(x, y) ? mix(0.55, 0.24, ease(1300, 1560, y)) : 0.12 + 0.1 * ease(1500, 1200, y));

const out = (f, fn) => { const p = new PNG({ width: W, height: H }); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, v = Math.round(clamp(fn(x, y), 0, 255)); p.data[k] = p.data[k + 1] = p.data[k + 2] = v; p.data[k + 3] = 255; } fs.writeFileSync(f, PNG.sync.write(p)); };
const byte = (v) => (v - Z_MIN) / (Z_MAX - Z_MIN) * 255;
out(join(dir, 'turn.png'), (x, y) => byte(depthAt(x, y)));
out(join(dir, 'weight.png'), (x, y) => weightAt(x, y) * 255);

// 4. What the front photo cannot show. One entry per pixel of the turned frame, placed where the front photo would show it; the dots are picked from it later.
const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [e, f] = poly[j]; if (b > y !== f > y && x < ((e - a) * (y - b)) / (f - b) + a) c = !c; } return c; };
const SIDES = [
  { frame: 't3.9', poly: [[94, 343], [62, 341], [50, 340], [42, 345], [38, 356], [39, 378], [43, 398], [49, 418], [55, 438], [58, 451], [66, 458], [76, 458], [86, 453], [94, 446]], front: 78, back: [[340, 38], [400, 43], [440, 55], [460, 60]], zf: -310, zb: [[340, -510], [400, -480], [460, -385]], cheek: 93, dir: -1 },
  { frame: 't2.8', poly: [[366, 345], [385, 344], [398, 341], [410, 337], [420, 339], [425, 348], [424, 372], [418, 392], [410, 412], [403, 430], [397, 446], [388, 454], [378, 454], [366, 447]], front: 380, back: [[335, 425], [372, 424], [412, 410], [455, 390]], zf: -330, zb: [[335, -590], [400, -540], [455, -430]], cheek: 366, dir: 1 },
];
const photo = json('turn/colour.json'); // mean skin colour of the same cheek in the photo and in both frames, so the ear matches the face
const side = SIDES.map((s) => { const p = png(`turn/${s.frame}.png`), v = view(s.frame), rows = []; const xs = s.poly.map((q) => q[0]), ys = s.poly.map((q) => q[1]);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) { if (!inside(s.poly, x, y)) continue; const k = (y * p.width + x) * 4, [r, g, b] = p.data.subarray(k, k + 3); if (r > 150 && r - b < 26) continue; // the wall
    const behind = (x - s.front) * s.dir; let t = behind / Math.max(6, (line(s.back, y) - s.front) * s.dir), zz = t >= 0 ? mix(s.zf, line(s.zb, y), Math.min(1.05, t)) : 0;
    if (t < 0) { const c = clamp((x - s.front) / (s.cheek - s.front), 0, 1); zz = mix(s.zf, -250, c); }
    const [X, Y] = unproject(v, x + 0.5, y + 0.5, zz), gain = photo[s.frame]; rows.push([x - Math.min(...xs), y - Math.min(...ys), +X.toFixed(1), +Y.toFixed(1), Math.round(zz), ...[r, g, b].map((c, n) => Math.round(clamp(c * photo.p3[n] / gain[n], 0, 255)))]); }
  // and the side of his cheek, jaw and hair: where the line of sight meets the surface steeply, or passes behind the outline the front photo ends at
  const x0 = Math.min(...xs), y0 = Math.min(...ys), wall = (x, y) => { const k = (y * p.width + x) * 4, [r, g, b] = p.data.subarray(k, k + 3); return r > 128 && r - b < 26; };
  for (let y = 60; y < 580; y++) for (let x = s.dir < 0 ? 4 : 300; x < (s.dir < 0 ? 150 : p.width - 4); x++) { if (inside(s.poly, x, y) || wall(x, y) || wall(x - 3, y) || wall(x + 3, y) || wall(x, y - 3)) continue;
    for (let zz = 20; zz > -560; zz -= 10) { const [X, Y] = unproject(v, x + 0.5, y + 0.5, zz), e = edges[clamp(Math.round((Y - GY) / S), 0, GH - 1)]; if (Y < 520 || zz < mix(-460, -170, ease(1070, 1185, Y))) break; if (Y > jawAt(X) - 4) continue; /* the jaw runs into the neck */ const past = s.dir < 0 ? X - e[0] : e[1] - X; if (past < 0 || zz > headZ(X, Y)) continue;
      const slope = (headZ(X + 8, Y) - headZ(X - 8, Y)) / 16 * -s.dir; if (headZ(X, Y) - zz < 18 && (slope < 1.9 || past > 90)) break; const k = (y * p.width + x) * 4, gain = photo[s.frame]; rows.push([x - x0, y - y0, +X.toFixed(1), +Y.toFixed(1), Math.round(zz) - 4, ...[0, 1, 2].map((n) => Math.round(clamp(p.data[k + n] * photo.p3[n] / gain[n], 0, 255)))]); break; } }
  const lx = Math.min(...rows.map((r) => r[0])), ly = Math.min(...rows.map((r) => r[1])); for (const r of rows) { r[0] -= lx; r[1] -= ly; }
  return { scale: M.fv / v.p[5], rows }; });
fs.writeFileSync(join(dir, 'side.json'), JSON.stringify(side));

if (preview) { const p = new PNG({ width: 1125, height: 700 }); for (let y = 0; y < 700; y++) for (let x = 0; x < 1125; x++) { const a = Math.floor(x / 562.5), X = (x % 562.5) * 2, Y = 250 + y * 2, k = (y * 1125 + x) * 4, d = (depthAt(X + 6, Y) - depthAt(X - 6, Y)) / 12, e = (depthAt(X, Y + 6) - depthAt(X, Y - 6)) / 12, v = !isHim(X, Y) ? 0 : a ? 255 * Math.max(0, (1 - d * 0.5 + e * 0.5) / Math.hypot(1, d, e) * 0.8) : byte(depthAt(X, Y)); p.data[k] = p.data[k + 1] = p.data[k + 2] = clamp(v, 0, 255); p.data[k + 3] = 255; } fs.writeFileSync(preview, PNG.sync.write(p)); }
const ref = { nose: [533, 925], browOutL: [284, 762], browOutR: [773, 771], jawL: [301, 1155], jawR: [749, 1155], cheekEdgeL: [246, 960], hairL: [185, 700], hairR: [870, 700], chin: [533, 1285], crown: [500, 400] };
console.log(Object.entries(ref).map(([n, [x, y]]) => `${n} ${Math.round(depthAt(x, y))}`).join(', '), '| side px', side.map((s) => s.rows.length).join(' '), '| x range', side.map((s) => `${Math.min(...s.rows.map((r) => r[2])).toFixed(0)}..${Math.max(...s.rows.map((r) => r[2])).toFixed(0)}`).join(' '));

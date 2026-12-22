/* global Buffer */
// Usage: PKG_DIR=<scratch> node scripts/face-depth/preview.mjs <photo.jpg> <face-depth dir> [check dir from check-depth.mjs]
// Draws the dot face at -18, -9, 0, 9 and 18 degrees (and 8 up and down) with the turning formula the shader patch uses,
// and, when the video landmarks are there, a contact sheet with the video frames at the same angles underneath.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, smooth, TURN, zFromByte } from './common.mjs';

const [photo, dir, check] = process.argv.slice(2);
if (!photo || !dir) throw new Error('usage: preview.mjs <photo> <face-depth dir> [check dir]');
const sharp = (await load('sharp')).default;
const raw = async (img) => (await img.raw().toBuffer({ resolveWithObject: true }));
const rgb = await raw(sharp(photo).removeAlpha());
const W = rgb.info.width;
const H = rgb.info.height;
const depth = (await raw(sharp(join(dir, 'depth.png')).extractChannel(0))).data;
const mask = (await raw(sharp(join(dir, 'mask.png')).extractChannel(0))).data;
const local = (await raw(sharp(photo).greyscale().blur(8).extractChannel(0))).data;

/** A preview crop, not Track A's: from above the hair to the upper chest. */
const CROP = [90, 250, 1035, 1750];
const [X0, Y0, X1, Y1] = CROP;
const at = (map, x, y) => map[Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))];

function dots(spacing) {
  const out = [];
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let row = 0, y = Y0 + 1; y < Y1; row++, y += spacing * 0.866)
    for (let x = X0 + (row % 2 ? spacing / 2 : 0); x < X1; x += spacing) {
      const px = x + (rnd() - 0.5) * spacing * 0.22;
      const py = y + (rnd() - 0.5) * spacing * 0.22;
      if (at(mask, px, py) < 140) continue;
      const k = (Math.max(0, Math.min(H - 1, Math.round(py))) * W + Math.max(0, Math.min(W - 1, Math.round(px)))) * 3;
      const c = [rgb.data[k], rgb.data[k + 1], rgb.data[k + 2]];
      const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
      let l = Math.max(0, Math.min(1, lum + 2.1 * (lum - at(local, px, py) / 255)));
      if (l > 0.7) l = 0.7 + (l - 0.7) * 0.42;
      const tone = Math.pow(Math.min(1, l / 0.9), 0.8);
      const mean = (c[0] + c[1] + c[2]) / 3;
      const floor = c[0] > c[2] + 12 ? [124, 84, 70] : [96, 108, 146];
      const colour = c.map((v, i) => Math.min(212, Math.max(floor[i], (mean + (v - mean) * 1.45) * (0.72 + 0.28 * tone))));
      out.push({ x: px, y: py, z: zFromByte(at(depth, px, py)), slope: (zFromByte(at(depth, px + 14, py)) - zFromByte(at(depth, px - 14, py))) / 28, size: 0.42 + 0.4 * tone, alpha: 0.58 + 0.4 * tone, colour });
    }
  return out;
}
let lo = 4;
let hi = 40;
let points;
let spacing;
for (let i = 0; i < 16; i++) {
  spacing = (lo + hi) / 2;
  points = dots(spacing);
  if (points.length > 9000) lo = spacing;
  else hi = spacing;
}
points.sort((a, b) => a.z - b.z); // back to front: there is no depth test

const PW = 440;
const S = PW / (X1 - X0);
const PH = Math.round((Y1 - Y0) * S);

/** The same arithmetic as the vertex shader in the report's patch. */
function turn(p, yaw, pitch) {
  const w = 1 - smooth(TURN.neckTop, TURN.neckBottom, p.y);
  const a = (yaw * Math.PI * w) / 180;
  const b = (pitch * Math.PI * w) / 180;
  const dx = p.x - TURN.centreX;
  const dz = p.z - TURN.pivotZ;
  const z1 = -dx * Math.sin(a) + dz * Math.cos(a);
  const stretch = Math.cos(a) + p.slope * Math.sin(a);
  return {
    x: TURN.centreX + dx * Math.cos(a) + dz * Math.sin(a),
    y: TURN.pivotY + (p.y - TURN.pivotY) * Math.cos(b) + z1 * Math.sin(b),
    grow: Math.max(1, Math.min(1.6, stretch)),
    fade: smooth(-0.35, 0.2, stretch),
  };
}

function panel(yaw, pitch) {
  const img = Buffer.alloc(PW * PH * 3);
  for (let i = 0; i < PW * PH; i++) img.set([12, 30, 70], i * 3);
  for (const p of points) {
    const t = turn(p, yaw, pitch);
    const edge = smooth(0, 0.16, (Y1 - p.y) / (Y1 - Y0));
    const cx = (t.x - X0) * S;
    const cy = (t.y - Y0) * S;
    const r = Math.max(0.6, p.size * spacing * S * 0.55 * t.grow * (0.5 + 0.5 * edge));
    const a = p.alpha * edge * t.fade;
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        if (x < 0 || y < 0 || x >= PW || y >= PH) continue;
        const c = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy))) * a;
        const k = (y * PW + x) * 3;
        for (let n = 0; n < 3; n++) img[k + n] += (p.colour[n] - img[k + n]) * c;
      }
  }
  return sharp(img, { raw: { width: PW, height: PH, channels: 3 } });
}

async function sheet(rows, file) {
  const gap = 6;
  const parts = [];
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++) if (rows[r][c]) parts.push({ input: await rows[r][c].png().toBuffer(), left: c * (PW + gap), top: r * (PH + gap) });
  const cols = Math.max(...rows.map((r) => r.length));
  await sharp({ create: { width: cols * (PW + gap) - gap, height: rows.length * (PH + gap) - gap, channels: 3, background: '#000' } }).composite(parts).png().toFile(join(dir, file));
  console.log('wrote', join(dir, file));
}

const YAWS = [-18, -9, 0, 9, 18];
await sheet([YAWS.map((y) => panel(y, 0))], 'preview-yaw.png');
await sheet([[panel(0, -8), panel(0, 0), panel(0, 8), panel(-18, -8), panel(18, 8)]], 'preview-pitch.png');

const marks = check && join(check, 'landmarks.json');
if (marks && existsSync(marks)) {
  const { photo: still, frames } = JSON.parse(readFileSync(marks, 'utf8'));
  const yawOf = (m) => (Math.atan2(m[8], m[10]) * 180) / Math.PI;
  const eyes = (lm) => [(lm[33][0] + lm[263][0]) / 2, (lm[33][1] + lm[263][1]) / 2];
  const tall = (lm) => Math.hypot(lm[152][0] - lm[168][0], lm[152][1] - lm[168][1]);
  const video = [];
  for (const yaw of YAWS) {
    const best = frames.filter((f) => f.lm).reduce((a, f) => (Math.abs(yawOf(f.m) - yawOf(still.m) - yaw) < Math.abs(yawOf(a.m) - yawOf(still.m) - yaw) ? f : a));
    // Scale and place the frame so its eyes sit where the photo's eyes sit in the dot panels.
    const scale = (tall(still.lm) / tall(best.lm)) * S;
    const file = join(check, 'frames', `${String(best.i).padStart(3, '0')}.jpg`);
    const { width, height } = await sharp(file).metadata();
    const big = await sharp(file).resize(Math.round(width * scale), Math.round(height * scale)).png().toBuffer();
    const [sx, sy] = eyes(still.lm);
    const [fx, fy] = eyes(best.lm);
    const left = Math.round((sx - X0) * S - fx * scale);
    const top = Math.round((sy - Y0) * S - fy * scale);
    const pad = 2000;
    const canvas = await sharp(big).extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#000' }).png().toBuffer();
    video.push(sharp(canvas).extract({ left: pad - left, top: pad - top, width: PW, height: PH }));
    console.log(`video frame ${best.i} for ${yaw}: measured ${(yawOf(best.m) - yawOf(still.m)).toFixed(1)}`);
  }
  await sheet([YAWS.map((y) => panel(y, 0)), video], 'contact-sheet.png');
}

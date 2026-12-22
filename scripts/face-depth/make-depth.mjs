/* global Buffer */
// Usage: PKG_DIR=<scratch> node scripts/face-depth/make-depth.mjs <photo.jpg> <out dir> [models cache dir]
// Writes <out>/depth.png and <out>/mask.png, both aligned to the photo.
// Models, both Apache-2.0, run locally: Depth Anything V2 SMALL (depth) and MODNet (cut-out).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { byteFromZ, load, PKG_DIR, smooth } from './common.mjs';

const [photo, out, cache = join(PKG_DIR, 'models')] = process.argv.slice(2);
if (!photo || !out) throw new Error('usage: make-depth.mjs <photo> <out dir> [models cache]');
const { AutoModel, AutoProcessor, RawImage, env } = await load('@huggingface/transformers');
const sharp = (await load('sharp')).default;
env.cacheDir = cache;
mkdirSync(out, { recursive: true });

const image = await RawImage.read(photo);
const W = image.width;
const H = image.height;
if (W !== 1125 || H !== 2000) throw new Error(`the corrections below were measured on a 1125x2000 photo, got ${W}x${H}`);

async function run(id, size, key) {
  const model = await AutoModel.from_pretrained(id, { dtype: 'fp32' });
  const processor = await AutoProcessor.from_pretrained(id);
  processor.image_processor.size = size;
  const inputs = await processor(image);
  const output = await model(key ? { [key]: inputs.pixel_values } : inputs);
  const tensor = output.predicted_depth ?? output.output;
  const [h, w] = tensor.dims.slice(-2);
  return { data: Float32Array.from(tensor.data), w, h };
}

const gray = (bytes, w, h) => sharp(Buffer.from(bytes), { raw: { width: w, height: h, channels: 1 } });
const full = async (values, w, h) => new Uint8Array(await gray(values, w, h).resize(W, H, { fit: 'fill' }).extractChannel(0).raw().toBuffer());

const depth = await run('onnx-community/depth-anything-v2-small', { width: 770, height: 770 });
const matte = await run('Xenova/modnet', { shortest_edge: 1024 }, 'input');
let lo = Infinity;
let hi = -Infinity;
for (const v of depth.data) {
  lo = Math.min(lo, v);
  hi = Math.max(hi, v);
}
const d8 = await full(Uint8Array.from(depth.data, (v) => Math.round(((v - lo) / (hi - lo)) * 255)), depth.w, depth.h);
const mask = await full(Uint8Array.from(matte.data, (v) => Math.round(Math.max(0, Math.min(1, v)) * 255)), matte.w, matte.h);
await gray(mask, W, H).toColourspace('b-w').png().toFile(join(out, 'mask.png'));

// Model disparity (0..1) to z, then the corrections measured against the walk-round video (see the report):
// different slopes in front of and behind the eye plane; the sides of the head and the hair crown pushed back, which
// the model leaves far too flat.
const EYE_PLANE = 0.645;
const z = new Float32Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = d8[y * W + x] / 255;
    let v = (d >= EYE_PLANE ? 850 : 650) * (d - EYE_PLANE);
    // Three gentle corrections instead of one hard one, so the far cheek keeps a curved outline when the head turns:
    // a shallow round-off of the cheeks, the ears as their own region, and the hair at the sides.
    const off = Math.abs(x - 527);
    v -= 90 * smooth(190, 330, off) * smooth(600, 760, y) * (1 - smooth(1040, 1220, y));
    v -= 170 * smooth(235, 300, off) * smooth(800, 850, y) * (1 - smooth(1070, 1130, y));
    v -= 190 * smooth(200, 320, off) * smooth(400, 560, y) * (1 - smooth(780, 860, y));
    v -= 220 * (1 - smooth(330, 640, y));
    z[y * W + x] = v;
  }

// Edge clean-up: pixels on or near the outline carry background depth, so take them from inside the silhouette.
const known = new Uint8Array(W * H);
const solid = new Uint8Array(await gray(Uint8Array.from(mask, (m) => (m > 235 ? 255 : 0)), W, H).blur(4).extractChannel(0).raw().toBuffer());
for (let i = 0; i < W * H; i++) known[i] = solid[i] > 250 ? 1 : 0;
let frontier = [];
for (let i = 0; i < W * H; i++) if (known[i]) frontier.push(i);
while (frontier.length) {
  const next = [];
  for (const i of frontier) {
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j < 0 || j >= W * H || known[j]) continue;
      known[j] = 1;
      z[j] = z[i];
      next.push(j);
    }
  }
  frontier = next;
}

// Smoothing: gentle on the face so the nose keeps its shape, stronger in the hair where the model is noisy.
const bytes = Uint8Array.from(z, byteFromZ);
const blurred = async (sigma) => new Uint8Array(await gray(bytes, W, H).blur(sigma).extractChannel(0).raw().toBuffer());
const fine = await blurred(5);
const coarse = await blurred(18);
const result = Uint8Array.from(fine, (v, i) => {
  const y = (i / W) | 0;
  const x = i % W;
  const hair = Math.max(1 - smooth(560, 700, y), smooth(260, 330, Math.abs(x - 527)) * (1 - smooth(850, 950, y)));
  return Math.round(v + (coarse[i] - v) * hair);
});
await gray(result, W, H).toColourspace('b-w').png().toFile(join(out, 'depth.png'));
console.log('wrote', join(out, 'depth.png'), 'and mask.png', `${W}x${H}`);

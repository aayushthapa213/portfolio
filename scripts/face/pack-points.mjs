// Packs the dot-face points into the two small binary files the landing fetches after first paint.
// Usage: node scripts/face/pack-points.mjs <points.js from scripts/face/make-points.mjs> [out dir, default public/face]
// File layout (little endian): u32 metaLength, meta JSON (utf8, landmarks and spacing), u32 count, count x 9 bytes:
//   x u16, y u16 (0..meta.grid), size u8 (percent), alpha u8 (percent), r u8, g u8, b u8,
// and, when the meta has `turn`, six more: depth (turn.zMin..zMax), slope dz/dx (-3..3), key light, rim light, and the eye part
// (top 2 bits: 1 iris, 2 lid, 3 lash; low 6 bits: its way in a blink, 63 = meta.travel; the whole byte 1: behind the lips,
// 2: under-layer, drawn four times its size, 3: edge light, 4: an ear seen from the side, 5: an ear seen from the front, 6: neck behind the
// jaw, 7: upper teeth, 8: loose hair at the outline), and how much of the head's turn the dot takes (255 = all), 15 bytes in all.
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [src, out = 'public/face'] = process.argv.slice(2);
if (!src) throw new Error('usage: node scripts/face/pack-points.mjs <points.js> [out dir]');
const data = JSON.parse(readFileSync(src, 'utf8').match(/=(\{.*\});/s)[1]);
const at = (v) => Math.max(0, Math.min(50000, Math.round(v * 50)));
mkdirSync(out, { recursive: true });
for (const name of ['desktop', 'phone']) {
  const rows = data[name];
  const meta = Buffer.from(JSON.stringify({ ...data.meta, grid: 50000, spacing: data.meta.spacing[name] }));
  const bytes = data.meta.turn ? 15 : 9;
  const buf = Buffer.alloc(4 + meta.length + 4 + rows.length * bytes);
  let o = 0;
  buf.writeUInt32LE(meta.length, o); o += 4; meta.copy(buf, o); o += meta.length;
  buf.writeUInt32LE(rows.length, o); o += 4;
  for (const [x, y, size, alpha, r, g, b, ...more] of rows) { buf.writeUInt16LE(at(x), o); buf.writeUInt16LE(at(y), o + 2); buf.writeUInt8(size, o + 4); buf.writeUInt8(alpha, o + 5); buf.writeUInt8(r, o + 6); buf.writeUInt8(g, o + 7); buf.writeUInt8(b, o + 8); if (bytes === 15) more.forEach((v, i) => buf.writeUInt8(v, o + 9 + i)); o += bytes; }
  writeFileSync(join(out, `points-${name}.bin`), buf);
  console.log(name, rows.length, 'points', buf.length, 'bytes');
}

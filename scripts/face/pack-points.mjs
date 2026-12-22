// Packs the dot-face points into the two small binary files the landing fetches after first paint.
// Usage: node scripts/face/pack-points.mjs <points.js from scripts/face/make-points.mjs> [out dir, default public/face]
// File layout (little endian): u32 metaLength, meta JSON (utf8, landmarks and spacing), u32 count, count x 9 bytes:
//   x u16 (0..1000), y u16 (0..1000), size u8 (percent), alpha u8 (percent), r u8, g u8, b u8.
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [src, out = 'public/face'] = process.argv.slice(2);
if (!src) throw new Error('usage: node scripts/face/pack-points.mjs <points.js> [out dir]');
const data = JSON.parse(readFileSync(src, 'utf8').match(/=(\{.*\});/s)[1]);
mkdirSync(out, { recursive: true });
for (const name of ['desktop', 'phone']) {
  const rows = data[name];
  const meta = Buffer.from(JSON.stringify({ ...data.meta, spacing: data.meta.spacing[name] }));
  const buf = Buffer.alloc(4 + meta.length + 4 + rows.length * 9);
  let o = 0;
  buf.writeUInt32LE(meta.length, o); o += 4; meta.copy(buf, o); o += meta.length;
  buf.writeUInt32LE(rows.length, o); o += 4;
  for (const [x, y, size, alpha, r, g, b] of rows) { buf.writeUInt16LE(x, o); buf.writeUInt16LE(y, o + 2); buf.writeUInt8(size, o + 4); buf.writeUInt8(alpha, o + 5); buf.writeUInt8(r, o + 6); buf.writeUInt8(g, o + 7); buf.writeUInt8(b, o + 8); o += 9; }
  writeFileSync(join(out, `points-${name}.bin`), buf);
  console.log(name, rows.length, 'points', buf.length, 'bytes');
}

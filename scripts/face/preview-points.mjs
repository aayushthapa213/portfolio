// Usage: node tools/preview-points.mjs <data/points.js> <out.png> [phone]   (PKG_DIR must point at a folder with pngjs)
// Draws the generated dots on the page background so tone changes can be judged without opening a browser.
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(process.env.PKG_DIR ? process.env.PKG_DIR + '/' : import.meta.url); const { PNG } = require('pngjs');
const [inp, out, ph] = process.argv.slice(2); const D = JSON.parse(fs.readFileSync(inp, 'utf8').match(/=(\{.*\});/s)[1]); const M = D.meta, rows = ph ? D.phone : D.desktop;
const S = ph ? 1.3 : 2.1, w = Math.round(M.cropW * S), h = Math.round(M.cropH * S), sp = (ph ? M.spacing.phone : M.spacing.desktop) * S;
const img = new PNG({ width: w, height: h }); for (let i = 0; i < w * h; i++) { img.data[i * 4] = 12; img.data[i * 4 + 1] = 30; img.data[i * 4 + 2] = 70; img.data[i * 4 + 3] = 255; }
for (const [x, y, sz, al, r, g, b] of rows) { const fade = Math.min(1, Math.max(0, (1000 - y) / 160)); const cx = x / 1000 * w, cy = y / 1000 * h, rad = Math.max(0.8, sz / 100 * sp * 0.5 * (0.5 + 0.5 * fade)), a = al / 100 * fade;
  for (let yy = Math.floor(cy - rad - 1); yy <= cy + rad + 1; yy++) for (let xx = Math.floor(cx - rad - 1); xx <= cx + rad + 1; xx++) { if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const d = Math.hypot(xx + .5 - cx, yy + .5 - cy); const c = Math.min(1, Math.max(0, (rad + .5 - d))) * a; const k = (yy * w + xx) * 4; img.data[k] += (r - img.data[k]) * c; img.data[k + 1] += (g - img.data[k + 1]) * c; img.data[k + 2] += (b - img.data[k + 2]) * c; } }
fs.writeFileSync(out, PNG.sync.write(img));

// Gzips every built JS chunk and enforces the budgets:
//   initial chunk graph (entry + its static imports) <= 120 KB gzip, all JS <= 450 KB gzip,
//   and the built font files (counted apart from JS) <= 150 KB.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = process.argv[2] ?? 'dist';
const INITIAL_LIMIT = 120 * 1024;
const FONT_LIMIT = 150 * 1024;
const TOTAL_LIMIT = 450 * 1024;

const manifest = JSON.parse(readFileSync(join(DIST, '.vite', 'manifest.json'), 'utf8'));

// Initial graph: entries plus everything reachable through static `imports` (not `dynamicImports`).
const initial = new Set();
const walk = (key) => {
  const chunk = manifest[key];
  if (!chunk || initial.has(chunk.file)) return;
  initial.add(chunk.file);
  for (const dep of chunk.imports ?? []) walk(dep);
};
for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) walk(key);

const files = [...new Set(Object.values(manifest).map((c) => c.file))].filter((f) => f.endsWith('.js'));
const rows = files
  .map((file) => ({
    file,
    gzip: gzipSync(readFileSync(join(DIST, file)), { level: 9 }).length,
    initial: initial.has(file),
  }))
  .sort((a, b) => b.gzip - a.gzip);

const kb = (n) => (n / 1024).toFixed(1).padStart(7) + ' KB';
console.log('Chunk'.padEnd(44) + 'Gzip'.padStart(10) + '  Loaded');
for (const r of rows) console.log(r.file.padEnd(44) + kb(r.gzip) + '  ' + (r.initial ? 'initial' : 'lazy'));

const initialTotal = rows.filter((r) => r.initial).reduce((s, r) => s + r.gzip, 0);
const total = rows.reduce((s, r) => s + r.gzip, 0);
console.log(`\nInitial: ${kb(initialTotal)} (limit ${INITIAL_LIMIT / 1024} KB)`);
console.log(`Total:   ${kb(total)} (limit ${TOTAL_LIMIT / 1024} KB)`);

const fonts = readdirSync(join(DIST, 'assets'))
  .filter((f) => f.endsWith('.woff2'))
  .map((f) => ({ f, size: statSync(join(DIST, 'assets', f)).size }));
for (const { f, size } of fonts) console.log(('assets/' + f).padEnd(60) + kb(size) + '  font');
const fontTotal = fonts.reduce((s, x) => s + x.size, 0);
console.log(`Fonts:   ${kb(fontTotal)} (limit ${FONT_LIMIT / 1024} KB)`);

let failed = false;
if (fontTotal > FONT_LIMIT) { console.error('FAIL: fonts over budget'); failed = true; }
if (initialTotal > INITIAL_LIMIT) { console.error('FAIL: initial JS over budget'); failed = true; }
if (total > TOTAL_LIMIT) { console.error('FAIL: total JS over budget'); failed = true; }
if (files.some((f) => readFileSync(join(DIST, f), 'utf8').includes('gstatic'))) {
  console.error('FAIL: a CDN address (gstatic) is in the build');
  failed = true;
}
process.exit(failed ? 1 : 0);

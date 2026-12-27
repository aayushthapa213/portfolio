// Writes the no-JavaScript text and the JSON-LD of index.html from src/data, between its two pairs of markers, and the
// project pages into public/sitemap.xml.
//   node scripts/write-fallback.mjs          run it when a fact changes; tests/unit/fallback.test.ts fails until then
import { readFileSync, writeFileSync } from 'node:fs';
import { fallback, sitemap } from './fallback.ts';

const html = readFileSync('index.html', 'utf8');
writeFileSync('index.html', fallback(html));
writeFileSync('public/sitemap.xml', sitemap(readFileSync('public/sitemap.xml', 'utf8')));

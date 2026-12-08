// Cuts Newsreader (SIL OFL 1.1) down to what the site draws, so all fonts stay near 150 KB.
// Reads the latin files from @fontsource-variable/newsreader; writes src/styles/fonts/. Run after a font update.
import { readFileSync, writeFileSync } from 'node:fs';
import subsetFont from 'subset-font';

const FILES = 'node_modules/@fontsource-variable/newsreader/files';
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join('');

async function cut(source, target, text, variationAxes) {
  const out = await subsetFont(readFileSync(`${FILES}/${source}`), text, { targetFormat: 'woff2', variationAxes });
  writeFileSync(`src/styles/fonts/${target}`, out);
  console.log(`${target}: ${(out.length / 1024).toFixed(1)} KB`);
}

// Printable ASCII, Latin-1 and the usual punctuation; display sizes only, weights 300 to 500.
await cut('newsreader-latin-opsz-normal.woff2', 'newsreader-opsz.woff2', range(0x20, 0x7e) + range(0xa0, 0xff) + '‘’“”–—…•→←', {
  wght: { min: 300, max: 500 },
  opsz: { min: 24, max: 72 },
});
// The italic draws one accent word in the hero.
await cut('newsreader-latin-opsz-italic.woff2', 'newsreader-italic-accent.woff2', 'Aayush.', { wght: 300, opsz: 72 });

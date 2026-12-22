// Cuts the two site fonts (both SIL OFL 1.1) down to Latin and the axes the site draws, as woff2 in src/styles/fonts/.
// Sources are the variable TTFs from the google/fonts repository, downloaded once (never fetched at runtime):
//   https://github.com/google/fonts/raw/main/ofl/fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf  -> <dir>/fraunces.ttf
//   https://github.com/google/fonts/raw/main/ofl/figtree/Figtree%5Bwght%5D.ttf                    -> <dir>/figtree.ttf
// Usage: node scripts/subset-fonts.mjs <dir with the two TTFs>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/subset-fonts.mjs <dir with fraunces.ttf and figtree.ttf>');
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join('');
// Printable ASCII, Latin-1 and the usual typographic punctuation and arrows.
const LATIN = range(0x20, 0x7e) + range(0xa0, 0xff) + '‘’“”–—…•→←↗';

async function cut(source, target, variationAxes) {
  if (!existsSync(join(dir, source))) return console.log(`${source}: not in ${dir}, skipped`);
  const out = await subsetFont(readFileSync(join(dir, source)), LATIN, { targetFormat: 'woff2', variationAxes });
  writeFileSync(`src/styles/fonts/${target}`, out);
  console.log(`${target}: ${(out.length / 1024).toFixed(1)} KB`);
}

// Fraunces, the display face: soft corners on (SOFT 100), the wonky letters off, weights 500 to 700, optical size kept
// from 24 to 144 so the name and the bubble each get their own cut.
await cut('fraunces.ttf', 'fraunces-display.woff2', { wght: { min: 500, max: 700 }, opsz: { min: 24, max: 144 }, SOFT: 100, WONK: 0 });
// Figtree, the text face: 400 to 700.
await cut('figtree.ttf', 'figtree.woff2', { wght: { min: 400, max: 700 } });

// v9 landing, same source repository: bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf -> bricolage.ttf,
//   instrumentsans/InstrumentSans[wdth,wght].ttf -> instrument.ttf. The comparison pairs in public/fonts/alt/ were cut the same way from
//   funneldisplay -> funneld.ttf, funnelsans -> funnels.ttf, familjengrotesk -> familjen.ttf, hankengrotesk -> hanken.ttf.
// All SIL OFL 1.1. One optical size (48) keeps the shipped display face inside the font budget.
await cut('bricolage.ttf', 'bricolage.woff2', { wght: { min: 500, max: 700 }, opsz: 48, wdth: 100 });
await cut('instrument.ttf', 'instrument-sans.woff2', { wght: { min: 400, max: 700 }, wdth: 100 });
for (const [src, out, min] of [['funneld', 'funnel-display', 500], ['funnels', 'funnel-sans', 400], ['familjen', 'familjen', 500], ['hanken', 'hanken', 400]])
  await cut(`${src}.ttf`, `../../../public/fonts/alt/${out}.woff2`, { wght: { min, max: 700 } });

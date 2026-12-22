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

// v9 landing ("Night Signal"): Space Grotesk (display), DM Sans (text), JetBrains Mono (small labels). Sources:
//   github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk[wght].ttf -> sg.ttf, dmsans/DMSans[opsz,wght].ttf -> dm.ttf,
//   jetbrainsmono/JetBrainsMono[wght].ttf -> jb.ttf (all SIL OFL 1.1). Fewer glyphs than the world faces: the landing is English only.
await cut('sg.ttf', 'space-grotesk.woff2', { wght: { min: 400, max: 600 } });
await cut('dm.ttf', 'dm-sans.woff2', { wght: { min: 400, max: 700 }, opsz: 14 });
await cut('jb.ttf', 'jetbrains-mono.woff2', { wght: { min: 400, max: 500 } });

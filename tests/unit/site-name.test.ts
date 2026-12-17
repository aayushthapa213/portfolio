import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The site is called aayush04. Separators are loose so a line break or a non-breaking space does not slip past.
const OLD_NAME = /finding[\s\u00a0]+aayush|finding(&nbsp;)+aayush/i;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|jsx?|css|html|json|md|svg)$/.test(entry.name) ? [path] : [];
  });
}

describe('site name', () => {
  it('the old product name appears nowhere in src/ or index.html', () => {
    const found = [...files('src'), 'index.html'].filter((path) => OLD_NAME.test(readFileSync(path, 'utf8')));
    expect(found).toEqual([]);
  });
});

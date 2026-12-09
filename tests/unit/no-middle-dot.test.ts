import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DOT = '·';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe('copy style', () => {
  it('never uses the middle dot in source or in index.html', () => {
    const hits = [...files('src'), 'index.html'].filter((f) => readFileSync(f, 'utf8').includes(DOT));
    expect(hits).toEqual([]);
  });
});

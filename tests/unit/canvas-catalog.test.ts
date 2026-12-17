// Our <Canvas> registers only some of three.js. A tag that is not registered throws at runtime, so it is caught here.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

describe('the three.js JSX catalog', () => {
  const source = readFileSync('src/experience/Canvas.tsx', 'utf8');
  const registered = new Set([...source.matchAll(/^ {2}(\w+): T\.\1,$/gm)].map((m) => m[1]));
  const tag = /<(mesh|group|points|line\w*|instancedMesh|batchedMesh|sprite|skinnedMesh|bone|lOD|object3D|fog|fogExp2|color|[a-z]\w*(?:Geometry|Material|Light|Camera|Helper|Texture|Attribute))(?=[\s/>])/g;

  it('registers every three.js element used in JSX', () => {
    const missing = new Set<string>();
    let seen = 0;
    for (const file of files('src'))
      for (const [, name] of readFileSync(file, 'utf8').matchAll(tag)) {
        seen++;
        const type = name![0]!.toUpperCase() + name!.slice(1);
        if (!registered.has(type)) missing.add(`${type} (${file})`);
      }
    expect(seen).toBeGreaterThan(100);
    expect([...missing], 'add these to CATALOG in src/experience/Canvas.tsx').toEqual([]);
  });

  it('is what every canvas is made with', () => {
    for (const file of files('src')) expect(readFileSync(file, 'utf8'), file).not.toMatch(/\{[^}]*\bCanvas\b[^}]*\} from '@react-three\/fiber'/);
  });
});

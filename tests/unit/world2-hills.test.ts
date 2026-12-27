/** The two side hills are scenery behind the village: their feet must not reach anywhere a visitor can stand. */
import { describe, expect, it } from 'vitest';
import layout from '../../public/models/env/town.layout.json';
import { SIDE_HILLS, hillRing } from '../../src/world2/scene/GateDressing.tsx';

describe('side hills', () => {
  for (const area of layout.areas) {
    it(`leave ${area.label} uncovered`, () => {
      const xs = area.polygon.map((p) => p[0]!), zs = area.polygon.map((p) => p[1]!);
      const covered: string[] = [];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
        for (let z = Math.min(...zs); z <= Math.max(...zs); z++)
          for (const [cx, cz, radius, , phase] of SIDE_HILLS) {
            const a = Math.atan2((z - cz) / 0.8, x - cx);
            if (Math.hypot(x - cx, (z - cz) / 0.8) < hillRing(radius, phase, 0, a)) covered.push(`${x},${z}`);
          }
      expect(covered).toEqual([]);
    });
  }
});

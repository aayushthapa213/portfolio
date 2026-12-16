/** Which part of the village the visitor is in, and what should be playing there. No three.js, so it is unit tested. */
import type { AreaId, LayoutFile, ScoreCue } from '../contracts.ts';

export function areaAt(areas: LayoutFile['areas'], x: number, z: number): AreaId | null {
  for (const area of areas) {
    let inside = false;
    const p = area.polygon;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, zi] = p[i]!;
      const [xj, zj] = p[j]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    if (inside) return area.id;
  }
  return null;
}

export const scoreFor = (area: AreaId): ScoreCue => (area === 'chautara' ? 'pipal' : area === 'hill_view' ? 'glow' : 'valley');

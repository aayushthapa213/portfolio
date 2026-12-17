import { describe, expect, it } from 'vitest';
import { openingWeight, standingSpot } from '../../src/world2/gateView.ts';

const spawn = { position: [2, 0.15, 56] as [number, number, number], yaw: 0 };

describe('the opening view', () => {
  it('is full at the spawn, facing the gate', () => {
    expect(openingWeight(spawn, { x: 2, z: 56, yaw: 0 })).toBe(1);
    expect(openingWeight(spawn, { x: 2, z: 56, yaw: Math.PI * 2 })).toBe(1);
  });
  it('lets go once the visitor walks or turns away', () => {
    expect(openingWeight(spawn, { x: 2, z: 52.5, yaw: 0 })).toBe(0);
    expect(openingWeight(spawn, { x: 2, z: 56, yaw: 1 })).toBe(0);
    const part = openingWeight(spawn, { x: 2, z: 54.5, yaw: 0 });
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(1);
  });
  it('stands the companion ahead and to the right, closer to the path on a narrow screen', () => {
    const [wide, narrow] = [standingSpot(spawn, false), standingSpot(spawn, true)];
    expect(wide[0]).toBeGreaterThan(narrow[0]);
    expect(narrow[0]).toBeGreaterThan(2);
    expect(wide[1]).toBeLessThan(56);
  });
});

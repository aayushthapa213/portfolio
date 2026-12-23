import { describe, expect, it } from 'vitest';
import { irises, seenAt, type Turn } from '../../src/features/interview/face/turn.ts';

const turn: Turn = { zMin: -0.578, zMax: 0.267, pivotZ: -0.151, centreX: 0.471, pivotY: 0.571, mouthZ: 0.1, focal: 1.422, eyeV: 0.536 };
const tall = 1400 / 1125;
const deg = Math.PI / 180;
const at = (x: number, y: number, z: number, yaw: number, pitch = 0) => seenAt(x, y, z, yaw * deg, pitch * deg, turn, tall, [0, 0]);

describe('the turn of the head', () => {
  it('leaves every dot where the photo has it at 0 degrees', () => {
    for (const [x, y, z] of [[0.47, 0.6, 0.16], [0.2, 0.55, -0.4], [0.75, 0.3, -0.3], [0.5, 1, -0.2]] as const) {
      const [u, v] = at(x, y, z, 0);
      expect(u).toBeCloseTo(x, 6);
      expect(v).toBeCloseTo(y, 6);
    }
  });

  it('moves the nose the way he turns, the ears the other way, and down when he looks down', () => {
    expect(at(0.47, 0.6, 0.16, 12)[0]).toBeGreaterThan(0.52);
    expect(at(0.2, 0.55, -0.4, 12)[0]).toBeLessThan(0.17);
    expect(at(0.47, 0.6, 0.16, 0, 5)[1]).toBeGreaterThan(0.61);
  });

  it('keeps the far brow inside the edge of the far cheek', () => {
    // brow end and cheek edge as measured on his left side: photo x 773 and 802, depth -48 and -285
    for (let yaw = 0; yaw <= 14; yaw++) expect(at(773 / 1125, 0.46, -48 / 1125, yaw)[0]).toBeLessThan(at(802 / 1125, 0.6, -200 / 1125, yaw)[0] + 0.012);
  });
});

describe('the eyes', () => {
  const eyes = [[0.344, 0.402], [0.596, 0.405]] as const;
  it('rest where the photo has them, move together, and meet at one point', () => {
    expect(irises(0, 0, eyes).every((v) => Math.abs(v) < 1e-9)).toBe(true);
    for (const g of [-1, -0.5, 0.5, 1]) {
      const [l, , r] = irises(g, 0, eyes);
      expect(Math.sign(l)).toBe(Math.sign(g));
      expect(Math.abs(l - r)).toBeLessThan(0.001);
      expect(Math.abs(l)).toBeLessThan(0.0135);
      // back from each iris to where its line of sight is at the distance he looks at
      const meets = (eye: number, shift: number) => eye + 1.42 * Math.tan(Math.asin(shift / 0.043 + Math.sin(Math.atan(-(eye - 0.47) / 1.42))));
      expect(meets(0.344, l)).toBeCloseTo(meets(0.596, r), 5);
    }
  });
});

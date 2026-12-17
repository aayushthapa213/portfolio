/**
 * Where a person round the ping may be, in the ping's own x and z (the swing moves along z): never on the swing's
 * arc, and never close up against the visitor or the camera.
 */
import { MAX_ANGLE, ROPE_LENGTH } from './pendulum.ts';

/** Half width of the strip the seat and its rider sweep, with room for a person's shoulders. */
export const ARC_X = 1.25;
/** How far the strip runs either way: the top of the highest swing, plus a leaning rider. */
export const ARC_Z = ROPE_LENGTH * Math.sin(MAX_ANGLE) + 1;
export const KEEP = 1.2;

type Point = readonly [number, number];

export const onArc = (x: number, z: number): boolean => Math.abs(x) < ARC_X && Math.abs(z) < ARC_Z;

export function allowed(x: number, z: number, avoid: readonly Point[]): boolean {
  return !onArc(x, z) && avoid.every(([ax, az]) => Math.hypot(x - ax, z - az) >= KEEP);
}

/** (x, z) itself if a person may be there, otherwise the nearest place they may. */
export function clearSpot(x: number, z: number, avoid: readonly Point[]): [number, number] {
  if (allowed(x, z, avoid)) return [x, z];
  for (let r = 0.1; r < 12; r += 0.1) {
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (allowed(px, pz, avoid)) return [px, pz];
    }
  }
  return [x, z];
}

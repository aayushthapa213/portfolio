/** Where a seated villager's head goes: toward a visitor who is near and in front, otherwise back to the clip. */
const NEAR = 5.5;
const FAR = 7.5;
const MAX_YAW = 1.05;
const MAX_PITCH = 0.4;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * dx, dy, dz run from the villager's head to the visitor's eye, in world metres; facing is the villager's yaw (0 = +z).
 * yaw is about world up, pitch about the villager's left-right axis (positive looks down).
 */
export function headTurn(dx: number, dy: number, dz: number, facing: number): { yaw: number; pitch: number } {
  const flat = Math.hypot(dx, dz);
  const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - facing), Math.cos(Math.atan2(dx, dz) - facing));
  // Fades out with distance, and as the visitor walks round behind the shoulder.
  const interest = (1 - smooth((flat - NEAR) / (FAR - NEAR))) * (1 - smooth((Math.abs(off) - 1.5) / 0.6));
  return {
    yaw: clamp(off, -MAX_YAW, MAX_YAW) * interest,
    pitch: clamp(-Math.atan2(dy, flat), -MAX_PITCH, MAX_PITCH) * interest,
  };
}

/** A listener's nod: two small dips of the head every seven seconds or so. Radians, positive is down. */
export function nodAngle(seconds: number): number {
  const t = seconds % 7.3;
  return t < 1.2 ? 0.16 * Math.sin((t / 1.2) * Math.PI * 2) ** 2 : 0;
}

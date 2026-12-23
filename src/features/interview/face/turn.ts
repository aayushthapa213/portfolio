/**
 * The turn of his head, on the CPU: the same sums as the vertex shader in dotFace.ts, for the pointer lens, the mouth and the shoulder.
 * The photo is a picture taken from `focal` crop widths away. Each dot goes back to its place in space, turns about an axis behind the
 * face, and is seen again from the same spot, so at 0 degrees every dot is exactly where the photo has it.
 */
export interface Turn {
  zMin: number;
  zMax: number;
  pivotZ: number;
  centreX: number;
  pivotY: number;
  mouthZ: number;
  /** Distance of the camera from the plane of his eyes, in crop widths. */
  focal: number;
  /** Height of the camera's axis, in crop heights; sideways it is the middle of the crop. */
  eyeV: number;
}

/** Where a dot at (x, y) of the crop, both in crop widths, is seen when its part of him is turned by yaw and pitch (radians). */
export function seenAt(x: number, y: number, z: number, yaw: number, pitch: number, t: Turn, aspect: number, out: [number, number]): [number, number] {
  const eyeY = t.eyeV * aspect;
  const near = 1 - z / t.focal;
  const px = 0.5 + (x - 0.5) * near - t.centreX;
  const py = eyeY + (y - eyeY) * near - t.pivotY * aspect;
  const pz = z - t.pivotZ;
  // 14 degrees at most: sine and cosine by series
  const sy = yaw - (yaw * yaw * yaw) / 6;
  const cy = 1 - (yaw * yaw) / 2 + (yaw * yaw * yaw * yaw) / 24;
  const sp = pitch - (pitch * pitch * pitch) / 6;
  const cp = 1 - (pitch * pitch) / 2;
  const deep = pz * cy - px * sy;
  const back = t.focal / (t.focal - t.pivotZ - deep * cp + py * sp);
  out[0] = 0.5 + (px * cy + pz * sy + t.centreX - 0.5) * back;
  out[1] = eyeY + (py * cp + deep * sp + t.pivotY * aspect - eyeY) * back;
  return out;
}

/** An eyeball's radius and how far away the point he looks at lies, in crop widths. */
const BALL = 0.043;
const FAR = 1.42;
/**
 * How far each iris moves (crop widths; the height in crop heights) so both eyes look at one and the same point. gaze is -1..1; at 0 he looks at
 * the camera, as in the photo. The way up and down is short, because the lids do not follow far.
 */
export function irises(gazeX: number, gazeY: number, eyes: readonly (readonly [number, number])[]): [number, number, number, number] {
  const middle = (eyes[0]![0] + eyes[1]![0]) / 2;
  const at = FAR * Math.tan(Math.asin(0.012 / BALL) * gazeX);
  const shift = (eye: number) => BALL * (Math.sin(Math.atan((at - (eye - middle)) / FAR)) - Math.sin(Math.atan(-(eye - middle) / FAR)));
  return [shift(eyes[0]![0]), gazeY * 0.0028, shift(eyes[1]![0]), gazeY * 0.0028];
}

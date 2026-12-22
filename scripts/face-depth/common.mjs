// Shared by the face-depth scripts. The packages are not in this repo: install them in a scratch folder and point
// PKG_DIR at it:  npm i @huggingface/transformers @mediapipe/tasks-vision   (sharp comes with transformers)
// No image data lives in these scripts; every picture is passed in by path and stays on this PC.
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PKG_DIR = resolve(process.env.PKG_DIR ?? '.');
const require = createRequire(join(PKG_DIR, 'package.json'));
export const load = (name) => import(pathToFileURL(require.resolve(name)).href);

/** depth.png is 8-bit, same size as the photo. z is in photo pixels, towards the viewer, 0 = the plane of the eyes. */
export const Z_MIN = -650;
export const Z_MAX = 300;
export const zFromByte = (b) => Z_MIN + (b / 255) * (Z_MAX - Z_MIN);
export const byteFromZ = (z) => Math.round(((Math.max(Z_MIN, Math.min(Z_MAX, z)) - Z_MIN) / (Z_MAX - Z_MIN)) * 255);

/** The turning formula. Angles in radians; positive yaw moves the nose to the viewer's right, positive pitch moves it down. */
export const TURN = {
  pivotZ: -170,
  /** 1 for the head, falling to 0 between these photo rows (of 2000) so the shoulders stay put. */
  neckTop: 1220,
  neckBottom: 1600,
  pivotY: 1050,
  centreX: 530,
};
export const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

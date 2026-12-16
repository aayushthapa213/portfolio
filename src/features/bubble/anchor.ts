/**
 * Where the robot's mouth is on screen. Whichever canvas is drawing the robot publishes it every frame
 * (src/experience/bubble/MouthTracker.tsx) and the speech bubble reads it. No three at runtime: this is part of the landing bundle.
 */
import type { Vector3 } from 'three'; // eslint-disable-line no-restricted-imports -- a type only, nothing is bundled
// eslint-disable-next-line no-restricted-imports -- Track C's anchor registry; it imports three for types only
import { getRobotMouthWorldPosition } from '../../experience/robot/mouthAnchor.ts';

interface Vec {
  set(x: number, y: number, z: number): Vec;
}

/** Mouth height above the robot root and depth in front of it, in the model's normalised units (it is 1.15 tall). */
const HEAD = { y: 0.74, z: 0.3 };
export const ROBOT_HEIGHT = 1.15;
export const MOUTH_SHARE = HEAD.y / ROBOT_HEIGHT;

/** The mouth in world space: the Mouth bone of the loaded model, or a head offset from the robot's root until it loads. */
export function mouthWorldPosition<V extends Vec & Vector3>(root: { localToWorld(v: V): V }, target: V): boolean {
  if (getRobotMouthWorldPosition(target)) return true;
  root.localToWorld(target.set(0, HEAD.y, HEAD.z) as V);
  return true;
}

export interface Mouth {
  /** Client coordinates of the mouth. */
  x: number;
  y: number;
  /** The robot's height on screen, in CSS pixels. */
  h: number;
}

let mouth: (Mouth & { at: number }) | null = null;

export function publishMouth(next: Mouth | null): void {
  mouth = next ? { ...next, at: performance.now() } : null;
  (window as Window & { __ajMouth?: Mouth | null }).__ajMouth = mouth; // read by the real-browser checks
}

/** The mouth from the live robot, else from its still picture, else null. */
export function readMouth(): Mouth | null {
  if (mouth && performance.now() - mouth.at < 400) return mouth;
  const still = document.querySelector<HTMLElement>('.robot-still:not(.is-hidden)');
  const r = still?.getBoundingClientRect();
  if (!r || !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height * (1 - MOUTH_SHARE), h: r.height };
}

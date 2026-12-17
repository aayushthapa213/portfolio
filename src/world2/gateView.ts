/**
 * The free-roam opening view: while the visitor still stands at the spawn and faces the gate, the eye sits a few steps
 * further back so the whole gate, both houses and the range are in the picture, and the companion stands on the grass
 * to the right of the path and waves. Both let go smoothly as soon as the visitor walks or turns.
 */
import type { LayoutFile } from './contracts.ts';

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** How far (m) the eye sits behind the visitor at full strength. */
export const PULL_BACK = 3.6;

/** 1 at the spawn facing its way, 0 once the visitor has walked about 3 m or turned about 45 degrees. */
export function openingWeight(spawn: LayoutFile['spawn'], v: { x: number; z: number; yaw: number }): number {
  const walked = Math.hypot(v.x - spawn.position[0], v.z - spawn.position[2]);
  const turn = Math.abs(Math.atan2(Math.sin(v.yaw - spawn.yaw), Math.cos(v.yaw - spawn.yaw)));
  return smooth(1 - clamp01((walked - 0.2) / 2.8)) * smooth(1 - clamp01((turn - 0.15) / 0.65));
}

/** Where the companion stands for the opening view, from the spawn: [right, ahead] in metres. */
export function standingSpot(spawn: LayoutFile['spawn'], portrait: boolean): [number, number] {
  const [right, ahead] = portrait ? [1.55, 6.6] : [4.1, 5.6];
  const s = Math.sin(spawn.yaw), c = Math.cos(spawn.yaw);
  return [spawn.position[0] + c * right - s * ahead, spawn.position[2] - s * right - c * ahead];
}

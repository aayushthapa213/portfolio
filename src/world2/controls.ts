/** How the visitor steers: drag-look, walking and running speed, and what counts as a click. No DOM or three.js. */

export const WALK_SPEED = 4;
export const RUN_SPEED = 8;
/** Pushing the joystick past this much of its travel runs. */
export const RUN_STICK = 0.85;
export const PITCH_LIMIT = 0.6;
export const TURN_SPEED = 1.9;
/** A press that travels this many pixels or more is a look drag, never a click on the ground. */
export const DRAG_THRESHOLD = 6;

export const isDrag = (moved: number): boolean => moved >= DRAG_THRESHOLD;

const clampPitch = (p: number) => Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, p));

/**
 * The view after a drag of (dx, dy) pixels. The world follows the pointer: drag right to turn left, drag down to look
 * up. A mouse turns 180 degrees in half the screen's width; a finger, on a much narrower screen, in the whole width.
 */
export function dragLook(view: { yaw: number; pitch: number }, dx: number, dy: number, width: number, touch: boolean): { yaw: number; pitch: number } {
  const perPixel = Math.PI / Math.max(1, touch ? width : width / 2);
  return { yaw: view.yaw + dx * perPixel, pitch: clampPitch(view.pitch + dy * perPixel) };
}

/** The same direction as `target`, expressed as the nearest angle to `from`, so easing never spins the long way. */
export function nearestAngle(from: number, target: number): number {
  return from + Math.atan2(Math.sin(target - from), Math.cos(target - from));
}

export interface Drive {
  /** Ahead and to the right, together no longer than 1. */
  forward: number;
  side: number;
  speed: number;
}

/** What the keys and the joystick ask for. A light push of the stick is a slow walk; past RUN_STICK it is a run. */
export function drive(keys: ReadonlySet<string>, stickX: number, stickY: number): Drive {
  const has = (...codes: string[]) => +codes.some((c) => keys.has(c));
  const push = Math.min(1, Math.hypot(stickX, stickY));
  const run = has('ShiftLeft', 'ShiftRight') > 0 || push > RUN_STICK;
  const scale = push > 0 ? Math.min(1, push / RUN_STICK) / push : 0;
  let forward = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') - stickY * scale;
  let side = has('KeyD') - has('KeyA') + stickX * scale;
  const len = Math.hypot(forward, side);
  if (len > 1) {
    forward /= len;
    side /= len;
  }
  return { forward, side, speed: run ? RUN_SPEED : WALK_SPEED };
}

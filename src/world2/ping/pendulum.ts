/** The ping as a damped pendulum about its crossbar. No three.js: the visitor and the villagers swing on the same code. */

/** Height of the crossbar and length of the ropes, in metres. tools/blender/ping.py builds to the same numbers. */
export const PIVOT_HEIGHT = 6.55;
export const ROPE_LENGTH = 5.78;

const G = 9.81;
const W2 = G / ROPE_LENGTH;

export const MAX_ANGLE = (70 * Math.PI) / 180;
/** With reduced motion the swing stays a short, slow arc. */
export const GENTLE_ANGLE = (14 * Math.PI) / 180;

/** Air and rope friction while the rider keeps at it, and the drag of a rider who has let go to slow down. */
const DAMP = 0.035;
const BRAKE = 0.2;
/** Holding the pump keeps adding a little on every pass through the bottom. */
const HOLD_PUSH = 0.42;
/** A fresh press near the bottom is a push at the right moment, worth much more. */
const KICK = 0.3;
/** How long after the last pump the rider counts as having let go. */
const LET_GO_AFTER = 1.6;

export interface Pendulum {
  /** Radians from hanging straight. */
  angle: number;
  /** Radians per second. */
  speed: number;
  /** Seconds since the pump was last down. */
  idle: number;
  held: boolean;
}

export const atRest = (): Pendulum => ({ angle: 0, speed: 0, idle: Infinity, held: false });

/** How high this swing is going: the angle it would reach if nothing slowed it. */
export function amplitude(p: Pick<Pendulum, 'angle' | 'speed'>): number {
  const c = Math.cos(p.angle) - (p.speed * p.speed) / (2 * W2);
  return Math.acos(Math.max(-1, Math.min(1, c)));
}

/** The part of the arc, around the bottom, where a push does anything. */
export function inPushWindow(p: Pendulum, cap = MAX_ANGLE): boolean {
  return Math.abs(p.angle) < Math.max(0.1, Math.min(cap, amplitude(p)) * 0.38);
}

/**
 * Advances the swing by `dt` seconds. `pump` is whether the pump key or button is down. Returns true when this step
 * was a well-timed push, for the on-screen cue. `brake` forces the slow-down, for getting off.
 */
export function step(p: Pendulum, dt: number, pump: boolean, cap = MAX_ANGLE, brake = false): boolean {
  const pressed = pump && !p.held;
  p.held = pump;
  p.idle = pump ? 0 : p.idle + dt;
  let kicked = false;
  if (pump && !brake) {
    const dir = p.speed === 0 ? (p.angle > 0 ? -1 : 1) : Math.sign(p.speed);
    if (pressed && inPushWindow(p, cap)) {
      p.speed += dir * KICK * Math.min(1, cap / MAX_ANGLE + 0.15);
      kicked = true;
    } else if (inPushWindow(p, cap)) {
      p.speed += dir * HOLD_PUSH * dt;
    }
  }
  const drag = brake ? BRAKE * 3 : p.idle > LET_GO_AFTER ? BRAKE : DAMP;
  // Small fixed substeps: a slow frame must not add energy.
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    p.speed += (-W2 * Math.sin(p.angle) - drag * p.speed) * h;
    p.angle += p.speed * h;
  }
  // The cap is on the height of the swing, so it is taken off the speed and never stops the seat dead.
  if (amplitude(p) > cap) {
    if (Math.abs(p.angle) >= cap) {
      p.angle = Math.sign(p.angle) * cap;
      p.speed = 0;
    } else {
      p.speed = Math.sign(p.speed) * Math.sqrt(2 * W2 * (Math.cos(p.angle) - Math.cos(cap)));
    }
  }
  return kicked;
}

/** A villager's own pumping: on for the push window until they are as high as they like to go. */
export const villagerPumps = (p: Pendulum, target: number): boolean => amplitude(p) < target && inPushWindow(p, target);

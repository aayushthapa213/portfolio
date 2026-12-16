/**
 * Flight maths for Aayush Jr. No three.js, so it is tested on its own.
 * Movement is a damped spring, never a linear tween: it eases in and out and overshoots a little, and the
 * body banks into the turn and pitches with the climb.
 */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Underdamped on purpose: damping ratio c / (2 * sqrt(k)) is about 0.53, an overshoot of roughly 14 percent. */
export const SPRING: { k: number; c: number } = { k: 16, c: 4.2 };

/** One semi-implicit Euler step toward a target. Sub-steps keep it stable on a slow frame. */
export function stepBody(b: Body, tx: number, ty: number, dt: number, { k, c } = SPRING): void {
  const n = Math.max(1, Math.ceil(dt / (1 / 60)));
  const h = Math.min(dt, 0.1) / n;
  for (let i = 0; i < n; i++) {
    b.vx += ((tx - b.x) * k - b.vx * c) * h;
    b.vy += ((ty - b.y) * k - b.vy * c) * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
  }
}

export const speed = (b: Body): number => Math.hypot(b.vx, b.vy);

/** Roll about the view axis follows sideways speed (leans into the move); pitch follows the climb. Radians, clamped. */
export function attitude(b: Body): { roll: number; pitch: number } {
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  return { roll: clamp(-b.vx * 0.16, 0.38), pitch: clamp(-b.vy * 0.1, 0.22) };
}

/** A waypoint in canvas coordinates (-1..1 on both axes, y up) with how long to hover there. */
export interface Waypoint {
  x: number;
  y: number;
  hold: number;
  /** Fly through it without stopping (a loop): the plan moves on as soon as the body is within this distance. */
  pass?: number;
}

/**
 * A loop once around a box (the name), as screen pixels: starting at its right side, over the top, down the left,
 * under it and back up the right. Points are pass-through, so the spring flies a smooth curve through them.
 */
export function orbit(box: { left: number; top: number; width: number; height: number }, margin: { x: number; y: number }, steps = 8): { x: number; y: number }[] {
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const rx = box.width / 2 + margin.x;
  const ry = box.height / 2 + margin.y;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return { x: cx + rx * Math.cos(a), y: cy - ry * Math.sin(a) };
  });
}

/**
 * Two or three roams, as fractions of the free flight zone (0,0 top left to 1,1 bottom right). The zone is laid out
 * by the page and holds no text, so the path stays clear of it at any screen size. The caller adds the way in from
 * off-screen and the final spot beside the speech bubble.
 */
export const HERO_ROAM: readonly Waypoint[] = [
  { x: 0.16, y: 0.3, hold: 0.45 },
  { x: 0.84, y: 0.5, hold: 0.45 },
  { x: 0.42, y: 0.22, hold: 0.35 },
];

/** A plan is a cursor over waypoints; it advances once the body has nearly stopped near the current one. */
export class Plan {
  private i = 0;
  private held = 0;
  private readonly points: readonly Waypoint[];
  constructor(points: readonly Waypoint[]) {
    this.points = points;
  }

  get current(): Waypoint {
    return this.points[Math.min(this.i, this.points.length - 1)]!;
  }
  get done(): boolean {
    return this.i >= this.points.length - 1 && this.arrivedFlag;
  }
  private arrivedFlag = false;

  update(b: Body, dt: number): void {
    const p = this.current;
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (p.pass !== undefined && d < p.pass && this.i < this.points.length - 1) {
      this.i++;
      this.held = 0;
      return;
    }
    const near = d < 0.09 && speed(b) < 0.35;
    if (!near) return;
    if (this.i >= this.points.length - 1) {
      this.arrivedFlag = true;
      return;
    }
    this.held += dt;
    if (this.held >= p.hold) {
      this.i++;
      this.held = 0;
    }
  }
}

/** Thrust 0..1: a steady hover plus whatever the speed asks for. */
export const thrustFor = (b: Body, hover = 0.35): number => Math.min(1, hover + speed(b) * 0.28);

/** A gentle vertical bob for hovering. */
export const bob = (t: number, amount = 0.035): number => Math.sin(t * 2.1) * amount + Math.sin(t * 3.7 + 1.3) * amount * 0.35;

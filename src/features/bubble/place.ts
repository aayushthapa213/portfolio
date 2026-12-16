/** Where a speech bubble goes, given the robot's mouth, the viewport and what it must not cover. Pure. */
import { MOUTH_SHARE, type Mouth } from './anchor.ts';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export type Side = 'left' | 'right' | 'above' | 'below';
export interface Placement {
  left: number;
  top: number;
  side: Side;
  /** Position of the tail along the bubble's edge, in px from its left (above/below) or top (left/right). */
  tail: number;
}

const MARGIN = 8;
const GAP = 16;
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export function robotBox(m: Mouth): Box {
  return { left: m.x - m.h * 0.36, right: m.x + m.h * 0.36, top: m.y - m.h * (1 - MOUTH_SHARE), bottom: m.y + m.h * MOUTH_SHARE };
}

export function placeBubble(
  m: Mouth,
  size: { w: number; h: number },
  view: { w: number; h: number },
  avoid: readonly Box[],
  previous: Side | null = null,
): Placement {
  const robot = robotBox(m);
  // An arm may be covered if it must; the face may not.
  const face = { ...robot, bottom: m.y + m.h * 0.06 };
  const candidates: [Side, number, number][] = [
    ['left', robot.left - GAP - size.w, m.y - size.h * 0.6],
    ['right', robot.right + GAP, m.y - size.h * 0.6],
    ['above', m.x - size.w / 2, robot.top - GAP - size.h],
    ['below', m.x - size.w / 2, robot.bottom + GAP],
    // Lower down, beside the body: for a big robot on a narrow screen.
    ['left', robot.left - GAP - size.w, face.bottom + GAP],
    ['right', robot.right + GAP, face.bottom + GAP],
  ];
  let best: Placement | null = null;
  let bestCost = Infinity;
  for (const [side, x, y] of candidates) {
    const left = clamp(x, MARGIN, view.w - size.w - MARGIN);
    const top = clamp(y, MARGIN, view.h - size.h - MARGIN);
    const box = { left, top, right: left + size.w, bottom: top + size.h };
    let cost = overlap(box, robot) + overlap(box, face) * 8;
    for (const a of avoid) cost += overlap(box, a) * 20;
    if (side === previous) cost -= 1500; // do not flip back and forth over a few pixels
    if (cost < bestCost) {
      bestCost = cost;
      const across = side === 'above' || side === 'below';
      best = { left, top, side, tail: across ? clamp(m.x - left, 28, size.w - 28) : clamp(m.y - top, 24, size.h - 24) };
    }
  }
  return best!;
}

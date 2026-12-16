import { describe, expect, it } from 'vitest';
import { bubbleStore } from '../../src/features/bubble/bubbleStore.ts';
import { readingPause } from '../../src/features/bubble/pace.ts';
import { placeBubble, robotBox, type Box } from '../../src/features/bubble/place.ts';

const view = { w: 390, h: 844 };
const size = { w: 240, h: 100 };
const place = (x: number, y: number, h = 120, avoid: Box[] = [], v = view) => {
  const m = { x, y, h };
  const p = placeBubble(m, size, v, avoid);
  return { ...p, box: { left: p.left, top: p.top, right: p.left + size.w, bottom: p.top + size.h }, robot: robotBox(m) };
};
const apart = (a: Box, b: Box) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;

describe('speech bubble placement', () => {
  it('goes beside the robot when there is room, tail toward the mouth', () => {
    const p = place(1000, 450, 300, [], { w: 1440, h: 900 });
    expect(p.side).toBe('left');
    expect(apart(p.box, p.robot)).toBe(true);
  });
  it('flips to the other side near the left edge', () => {
    expect(place(150, 450, 300, [], { w: 1440, h: 900 }).side).toBe('right');
  });
  it.each([
    [40, 60],
    [370, 60],
    [40, 800],
    [370, 800],
    [195, 420],
  ])('stays inside the viewport with the mouth at %i,%i', (x, y) => {
    const { box } = place(x, y);
    expect(box.left).toBeGreaterThanOrEqual(8);
    expect(box.top).toBeGreaterThanOrEqual(8);
    expect(box.right).toBeLessThanOrEqual(view.w - 8);
    expect(box.bottom).toBeLessThanOrEqual(view.h - 8);
  });
  it('does not cover the robot on a phone when there is room above or below', () => {
    const p = place(300, 300);
    expect(apart(p.box, p.robot)).toBe(true);
  });
  it('keeps off the joystick and the talk bar', () => {
    const bar: Box = { left: 8, top: 670, right: 382, bottom: 724 };
    const stick: Box = { left: 12, top: 736, right: 108, bottom: 832 };
    const p = place(195, 600, 120, [bar, stick]);
    expect(apart(p.box, bar)).toBe(true);
    expect(apart(p.box, stick)).toBe(true);
  });
  it('points the tail at the mouth', () => {
    const p = place(300, 300);
    if (p.side === 'above' || p.side === 'below') expect(p.left + p.tail).toBeCloseTo(Math.min(300, p.left + size.w - 28), 0);
    else expect(p.tail).toBeGreaterThan(0);
  });
});

describe('the reply in the bubble', () => {
  it('ignores late words from an answer that has been replaced', () => {
    const s = bubbleStore.getState();
    const first = s.begin();
    const second = s.begin();
    s.patch(first, { text: 'old' });
    expect(bubbleStore.getState().reply).toMatchObject({ id: second, text: '' });
    s.clear();
  });
  it('gives longer answers longer to be read, up to a limit', () => {
    expect(readingPause('Hi.')).toBeLessThan(readingPause('He builds full-stack web apps with React, Next.js and Node.'));
    expect(readingPause('x'.repeat(2000))).toBe(9000);
  });
});

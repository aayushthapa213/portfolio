// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { attachGestures, type Intent } from '../../src/experience/input/gestures.ts';
import { orbit, Plan, stepBody, type Body } from '../../src/experience/robot/flight.ts';

let off = () => {};
afterEach(() => off());

function setup(blocked = false) {
  document.body.innerHTML = '<section id="s"><div id="in"></div><div class="hud-panel"><p id="panel"></p></div></section>';
  const stage = document.getElementById('s')!;
  const out: Intent[] = [];
  let clock = 0;
  off = attachGestures({ stage, emit: (i) => out.push(i), blocked: () => blocked, now: () => clock });
  const wheel = (target: Element, deltaY: number, at: number) => {
    clock = at;
    target.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true }));
  };
  return { out, wheel, steps: () => out.filter((i) => i.type === 'step'), in: document.getElementById('in')!, panel: document.getElementById('panel')! };
}

describe('gesture input layer', () => {
  it('one deliberate wheel gesture is one step; a trackpad tail does not add more', () => {
    const t = setup();
    t.wheel(t.in, 40, 0);
    t.wheel(t.in, 40, 20); // crosses 60
    for (let i = 0; i < 20; i++) t.wheel(t.in, 30, 40 + i * 30); // inertia inside the cooldown
    expect(t.steps()).toEqual([{ type: 'step', dir: 1 }]);
    t.wheel(t.in, -80, 2000);
    expect(t.steps()).toHaveLength(2);
    expect(t.steps()[1]).toEqual({ type: 'step', dir: -1 });
  });
  it('ignores wheel inside a panel and while something else owns input', () => {
    const t = setup();
    t.wheel(t.panel, 200, 0);
    expect(t.out).toEqual([]);
    const b = setup(true);
    b.wheel(b.in, 200, 0);
    expect(b.out).toEqual([]);
  });
  it('never calls preventDefault, so pinch-zoom and page scrolling are untouched', () => {
    const t = setup();
    const e = new WheelEvent('wheel', { deltaY: 200, bubbles: true, cancelable: true });
    t.in.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

describe('flight spring', () => {
  it('overshoots a little and settles', () => {
    const b: Body = { x: -1, y: 0, vx: 0, vy: 0 };
    let max = -Infinity;
    for (let i = 0; i < 600; i++) {
      stepBody(b, 0.5, 0, 1 / 60);
      max = Math.max(max, b.x);
    }
    expect(max).toBeGreaterThan(0.5);
    expect(max).toBeLessThan(0.5 + 0.35);
    expect(b.x).toBeCloseTo(0.5, 2);
  });
  it('a plan visits each waypoint and finishes at the last', () => {
    const b: Body = { x: -1.3, y: 0, vx: 0, vy: 0 };
    const plan = new Plan([
      { x: -0.4, y: 0.3, hold: 0.2 },
      { x: 0.4, y: 0, hold: 0 },
    ]);
    for (let i = 0; i < 1200 && !plan.done; i++) {
      plan.update(b, 1 / 60);
      stepBody(b, plan.current.x, plan.current.y, 1 / 60);
    }
    expect(plan.done).toBe(true);
  });
});

describe('the loop around the name', () => {
  const box = { left: 100, top: 200, width: 400, height: 160 };

  it('goes all the way round the box and ends where it began, outside it', () => {
    const pts = orbit(box, { x: 30, y: 40 });
    expect(pts[0]!.x).toBeCloseTo(530);
    expect(pts.at(-1)!.x).toBeCloseTo(530);
    expect(pts.at(-1)!.y).toBeCloseTo(280);
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(160);
    expect(Math.min(...pts.map((p) => p.x))).toBeCloseTo(70);
    expect(Math.max(...pts.map((p) => p.y))).toBeCloseTo(400);
  });

  it('flies through pass-through points without stopping, then settles at the last', () => {
    const b: Body = { x: 1, y: 0, vx: 0, vy: 0 };
    const loop = [0, 1, 2, 3].map((i) => ({ x: Math.cos((i * Math.PI) / 2) * 0.5, y: Math.sin((i * Math.PI) / 2) * 0.5, hold: 0.01, pass: 0.3 }));
    const plan = new Plan([...loop, { x: 0, y: 0, hold: 0 }]);
    let slowest = Infinity;
    let t = 0;
    for (; t < 20 && !plan.done; t += 1 / 60) {
      plan.update(b, 1 / 60);
      stepBody(b, plan.current.x, plan.current.y, 1 / 60);
      if (t > 0.3 && plan.current.hold !== 0) slowest = Math.min(slowest, Math.hypot(b.vx, b.vy));
    }
    expect(plan.done).toBe(true);
    // It never comes to a hover mid-loop.
    expect(slowest).toBeGreaterThan(0.2);
  });
});

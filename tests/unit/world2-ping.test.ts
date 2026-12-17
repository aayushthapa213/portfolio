import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { amplitude, atRest, GENTLE_ANGLE, MAX_ANGLE, step, villagerPumps, type Pendulum } from '../../src/world2/ping/pendulum.ts';
import { allowed, ARC_X, clearSpot, KEEP, onArc } from '../../src/world2/ping/space.ts';
import { advance, ASK_AT, CHANGE_SECONDS, createQueue, LEAVE_AT, riderOf, TURN_SECONDS, type Queue, type QueueInput } from '../../src/world2/ping/queue.ts';

const DT = 1 / 60;
const run = (p: Pendulum, seconds: number, pump: (p: Pendulum, t: number) => boolean, cap = MAX_ANGLE) => {
  let peak = 0;
  for (let t = 0; t < seconds; t += DT) {
    step(p, DT, pump(p, t), cap);
    peak = Math.max(peak, Math.abs(p.angle));
  }
  return peak;
};

describe('the ping as a pendulum', () => {
  it('hangs still until someone pumps', () => {
    const p = atRest();
    run(p, 5, () => false);
    expect(amplitude(p)).toBe(0);
  });
  it('pumping raises the amplitude, from a standstill', () => {
    const p = atRest();
    run(p, 6, () => true);
    const early = amplitude(p);
    run(p, 14, () => true);
    expect(early).toBeGreaterThan(0.1);
    expect(amplitude(p)).toBeGreaterThan(early);
  });
  it('a press at the bottom is worth more than one at the top of the arc', () => {
    const bottom: Pendulum = { angle: 0, speed: 0.8, idle: 0, held: false };
    const top: Pendulum = { angle: 0.6, speed: 0.01, idle: 0, held: false };
    const b0 = amplitude(bottom), t0 = amplitude(top);
    expect(step(bottom, DT, true)).toBe(true);
    expect(step(top, DT, true)).toBe(false);
    expect(amplitude(bottom) - b0).toBeGreaterThan(amplitude(top) - t0 + 0.05);
  });
  it('holding the button is one press, not a kick per frame', () => {
    const p: Pendulum = { angle: 0, speed: 0.5, idle: 0, held: false };
    expect(step(p, DT, true)).toBe(true);
    expect(step(p, DT, true)).toBe(false);
  });
  it('never goes past the cap, however it is pumped', () => {
    const p = atRest();
    const peak = run(p, 180, (_, t) => Math.floor(t * 12) % 2 === 0);
    expect(peak).toBeLessThanOrEqual(MAX_ANGLE + 1e-6);
    expect(peak).toBeGreaterThan(MAX_ANGLE * 0.85);
  });
  it('keeps to the short arc under the reduced-motion cap', () => {
    const p = atRest();
    expect(run(p, 90, () => true, GENTLE_ANGLE)).toBeLessThanOrEqual(GENTLE_ANGLE + 1e-6);
  });
  it('damps: letting go brings it down to nothing', () => {
    const p: Pendulum = { angle: 1, speed: 0, idle: 0, held: false };
    run(p, 8, () => false);
    const later = amplitude(p);
    expect(later).toBeLessThan(0.85);
    run(p, 60, () => false);
    expect(amplitude(p)).toBeLessThan(0.02);
  });
  it('brakes faster for getting off', () => {
    const slow: Pendulum = { angle: 0.8, speed: 0, idle: 9, held: false };
    const fast = { ...slow };
    for (let t = 0; t < 6; t += DT) {
      step(slow, DT, false);
      step(fast, DT, false, MAX_ANGLE, true);
    }
    expect(amplitude(fast)).toBeLessThan(amplitude(slow) * 0.6);
  });
  it('is stable through a long frame', () => {
    const p: Pendulum = { angle: 1, speed: 0, idle: 0, held: false };
    step(p, 0.25, false);
    expect(amplitude(p)).toBeLessThanOrEqual(1.001);
  });
  it('a villager works up to their height and no further', () => {
    const p: Pendulum = { angle: 0.05, speed: 0, idle: 0, held: false };
    run(p, 40, (q) => villagerPumps(q, 0.8), 0.8);
    expect(amplitude(p)).toBeGreaterThan(0.55);
    expect(amplitude(p)).toBeLessThanOrEqual(0.801);
  });
});

describe('the queue for the ping', () => {
  const far: QueueInput = { distance: 40, riding: false, still: false };
  const near: QueueInput = { ...far, distance: ASK_AT - 1 };
  const start = () => createQueue([0, 1, 2]);

  it('starts with the first villager swinging', () => {
    expect(riderOf(start())).toBe(0);
  });
  it('ends a turn on the clock, and only hands over once the swing is still', () => {
    let q = advance(start(), TURN_SECONDS + 1, far);
    expect(q.turn).toBe('slowing');
    expect(riderOf(q)).toBe(0);
    q = advance(q, 5, far);
    expect(q.turn).toBe('slowing');
    q = advance(q, 0.1, { ...far, still: true });
    expect(q).toMatchObject({ turn: 'changing', line: [1, 2, 0] });
    expect(riderOf(q)).toBeNull();
    q = advance(q, CHANGE_SECONDS, far);
    expect(q.turn).toBe('swinging');
    expect(riderOf(q)).toBe(1);
  });
  it('the visitor walking up makes the rider slow down, step off, and leave the seat free', () => {
    let q = advance(start(), 1, near);
    expect(q.turn).toBe('slowing');
    q = advance(q, 1, { ...near, still: true });
    expect(q).toMatchObject({ turn: 'yours', line: [1, 2, 0] });
    q = advance(q, 300, near);
    expect(q.turn).toBe('yours');
  });
  it('arriving between turns takes the seat before the next villager does', () => {
    const q: Queue = { turn: 'changing', t: 2, line: [1, 2, 0] };
    expect(advance(q, 0.1, near).turn).toBe('yours');
  });
  it('riding is the visitor’s turn, and getting off leaves it theirs', () => {
    let q = advance(start(), 0.1, { ...near, riding: true });
    expect(q.turn).toBe('visitor');
    expect(riderOf(q)).toBeNull();
    q = advance(q, 500, { ...near, riding: true });
    expect(q.turn).toBe('visitor');
    expect(advance(q, 0.1, near).turn).toBe('yours');
  });
  it('walking away gives the ping back to the line, with some slack before it does', () => {
    const q: Queue = { turn: 'yours', t: 0, line: [1, 2, 0] };
    expect(advance(q, 1, { ...far, distance: LEAVE_AT - 1 }).turn).toBe('yours');
    expect(advance(q, 1, { ...far, distance: LEAVE_AT + 1 }).turn).toBe('changing');
  });
  it('copes with a single villager', () => {
    const q: Queue = { turn: 'slowing', t: 0, line: [4] };
    expect(advance(q, 1, { ...far, still: true }).line).toEqual([4]);
  });
});

describe('where the crowd may stand', () => {
  it('covers the whole sweep of the seat at the top of the highest swing', () => {
    for (let a = -MAX_ANGLE; a <= MAX_ANGLE; a += 0.05) expect(onArc(0.5, -5.78 * Math.sin(a))).toBe(true);
    expect(onArc(ARC_X + 0.01, 0)).toBe(false);
  });
  it('leaves a good spot alone', () => {
    expect(clearSpot(4.4, 2.3, [[20, 20]])).toEqual([4.4, 2.3]);
  });
  it('moves someone off the arc', () => {
    expect(onArc(...clearSpot(0.2, 3, []))).toBe(false);
  });
  it('keeps off the visitor, the camera and the arc at once, wherever those are', () => {
    for (let vx = -8; vx <= 8; vx += 0.7)
      for (let vz = -8; vz <= 8; vz += 0.7) {
        const avoid: [number, number][] = [[vx, vz], [vx + 0.6, vz + 0.4]];
        for (const [x, z] of [[4.4, 2.3], [1.4, 0.2], [vx, vz]] as const) {
          const [px, pz] = clearSpot(x, z, avoid);
          expect(allowed(px, pz, avoid)).toBe(true);
          expect(Math.hypot(px - vx, pz - vz)).toBeGreaterThanOrEqual(KEEP);
        }
      }
  });
});

describe('ping assets', () => {
  const triangles = (name: string) => {
    const glb = readFileSync(`public/world2/ping/${name}.glb`);
    const j = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))) as {
      accessors: { count: number }[];
      meshes: { primitives: { indices: number }[] }[];
      nodes: { name?: string; extras?: { leaves?: string } }[];
    };
    const leaves = (JSON.parse(j.nodes.find((n) => n.name === 'PING_leaf')!.extras!.leaves!) as unknown[]).length;
    // The leaf card is stored once and drawn once per spray.
    return j.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + j.accessors[p.indices]!.count / 3, 0) + 4 * (leaves - 1);
  };
  it.each([['ping', 6000], ['ping@lite', 3000]])('%s is inside %i triangles and 250 KB', (name, budget) => {
    expect(triangles(name)).toBeLessThan(budget);
    expect(statSync(`public/world2/ping/${name}.glb`).size).toBeLessThan(250 * 1024);
  });
});

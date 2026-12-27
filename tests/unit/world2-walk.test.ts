// @vitest-environment jsdom
/** "Walk me there" ends where quick travel would put the visitor, facing what they came to see. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import layout from '../../public/models/env/town.layout.json';
import { BOARDS, CHAPTERS } from '../../src/world2/content/story.ts';
import type { LayoutFile } from '../../src/world2/contracts.ts';
import { areaPlaces, boardPlaces, facing } from '../../src/world2/places.ts';
import { createRuntime, endWalk, type Runtime } from '../../src/world2/runtime.ts';
import { createSession } from '../../src/world2/session.ts';

const town = layout as unknown as LayoutFile;
const places = [...areaPlaces(town), ...boardPlaces(town, BOARDS)];

/** Stands in for the player: takes the visitor through the walk's points and ends it. */
function walkIt(rt: Runtime) {
  while (rt.walk.length) {
    const [x, y, z] = rt.walk.shift()!;
    Object.assign(rt.visitor, { x, y, z, yaw: 1.234, pitch: 0 }); // the view follows the way, not the place
  }
  endWalk(rt);
}

async function start(reduced: boolean) {
  vi.useFakeTimers();
  const rt = createRuntime(town, reduced);
  const session = createSession(rt, CHAPTERS, BOARDS, 1);
  return { rt, session };
}

/** Lets the walk, then the turn at its end, run out. */
async function finish(rt: Runtime, done: Promise<void>) {
  await vi.advanceTimersByTimeAsync(1000);
  walkIt(rt);
  await vi.advanceTimersByTimeAsync(2000);
  await done;
}

afterEach(() => vi.useRealTimers());

describe.each([false, true])('walk me there (reduced motion: %s)', (reduced) => {
  for (const to of places) {
    it(`arrives at ${to.label} facing it`, async () => {
      const { rt, session } = await start(reduced);
      await finish(rt, session.walkMe(to));
      expect(Math.hypot(rt.visitor.x - to.stand[0], rt.visitor.z - to.stand[2])).toBeLessThan(0.5);
      const view = facing([rt.visitor.x, rt.visitor.y, rt.visitor.z], to.focus);
      expect(Math.cos(rt.visitor.yaw - view.yaw)).toBeCloseTo(1);
      expect(rt.visitor.pitch).toBeCloseTo(view.pitch);
      session.dispose();
    });
  }
});

describe('the turn at the end of a walk', () => {
  it('gives way as soon as the visitor looks around', async () => {
    const { rt, session } = await start(false);
    const to = places.find((p) => p.key === 'board:b1')!;
    const done = session.walkMe(to);
    await vi.advanceTimersByTimeAsync(1000);
    walkIt(rt);
    await vi.advanceTimersByTimeAsync(100); // part way round
    rt.visitor.yaw = 2.5;
    rt.visitor.pitch = 0.3;
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect([rt.visitor.yaw, rt.visitor.pitch]).toEqual([2.5, 0.3]);
    session.dispose();
  });
});

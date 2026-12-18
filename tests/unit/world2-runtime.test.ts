import { describe, expect, it, vi } from 'vitest';
import type { BoardContent, Chapter, ChapterId, LayoutFile, Vec3 } from '../../src/world2/contracts.ts';
import { BEAT_GAP_MS, LEAD_IN_MS, TITLE_MS, createDirector, guideStops, readingMs, type DirectorDeps } from '../../src/world2/director.ts';
import { CHAPTERS } from '../../src/world2/content/story.ts';
import { createGovernor } from '../../src/world2/governor.ts';
import { LOOKS, blendLook } from '../../src/world2/look.ts';
import { areaAt, cameraLift, pathLength, pointAlong, route, slide, yawToward } from '../../src/world2/nav.ts';
import { captionStore } from '../../src/stores/captionStore.ts';

describe('walking', () => {
  const wall: LayoutFile['walls'] = [[-5, 0, 5, 0]];

  it('stops a body at a wall', () => {
    const [, z] = slide([0, 2], [0, -2], wall);
    expect(z).toBeCloseTo(0.3, 2);
  });

  it('slides along a wall instead of sticking', () => {
    const [x, z] = slide([0, 0.3], [2, -1], wall);
    expect(x).toBeGreaterThan(1.8);
    expect(z).toBeCloseTo(0.3, 2);
  });

  it('cannot jump a wall in one long frame', () => {
    expect(slide([0, 1], [0, -40], wall)[1]).toBeGreaterThan(0);
  });

  it('knows which area a point is in', () => {
    const layout = {
      areas: [{ id: 'bazaar', label: 'Square', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] }],
    } as unknown as LayoutFile;
    expect(areaAt(layout, 5, 5)).toBe('bazaar');
    expect(areaAt(layout, 15, 5)).toBeNull();
  });

  it('faces north for a target to the north and west for one to the west', () => {
    expect(yawToward([0, 0, 0], [0, 0, -5])).toBeCloseTo(0);
    expect(yawToward([0, 0, 0], [-5, 0, 0])).toBeCloseTo(Math.PI / 2);
  });
});

describe('chapter camera', () => {
  it('stays 1.6 m above the ground', () => {
    expect(cameraLift(2.3, 5, 0, () => false).y).toBeCloseTo(6.6);
    expect(cameraLift(9, 5, 0, () => false).y).toBe(9);
  });

  it('lifts until the subject is in sight', () => {
    expect(cameraLift(2, 0, 0, (y) => y < 6).y).toBeGreaterThanOrEqual(6);
  });

  it('keeps the height it needed for the rest of the shot, and gives up at the cap', () => {
    expect(cameraLift(2, 0, 4.5, () => false).y).toBeCloseTo(6.5);
    expect(cameraLift(2, 0, 0, () => true).lift).toBe(24);
  });
});

describe('routes', () => {
  const paths: LayoutFile['paths'] = [
    { id: 'main', points: [[0, 0, 40], [0, 0, 20], [0, 0, 0]] },
    { id: 'lane', points: [[1, 0, 0], [-20, 0, 0], [-40, 0, 0]] },
  ];

  it('follows paths round a corner, joining lanes that meet', () => {
    const points = route(paths, [0, 0, 41], [-41, 0, 0]);
    expect(points).toContainEqual([0, 0, 0]);
    expect(pathLength(points)).toBeGreaterThan(80);
  });

  it('is a straight line without paths', () => {
    expect(route([], [0, 0, 0], [3, 0, 4])).toEqual([[0, 0, 0], [3, 0, 4]]);
  });

  it('is a straight line between disconnected paths', () => {
    const apart: LayoutFile['paths'] = [
      { id: 'a', points: [[0, 0, 0], [0, 0, 5]] },
      { id: 'b', points: [[90, 0, 0], [90, 0, 5]] },
    ];
    expect(route(apart, [0, 0, 0], [90, 0, 5])).toHaveLength(2);
  });

  it('finds the point a given distance along', () => {
    const line: Vec3[] = [[0, 0, 0], [10, 0, 0], [10, 0, 10]];
    expect(pointAlong(line, 15)).toEqual([10, 0, 5]);
    expect(pointAlong(line, 999)).toEqual([10, 0, 10]);
  });
});

describe('colour script', () => {
  it('blends from one chapter to the next and clamps', () => {
    expect(blendLook(LOOKS.c1_finding, LOOKS.c5_contact, 0)).toEqual(LOOKS.c1_finding);
    expect(blendLook(LOOKS.c1_finding, LOOKS.c5_contact, 2)).toEqual(LOOKS.c5_contact);
    expect(blendLook(LOOKS.c1_finding, LOOKS.c5_contact, 0.5).sunElevation).toBeCloseTo(11.5);
  });

  it('only ever moves the sun down, and never below the horizon', () => {
    const elevations = Object.values(LOOKS).map((l) => l.sunElevation);
    expect(elevations).toEqual([...elevations].sort((a, b) => b - a));
    expect(Math.min(...elevations)).toBeGreaterThan(0);
  });
});

describe('frame governor', () => {
  const run = (g: ReturnType<typeof createGovernor>, ms: number, windows = 1) => {
    for (let w = 0; w < windows; w++) for (let i = 0; i < Math.ceil(3000 / ms); i++) g.frame(ms);
  };

  it('drops depth of field, then bloom, then the composer', () => {
    const g = createGovernor(2);
    run(g, 30);
    expect(g.effects).toMatchObject({ dof: false, bloom: true, composer: true });
    run(g, 30);
    expect(g.effects).toMatchObject({ bloom: false, composer: true });
    run(g, 30);
    expect(g.effects.composer).toBe(false);
  });

  it('keeps everything on a fast device and never steps back up', () => {
    const fast = createGovernor(2);
    run(fast, 16, 4);
    expect(fast.effects.dof).toBe(true);
    const phone = createGovernor(1);
    run(phone, 40);
    run(phone, 10, 5);
    expect(phone.effects).toMatchObject({ dpr: 1, vegetation: 0.5 });
  });

  it('ignores a background tab', () => {
    const g = createGovernor(2);
    for (let i = 0; i < 200; i++) g.frame(1000);
    expect(g.effects.dof).toBe(true);
  });
});

describe('captions', () => {
  it('a stale clear does not remove a newer caption', () => {
    const first = captionStore.getState().show('Didi', 'Tea first.');
    captionStore.getState().show('Old man', 'Sit, sit.');
    captionStore.getState().clear(first);
    expect(captionStore.getState().caption?.speaker).toBe('Old man');
    captionStore.getState().clear();
  });
});

describe('director', () => {
  const chapter = (n: number, id: ChapterId): Chapter => ({
    id, n, title: `Chapter ${n}`, area: 'gate', trigger: `t${n}`,
    beats: [
      { speaker: 'robot', say: 'Voice over.', clip: 'vo1' },
      { speaker: 'robot', say: 'In the scene.', cue: { do: 'face', at: 'visitor' }, cam: 'cam2' },
    ],
  });
  const board = (id: string, talk: boolean): BoardContent => ({ id, anchor: id, title: id, line: '', atlas: { t1: '', t2: '' }, link: null, talk });

  function harness(over: Partial<DirectorDeps> = {}) {
    const log: string[] = [];
    let progress = 0;
    const deps: DirectorDeps = {
      show: (c, phase) => void log.push(c ? `${phase}:${c.id}` : 'clear'),
      look: (id) => void log.push(`look:${id}`),
      camera: { open: () => void log.push('open'), to: (id) => void log.push(`cam:${id}`), release: () => void log.push('release') },
      cue: async (c) => void log.push(`cue:${c.do}`),
      say: async (b, film) => void log.push(`${film ? 'film' : 'say'}:${b.say}`),
      wait: async (_ms, signal) => {
        if (signal.aborted) throw signal.reason;
      },
      seen: (id) => void log.push(`seen:${id}`),
      travel: async () => void log.push('travel'),
      anchorPosition: () => [0, 0, 0],
      openBoard: (b) => void log.push(`board:${b.id}`),
      progress: { get: () => progress, set: (n) => void (progress = n) },
      ...over,
    };
    return { log, deps, director: createDirector(deps) };
  }

  it('plays title, voice-over, then scene lines, and hands the camera back', async () => {
    const { log, director } = harness();
    await director.play(chapter(1, 'c1_finding'));
    expect(log).toEqual(['look:c1_finding', 'title:c1_finding', 'open', 'playing:c1_finding', 'film:Voice over.', 'cam:cam2', 'cue:face', 'say:In the scene.', 'seen:c1_finding', 'clear', 'release']);
    expect(director.playing).toBe(false);
  });

  it('Skip ends the chapter at once, marks it seen and hands the camera back', async () => {
    const never = vi.fn((_b: unknown, _f: boolean, signal: AbortSignal) => new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
    const { log, director } = harness({ say: never });
    const done = director.play(chapter(1, 'c1_finding'));
    await vi.waitFor(() => expect(never).toHaveBeenCalled());
    director.skip();
    await done;
    expect(log.slice(-3)).toEqual(['seen:c1_finding', 'clear', 'release']);
    expect(never).toHaveBeenCalledTimes(1);
  });

  it('a beat waits for its clip and one short gap, never more', async () => {
    const waits: number[] = [];
    const { director } = harness({ wait: async (ms) => void waits.push(ms) });
    await director.play(chapter(1, 'c1_finding'));
    expect(waits).toEqual([TITLE_MS, LEAD_IN_MS, BEAT_GAP_MS, BEAT_GAP_MS]);
    expect(TITLE_MS).toBeLessThanOrEqual(1200);
    expect(BEAT_GAP_MS).toBeLessThanOrEqual(300);
  });

  it('every shipped beat is paced by its clip: no extra hold, and no text-only line over 18 chars/s reading', () => {
    for (const c of CHAPTERS) for (const b of c.beats) expect(b.holdMs).toBeUndefined();
    expect(readingMs('x'.repeat(36))).toBe(2000);
    expect(readingMs('Hi')).toBe(1200);
  });

  it('a tap ends the current beat at once and the chapter plays on', async () => {
    const stuck = vi.fn((_b: unknown, _f: boolean, signal: AbortSignal) => new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
    const lines: string[] = [];
    let first = true;
    const { log, director } = harness({
      say: async (b, f, signal) => {
        lines.push(b.say);
        if (first) {
          first = false;
          return stuck(b, f, signal);
        }
      },
    });
    const done = director.play(chapter(1, 'c1_finding'));
    await vi.waitFor(() => expect(stuck).toHaveBeenCalled());
    director.advance();
    await done;
    expect(lines).toEqual(['Voice over.', 'In the scene.']);
    expect(log).toContain('cam:cam2');
    expect(log.slice(-3)).toEqual(['seen:c1_finding', 'clear', 'release']);
  });

  it('orders Guide me as 1, 2, the two talking boards, 3, 4, 5', () => {
    const chapters = [chapter(3, 'c3_code'), chapter(1, 'c1_finding'), chapter(5, 'c5_contact'), chapter(2, 'c2_stories'), chapter(4, 'c4_pipal')];
    const stops = guideStops(chapters, [board('b4', false), board('b1', true), board('b2', true)]);
    expect(stops.map((s) => (s.kind === 'chapter' ? s.chapter.n : s.board.id))).toEqual([1, 2, 'b1', 'b2', 3, 4, 5]);
  });

  it('Guide me resumes where it was paused', async () => {
    const stops = guideStops([chapter(1, 'c1_finding'), chapter(2, 'c2_stories')], []);
    let calls = 0;
    const { log, director } = harness({
      travel: (_to, _short, signal) => {
        if (++calls !== 2) return Promise.resolve();
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        });
      },
    });
    const first = director.guide(stops);
    await vi.waitFor(() => expect(calls).toBe(2));
    director.stopGuide();
    expect(await first).toBe('stopped');
    log.length = 0;
    expect(await director.guide(stops)).toBe('finished');
    expect(log).not.toContain('seen:c1_finding');
    expect(log).toContain('seen:c2_stories');
  });
});

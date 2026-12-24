// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stageProjects } from '../../src/features/interview/facts.ts';
import { clipFor } from '../../src/features/interview/stages/clip.ts';
import { existsSync, statSync } from 'node:fs';

const clip = { wide: '/w.mp4', small: '/s.mp4' };
const matching = (...queries: string[]) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: queries.includes(q) }));
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'connection');
});

describe('a project recording', () => {
  it('takes the crop that fits the screen', () => {
    matching();
    expect(clipFor(clip, false)).toBe('/w.mp4');
    matching('(max-width: 599px)');
    expect(clipFor(clip, false)).toBe('/s.mp4');
  });
  it('is not loaded under reduced motion, data saver or cover', () => {
    matching('(prefers-reduced-motion: reduce)');
    expect(clipFor(clip, false)).toBeNull();
    matching('(prefers-reduced-data: reduce)');
    expect(clipFor(clip, false)).toBeNull();
    matching();
    expect(clipFor(clip, true)).toBeNull();
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    expect(clipFor(clip, false)).toBeNull();
  });
  it('exists for every project on the stage, within 700 KB', () => {
    for (const p of stageProjects())
      for (const src of [p.video!.wide, p.video!.small]) {
        expect(existsSync('public' + src), src).toBe(true);
        expect(statSync('public' + src).size).toBeLessThanOrEqual(700 * 1024);
      }
  });
});

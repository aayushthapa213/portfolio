import { describe, expect, it } from 'vitest';
import { STOPS } from '../../src/experience/cameraStops.ts';
import { loadedScene, LOADERS, loadScene, neighbourScenes } from '../../src/experience/scene/registry.ts';

describe('scene registry', () => {
  it('has a loader for every scene a stop uses', () => {
    expect(Object.keys(LOADERS).sort()).toEqual([...new Set(STOPS.map((s) => s.scene))].sort());
  });

  it('loads a scene only when asked, then hands it out at once', async () => {
    expect(loadedScene('gallery')).toBeUndefined();
    await loadScene('gallery');
    expect(loadedScene('gallery')).toBeTypeOf('function');
    expect(loadedScene('valley')).toBeUndefined();
  });

  it('names the scenes either side of a stop', () => {
    expect(STOPS.map((_, i) => neighbourScenes(i))).toEqual([
      ['valley'],
      ['valley'],
      ['prologue', 'gallery'],
      ['prologue', 'gallery'],
      ['valley'],
    ]);
  });
});

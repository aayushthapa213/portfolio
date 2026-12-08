import { describe, expect, it } from 'vitest';
import { STOPS } from '../../src/experience/cameraStops.ts';
import { galleryUrl, loadedScene, LOADERS, loadScene, modelsToPrefetch, neighbourScenes } from '../../src/experience/scene/registry.ts';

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
      ['prologue'],
      ['prologue', 'gallery'],
      ...Array.from({ length: 7 }, () => ['valley']),
    ]);
  });

  it('fetches the gallery model only from the valley\'s last stop', () => {
    expect(STOPS.flatMap((s, i) => modelsToPrefetch(i).map((url) => [s.id, url]))).toEqual([['terrace', galleryUrl()]]);
  });
});

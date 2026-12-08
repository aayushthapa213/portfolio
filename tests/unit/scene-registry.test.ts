import { describe, expect, it } from 'vitest';
import { STOPS } from '../../src/experience/cameraStops.ts';
import { loadedScene, LOADERS, loadScene, modelsToPrefetch, modelUrl, neighbourScenes } from '../../src/experience/scene/registry.ts';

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

  it('names the scene behind, and the one ahead only from the last stop before it', () => {
    const at = Object.fromEntries(STOPS.map((s, i) => [s.id, neighbourScenes(i)]));
    expect(at).toMatchObject({
      mouth: [], signal: ['valley'], valley: ['prologue'], terrace: ['prologue', 'gallery'], gallery_0: ['valley'], gallery_6: ['valley'],
    });
  });

  it('fetches the model of the next scene from the last stop before it', () => {
    expect(STOPS.flatMap((s, i) => modelsToPrefetch(i).map((url) => [s.id, url]))).toEqual([
      ['signal', modelUrl('valley')],
      ['terrace', modelUrl('gallery')],
    ]);
  });
});

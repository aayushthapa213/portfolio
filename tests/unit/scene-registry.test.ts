import { describe, expect, it } from 'vitest';
import { STOPS } from '../../src/experience/cameraStops.ts';
import { loadedScene, LOADERS, loadScene, modelsToPrefetch, modelUrl, neighbourScenes } from '../../src/experience/scene/registry.ts';

describe('scene registry', () => {
  it('has a loader for every scene a stop uses', () => {
    expect(Object.keys(LOADERS).sort()).toEqual([...new Set(STOPS.map((s) => s.scene))].sort());
  });

  it('walks Prologue, Valley, Workshop, Gallery, Chamber, Horizon, Finale', () => {
    expect([...new Set(STOPS.map((s) => s.scene))]).toEqual(['prologue', 'valley', 'workshop', 'gallery', 'chamber', 'horizon', 'finale']);
    expect(STOPS.slice(-4).map((s) => s.id)).toEqual(['horizon_0', 'horizon_1', 'finale_0', 'finale_1']);
    expect(STOPS.filter((s) => s.scene === 'workshop' || s.scene === 'chamber').map((s) => s.id)).toEqual([
      'workshop_0', 'workshop_1', 'workshop_2', 'workshop_3', 'chamber_0', 'chamber_1',
    ]);
  });

  // The first import transforms a whole scene (three, drei): a second when idle, well over five on a loaded machine.
  it('loads a scene only when asked, then hands it out at once', async () => {
    expect(loadedScene('gallery')).toBeUndefined();
    await loadScene('gallery');
    expect(loadedScene('gallery')).toBeTypeOf('function');
    expect(loadedScene('valley')).toBeUndefined();
  }, 30_000);

  it('names the scene behind, and the one ahead only from the last stop before it', () => {
    const at = Object.fromEntries(STOPS.map((s, i) => [s.id, neighbourScenes(i)]));
    expect(at).toMatchObject({
      mouth: [], signal: ['valley'], valley: ['prologue'], terrace: ['prologue', 'workshop'], workshop_0: ['valley'],
      workshop_3: ['valley', 'gallery'], gallery_0: ['workshop'], gallery_6: ['workshop', 'chamber'], chamber_1: ['gallery', 'horizon'],
      horizon_1: ['chamber', 'finale'], finale_1: ['horizon'],
    });
  });

  it('fetches the model of the next scene from the last stop before it', () => {
    expect(STOPS.flatMap((s, i) => modelsToPrefetch(i).map((url) => [s.id, url]))).toEqual([
      ['signal', modelUrl('valley')],
      ['terrace', modelUrl('workshop')],
      ['workshop_3', modelUrl('gallery')],
      ['gallery_6', modelUrl('chamber')],
      ['chamber_1', modelUrl('horizon')],
      ['horizon_1', modelUrl('finale')],
    ]);
  });
});

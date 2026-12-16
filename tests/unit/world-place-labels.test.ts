import { describe, expect, it } from 'vitest';
import { layoutWorldLabels } from '../../src/experience/scene/WorldPlaceLabels.tsx';
import type { WorldPlaceId } from '../../src/experience/worldMap.ts';

function candidate(id: WorldPlaceId, values: Partial<{ x: number; y: number; distance: number }> = {}) {
  return {
    id,
    x: values.x ?? 195,
    y: values.y ?? 400,
    width: 110,
    height: 40,
    distance: values.distance ?? 5,
    opacity: 1,
  };
}

describe('world place label layout', () => {
  it('keeps projected labels inside the viewport edges', () => {
    const placements = layoutWorldLabels(
      [candidate('projects', { x: 500, y: 900 })],
      { width: 390, height: 844 },
    );

    expect(placements.get('projects')).toMatchObject({ x: 323, y: 812 });
  });

  it('moves colliding labels apart, prioritizing nearer houses', () => {
    const placements = layoutWorldLabels(
      [candidate('story', { distance: 4 }), candidate('projects', { distance: 8 })],
      { width: 390, height: 844 },
    );
    const near = placements.get('story');
    const far = placements.get('projects');

    expect(near).toBeDefined();
    expect(far).toBeDefined();
    expect(Math.abs(near!.y - far!.y)).toBeGreaterThanOrEqual(48);
  });
});

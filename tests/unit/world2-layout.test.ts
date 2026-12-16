import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LayoutFile } from '../../src/world2/contracts.ts';

const layout = JSON.parse(readFileSync('public/models/env/town.layout.json', 'utf8')) as LayoutFile;

describe('World 2 town layout', () => {
  it('contains the seven bounded areas and navigable paths', () => {
    expect(layout.version).toBe(1);
    expect(layout.size).toEqual([160, 120]);
    expect(layout.areas.map((area) => area.id)).toEqual([
      'gate', 'studio_lane', 'bazaar', 'chautara', 'workshop_yard', 'river_ghat', 'hill_view',
    ]);
    expect(layout.walls.length).toBeGreaterThanOrEqual(8);
    expect(layout.walls).toContainEqual([63, -60, 63, -6]);
    expect(layout.walls).toContainEqual([63, 1, 63, 60]);
    expect(layout.walls.some(([x1, z1, x2, z2]) => x1 === 63 && x2 === 63 && z1 < -3 && z2 > -3)).toBe(false);
    expect(layout.paths.length).toBeGreaterThanOrEqual(4);
    for (const path of layout.paths) expect(path.points.length).toBeGreaterThanOrEqual(2);
  });

  it('provides every runtime anchor and keeps positions finite', () => {
    const ids = new Set(layout.anchors.map((anchor) => anchor.id));
    for (const required of [
      'c1_trigger', 'c1_cam', 'c2_trigger', 'c2_cam', 'c3_trigger', 'c3_cam',
      'c4_trigger', 'c4_cam', 'c5_trigger', 'c5_cam', 'b1', 'b2', 'b3', 'b4',
      'seat_1', 'seat_2', 'seat_3', 'robot_wait_gate', 'robot_wait_bazaar',
      'robot_wait_chautara',
    ]) expect(ids.has(required), required).toBe(true);
    expect(ids.size).toBe(layout.anchors.length);
    for (const anchor of layout.anchors) expect(anchor.position.every(Number.isFinite), anchor.id).toBe(true);
    const cameraAnchors = layout.anchors.filter((anchor) => anchor.kind === 'chapter_cam');
    expect(cameraAnchors).toHaveLength(5);
    for (const camera of cameraAnchors) expect(camera.position[1], camera.id).toBeGreaterThanOrEqual(1.6);
    expect(layout.anchors.find((anchor) => anchor.id === 'c5_cam')?.position[2]).toBeGreaterThan(-48);
    for (const area of layout.areas) expect(area.polygon.length).toBeGreaterThanOrEqual(3);
  });
});

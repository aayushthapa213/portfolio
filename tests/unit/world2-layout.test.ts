import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LayoutFile } from '../../src/world2/contracts.ts';
import { slide } from '../../src/world2/nav.ts';

const layout = JSON.parse(readFileSync('public/models/env/town.layout.json', 'utf8')) as LayoutFile;

describe('World 2 town layout', () => {
  it('contains the eight bounded areas and navigable paths', () => {
    expect(layout.version).toBe(1);
    expect(layout.size).toEqual([160, 120]);
    expect(layout.areas.map((area) => area.id)).toEqual([
      'gate', 'studio_lane', 'bazaar', 'chautara', 'workshop_yard', 'river_ghat', 'hill_view', 'ping_ground',
    ]);
    expect(layout.walls.length).toBeGreaterThanOrEqual(8);
    expect(layout.walls).toContainEqual([63, -60, 63, -6]);
    expect(layout.walls).toContainEqual([63, 1, 63, 60]);
    expect(layout.walls.some(([x1, z1, x2, z2]) => x1 === 63 && x2 === 63 && z1 < -3 && z2 > -3)).toBe(false);
    expect(layout.paths.length).toBeGreaterThanOrEqual(4);
    for (const path of layout.paths) expect(path.points.length).toBeGreaterThanOrEqual(2);
  });

  it('lets the visitor walk every guide path without a wall in the way', () => {
    for (const path of layout.paths) {
      for (let i = 1; i < path.points.length; i++) {
        const [ax, , az] = path.points[i - 1]!;
        const [bx, , bz] = path.points[i]!;
        const [x, z] = slide([ax, az], [bx, bz], layout.walls);
        expect(Math.hypot(x - bx, z - bz), `${path.id} leg ${i}`).toBeLessThan(0.4);
      }
    }
  });

  it('provides every runtime anchor and keeps positions finite', () => {
    const ids = new Set(layout.anchors.map((anchor) => anchor.id));
    for (const required of [
      'c1_trigger', 'c1_cam', 'c2_trigger', 'c2_cam', 'c3_trigger', 'c3_cam',
      'c4_trigger', 'c4_cam', 'c5_trigger', 'c5_cam', 'b1', 'b2', 'b4',
      'seat_1', 'seat_2', 'seat_3', 'robot_wait_gate', 'robot_wait_bazaar',
      'robot_wait_chautara',
      // What the story's chapters, boards and villagers look up.
      'trig_c1', 'trig_c2', 'trig_c3', 'trig_c4', 'trig_c5',
      'cam_c1_a', 'cam_c1_b', 'cam_c2_a', 'cam_c2_b', 'cam_c3_a', 'cam_c3_b', 'cam_c4_a', 'cam_c4_b', 'cam_c5_a', 'cam_c5_b',
      'board_b1', 'board_b2', 'board_b4', 'wait_b1', 'wait_b2',
      'villager_elder', 'villager_didi', 'villager_youth',
      'lm_pipal', 'lm_village', 'lm_studio_door', 'lm_workshop_racks', 'lm_village_view',
    ]) expect(ids.has(required), required).toBe(true);
    expect(ids.size).toBe(layout.anchors.length);
    for (const anchor of layout.anchors) expect(anchor.position.every(Number.isFinite), anchor.id).toBe(true);
    const cameraAnchors = layout.anchors.filter((anchor) => anchor.kind === 'chapter_cam');
    expect(cameraAnchors.filter((anchor) => /^c\d_cam$/.test(anchor.id))).toHaveLength(5);
    for (const camera of cameraAnchors) expect(camera.position[1], camera.id).toBeGreaterThanOrEqual(1.6);
    expect(layout.anchors.find((anchor) => anchor.id === 'c5_cam')?.position[2]).toBeGreaterThan(-48);
    for (const area of layout.areas) expect(area.polygon.length).toBeGreaterThanOrEqual(3);
  });
});

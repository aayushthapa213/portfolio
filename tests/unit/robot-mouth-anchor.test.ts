import { describe, expect, it } from 'vitest';
import { Group, Object3D, Vector3 } from 'three';
import { getRobotMouthWorldPosition, registerRobotMouthAnchor } from '../../src/experience/robot/mouthAnchor.ts';

describe('robot mouth anchor', () => {
  it('returns false until an anchor is registered', () => {
    const target = new Vector3();
    expect(getRobotMouthWorldPosition(target)).toBe(false);
  });

  it('returns the registered anchor position in world space', () => {
    const parent = new Group();
    parent.position.set(3, 2, -4);
    const anchor = new Object3D();
    anchor.position.set(0.25, 0.5, 0.75);
    parent.add(anchor);

    const unregister = registerRobotMouthAnchor(anchor);
    const target = new Vector3();
    expect(getRobotMouthWorldPosition(target)).toBe(true);
    expect(target.toArray()).toEqual([3.25, 2.5, -3.25]);

    unregister();
    expect(getRobotMouthWorldPosition(target)).toBe(false);
  });
});

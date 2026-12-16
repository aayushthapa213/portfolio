import type { Object3D, Vector3 } from 'three';

const mouthAnchors: Object3D[] = [];

export function registerRobotMouthAnchor(anchor: Object3D): () => void {
  mouthAnchors.push(anchor);
  return () => {
    const index = mouthAnchors.lastIndexOf(anchor);
    if (index >= 0) mouthAnchors.splice(index, 1);
  };
}

export function getRobotMouthWorldPosition(target: Vector3): boolean {
  const anchor = mouthAnchors[mouthAnchors.length - 1];
  if (!anchor) return false;
  anchor.updateWorldMatrix(true, false);
  anchor.getWorldPosition(target);
  return true;
}

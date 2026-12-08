/** Named points of the mounted environment model, so the camera can take its stops from the GLB's empties. */
import type { Vec3 } from '../cameraStops.ts';

export type EnvironmentAnchors = Readonly<Record<string, Vec3>>;

const NONE: EnvironmentAnchors = {};
let current = NONE;
const listeners = new Set<() => void>();

export function publishAnchors(anchors: EnvironmentAnchors): () => void {
  current = anchors;
  listeners.forEach((notify) => notify());
  return () => {
    if (current !== anchors) return;
    current = NONE;
    listeners.forEach((notify) => notify());
  };
}

export const readAnchors = () => current;

export function subscribeAnchors(notify: () => void): () => void {
  listeners.add(notify);
  return () => void listeners.delete(notify);
}

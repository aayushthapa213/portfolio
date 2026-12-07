import { useEffect, useReducer, useState } from 'react';
import type { SceneId } from '../cameraStops.ts';
import { loadedScene, loadScene } from './registry.ts';

/**
 * The component for a scene, or undefined while its chunk is on the way. A failed download is thrown during
 * render, so the stage's error boundary drops the visit to 2D.
 */
export function useScene(id: SceneId) {
  const [, arrived] = useReducer((n: number) => n + 1, 0);
  const [error, fail] = useState<Error | null>(null);
  useEffect(() => {
    if (!loadedScene(id)) loadScene(id).then(arrived, fail);
  }, [id]);
  if (error) throw error;
  return { Scene: loadedScene(id), fail };
}

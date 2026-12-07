/**
 * One lazy chunk per scene. A new scene is one line in LOADERS. No React.lazy: the stage keeps the old scene,
 * behind the dark threshold, until the next one has arrived, so there is never a Suspense gap to show.
 */
import type { ComponentType } from 'react';
import { STOPS, type CardId, type SceneId } from '../cameraStops.ts';

export interface SceneProps {
  onCard: (card: CardId) => void;
  onOpen: () => void;
}

type Loader = () => Promise<{ default: ComponentType<SceneProps> }>;

export const LOADERS: Record<SceneId, Loader> = {
  prologue: () => import('./PrologueScene.tsx'),
  valley: () => import('./ValleyScene.tsx'),
  gallery: () => import('./GalleryScene.tsx'),
};

const loaded: Partial<Record<SceneId, ComponentType<SceneProps>>> = {};

export const loadedScene = (id: SceneId) => loaded[id];

export async function loadScene(id: SceneId): Promise<void> {
  loaded[id] ??= (await LOADERS[id]()).default;
}

/** The nearest other scene behind and ahead of a stop. */
export function neighbourScenes(index: number): SceneId[] {
  const here = STOPS[index]!.scene;
  const other = (stops: typeof STOPS) => stops.find((s) => s.scene !== here)?.scene;
  return [other(STOPS.slice(0, index).reverse()), other(STOPS.slice(index + 1))].filter((s) => s !== undefined);
}

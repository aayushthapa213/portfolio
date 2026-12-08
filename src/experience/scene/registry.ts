/**
 * One lazy chunk per scene. A new scene is one line in LOADERS and MODEL_FILES. No React.lazy: the stage keeps the old scene,
 * behind the dark threshold, until the next one has arrived, so there is never a Suspense gap to show.
 */
import type { ComponentType } from 'react';
import { STOPS, type CardId, type SceneId } from '../cameraStops.ts';

export interface SceneProps {
  onCard: (card: CardId) => void;
  /** Opens a project's case study. */
  onOpen: (slug: string) => void;
  /** The exhibit whose spotlight is turned up. */
  highlight: string | null;
  onHighlight: (slug: string | null) => void;
}

type Loader = () => Promise<{ default: ComponentType<SceneProps> }>;

export const LOADERS: Record<SceneId, Loader> = {
  prologue: () => import('./PrologueScene.tsx'),
  valley: () => import('./ValleyScene.tsx'),
  gallery: () => import('./GalleryScene.tsx'),
  workshop: () => import('./WorkshopScene.tsx'),
  chamber: () => import('./ChamberScene.tsx'),
  horizon: () => import('./HorizonScene.tsx'),
  finale: () => import('./FinaleScene.tsx'),
};

const loaded: Partial<Record<SceneId, ComponentType<SceneProps>>> = {};

export const loadedScene = (id: SceneId) => loaded[id];

export async function loadScene(id: SceneId): Promise<void> {
  loaded[id] ??= (await LOADERS[id]()).default;
}

/** Each scene's environment model, under public/models/env/. A new scene is one line here and one in LOADERS. */
const MODEL_FILES: Record<SceneId, string> = {
  prologue: 'cave',
  valley: 'valley',
  gallery: 'gallery',
  workshop: 'workshop',
  chamber: 'chamber',
  horizon: 'horizon',
  finale: 'finale',
};

export const modelUrl = (scene: SceneId) => `${import.meta.env.BASE_URL}models/env/${MODEL_FILES[scene]}.glb`;

/** The scene of the next stop, when that stop leaves the current one. */
function nextScene(index: number): SceneId | undefined {
  const next = STOPS[index + 1]?.scene;
  return next === STOPS[index]!.scene ? undefined : next;
}

/** Model files worth fetching ahead: the next scene's, from the last stop before it. */
export function modelsToPrefetch(index: number): string[] {
  const next = nextScene(index);
  return next ? [modelUrl(next)] : [];
}

/** Scene chunks worth fetching from a stop: the nearest one behind, and the next one from the last stop before it. */
export function neighbourScenes(index: number): SceneId[] {
  const here = STOPS[index]!.scene;
  const behind = STOPS.slice(0, index).findLast((s) => s.scene !== here)?.scene;
  return [behind, nextScene(index)].filter((s) => s !== undefined);
}

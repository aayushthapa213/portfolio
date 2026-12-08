/**
 * One lazy chunk per scene. A new scene is one line in LOADERS. No React.lazy: the stage keeps the old scene,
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
};

const loaded: Partial<Record<SceneId, ComponentType<SceneProps>>> = {};

export const loadedScene = (id: SceneId) => loaded[id];

export async function loadScene(id: SceneId): Promise<void> {
  loaded[id] ??= (await LOADERS[id]()).default;
}

export const galleryUrl = () => `${import.meta.env.BASE_URL}models/env/gallery.glb`;

/** Model files worth fetching ahead: the gallery's, and only from the last stop before it. */
export function modelsToPrefetch(index: number): string[] {
  return STOPS[index]!.scene !== 'gallery' && STOPS[index + 1]?.scene === 'gallery' ? [galleryUrl()] : [];
}

/** The nearest other scene behind and ahead of a stop. The gallery is only named from the stop just before it. */
export function neighbourScenes(index: number): SceneId[] {
  const here = STOPS[index]!.scene;
  const other = (stops: typeof STOPS) => stops.find((s) => s.scene !== here)?.scene;
  const ahead = other(STOPS.slice(index + 1));
  const early = ahead === 'gallery' && STOPS[index + 1]!.scene !== 'gallery';
  return [other(STOPS.slice(0, index).reverse()), early ? undefined : ahead].filter((s) => s !== undefined);
}

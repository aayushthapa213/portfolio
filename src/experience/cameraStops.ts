/** Guided camera: which shot is on screen, and what the keys do. Pure, so it is tested without WebGL. */
import type { ChapterId } from '../data/types.ts';

export type SceneId = 'prologue' | 'valley' | 'gallery';
export type StopId = 'mouth' | 'signal' | 'valley' | 'terrace' | 'pedestal';
export type CardId = 'origin' | 'education' | 'interests';
export type Vec3 = [number, number, number];

export interface Pose {
  position: Vec3;
  target: Vec3;
}

export interface Stop extends Pose {
  id: StopId;
  scene: SceneId;
  chapter: ChapterId;
  title: string;
  /** Read out and shown with the shot; the HTML equivalent of what the camera frames. */
  caption: string;
  /** Where Kiri waits for this shot. */
  kiri: Vec3;
  /** Story cards offered at this shot. */
  cards?: readonly CardId[];
}

/** TODO — OWNER APPROVAL: titles and captions are draft copy. */
export const STOPS: readonly Stop[] = [
  {
    id: 'mouth', scene: 'prologue', chapter: 'prologue', title: 'The cavern mouth',
    caption: 'From inside the cave, the opening frames a sunlit valley.',
    position: [-0.2, 2.3, 11], target: [0.2, 0.9, 0], kiri: [0.9, 0.62, -1.4],
  },
  {
    id: 'signal', scene: 'prologue', chapter: 'prologue', title: 'The signal',
    caption: 'Kiri waits beside a warm red beacon at the threshold.',
    position: [-0.5, 1.7, 3.4], target: [1.3, 1, -2], kiri: [0.9, 0.62, -1.4],
  },
  {
    id: 'valley', scene: 'valley', chapter: 'origins', title: 'The valley trail',
    caption: 'A sheltered valley. Two trail markers stand beside the path up to a terrace.',
    position: [0, 3.4, 14], target: [0, 2.3, -4], kiri: [0.5, 0.45, -0.6], cards: ['origin', 'education'],
  },
  {
    id: 'terrace', scene: 'valley', chapter: 'origins', title: 'The observation terrace',
    caption: 'On the terrace, a viewing instrument points toward the ridges.',
    position: [0.8, 4.4, -6.4], target: [0, 4.0, -38], kiri: [-1.05, 1.3, -12.9], cards: ['interests'],
  },
  {
    id: 'pedestal', scene: 'gallery', chapter: 'creations', title: 'The first exhibit',
    caption: 'One pedestal in a quiet room holds an abstract artefact for the first featured project.',
    position: [0, 2.1, 4.2], target: [0, 1.35, -1], kiri: [-1.05, 0.45, -0.8],
  },
];

/** The threshold of each scene: the camera leaves through it and arrives from it. */
export const DOORS: Record<SceneId, Pose> = {
  prologue: { position: [0, 2, -0.5], target: [0, 2.2, -14] },
  valley: { position: [0, 2.6, 14], target: [0, 1.6, 0] },
  gallery: { position: [0, 2.2, 7], target: [0, 1.5, -1] },
};

export type CameraAction = { type: 'next' } | { type: 'previous' } | { type: 'goto'; index: number };

export function cameraReducer(index: number, action: CameraAction): number {
  const to = action.type === 'next' ? index + 1 : action.type === 'previous' ? index - 1 : action.index;
  return Math.min(STOPS.length - 1, Math.max(0, to));
}

/** `stop` is where the visitor asked to be; `shown` lags it while the screen fades between two scenes. */
export interface Journey {
  stop: number;
  shown: number;
}

export type JourneyAction = (CameraAction & { instant?: boolean }) | { type: 'swap' };

export const startJourney = (stop: number): Journey => ({ stop, shown: stop });

export function journeyReducer(state: Journey, action: JourneyAction): Journey {
  if (action.type === 'swap') return startJourney(state.stop);
  const stop = cameraReducer(state.stop, action);
  const cut = action.instant || STOPS[stop]!.scene === STOPS[state.shown]!.scene;
  return { stop, shown: cut ? stop : state.shown };
}

/** The first shot of a chapter, or null while the chapter has no scene. */
export function stopForChapter(id: ChapterId): number | null {
  const index = STOPS.findIndex((s) => s.chapter === id);
  return index < 0 ? null : index;
}

export type KeyCommand = 'next' | 'previous' | 'map' | 'escape';

export interface KeyInput {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
}

export interface KeyContext {
  /** Focus is on or inside the 3D stage. Arrow keys and M work only then (WCAG 2.1.4). */
  inStage: boolean;
  /** Focus is in a form field or a dialog. */
  inField: boolean;
  /** A case study or the mobile menu is open and owns Esc. */
  blocked: boolean;
}

export function keyCommand(e: KeyInput, ctx: KeyContext): KeyCommand | null {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || ctx.inField || ctx.blocked) return null;
  if (e.key === 'Escape') return 'escape';
  if (!ctx.inStage) return null;
  if (e.key === 'ArrowRight') return 'next';
  if (e.key === 'ArrowLeft') return 'previous';
  return e.key === 'm' || e.key === 'M' ? 'map' : null;
}

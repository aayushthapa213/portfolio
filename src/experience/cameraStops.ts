/** Guided camera: which shot is on screen, and what the keys do. Pure, so it is tested without WebGL. */
import type { ChapterId } from '../data/types.ts';

export type SceneId = 'prologue' | 'valley' | 'gallery';
export type StopId = 'mouth' | 'signal' | 'valley' | 'terrace' | `gallery_${number}`;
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
  /** The project exhibited at this shot. */
  exhibit?: string;
}

/**
 * The bays in walking order, alternating left and right, as baked by tools/blender/env_gallery.py.
 * The captions describe the model on the plinth and claim nothing about the project.
 */
export const EXHIBITS = [
  { slug: 'buildmypc', caption: 'An open computer build with its components on show.' },
  { slug: 'lamjung-drop', caption: 'Water jars and bottles before a carved relief of hills.' },
  { slug: 'shopit-nepal', caption: 'A small market stall with crates of produce.' },
  { slug: 'ird-coupon-checker', caption: 'A phone showing a bill, beside receipts and a magnifier.' },
  { slug: 'face-attendance-prototype', caption: 'A webcam on a desk board, facing a face outline.' },
  { slug: 'ml-data-experiments', caption: 'A glass case of abstract chart sculptures.' },
] as const;

/** The fallback shot of a bay; the loaded model's cam_gallery_<n> empties take over. */
function exhibitStop({ slug, caption }: (typeof EXHIBITS)[number], i: number): Stop {
  const side = i % 2 === 0 ? -1 : 1;
  const depth = 1.2 + 2.8 * i;
  return {
    id: `gallery_${i + 1}`, scene: 'gallery', chapter: 'creations', title: `Exhibit ${i + 1}`, caption, exhibit: slug,
    position: [side * 0.25, 2.05, 1.9 - depth], target: [side * 2.72, 1.24, -depth - 0.02],
    kiri: [side * 2.18, 1.05, -depth - 0.78],
  };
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
    position: [1.4, 3.35, -8], target: [-0.2, 3, -26], kiri: [-1.05, 1.3, -12.9], cards: ['interests'],
  },
  {
    id: 'gallery_0', scene: 'gallery', chapter: 'creations', title: 'The gallery',
    caption: 'A stone and timber hall cut into the mountain, with six exhibits along the walk.',
    position: [0, 2.35, 6.6], target: [0, 1.35, -6], kiri: [0.75, 1.05, 2.4],
  },
  ...EXHIBITS.map(exhibitStop),
];

/** The threshold of each scene: the camera leaves through it and arrives from it. */
export const DOORS: Record<SceneId, Pose> = {
  prologue: { position: [0, 2, -0.5], target: [0, 2.2, -14] },
  valley: { position: [0, 2.6, 14], target: [0, 1.6, 0] },
  gallery: { position: [0, 2.35, 8], target: [0, 1.4, -4] },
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

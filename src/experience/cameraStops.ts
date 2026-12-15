/** Guided camera: which shot is on screen, and what the keys do. Pure, so it is tested without WebGL. */
import type { ChapterId } from '../data/types.ts';

export type SceneId = 'prologue' | 'valley' | 'gallery' | 'workshop' | 'chamber' | 'horizon' | 'finale';
export type StopId = 'mouth' | 'signal' | 'valley' | 'terrace' | `gallery_${number}` | `workshop_${number}` | `chamber_${number}` | `horizon_${number}` | `finale_${number}`;
export type CardId = 'origin' | 'education' | 'interests' | 'web' | 'data' | 'tools' | 'explorations' | 'finale';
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
  /** Where the guide robot waits for this shot. */
  companion: Vec3;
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
    companion: [side * 2.18, 1.05, -depth - 0.78],
  };
}

/** Chapter 02, as baked by tools/blender/env_workshop.py: the room, then its three stations. */
const WORKSHOP: readonly Stop[] = [
  {
    id: 'workshop_0', scene: 'workshop', chapter: 'craft', title: 'The workshop',
    caption: 'A timber workshop with a long bench, shelves of books and a wall of pinned diagrams.',
    position: [0.3, 2.35, 5.7], target: [-0.1, 1.2, -2], companion: [0.9, 0.75, 1.4], cards: ['education'],
  },
  {
    id: 'workshop_1', scene: 'workshop', chapter: 'craft', title: 'The long bench',
    caption: 'A laptop, a notebook and a small prototype board under a warm lamp.',
    position: [-1, 2.05, -0.35], target: [-1.7, 1.12, -3.3], companion: [-0.2, 1.25, -2.45], cards: ['web'],
  },
  {
    id: 'workshop_2', scene: 'workshop', chapter: 'craft', title: 'The diagram wall',
    caption: 'Pinned sheets of charts and linked shapes above a desk of sketches.',
    position: [1.2, 1.95, -0.6], target: [2.55, 1.45, -3.8], companion: [1.45, 1.2, -2.7], cards: ['data'],
  },
  {
    id: 'workshop_3', scene: 'workshop', chapter: 'craft', title: 'The tool table',
    caption: 'Hand tools and a half-built frame, beside shelves of books.',
    position: [-0.7, 2.15, 2.9], target: [-3.7, 1.2, 0.1], companion: [-2.55, 1.2, -0.35], cards: ['tools'],
  },
];

/** Chapter 04, as baked by tools/blender/env_chamber.py. */
const CHAMBER: readonly Stop[] = [
  {
    id: 'chamber_0', scene: 'chamber', chapter: 'unmapped', title: 'The unmapped chamber',
    caption: 'A quiet stone chamber where slabs and rings float in cobalt and warm light.',
    position: [0, 2.05, 5.4], target: [0, 1.75, -2], companion: [0.95, 0.85, 1.2], cards: ['explorations'],
  },
  {
    id: 'chamber_1', scene: 'chamber', chapter: 'unmapped', title: 'The open ring',
    caption: 'A great ring circles a warm light above a low stone dais.',
    position: [1.7, 1.75, 2.6], target: [-0.1, 1.8, -2.8], companion: [-0.9, 1, -1.35], cards: ['explorations'],
  },
];

/** Chapter 05, as baked by tools/blender/env_horizon.py. */
const HORIZON: readonly Stop[] = [
  {
    id: 'horizon_0', scene: 'horizon', chapter: 'horizon', title: 'The quiet horizon',
    caption: 'A still mountain lake holds the reflection of a snow peak.',
    position: [0, 2.7, 7], target: [0, 2, -30], companion: [1.5, 0.78, 0.6], cards: ['interests'],
  },
  {
    id: 'horizon_1', scene: 'horizon', chapter: 'horizon', title: 'The shore',
    caption: 'Plain coloured prayer flags hang above the water by the stone shore.',
    position: [-3.2, 2, 0.5], target: [1, 2.1, -30], companion: [-1.5, 0.74, -3.4], cards: ['interests'],
  },
];

/** The Finale, as baked by tools/blender/env_finale.py. */
const FINALE: readonly Stop[] = [
  {
    id: 'finale_0', scene: 'finale', chapter: 'finale', title: 'The meeting place',
    caption: 'A timber and stone pavilion stands on a ridge above the valley.',
    position: [4.6, 2.9, 8.6], target: [-0.7, 1.9, -5], companion: [1.2, 0.75, -0.2], cards: ['finale'],
  },
  {
    id: 'finale_1', scene: 'finale', chapter: 'finale', title: 'The outlook',
    caption: 'From inside the pavilion, the valley runs to the snow peak in golden light.',
    position: [0.2, 2.15, -1.1], target: [-0.2, 1.7, -20], companion: [1.45, 0.78, -5], cards: ['finale'],
  },
];

export const STOPS: readonly Stop[] = [
  {
    id: 'mouth', scene: 'prologue', chapter: 'prologue', title: 'The cavern mouth',
    caption: 'From inside the cave, the opening frames a sunlit valley.',
    position: [-0.2, 2.3, 11], target: [0.2, 0.9, 0], companion: [0.9, 0.62, -1.4],
  },
  {
    id: 'signal', scene: 'prologue', chapter: 'prologue', title: 'The signal',
    caption: 'A warm red beacon glows at the threshold.',
    position: [-0.5, 1.7, 3.4], target: [1.3, 1, -2], companion: [0.9, 0.62, -1.4],
  },
  {
    id: 'valley', scene: 'valley', chapter: 'origins', title: 'The valley trail',
    caption: 'A sheltered valley. Two trail markers stand beside the path up to a terrace.',
    position: [0, 3.4, 14], target: [0, 2.3, -4], companion: [0.5, 0.45, -0.6], cards: ['origin', 'education'],
  },
  {
    id: 'terrace', scene: 'valley', chapter: 'origins', title: 'The observation terrace',
    caption: 'From the terrace, the whole valley lies open to look over.',
    position: [1.4, 3.35, -8], target: [-0.2, 3, -26], companion: [2.15, 1.5, -13.9], cards: ['interests'],
  },
  ...WORKSHOP,
  {
    id: 'gallery_0', scene: 'gallery', chapter: 'creations', title: 'The gallery',
    caption: 'A stone and timber hall cut into the mountain, with six exhibits along the walk.',
    position: [0, 2.35, 6.6], target: [0, 1.35, -6], companion: [0.75, 1.05, 2.4],
  },
  ...EXHIBITS.map(exhibitStop),
  ...CHAMBER,
  ...HORIZON,
  ...FINALE,
];

/** The threshold of each scene: the camera leaves through it and arrives from it. */
export const DOORS: Record<SceneId, Pose> = {
  prologue: { position: [0, 2, -0.5], target: [0, 2.2, -14] },
  valley: { position: [0, 2.6, 14], target: [0, 1.6, 0] },
  gallery: { position: [0, 2.35, 8], target: [0, 1.4, -4] },
  workshop: { position: [0.3, 2.35, 6.4], target: [-0.1, 1.2, -2] },
  chamber: { position: [0, 2.05, 6.4], target: [0, 1.75, -2] },
  horizon: { position: [0, 2.7, 9], target: [0, 2, -30] },
  finale: { position: [4.9, 3, 9.6], target: [-0.7, 1.9, -5] },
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
  /** Focus is on or inside the 3D stage. Arrow and Page keys and M work only then (WCAG 2.1.4), so they never take over the page or a screen reader's browse mode. */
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
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') return 'next';
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') return 'previous';
  return e.key === 'm' || e.key === 'M' ? 'map' : null;
}

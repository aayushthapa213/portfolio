/** Guided camera: which shot is on screen, and what the keys do. Pure, so it is tested without WebGL. */
import type { ChapterId } from '../data/types.ts';

export interface Stop {
  title: string;
  /** Read out and shown with the shot; the HTML equivalent of what the camera frames. */
  caption: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const STOPS: readonly Stop[] = [
  { title: 'The cavern mouth', caption: 'From inside the cave, the opening frames a sunlit valley.', position: [-0.2, 2.3, 11], target: [0.2, 2.1, 0] },
  { title: 'The signal', caption: 'Kiri waits beside a warm red beacon at the threshold.', position: [-0.5, 1.7, 3.4], target: [1.3, 1, -2] },
  { title: 'The valley', caption: 'Past the threshold, the valley runs toward distant ridges.', position: [0.4, 3.2, -5], target: [-0.6, 3, -30] },
];

export type CameraAction = { type: 'next' } | { type: 'previous' } | { type: 'goto'; index: number };

export function cameraReducer(index: number, action: CameraAction): number {
  const to = action.type === 'next' ? index + 1 : action.type === 'previous' ? index - 1 : action.index;
  return Math.min(STOPS.length - 1, Math.max(0, to));
}

/** Only the Prologue is built. Other chapters look out into the valley, where their scenes will be. */
export const stopForChapter = (id: ChapterId): number => (id === 'prologue' ? 0 : STOPS.length - 1);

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

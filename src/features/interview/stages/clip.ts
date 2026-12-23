import { media, reducedMotion } from '../env.ts';

/** The two crops of a project's recording. */
export interface Clip {
  wide: string;
  small: string;
}

/** Which recording to load, if any. None under reduced motion or data saver, or while the landing is covered: the picture stays. */
export function clipFor(clip: Clip | null, covered: boolean): string | null {
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData || media('(prefers-reduced-data: reduce)');
  if (!clip || covered || saving || reducedMotion()) return null;
  return media('(max-width: 599px)') ? clip.small : clip.wide;
}

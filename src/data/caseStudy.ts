/**
 * What a case study says around the facts of its project. The dialog (features/projects/CaseStudy.tsx) and the static
 * page of each project (scripts/pages.ts, run by Node) both read it, so the two cannot drift apart.
 */
import type { Project } from './types.ts';

/** The sections and their order. One whose field is still TODO is left out. */
export const SECTIONS = [
  ['summary', 'Purpose'],
  ['contribution', 'Collaboration'],
  ['stack', 'Technology'],
  ['problem', 'Problem'],
  ['implementation', 'Implementation'],
  ['architecture', 'Architecture'],
  ['decisions', 'Key decisions'],
  ['tradeoffs', 'Trade-offs'],
  ['limitations', 'Limitations'],
  ['nextSteps', 'Next steps'],
] as const satisfies readonly (readonly [keyof Project, string])[];

/** Said at the top of the case study, above the picture. The project's summary carries the same words everywhere else. */
export const CAVEAT: Readonly<Record<string, string>> = { 'shopit-nepal': 'This is a personal rebuild, not the official site.' };

export const LIVE_DEMO = 'Live demo';
export const PRIVATE_REPOSITORY = 'Private repository';

const WITH_SHOT = ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker', 'this-portfolio'];
/** A real screenshot, 1440x900, under public/. */
export const shotPath = (slug: string) => (WITH_SHOT.includes(slug) ? `images/demos/${slug}-desktop.webp` : null);
/** The top of the same screenshot as a 1200x630 JPEG: link previews often refuse WebP. */
export const sharePath = (slug: string) => (WITH_SHOT.includes(slug) ? `images/projects/share-${slug}.jpg` : null);
export const shotAlt = (name: string) => `${name} home page`;

/** The address of a case study under the site's root. The host redirects the same address without the last slash. */
export const projectPath = (slug: string) => `projects/${slug}/`;

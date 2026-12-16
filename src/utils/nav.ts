/**
 * The one hash-route scheme, shared by the 2D views now and the 3D scene later:
 *   (empty)            opening screen
 *   #projects          #projects/SLUG
 *   #skills            #education
 *   #chapters          #chapters/ID
 *   #resume            #resume/print
 *   #contact
 *   #journey           the full-screen 3D journey; shows the 2D Prologue when 3D is not available
 *   #journey/PLACE     the journey at a semantic place (data/places.ts), e.g. #journey/skills, #journey/project:buildmypc
 */
import { isPlaceId } from '../data/places.ts';
import { CHAPTER_IDS, type ChapterId } from '../data/types.ts';

export type Route =
  | { view: 'home' }
  | { view: 'projects'; slug: string | null }
  | { view: 'skills' }
  | { view: 'education' }
  | { view: 'chapters'; chapter: ChapterId | null }
  | { view: 'resume'; print: boolean }
  | { view: 'contact' }
  | { view: 'journey'; place: string | null };

export const HASH_EVENT = 'fa:hash';

/** Unknown hashes fall back to the nearest valid view. */
export function parseHash(hash: string): Route {
  const [view, sub] = hash.replace(/^#\/?/, '').split('/');
  switch (view) {
    case 'projects':
      return { view, slug: sub && /^[a-z0-9-]+$/.test(sub) ? sub : null };
    case 'chapters':
      return { view, chapter: CHAPTER_IDS.find((id) => id === sub) ?? null };
    case 'resume':
      return { view, print: sub === 'print' };
    case 'skills':
    case 'education':
    case 'contact':
      return { view };
    case 'journey':
      return { view, place: sub && isPlaceId(sub) ? sub : null };
    default:
      return { view: 'home' };
  }
}

export const projectHash = (slug: string) => `#projects/${slug}`;
export const chapterHash = (id: ChapterId) => `#chapters/${id}`;

const announce = () => window.dispatchEvent(new Event(HASH_EVENT));
let closing = false;

/** Undoes a history entry this app added; false when there is none of ours to go back to. */
function goBack(flag: 'faPanel' | 'faWorld'): boolean {
  if (closing) return true; // history.back() is asynchronous: a second Esc must not go back twice
  if (!(history.state as Record<string, boolean> | null)?.[flag]) return false;
  closing = true;
  window.addEventListener('popstate', () => (closing = false), { once: true });
  history.back();
  return true;
}

/** Opens a case study as its own history entry, so Back closes it. */
export function openProject(slug: string): void {
  closing = false;
  history.pushState({ faPanel: true }, '', projectHash(slug));
  announce();
}

export function closeProject(): void {
  // Deep link: there is nothing of ours to go back to.
  if (!goBack('faPanel')) replaceHash('#projects');
}

/** Enters the 3D journey as its own history entry, so Back leaves it. */
export function openWorld(place?: string): void {
  closing = false;
  history.pushState({ faWorld: true }, '', place ? `#journey/${place}` : '#journey');
  announce();
}

/** Keeps the address on the place the visitor has walked to. Same history entry and state, so Exit and Back still leave. */
export function setWorldPlace(place: string): void {
  const hash = `#journey/${place}`;
  if (parseHash(location.hash).view !== 'journey' || location.hash === hash) return;
  history.replaceState(history.state, '', hash);
  announce();
}

/** Back to the page the visitor came from; from a direct #journey load, to the landing page. */
export function closeWorld(): void {
  if (!goBack('faWorld')) replaceHash(location.pathname + location.search);
}

/** Changes the view without adding a history entry. */
export function replaceHash(hash: string): void {
  history.replaceState(null, '', hash);
  announce();
}

export function subscribeHash(fn: () => void): () => void {
  const events = ['popstate', 'hashchange', HASH_EVENT];
  for (const e of events) window.addEventListener(e, fn);
  return () => {
    for (const e of events) window.removeEventListener(e, fn);
  };
}

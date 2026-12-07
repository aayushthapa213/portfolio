/**
 * The one hash-route scheme, shared by the 2D views now and the 3D scene later:
 *   (empty)            opening screen
 *   #projects          #projects/SLUG
 *   #skills
 *   #chapters          #chapters/ID
 *   #resume            #resume/print
 *   #contact
 *   #journey           the 3D journey; shows the 2D Prologue when 3D is not available
 */
import { CHAPTER_IDS, type ChapterId } from '../data/types.ts';

export type Route =
  | { view: 'home' }
  | { view: 'projects'; slug: string | null }
  | { view: 'skills' }
  | { view: 'chapters'; chapter: ChapterId | null }
  | { view: 'resume'; print: boolean }
  | { view: 'contact' }
  | { view: 'journey' };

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
    case 'contact':
    case 'journey':
      return { view };
    default:
      return { view: 'home' };
  }
}

export const projectHash = (slug: string) => `#projects/${slug}`;
export const chapterHash = (id: ChapterId) => `#chapters/${id}`;

const announce = () => window.dispatchEvent(new Event(HASH_EVENT));
let closing = false;

/** Opens a case study as its own history entry, so Back closes it. */
export function openProject(slug: string): void {
  closing = false;
  history.pushState({ faPanel: true }, '', projectHash(slug));
  announce();
}

export function closeProject(): void {
  if (closing) return;
  if ((history.state as { faPanel?: boolean } | null)?.faPanel) {
    closing = true; // history.back() is asynchronous: a second Esc must not go back twice
    window.addEventListener('popstate', () => (closing = false), { once: true });
    history.back();
  } else {
    // Deep link: there is nothing of ours to go back to.
    history.replaceState(null, '', '#projects');
    announce();
  }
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

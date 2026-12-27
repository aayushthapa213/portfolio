/**
 * The one route scheme, shared by the 2D views and the 3D scene. A case study has a real address, because it has a
 * static page of its own there (scripts/pages.ts); every other view is a hash on the site's root:
 *   (empty)            opening screen
 *   projects/SLUG/     a case study; the older #projects/SLUG still opens it
 *   #projects
 *   #skills            #education
 *   #chapters          #chapters/ID
 *   #resume            #resume/print
 *   #contact
 *   #journey           the full-screen 3D journey; shows the 2D Prologue when 3D is not available
 *   #journey/PLACE     the journey at a semantic place (data/places.ts), e.g. #journey/skills, #journey/project:buildmypc
 */
import { projectPath } from '../data/caseStudy.ts';
import { isPlaceId } from '../data/places.ts';
import { projects } from '../data/projects.ts';
import { CHAPTER_IDS, type ChapterId } from '../data/types.ts';

export type Route =
  | { view: 'home' }
  | { view: 'projects'; slug: string | null }
  | { view: 'skills' }
  | { view: 'education' }
  | { view: 'chapters'; chapter: ChapterId | null }
  | { view: 'resume'; print: boolean }
  | { view: 'contact' }
  | { view: 'journey'; place: string | null }
  /** The path itself is not the site's (/some/old/page). */
  | { view: 'missing' };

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

/** Paths of the earlier portfolio and the ones people type by hand, and where they live now. */
const PATHS: Record<string, string> = {
  cv: '#resume', resume: '#resume', projects: '#projects', project: '#projects', work: '#projects', skills: '#skills',
  about: '', education: '#education', contact: '#contact', world: '#journey', journey: '#journey',
};
const BASE = import.meta.env.BASE_URL;
const partOf = (pathname: string) => pathname.slice(BASE.length - 1).replace(/^\/+|\/+$|\.html$/g, '').replace(/\/index$/, '').toLowerCase();
const pathPart = () => partOf(location.pathname);
/** The root with this hash. The query stays: ?world=1, ?lite=1 and ?drafts are read while the page is open. */
const atRoot = (hash = '') => BASE + location.search + hash;

/** The route of a path with an optional hash (no query). A hash wins: a view was chosen on that page. */
export function routeAt(address: string): Route {
  const [pathname = '', hash = ''] = address.split('#');
  if (hash) return parseHash(hash);
  const part = partOf(pathname);
  if (part === '') return { view: 'home' };
  const slug = /^projects\/([^/]+)$/.exec(part)?.[1];
  return slug && projects.some((p) => p.slug === slug) ? { view: 'projects', slug } : { view: 'missing' };
}
/** Path and hash: everything the route depends on, as one string to compare. */
export const currentAddress = (): string => location.pathname + location.hash;
export const currentRoute = (): Route => routeAt(currentAddress());

/** Hash views live at the root. A known old path goes to its view; any path goes away once a view is chosen. */
export function tidyPath(): void {
  const part = pathPart();
  if (part === '' && location.pathname.startsWith(BASE)) return;
  const known = part === 'index' ? '' : PATHS[part];
  if (known === undefined && location.hash.length < 2) return; // a case study, or an unknown address, which says so
  history.replaceState(history.state, '', atRoot(location.hash.length > 1 ? location.hash : known));
}

/** The landing's address: a plain # at the root, so nothing reloads. On any other path # would stay on that path. */
export const homeHref = (): string => (pathPart() === '' ? '#' : atRoot());

/** A clean address to copy and share; openProject adds the query this visit runs with. */
export const projectHref = (slug: string) => BASE + projectPath(slug);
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
  history.pushState({ faPanel: true }, '', projectHref(slug) + location.search);
  announce();
}

export function closeProject(): void {
  // Deep link: there is nothing of ours to go back to.
  if (!goBack('faPanel')) replaceHash('#projects');
}

/** Enters the 3D journey as its own history entry, so Back leaves it. */
export function openWorld(place?: string): void {
  closing = false;
  history.pushState({ faWorld: true }, '', atRoot(place ? `#journey/${place}` : '#journey'));
  announce();
}

/** Keeps the address on the place the visitor has walked to. Same history entry and state, so Exit and Back still leave. */
export function setWorldPlace(place: string): void {
  const hash = `#journey/${place}`;
  if (currentRoute().view !== 'journey' || location.hash === hash) return;
  history.replaceState(history.state, '', atRoot(hash));
  announce();
}

/** Back to the page the visitor came from; from a direct #journey load, to the landing page. */
export function closeWorld(): void {
  if (!goBack('faWorld')) replaceHash('');
}

/** Changes the view without adding a history entry. '' is the landing. */
export function replaceHash(hash: string): void {
  history.replaceState(null, '', atRoot(hash));
  announce();
}

/** A phone's Share button sends the canonical address, so it follows the visitor to and from a case study. */
export function tidyCanonical(route: Route): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (link) link.href = new URL(route.view === 'projects' && route.slug ? projectHref(route.slug) : BASE, link.href).href;
}

export function subscribeHash(fn: () => void): () => void {
  const events = ['popstate', 'hashchange', HASH_EVENT];
  const change = () => {
    tidyPath();
    fn();
  };
  for (const e of events) window.addEventListener(e, change);
  return () => {
    for (const e of events) window.removeEventListener(e, change);
  };
}

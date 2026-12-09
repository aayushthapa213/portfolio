import type { CueName } from '../sound/index.ts';

const SECTIONS: ReadonlyArray<[CueName, string]> = [
  ['projects', 'home-projects'],
  ['skills', 'home-skills'],
  ['education', 'home-education'],
  ['contact', 'home-contact'],
];

/**
 * Threshold cues for layouts where the scroll motion module does not run (phones). Each section fires once as its
 * top passes about 70% of the screen. The sound module also keeps these once per session, so a repeat is harmless.
 */
export function observeSectionCues(cue: (name: CueName) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const names = new Map<Element, CueName>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const name = names.get(en.target);
        if (!en.isIntersecting || !name) continue;
        io.unobserve(en.target);
        cue(name);
      }
    },
    { rootMargin: '0px 0px -30% 0px' },
  );
  for (const [name, id] of SECTIONS) {
    const el = document.getElementById(id);
    if (el) {
      names.set(el, name);
      io.observe(el);
    }
  }
  return () => io.disconnect();
}

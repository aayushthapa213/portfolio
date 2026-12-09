/** Scroll motion for the landing. Lazy: gsap and ScrollTrigger never enter the initial graph. */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export type Section = 'hero' | 'projects' | 'skills' | 'education' | 'contact';

export interface MotionOptions {
  /** Called once as each section is first reached. */
  onSection?: (name: Section) => void;
}

const SECTIONS: ReadonlyArray<[Section, string, string]> = [
  ['projects', 'home-projects', 'top 82%'],
  ['skills', 'home-skills', 'top 76%'],
  ['education', 'home-education', 'top 75%'],
  ['contact', 'home-contact', 'top 70%'],
];

/** Starts the motion on wide screens with motion allowed; returns the cleanup. */
export function startMotion(root: HTMLElement, opts: MotionOptions = {}): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const mm = gsap.matchMedia();
  mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
    root.classList.add('is-animated');
    const box = root.querySelector<HTMLElement>('[data-kiri-box]');
    const stage = root.querySelector<HTMLElement>('.kiri-stage');
    const hero = root.querySelector<HTMLElement>('.landing-hero');
    const doorway = root.querySelector<HTMLElement>('[data-doorway]');

    // Kiri glides from the hero's perch to the middle of the screen and settles a little smaller.
    if (box && hero) {
      gsap.to(box, {
        y: () => (innerHeight - box.offsetHeight) / 2 - box.offsetTop,
        scale: 0.82,
        ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 20%', scrub: 0.6, invalidateOnRefresh: true },
      });
    }
    // At the doorway Kiri gives way to the panel.
    if (stage && doorway) {
      gsap.to(stage, {
        opacity: 0,
        ease: 'none',
        scrollTrigger: { trigger: doorway, start: 'top 85%', end: 'top 35%', scrub: true },
      });
    }

    // A reveal fires once per element; cards that arrive on a rail push the previous one back.
    root.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
      ScrollTrigger.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => el.classList.add('is-in') });
    });
    root.querySelectorAll<HTMLElement>('.rail').forEach((rail) => {
      const cards = [...rail.querySelectorAll<HTMLElement>('[data-card]')];
      cards.forEach((card, i) => {
        const next = cards[i + 1];
        if (!next) return;
        ScrollTrigger.create({
          trigger: next,
          start: 'top 62%',
          onEnter: () => card.classList.add('is-under'),
          onLeaveBack: () => card.classList.remove('is-under'),
        });
      });
    });

    for (const [name, id, start] of SECTIONS) {
      const el = document.getElementById(id);
      if (el) ScrollTrigger.create({ trigger: el, start, once: true, onEnter: () => opts.onSection?.(name) });
    }
    ScrollTrigger.refresh();
    return () => root.classList.remove('is-animated');
  });
  return () => mm.revert();
}

export const refreshMotion = (): void => ScrollTrigger.refresh();

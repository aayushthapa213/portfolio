import { useEffect, useRef, useState } from 'react';
import { experienceStore } from '../../stores/experienceStore.ts';
import { useSound } from '../sound/index.ts';
import { enter } from './enter.ts';
import { HeroName } from './HeroName.tsx';
import { KiriStage } from './KiriStage.tsx';
import { landingStore, useLanding, wantsIntro } from './landingStore.ts';
import { observeSectionCues } from './sectionCues.ts';
import { Loader } from './Loader.tsx';
import { liveKiriAllowed } from './mode.ts';
import { ContactSection, Doorway, EducationSection, ProjectsSection, SkillsSection } from './Sections.tsx';

const HERO_LINKS = [
  ['#projects', 'Projects', 'home-projects'],
  ['#contact', 'Contact', 'home-contact'],
] as const;

function scrollTo(e: React.MouseEvent, id: string) {
  const target = document.getElementById(id);
  if (!target || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

export interface LiveKiriProps {
  host: HTMLElement;
  onReady: () => void;
  onFail: () => void;
}

/** The landing page. Plain HTML in reading order; Kiri and the motion decorate it after first paint. */
export function Landing({ Live }: { Live: React.ComponentType<LiveKiriProps> }) {
  const [intro] = useState(() => {
    const play = wantsIntro(liveKiriAllowed());
    if (play) landingStore.setState({ intro: 'running' });
    return play;
  });
  const running = useLanding((s) => s.intro === 'running');
  const root = useRef<HTMLDivElement>(null);
  const sound = useSound();
  const cueRef = useRef(sound);
  cueRef.current = sound;

  // The hero cue plays once the intro is over (or at once when there is none).
  useEffect(() => {
    if (!running) cueRef.current.cue('hero');
  }, [running]);

  // Where the motion module does not run (phones), the threshold cues come from a small observer instead.
  useEffect(() => {
    if (typeof matchMedia !== 'function' || matchMedia('(min-width: 768px)').matches) return;
    return observeSectionCues((name) => cueRef.current.cue(name));
  }, []);

  // Scroll motion is a lazy module started after paint; the page is complete without it.
  useEffect(() => {
    const el = root.current;
    // Environments without a real matchMedia (some test runners) get the plain page.
    if (!el || typeof matchMedia !== 'function' || typeof matchMedia('(min-width: 768px)').addEventListener !== 'function') return;
    let stop = () => {};
    let gone = false;
    let unsub = () => {};
    void import('./motion.ts')
      .then((m) => {
        if (gone) return;
        stop = m.startMotion(el, { onSection: (name) => cueRef.current.cue(name) });
        // Coming back from the 3D world the page is where it was left; positions are measured again.
        unsub = experienceStore.subscribe((s, prev) => s.mode === '2d' && prev.mode === '3d' && (cueRef.current.resume(), requestAnimationFrame(m.refreshMotion)));
      })
      .catch(() => {}); // without the motion module the page is still complete
    return () => {
      gone = true;
      stop();
      unsub();
    };
  }, []);

  return (
    <div ref={root} className="landing" aria-busy={intro && running}>
      {intro && running && <Loader />}
      <KiriStage Live={Live} />
      <section className="landing-hero" aria-label="Introduction">
        <img className="landing-cave" src={`${import.meta.env.BASE_URL}images/hero-cave.webp`} alt="" fetchPriority="high" />
        <div aria-hidden="true" className="landing-scrim" />
        <div className="wrap landing-front pt-24 pb-[max(3rem,env(safe-area-inset-bottom))] sm:pb-20">
          <p className="mb-3 font-mono text-small tracking-[0.18em] text-ember uppercase">The first light</p>
          <HeroName />
          <p className="mt-6 max-w-lg text-body text-ink">I build full-stack web apps with React, Next.js and Node.</p>
          <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-8">
            <a href="#chapters" data-enter-world className="btn btn-primary min-h-14 px-8" onClick={(e) => enter(e, cueRef.current)}>
              Enter the world
            </a>
            <ul className="flex gap-6">
              {HERO_LINKS.map(([href, label, id]) => (
                <li key={href}>
                  <a className="link inline-flex min-h-11 items-center text-body" href={href} onClick={(e) => scrollTo(e, id)}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <div className="landing-body">
        <ProjectsSection />
        <SkillsSection />
        <EducationSection />
        <ContactSection />
        <Doorway />
      </div>
    </div>
  );
}

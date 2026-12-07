import { Value } from '../components/accessibility/Value.tsx';
import { ButtonLink } from '../components/buttons/ButtonLink.tsx';
import { content } from '../data/content.ts';
import { textOf } from '../data/select.ts';
import { experienceStore } from '../stores/experienceStore.ts';

/** Explore goes to the 3D journey when this device allows it, and to the 2D chapter map otherwise. */
function exploreJourney(e: React.MouseEvent) {
  const { canRender3d, enter3d } = experienceStore.getState();
  if (!canRender3d || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  enter3d();
  location.hash = 'journey';
}

/** Opening screen. Static by design: nothing to skip, nothing to wait for. */
export function Home() {
  const { profile } = content;
  return (
    <div className="relative isolate overflow-hidden">
      <div aria-hidden="true" className="hero-sky absolute inset-0 -z-10">
        <svg className="absolute bottom-0 h-2/5 w-full" viewBox="0 0 1200 300" preserveAspectRatio="none" focusable="false">
          <path d="M0 210 170 90l120 90 150-150 190 190 130-100 150 120 120-80 170 90v40H0Z" fill="#17243b" opacity="0.7" />
          <path d="M0 260l220-90 160 80 210-110 230 130 190-70 190 60v40H0Z" fill="#0d1422" />
        </svg>
        <span className="beacon absolute right-[18%] bottom-[30%]" />
      </div>
      <div className="wrap flex min-h-[78dvh] flex-col justify-center py-20">
        <p className="eyebrow">Finding Aayush</p>
        <h1 tabIndex={-1} className="font-display text-5xl leading-none sm:text-7xl lg:text-8xl">
          {textOf(profile.name)}
        </h1>
        <p className="mt-6 max-w-xl text-lg text-mist">
          <Value field={profile.summary} />
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="#chapters" primary onClick={exploreJourney}>
            Explore the Journey
          </ButtonLink>
          <ButtonLink href="#projects">View Projects</ButtonLink>
          <ButtonLink href="#resume">Résumé</ButtonLink>
          <ButtonLink href="#contact">Contact</ButtonLink>
        </div>
      </div>
    </div>
  );
}

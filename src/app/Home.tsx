import { Value } from '../components/accessibility/Value.tsx';
import { enterWorld } from '../components/navigation/enterWorld.ts';
import { content } from '../data/content.ts';
import { Contact } from '../features/contact/Contact.tsx';
import { ProjectGrid } from '../features/projects/ProjectGrid.tsx';
import { EducationTimeline } from '../features/skills/Background.tsx';

const rise = (order: number) => ({ '--rise': order }) as React.CSSProperties;

const LINKS = [
  ['#projects', 'Projects'],
  ['#resume', 'Résumé'],
  ['#contact', 'Contact'],
] as const;

function Section({ id, title, more, children }: { id: string; title: string; more?: [string, string]; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="split">
      <div>
        <h2 id={id} className="section-heading">
          {title}
        </h2>
        {more && (
          <a className="link mt-3 inline-flex min-h-11 items-center" href={more[0]}>
            {more[1]}
          </a>
        )}
      </div>
      <div>{children}</div>
    </section>
  );
}

/** The landing page. The hero is a still and CSS only: nothing 3D loads until the visitor asks. */
export function Home() {
  return (
    <>
      <div className="hero">
        <img className="hero-still" src={`${import.meta.env.BASE_URL}images/hero-cave.webp`} alt="" fetchPriority="high" />
        <div aria-hidden="true" className="hero-scrim" />
        <div className="wrap pt-24 pb-[max(3rem,env(safe-area-inset-bottom))] sm:pb-20">
          <h1 tabIndex={-1} className="hero-title rise">
            <span className="block">Hi, I’m</span> <em>Aayush.</em>
          </h1>
          <p className="rise mt-6 max-w-md text-lg text-stone" style={rise(1)}>
            I build full-stack web apps with React, Next.js and Node.
          </p>
          <div className="rise mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-8" style={rise(2)}>
            <a href="#chapters" data-enter-world className="btn btn-primary min-h-14 px-8" onClick={enterWorld}>
              Enter the world
            </a>
            <ul className="flex gap-6">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <a className="link inline-flex min-h-11 items-center" href={href}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="wrap pt-20 sm:pt-32">
        <Section id="home-about" title="About me">
          <p className="font-display text-2xl leading-snug font-light sm:text-3xl">
            <Value field={content.profile.summary} />
          </p>
        </Section>
        <Section id="home-projects" title="My projects">
          <ProjectGrid projects={content.projects} level={3} />
        </Section>
        <Section id="home-background" title="My background" more={['#skills', 'Skills and background']}>
          <EducationTimeline />
        </Section>
        <Section id="home-contact" title="Say hello">
          <Contact />
        </Section>
      </div>
    </>
  );
}

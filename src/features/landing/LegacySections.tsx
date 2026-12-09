import { Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { Contact } from '../contact/Contact.tsx';
import { ProjectGrid } from '../projects/ProjectGrid.tsx';
import { EducationTimeline } from '../skills/Background.tsx';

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

/** Interim: the sections below the hero, until phases 2 and 3 replace them. */
export function LegacySections() {
  return (
    <div className="landing-body">
      <div className="wrap pt-20 sm:pt-32">
        <Section id="home-about" title="About me">
          <p className="font-display text-2xl leading-snug font-light sm:text-3xl">
            <Value field={content.profile.summary} />
          </p>
        </Section>
        <Section id="home-projects" title="My projects">
          <ProjectGrid projects={content.projects} level={3} />
        </Section>
        <Section id="home-education" title="My background">
          <EducationTimeline />
        </Section>
        <Section id="home-contact" title="Say hello">
          <Contact />
        </Section>
      </div>
    </div>
  );
}

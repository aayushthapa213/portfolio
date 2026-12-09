import { ExternalLink } from '../../components/accessibility/ExternalLink.tsx';
import { Value } from '../../components/accessibility/Value.tsx';
import { useSound } from '../sound/index.ts';
import { enter } from './enter.ts';
import { content } from '../../data/content.ts';
import { isShown, skillsByEvidence, textOf, valueOf } from '../../data/select.ts';
import { EVIDENCE_LABELS, type Project } from '../../data/types.ts';
import { ProjectLink } from '../projects/ProjectLink.tsx';
import { ResumeActions } from '../resume/ResumeActions.tsx';

const delay = (n: number) => ({ '--d': Math.min(n, 4) }) as React.CSSProperties;

function ProjectCard({ p, k, n }: { p: Project; k: number; n: number }) {
  const sound = useSound();
  return (
    <li className="project-card" data-reveal data-card onMouseEnter={() => window.matchMedia?.('(hover: hover)').matches && sound.cue('hover')} style={{ ...delay(0), '--k': k, '--n': n } as React.CSSProperties}>
      <p className="font-mono text-small tracking-[0.12em] text-stone uppercase">
        {String(n).padStart(2, '0')}
        {isShown(p.status) && <> / {textOf(p.status)}</>}
      </p>
      <h3 className="mt-2 font-display text-heading">
        <Value field={p.name} />
      </h3>
      {isShown(p.summary) && (
        <p className="mt-3 text-body text-stone">
          <Value field={p.summary} />
        </p>
      )}
      <ProjectLink slug={p.slug} className="link mt-3 inline-flex min-h-11 items-center text-body" label={`Open case study: ${textOf(p.name)} (${p.slug})`}>
        Open case study
      </ProjectLink>
    </li>
  );
}

/** Verified projects pass along both sides of the pinned Kiri; on a phone they are one vertical list. */
export function ProjectsSection() {
  const list = content.projects;
  const rows = list.map((p, i) => ({ p, i, side: i % 2 === 0 ? 'left' : 'right' }));
  return (
    <section aria-labelledby="home-projects" className="land-section">
      <div className="wrap wrap-wide">
        <h2 id="home-projects" tabIndex={-1} className="font-display text-heading" data-reveal>
          Projects
        </h2>
        <div className="rails projects-rails mt-8">
          {(['left', 'right'] as const).map((side) => (
            <ol key={side} className={`rail rail-${side}`}>
              {rows
                .filter((r) => r.side === side)
                .map((r, k) => (
                  <ProjectCard key={r.p.slug} p={r.p} k={k} n={r.i + 1} />
                ))}
            </ol>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SkillsSection() {
  const groups = EVIDENCE_LABELS.map((label) => ({ label, skills: skillsByEvidence(content.skills, label) })).filter((g) => g.skills.length > 0);
  return (
    <section aria-labelledby="home-skills" className="land-section">
      <div className="wrap wrap-wide rails">
        <h2 id="home-skills" tabIndex={-1} className="rail-left font-display text-heading" data-reveal>
          Skills
        </h2>
        <div className="rail-right flex flex-col gap-10">
          {groups.map((g, i) => (
            <div key={g.label} data-reveal style={delay(i)}>
              <h3 className="font-mono text-small tracking-[0.12em] text-stone uppercase">{g.label}</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {g.skills.map((s) => (
                  <li key={s.name} className="skill-tag">
                    {s.name}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function EducationSection() {
  return (
    <section aria-labelledby="home-education" className="land-section">
      <div className="wrap wrap-wide rails">
        <h2 id="home-education" tabIndex={-1} className="rail-right font-display text-heading" data-reveal>
          Education
        </h2>
        <div className="rail-left">
          <ol className="timeline">
            {content.education.map((e, i) => (
              <li key={e.id} data-reveal style={delay(i)}>
                <p className="font-display text-heading">
                  <Value field={e.qualification} />
                </p>
                <p className="text-body text-stone">
                  <Value field={e.institution} />, <Value field={e.place} />
                </p>
                {(isShown(e.start) || isShown(e.end)) && (
                  <p className="font-mono text-small text-stone">
                    {isShown(e.start) && <Value field={e.start} />}
                    {isShown(e.start) && isShown(e.end) && ' to '}
                    {isShown(e.end) && <Value field={e.end} />}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <div className="mt-8 text-body" data-reveal>
            <ResumeActions />
          </div>
        </div>
      </div>
    </section>
  );
}

export function ContactSection() {
  const email = valueOf(content.profile.email);
  const linkedin = valueOf(content.profile.linkedin);
  const github = valueOf(content.profile.github);
  return (
    <section aria-labelledby="home-contact" className="land-section">
      <div className="wrap wrap-wide rails">
        <h2 id="home-contact" tabIndex={-1} className="rail-left font-display text-heading" data-reveal>
          Want to talk about a project?
        </h2>
        <ul className="rail-right flex flex-col gap-3 text-body" data-reveal style={delay(1)}>
          {email && (
            <li>
              <a className="contact-link" href={`mailto:${email}`}>
                <span className="font-mono text-small text-stone">Email</span>
                <span className="break-all">{email}</span>
              </a>
            </li>
          )}
          {linkedin && (
            <li>
              <a className="contact-link" href={linkedin} target="_blank" rel="noopener noreferrer">
                <span className="font-mono text-small text-stone">LinkedIn</span>
                <span>aayushthapaa<span className="sr-only"> (opens in new tab)</span></span>
              </a>
            </li>
          )}
          {github && (
            <li>
              <ExternalLink href={github}>GitHub</ExternalLink>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

export function Doorway() {
  const sound = useSound();
  return (
    <section aria-labelledby="home-doorway" className="wrap pb-16 sm:pb-24">
      <div className="doorway" data-doorway data-reveal>
        <img className="doorway-img" src={`${import.meta.env.BASE_URL}images/hero-cave.webp`} alt="" loading="lazy" />
        <div className="doorway-shade" aria-hidden="true" />
        <div className="relative flex flex-col items-start gap-6 p-6 sm:p-12">
          <h2 id="home-doorway" className="font-display text-display font-light">
            The journey continues
          </h2>
          <p className="max-w-md text-body text-ink">Follow Kiri from the cave into the valley.</p>
          <a href="#chapters" data-enter-world className="btn btn-primary min-h-14 w-full px-8 sm:w-auto" onClick={(e) => enter(e, sound)}>
            Enter the world
          </a>
        </div>
      </div>
    </section>
  );
}

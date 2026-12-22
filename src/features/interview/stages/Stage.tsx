import { useEffect, useRef, useState } from 'react';
import { contactInfo, milestones, skillGroups, stageProjects, STAGE_SLUGS, type Milestone, type StageProject } from '../facts.ts';
import { Icon } from '../Icons.tsx';
import type { Session, Stage as StageState } from '../session.ts';

const TITLES = { projects: 'Projects', skills: 'Skills', journey: 'Journey', contact: 'Contact' };

/** The stage beside (wide screens) or under (phones) the face. Loaded on first use. */
export default function Stage({ stage, session }: { stage: NonNullable<StageState>; session: Session }) {
  const title = TITLES[stage.kind];
  return (
    <section key={stage.kind} className="iv-stage" aria-label={title} data-kind={stage.kind}>
      <header className="iv-stage-bar">
        <h2>{title}</h2>
        {stage.kind === 'projects' && (
          <a className="iv-link" href="#projects">
            All projects
          </a>
        )}
        <button type="button" className="iv-round" onClick={() => session.closeStage()} aria-label={`Close ${title}`}>
          <Icon name="close" />
        </button>
      </header>
      {stage.kind === 'projects' && <Projects index={stage.index} session={session} />}
      {stage.kind === 'skills' && <Skills step={stage.step} session={session} />}
      {stage.kind === 'journey' && <Journey step={stage.step} />}
      {stage.kind === 'contact' && <Contact />}
    </section>
  );
}

function Media({ p }: { p: StageProject }) {
  const [missing, setMissing] = useState(false);
  if (p.video) return <video className="iv-media" src={p.video} muted loop playsInline autoPlay poster={p.image} />;
  if (missing) return <div className="iv-media iv-media-none">{p.name}</div>;
  return <img className="iv-media" src={p.image} width={1440} height={900} alt={`${p.name} home page`} decoding="async" onError={() => setMissing(true)} />;
}

function Projects({ index, session }: { index: number; session: Session }) {
  const p = stageProjects()[index];
  if (!p) return null;
  return (
    <>
      <article className="iv-scroll iv-project" key={p.slug} tabIndex={-1}>
        <Media p={p} />
        <h3>{p.name}</h3>
        <p>
          {p.summary}
          {p.slug === 'shopit-nepal' && ' A personal rebuild, not the official site.'}
        </p>
        {p.did && (
          <p>
            <b>What I did</b> {p.did}
          </p>
        )}
        <ul className="iv-stack" aria-label="Built with">
          {p.stack.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </article>
      <nav className="iv-project-nav" aria-label="Project navigation">
        <button type="button" className="iv-round" onClick={() => void session.openProject(index - 1)} aria-label="Previous project">
          <Icon name="left" />
        </button>
        <span className="pos" aria-label={`Project ${index + 1} of ${STAGE_SLUGS.length}`}>
          {`${index + 1} of ${STAGE_SLUGS.length}`}
        </span>
        <button type="button" className="iv-round" onClick={() => void session.openProject(index + 1)} aria-label="Next project">
          <Icon name="right" />
        </button>
        {p.url && (
          <a className="iv-btn" href={p.url} target="_blank" rel="noopener noreferrer">
            Visit site
            <Icon name="out" />
          </a>
        )}
      </nav>
    </>
  );
}

/** Keeps the entry he is talking about in view, inside the stage only. */
function useFollow(step: number) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const now = el?.querySelector<HTMLElement>('[data-now]');
    if (!el || !now) return;
    const top = now.offsetTop - el.offsetTop;
    if (top < el.scrollTop || top + now.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTo?.({ top: top - 12, behavior: 'smooth' });
  }, [step]);
  return box;
}

const mark = (i: number, step: number) => ({ 'data-lit': i < step || undefined, 'data-now': i === step - 1 || undefined });

function Skills({ step, session }: { step: number; session: Session }) {
  const box = useFollow(step);
  return (
    <div ref={box} className="iv-scroll iv-skills" tabIndex={0} role="region" aria-label="Skills list">
      <div className="iv-cols">
        {skillGroups().map((g, i) => (
          <section key={g.title} className="iv-group" {...mark(i, step)}>
            <h3>{g.title}</h3>
            <ul>
              {g.skills.map((s) => (
                <li key={s.name}>
                  <p>
                    <b>{s.name}</b>
                    <span>{s.evidence}</span>
                  </p>
                  <div>
                    {s.projects.map((pr) =>
                      pr.stage ? (
                        <button key={pr.slug} type="button" className="iv-textbtn" onClick={() => void session.openProjectBySlug(pr.slug as (typeof STAGE_SLUGS)[number])}>
                          {pr.name}
                        </button>
                      ) : (
                        <a key={pr.slug} className="iv-textbtn" href={`#projects/${pr.slug}`}>
                          {pr.name}
                        </a>
                      ),
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The whole road is there from the start, quiet; each entry lights up as he says it. */
function Journey({ step }: { step: number }) {
  const box = useFollow(step);
  const all = milestones().map((m, i) => ({ m, i }));
  const lane = (title: string, kind: Milestone['kind']) => (
    <section>
      <h3>{title}</h3>
      <ol>
        {all
          .filter(({ m }) => m.kind === kind)
          .map(({ m, i }) => (
            <li key={m.id} {...mark(i, step)}>
              {m.years && <span className="yr">{m.years}</span>}
              <b>{m.title}</b>
              {m.where && <span>{m.where}</span>}
            </li>
          ))}
      </ol>
    </section>
  );
  return (
    <div ref={box} className="iv-scroll iv-journey" tabIndex={0} role="region" aria-label="Timeline">
      {lane('Study', 'education')}
      {lane('Work', 'work')}
    </div>
  );
}

function Contact() {
  const c = contactInfo();
  const rows: [string, string, string][] = [];
  if (c.email) rows.push(['Email', `mailto:${c.email}`, c.email]);
  if (c.linkedin) rows.push(['LinkedIn', c.linkedin, 'Aayush Thapa']);
  if (c.github) rows.push(['GitHub', c.github, 'aayushthapa213']);
  rows.push(['Résumé', '#resume', 'Open the résumé']);
  return (
    <ul className="iv-scroll iv-contact">
      {rows.map(([k, href, label]) => (
        <li key={k}>
          <a href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <span>{k}</span>
            <b>{label}</b>
            <Icon name={href.startsWith('http') ? 'out' : 'right'} />
          </a>
        </li>
      ))}
    </ul>
  );
}

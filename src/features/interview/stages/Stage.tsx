import { useState } from "react";
import {
  contactInfo,
  milestones,
  skillGroups,
  stageProjects,
  STAGE_SLUGS,
  type StageProject,
} from "../facts.ts";
import type { Session, Stage as StageState } from "../session.ts";

/** The stage beside (desktop) or over the lower part of (phone) the face. Loaded on first use. */
export default function Stage({
  stage,
  session,
}: {
  stage: NonNullable<StageState>;
  session: Session;
}) {
  const title = {
    projects: "Projects",
    skills: "Skills",
    journey: "Journey",
    contact: "Contact",
  }[stage.kind];
  return (
    <section className="iv-stage" aria-label={title} data-kind={stage.kind}>
      <header className="iv-stage-bar">
        <h2>{title}</h2>
        <button
          type="button"
          className="iv-btn iv-btn-quiet"
          data-cursor="Close"
          onClick={() => session.closeStage()}
          aria-label={`Close ${title}`}
        >
          Close
        </button>
      </header>
      <div className="iv-stage-body">
        {stage.kind === "projects" && (
          <Projects index={stage.index} session={session} />
        )}
        {stage.kind === "skills" && <Skills session={session} />}
        {stage.kind === "journey" && <Journey step={stage.step} />}
        {stage.kind === "contact" && <Contact />}
      </div>
    </section>
  );
}

function Demo({ p }: { p: StageProject }) {
  const [missing, setMissing] = useState(false);
  const host = p.url ? new URL(p.url).host : "";
  return (
    <div className="iv-demo" key={p.slug}>
      {p.video ? (
        <video
          src={p.video}
          muted
          loop
          playsInline
          autoPlay
          poster={p.image.wide}
        />
      ) : !missing ? (
        <picture>
          <source media="(max-width: 600px)" srcSet={p.image.narrow} />
          <img
            src={p.image.wide}
            alt={`${p.name} home page`}
            loading="lazy"
            decoding="async"
            onError={() => setMissing(true)}
          />
        </picture>
      ) : (
        <div className="iv-demo-frame" aria-hidden="true">
          <span className="dots">
            <i />
            <i />
            <i />
          </span>
          <span className="host">{host}</span>
          <strong>{p.name}</strong>
        </div>
      )}
    </div>
  );
}

function Projects({ index, session }: { index: number; session: Session }) {
  const list = stageProjects();
  const p = list[index];
  if (!p) return null;
  return (
    <article className="iv-project" key={p.slug}>
      <div className="iv-project-main">
        <Demo p={p} />
        <div className="iv-project-text">
          <h3>{p.name}</h3>
          <p>{p.summary}</p>
          {p.slug === "shopit-nepal" && (
            <p className="iv-fine">
              A personal rebuild, not the official site.
            </p>
          )}
          {p.did && (
            <p className="iv-did">
              <b>What I did</b> {p.did}
            </p>
          )}
          <ul className="iv-stack" aria-label="Stack">
            {p.stack.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>
      <nav className="iv-project-nav" aria-label="Project navigation">
        <button
          type="button"
          className="iv-btn"
          data-cursor="Back"
          onClick={() => void session.openProject(index - 1)}
          aria-label="Previous project"
        >
          Previous
        </button>
        <span
          className="pos"
          aria-label={`Project ${index + 1} of ${STAGE_SLUGS.length}`}
        >
          {index + 1} of {STAGE_SLUGS.length}
        </span>
        <button
          type="button"
          className="iv-btn"
          data-cursor="Next"
          onClick={() => void session.openProject(index + 1)}
          aria-label="Next project"
        >
          Next
        </button>
        {p.url && (
          <a
            className="iv-btn iv-btn-solid"
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="Visit"
          >
            Visit site
          </a>
        )}
        <a className="iv-link" href="#projects">
          All projects
        </a>
      </nav>
    </article>
  );
}

function Skills({ session }: { session: Session }) {
  return (
    <div className="iv-skills">
      {skillGroups().map((g) => (
        <div key={g.title} className="iv-group">
          <h3>{g.title}</h3>
          <ul>
            {g.skills.map((s) => (
              <li key={s.name}>
                <span className="n">{s.name}</span>
                <span className="e">{s.evidence}</span>
                <span className="p">
                  {s.projects.map((pr) =>
                    pr.stage ? (
                      <button
                        key={pr.slug}
                        type="button"
                        className="iv-pill"
                        data-cursor="Open"
                        onClick={() =>
                          void session.openProjectBySlug(
                            pr.slug as (typeof STAGE_SLUGS)[number],
                          )
                        }
                      >
                        {pr.name}
                      </button>
                    ) : (
                      <a
                        key={pr.slug}
                        className="iv-pill"
                        href={`#projects/${pr.slug}`}
                      >
                        {pr.name}
                      </a>
                    ),
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Journey({ step }: { step: number }) {
  const ms = milestones();
  return (
    <ol className="iv-journey">
      {ms.map((m, i) => (
        <li
          key={m.id}
          className={i < step ? "on" : ""}
          aria-hidden={i < step ? undefined : true}
        >
          <span className="node" aria-hidden="true" />
          {m.years && <span className="yr">{m.years}</span>}
          <strong>{m.title}</strong>
          {m.where && <span className="where">{m.where}</span>}
        </li>
      ))}
    </ol>
  );
}

function Contact() {
  const c = contactInfo();
  return (
    <ul className="iv-contact">
      {c.email && (
        <li>
          <span>Email</span>
          <a className="iv-link" href={`mailto:${c.email}`}>
            {c.email}
          </a>
        </li>
      )}
      {c.linkedin && (
        <li>
          <span>LinkedIn</span>
          <a
            className="iv-link"
            href={c.linkedin}
            target="_blank"
            rel="noopener noreferrer"
          >
            Aayush Thapa
          </a>
        </li>
      )}
      {c.github && (
        <li>
          <span>GitHub</span>
          <a
            className="iv-link"
            href={c.github}
            target="_blank"
            rel="noopener noreferrer"
          >
            aayushthapa213
          </a>
        </li>
      )}
      <li>
        <span>Résumé</span>
        <a className="iv-link" href="#resume">
          Open the résumé
        </a>
      </li>
    </ul>
  );
}

import { useEffect, useRef, useState } from 'react';
import { contactInfo, milestones, proofsOf, skillGroups, stageProjects, STAGE_SLUGS, strongest, type Milestone, type SkillGroup, type StageProject } from '../facts.ts';
import { Icon } from '../Icons.tsx';
import { useLandingLife } from '../lifecycle.ts';
import type { Session, Stage as StageState } from '../session.ts';
import { clipFor } from './clip.ts';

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
  const [broken, setBroken] = useState(false);
  const clip = clipFor(p.video, useLandingLife((s) => s.suspended));
  // the picture is the poster, and what stays if the recording will not load or may not play by itself
  if (clip && !broken)
    return <video className="iv-media" src={clip} width={1440} height={900} muted loop playsInline autoPlay poster={p.image} aria-label={`A short recording of ${p.name} being used`} onError={() => setBroken(true)} />;
  if (missing) return <div className="iv-media iv-media-none">{p.name}</div>;
  return <img className="iv-media" src={p.image} width={1440} height={900} alt={`${p.name} home page`} decoding="async" onError={() => setMissing(true)} />;
}

function Projects({ index, session }: { index: number; session: Session }) {
  const box = useScroller<HTMLElement>(0, index);
  const p = stageProjects()[index];
  if (!p) return null;
  return (
    <>
      <article ref={box} className="iv-scroll iv-project" key={p.slug} tabIndex={-1}>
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

/**
 * The scrolling part of a stage. It follows the entry he is talking about, fades at an edge that hides more, and takes away any
 * link whose middle is past that edge, so a link is either there to press or not there at all.
 */
function useScroller<T extends HTMLElement>(step: number, layout: unknown = null) {
  const box = useRef<T>(null);
  useEffect(() => {
    const el = box.current;
    const now = el?.querySelector<HTMLElement>('[data-now]');
    if (!el || !now) return;
    const top = now.offsetTop - el.offsetTop;
    if (top < el.scrollTop || top + now.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTo?.({ top: top - 12, behavior: 'smooth' });
  }, [step]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => {
      const more = el.scrollHeight - el.clientHeight - el.scrollTop > 4;
      const above = el.scrollTop > 4;
      el.toggleAttribute('data-more', more);
      el.toggleAttribute('data-above', above);
      const b = el.getBoundingClientRect();
      for (const a of el.querySelectorAll<HTMLElement>('a, button')) {
        const r = a.getBoundingClientRect();
        a.toggleAttribute('data-cut', r.height > 0 && ((r.top + r.bottom) / 2 > b.bottom - (more ? 12 : 0) || (r.top + r.bottom) / 2 < b.top + (above ? 8 : 0)));
      }
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', look);
      ro?.disconnect();
    };
  }, [layout]);
  return box;
}

const mark = (i: number, step: number) => ({ 'data-lit': i < step || undefined, 'data-now': i === step - 1 || undefined });

type Proof = SkillGroup['skills'][number]['projects'];
function Proofs({ of, session }: { of: Proof; session: Session }) {
  return (
    <div className="iv-proofs">
      {of.map((p) =>
        p.stage ? (
          <button key={p.slug} type="button" className="iv-textbtn" onClick={() => void session.openProjectBySlug(p.slug as (typeof STAGE_SLUGS)[number])}>
            {p.name}
          </button>
        ) : (
          <a key={p.slug} className="iv-textbtn" href={`#projects/${p.slug}`}>
            {p.name}
          </a>
        ),
      )}
    </div>
  );
}

/** Groups first, each with its strongest skills and the projects behind them; one group at a time opens to all its skills. */
function Skills({ step, session }: { step: number; session: Session }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useScroller<HTMLDivElement>(step, open);
  const toggle = (title: string) => setOpen((o) => (o === title ? null : title));
  // The other groups fold to their heads, so the open one starts near the top.
  useEffect(() => {
    if (open) box.current?.scrollTo?.({ top: 0 });
  }, [open, box]);
  return (
    <div ref={box} className="iv-scroll iv-skills" tabIndex={0} role="region" aria-label="Skills list">
      <div className="iv-groups">
        {skillGroups().map((g, i) => {
          const on = open === g.title;
          const top = strongest(g);
          return (
            <section key={g.title} className="iv-group" data-open={on || undefined} {...mark(i, step)}>
              <h3>
                <button type="button" className="iv-group-head" aria-expanded={on} onClick={() => toggle(g.title)}>
                  <span>{g.title}</span>
                  <small>{on ? 'Show less' : `All ${g.skills.length}`}</small>
                </button>
              </h3>
              {on ? (
                <ul>
                  {g.skills.map((s) => (
                    <li key={s.name}>
                      <p>
                        <b>{s.name}</b>
                        <span>{s.evidence}</span>
                      </p>
                      <Proofs of={s.projects} session={session} />
                    </li>
                  ))}
                </ul>
              ) : open ? null : (
                <>
                  <ul className="iv-top">
                    {top.map((s) => (
                      <li key={s.name}>{s.name}</li>
                    ))}
                  </ul>
                  <Proofs of={proofsOf(top)} session={session} />
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The whole road is there from the start, quiet; each entry lights up as he says it. */
function Journey({ step }: { step: number }) {
  const box = useScroller<HTMLDivElement>(step);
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
            <b>{label.includes('@') ? <>{label.split('@')[0]}<wbr />@{label.split('@')[1]}</> : label}</b>
            <Icon name={href.startsWith('http') ? 'out' : 'right'} />
          </a>
        </li>
      ))}
    </ul>
  );
}

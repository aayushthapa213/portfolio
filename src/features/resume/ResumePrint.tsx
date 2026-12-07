import { TodoMark, Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { findProject, repoLinks, skillsByEvidence, textOf, valueOf } from '../../data/select.ts';
import { EVIDENCE_LABELS } from '../../data/types.ts';

/** The résumé as one printable page, built from the same data as the site. */
export function ResumePrint() {
  const { profile, education, projects, skills } = content;
  return (
    <div className="wrap max-w-3xl py-10">
      <div className="no-print mb-8 flex gap-3">
        <a className="btn" href="#resume">
          Back
        </a>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      <article className="cv">
        <h1 tabIndex={-1} className="font-display text-4xl">
          {textOf(profile.name)}
        </h1>
        <p>
          <Value field={profile.headline} />
        </p>
        <ul className="cv-line">
          <li>
            Location: <Value field={profile.location} />
          </li>
          <li>
            Email: <Value field={profile.email} />
          </li>
          <li>
            GitHub: <Value field={profile.github} />
          </li>
          <li>
            LinkedIn: <Value field={profile.linkedin} />
          </li>
        </ul>

        <h2>Summary</h2>
        <p>
          <Value field={profile.summary} />
        </p>

        <h2>Projects</h2>
        {projects.map((p) => (
          <section key={p.slug}>
            <h3>
              <Value field={p.name} /> ({textOf(p.status)})
            </h3>
            <p>
              <Value field={p.summary} />
            </p>
            <p>
              <Value field={p.contribution} />
            </p>
            <p>
              <Value field={p.stack} />
            </p>
            {[...repoLinks(p).map(({ url }) => url), valueOf(p.liveUrl)].map((url) => url && <p key={url}>{url}</p>)}
          </section>
        ))}

        <h2>Education</h2>
        {education.map((e) => (
          <section key={e.id}>
            <h3>
              <Value field={e.qualification} />
            </h3>
            <p>
              <Value field={e.institution} />, <Value field={e.place} /> (<Value field={e.start} /> to <Value field={e.end} />)
            </p>
          </section>
        ))}

        <h2>Skills</h2>
        <dl>
          {EVIDENCE_LABELS.map((label) => {
            const rows = skillsByEvidence(skills, label).map((s) => {
              const proof = s.projects.flatMap((slug) => findProject(projects, slug) ?? []).map((p) => textOf(p.name));
              return proof.length ? `${s.name} (${proof.join(', ')})` : s.name;
            });
            return (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{rows.length ? rows.join('; ') : <TodoMark />}</dd>
              </div>
            );
          })}
        </dl>
      </article>
    </div>
  );
}

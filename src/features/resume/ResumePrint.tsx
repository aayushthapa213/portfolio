import { Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { findProject, isShown, repoLinks, skillsByEvidence, textOf, valueOf } from '../../data/select.ts';
import { EVIDENCE_LABELS } from '../../data/types.ts';

/** The résumé as one printable page, built from the same data as the site. */
export function ResumePrint() {
  const { profile, education, projects, skills } = content;
  const visibleProjects = projects.filter((p) => isShown(p.name) || isShown(p.summary) || isShown(p.contribution) || isShown(p.stack));
  const visibleSkillGroups = EVIDENCE_LABELS.map((label) => ({ label, skills: skillsByEvidence(skills, label) })).filter(
    (group) => group.skills.length > 0,
  );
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
        <h1 tabIndex={-1} className="display">
          {textOf(profile.name)}
        </h1>
        {isShown(profile.headline) && (
          <p>
            <Value field={profile.headline} />
          </p>
        )}
        <ul className="cv-line">
          {isShown(profile.location) && <li>Location: <Value field={profile.location} /></li>}
          {isShown(profile.email) && <li>Email: <Value field={profile.email} /></li>}
          {isShown(profile.github) && <li>GitHub: <Value field={profile.github} /></li>}
          {isShown(profile.linkedin) && <li>LinkedIn: <Value field={profile.linkedin} /></li>}
        </ul>

        {isShown(profile.summary) && (
          <>
            <h2>Summary</h2>
            <p>
              <Value field={profile.summary} />
            </p>
          </>
        )}

        {visibleProjects.length > 0 && <h2>Projects</h2>}
        {visibleProjects.map((p) => (
          <section key={p.slug}>
            {(isShown(p.name) || isShown(p.status)) && (
              <h3>
                {isShown(p.name) && <Value field={p.name} />}
                {isShown(p.status) && <> ({textOf(p.status)})</>}
              </h3>
            )}
            {isShown(p.summary) && (
              <p>
                <Value field={p.summary} />
              </p>
            )}
            {isShown(p.contribution) && (
              <p>
                <Value field={p.contribution} />
              </p>
            )}
            {isShown(p.stack) && (
              <p>
                <Value field={p.stack} />
              </p>
            )}
            {[...repoLinks(p).map(({ url }) => url), valueOf(p.liveUrl)].map((url) => url && <p key={url}>{url}</p>)}
          </section>
        ))}

        {education.length > 0 && <h2>Education</h2>}
        {education.map((e) => (
          <section key={e.id}>
            <h3>
              {isShown(e.qualification) && <Value field={e.qualification} />}
            </h3>
            {(isShown(e.institution) || isShown(e.place) || isShown(e.start) || isShown(e.end)) && (
              <p>
                {isShown(e.institution) && <Value field={e.institution} />}
                {isShown(e.institution) && isShown(e.place) && ', '}
                {isShown(e.place) && <Value field={e.place} />}
                {(isShown(e.start) || isShown(e.end)) && (
                  <>
                    {' ('}
                    {isShown(e.start) && <Value field={e.start} />}
                    {isShown(e.start) && isShown(e.end) && ' to '}
                    {isShown(e.end) && <Value field={e.end} />}
                    {')'}
                  </>
                )}
              </p>
            )}
          </section>
        ))}

        {visibleSkillGroups.length > 0 && <h2>Skills</h2>}
        <dl>
          {visibleSkillGroups.map(({ label, skills: groupSkills }) => {
            const rows = groupSkills.map((s) => {
              const proof = s.projects.flatMap((slug) => findProject(projects, slug) ?? []).map((p) => textOf(p.name));
              return proof.length ? `${s.name} (${proof.join(', ')})` : s.name;
            });
            return (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{rows.join('; ')}</dd>
              </div>
            );
          })}
        </dl>
      </article>
    </div>
  );
}

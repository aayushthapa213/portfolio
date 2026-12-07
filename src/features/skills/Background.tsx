import { TodoMark, Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { findProject, skillsByEvidence, textOf } from '../../data/select.ts';
import { EVIDENCE_LABELS, type EvidenceLabel } from '../../data/types.ts';
import { ProjectLink } from '../projects/ProjectLink.tsx';

export function EducationTimeline() {
  return (
    <ol className="border-l border-line pl-6">
      {content.education.map((e) => (
        <li key={e.id} className="relative pb-6">
          <span aria-hidden="true" className="absolute top-2 -left-[1.78rem] size-2 rounded-full bg-signal" />
          <p className="font-display text-xl">
            <Value field={e.qualification} />
          </p>
          <p>
            <Value field={e.institution} /> · <Value field={e.place} />
          </p>
          <p className="text-mist">
            <Value field={e.start} /> to <Value field={e.end} />
          </p>
        </li>
      ))}
    </ol>
  );
}

export function SkillGroups({ labels = EVIDENCE_LABELS }: { labels?: readonly EvidenceLabel[] }) {
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {labels.map((label) => {
        const skills = skillsByEvidence(content.skills, label);
        return (
          <section key={label} className="card">
            <h3 className="sub-heading">{label}</h3>
            {skills.length === 0 ? (
              <TodoMark />
            ) : (
              <ul>
                {skills.map((s) => (
                  <li key={s.name} className="py-2">
                    <span className="font-semibold">{s.name}</span>
                    <ul className="flex flex-wrap gap-x-4">
                      {s.projects.map((slug) => {
                        const project = findProject(content.projects, slug);
                        return project ? (
                          <li key={slug}>
                            <ProjectLink slug={slug} className="link inline-flex min-h-11 items-center">
                              {textOf(project.name)}
                            </ProjectLink>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

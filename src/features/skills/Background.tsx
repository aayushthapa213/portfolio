import { TodoMark, Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { findProject, isShown, skillsByEvidence, textOf } from '../../data/select.ts';
import { EVIDENCE_LABELS, TODO, type EvidenceLabel, type Skill } from '../../data/types.ts';
import { ProjectLink } from '../projects/ProjectLink.tsx';

export function EducationTimeline() {
  return (
    <ol className="divide-y divide-hairline border-y border-hairline">
      {content.education.map((e) => (
        <li key={e.id} className="flex flex-col gap-1 py-6">
          <p className="font-display text-2xl leading-tight">
            <Value field={e.qualification} />
          </p>
          <p className="text-stone">
            <Value field={e.institution} />, <Value field={e.place} />
          </p>
          {(isShown(e.start) || isShown(e.end)) && (
            <p className="font-mono text-xs text-stone">
              {isShown(e.start) && <Value field={e.start} />}
              {isShown(e.start) && isShown(e.end) && ' to '}
              {isShown(e.end) && <Value field={e.end} />}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

interface SkillGroupsProps {
  labels?: readonly EvidenceLabel[];
  list?: readonly Skill[];
}

export function SkillGroups({ labels = EVIDENCE_LABELS, list = content.skills }: SkillGroupsProps) {
  return (
    <div className="grid gap-10 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
      {labels.map((label) => {
        const skills = skillsByEvidence(list, label);
        if (skills.length === 0 && !isShown(TODO)) return null;
        return (
          <section key={label}>
            <h3 className="sub-heading">{label}</h3>
            {skills.length === 0 ? (
              <TodoMark />
            ) : (
              <ul className="divide-y divide-hairline border-y border-hairline">
                {skills.map((s) => (
                  <li key={s.name} className="py-3">
                    <span className="font-medium">{s.name}</span>
                    <ul className="flex flex-wrap gap-x-4 text-sm">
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

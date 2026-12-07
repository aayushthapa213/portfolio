import { Value } from '../../components/accessibility/Value.tsx';
import { textOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import { ProjectLink } from './ProjectLink.tsx';

export function ProjectGrid({ projects, level = 2 }: { projects: readonly Project[]; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <ul className="grid gap-5 md:grid-cols-2">
      {projects.map((p) => (
        <li key={p.slug} className="card flex flex-col gap-3">
          <p className="eyebrow">{p.slug}</p>
          <Heading className="font-display text-2xl">
            <Value field={p.name} />
          </Heading>
          <p>
            <span className="status">Status: {textOf(p.status)}</span>
          </p>
          <p className="text-mist">
            <Value field={p.summary} />
          </p>
          <div className="mt-auto pt-2">
            <ProjectLink slug={p.slug} className="btn" label={`Open case study: ${textOf(p.name)} (${p.slug})`}>
              Open case study
            </ProjectLink>
          </div>
        </li>
      ))}
    </ul>
  );
}

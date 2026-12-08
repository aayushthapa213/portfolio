import { Value } from '../../components/accessibility/Value.tsx';
import { isShown, textOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import { ProjectLink } from './ProjectLink.tsx';

/** An editorial list: one project per ruled row. */
export function ProjectGrid({ projects, level = 2 }: { projects: readonly Project[]; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <ul className="divide-y divide-hairline border-y border-hairline">
      {projects.map((p) => (
        <li key={p.slug} className="py-8 sm:py-10">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <Heading className="text-3xl leading-tight sm:text-4xl">
              <Value field={p.name} />
            </Heading>
            {isShown(p.status) && <p className="status">Status: {textOf(p.status)}</p>}
          </div>
          {isShown(p.summary) && (
            <p className="mt-3 max-w-xl text-stone">
              <Value field={p.summary} />
            </p>
          )}
          <ProjectLink slug={p.slug} className="link mt-3 inline-flex min-h-11 items-center" label={`Open case study: ${textOf(p.name)} (${p.slug})`}>
            Open case study
          </ProjectLink>
        </li>
      ))}
    </ul>
  );
}

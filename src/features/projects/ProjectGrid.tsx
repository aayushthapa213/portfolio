import { ExternalLink } from '../../components/accessibility/ExternalLink.tsx';
import { Value } from '../../components/accessibility/Value.tsx';
import { shotAlt } from '../../data/caseStudy.ts';
import { isShown, textOf, valueOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import { shotOf } from '../interview/facts.ts';
import { ProjectLink } from './ProjectLink.tsx';

/** An editorial list: one project per ruled row. */
export function ProjectGrid({ projects, level = 2 }: { projects: readonly Project[]; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <ul className="divide-y divide-hairline border-y border-hairline">
      {projects.map((p) => (
        <li key={p.slug} className="grid gap-x-12 gap-y-5 py-8 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center">
          {shotOf(p.slug) && <img className="shot md:order-2" src={shotOf(p.slug)!} width={1440} height={900} alt={shotAlt(textOf(p.name))} loading="lazy" decoding="async" />}
          <div>
          <Heading className="text-3xl leading-tight">
            <Value field={p.name} />
          </Heading>
          {isShown(p.summary) && (
            <p className="mt-3 max-w-xl text-stone">
              <Value field={p.summary} />
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-x-6">
            <ProjectLink slug={p.slug} className="link inline-flex min-h-11 items-center" label={`Open case study: ${textOf(p.name)} (${p.slug})`}>
              Open case study
            </ProjectLink>
            {valueOf(p.liveUrl) && (
              <ExternalLink href={valueOf(p.liveUrl)!}>
                Visit site<span className="sr-only">: {textOf(p.name)}</span>
              </ExternalLink>
            )}
          </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

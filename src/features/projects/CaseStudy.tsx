import { ExternalLink } from '../../components/accessibility/ExternalLink.tsx';
import { TodoMark, Value } from '../../components/accessibility/Value.tsx';
import { Dialog } from '../../components/overlays/Dialog.tsx';
import { isShown, repoLinks, textOf, valueOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import { CAVEAT, isStageSlug, shotOf } from '../interview/facts.ts';
import { closeProject } from '../../utils/nav.ts';

const SECTIONS = [
  ['summary', 'Purpose'],
  ['contribution', 'My contribution'],
  ['stack', 'Technology'],
  ['problem', 'Problem'],
  ['implementation', 'Implementation'],
  ['architecture', 'Architecture'],
  ['decisions', 'Key decisions'],
  ['tradeoffs', 'Trade-offs'],
  ['limitations', 'Limitations'],
  ['nextSteps', 'Next steps'],
] as const;

function Links({ project }: { project: Project }) {
  const code = repoLinks(project);
  const live = valueOf(project.liveUrl);
  const isPrivate = valueOf(project.repo)?.visibility === 'private';
  const showRepository = code.length > 0 || isPrivate || isShown(project.repo);
  const showLive = live !== null || isShown(project.liveUrl);
  if (!showRepository && !showLive) return null;
  return (
    <ul className="mt-4 flex flex-wrap gap-x-6">
      {showRepository && (
        <li className="flex min-h-11 flex-wrap items-center gap-2">
          {code.length ? (
            code.map((link) => <ExternalLink key={link.url} href={link.url}>{link.name}</ExternalLink>)
          ) : isPrivate ? (
            'Private repository'
          ) : (
            <TodoMark />
          )}
        </li>
      )}
      {showLive && (
        <li className="flex min-h-11 flex-wrap items-center gap-2">
          {live ? (
            <ExternalLink href={live}>Live demo</ExternalLink>
          ) : (
            <>
              Live demo: <TodoMark />
            </>
          )}
        </li>
      )}
    </ul>
  );
}

export function CaseStudy({ project }: { project: Project }) {
  const media = valueOf(project.media);
  const shot = shotOf(project.slug);
  return (
    <Dialog
      titleId="case-study-title"
      onClose={closeProject}
      returnFocus={() => {
        // Over the 3D world the page underneath is inert; its link to this project is not the way back.
        const link = `[data-project-link="${project.slug}"]`;
        return document.querySelector<HTMLElement>(`[data-stage] ${link}`) ?? document.querySelector<HTMLElement>(link);
      }}
    >
      <h2 id="case-study-title" className="text-4xl leading-tight sm:text-5xl">
        {textOf(project.name)}
      </h2>
      {isStageSlug(project.slug) && CAVEAT[project.slug] && <p className="mt-3 text-stone">{CAVEAT[project.slug]!.trim()}</p>}
      <Links project={project} />
      {shot && <img className="shot mt-4" src={shot} width={1440} height={900} alt={`${textOf(project.name)} home page`} />}
      {isShown(project.media) && (
        <section className="mt-8">
          <h3 className="sub-heading">Screenshots</h3>
          {media ? (
            media.map((m) => (
              <img key={m.src} src={m.src} alt={m.alt} width={m.width} height={m.height} loading="lazy" className="mb-4 h-auto w-full" />
            ))
          ) : (
            <TodoMark />
          )}
        </section>
      )}
      {SECTIONS.filter(([key]) => isShown(project[key])).map(([key, title]) => (
        <section key={key} className="mt-8">
          <h3 className="sub-heading">{title}</h3>
          <p>
            <Value field={project[key]} />
          </p>
        </section>
      ))}
    </Dialog>
  );
}

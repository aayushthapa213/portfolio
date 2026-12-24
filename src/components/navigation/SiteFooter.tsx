import { content } from '../../data/content.ts';
import { textOf, valueOf } from '../../data/select.ts';
import { ExternalLink } from '../accessibility/ExternalLink.tsx';
import { homeHref } from '../../utils/nav.ts';

export function SiteFooter() {
  const github = valueOf(content.profile.github);
  const linkedin = valueOf(content.profile.linkedin);
  return (
    <footer className="site-footer border-t border-hairline">
      <div className="wrap flex flex-col justify-between gap-10 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] sm:flex-row">
        <div className="flex flex-col gap-4">
          <p className="font-display text-heading">{textOf(content.profile.name)}</p>
          <ul className="flex flex-col text-body sm:flex-row sm:gap-6">
            {github && (
              <li>
                <ExternalLink href={github}>GitHub</ExternalLink>
              </li>
            )}
            {linkedin && (
              <li>
                <ExternalLink href={linkedin}>LinkedIn</ExternalLink>
              </li>
            )}
            <li>
              <a className="link inline-flex min-h-11 items-center" href="#contact">
                Contact
              </a>
            </li>
            <li>
              <a className="link inline-flex min-h-11 items-center" href="#education">
                Résumé
              </a>
            </li>
            <li>
              <a className="link inline-flex min-h-11 items-center" href="#chapters">
                Explore the chapters
              </a>
            </li>
          </ul>
        </div>
        <a className="link inline-flex min-h-11 items-center self-start" href={homeHref()}>
          Ask me anything
        </a>
      </div>
    </footer>
  );
}

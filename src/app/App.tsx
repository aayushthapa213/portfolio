import { useEffect, useRef } from 'react';
import { SkipLink } from '../components/accessibility/SkipLink.tsx';
import { SiteFooter } from '../components/navigation/SiteFooter.tsx';
import { SiteHeader } from '../components/navigation/SiteHeader.tsx';
import { content } from '../data/content.ts';
import { findProject } from '../data/select.ts';
import { CaseStudy } from '../features/projects/CaseStudy.tsx';
import { useRoute } from '../hooks/useRoute.ts';
import { uiStore } from '../stores/uiStore.ts';
import type { Route } from '../utils/nav.ts';
import { ExperienceHost } from './ExperienceHost.tsx';
import { RouteView } from './routes.tsx';

const viewKey = (r: Route) =>
  r.view === 'chapters' ? `chapters/${r.chapter}` : r.view === 'resume' ? `resume/${r.print}` : r.view;
const hasPanel = (r: Route) => r.view === 'projects' && r.slug !== null;

export function App() {
  const route = useRoute();
  const project = route.view === 'projects' && route.slug ? findProject(content.projects, route.slug) : undefined;
  const main = useRef<HTMLElement>(null);
  const previous = useRef(route);

  // A new view starts at the top with focus on its heading. Opening or closing a case study does not.
  useEffect(() => {
    const from = previous.current;
    previous.current = route;
    if (viewKey(from) === viewKey(route)) return;
    uiStore.getState().setMenuOpen(false);
    if (hasPanel(from) || hasPanel(route)) return;
    window.scrollTo(0, 0);
    // Entering the journey focuses the 3D stage (if there is one), so its keys work at once.
    const stage = route.view === 'journey' ? main.current?.querySelector<HTMLElement>('[data-stage]') : null;
    (stage ?? main.current?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <div className="flex min-h-dvh flex-col" inert={project !== undefined}>
        <SkipLink target={main} />
        <SiteHeader route={route} />
        <main id="content" ref={main} tabIndex={-1} className="flex-1">
          <ExperienceHost route={route} />
          <RouteView route={route} />
        </main>
        <SiteFooter />
      </div>
      {project && <CaseStudy key={project.slug} project={project} />}
    </>
  );
}

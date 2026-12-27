import { useEffect, useRef, useState } from 'react';
import { BackLink } from '../components/BackLink.tsx';
import { SkipLink } from '../components/accessibility/SkipLink.tsx';
import { SiteFooter } from '../components/navigation/SiteFooter.tsx';
import { SiteHeader } from '../components/navigation/SiteHeader.tsx';
import { WorldNotice } from '../components/overlays/WorldNotice.tsx';
import { content } from '../data/content.ts';
import { findProject, textOf } from '../data/select.ts';
import { isWorld2 } from '../data/worldBridge.ts';
import { CaseStudy } from '../features/projects/CaseStudy.tsx';
import { useRoute } from '../hooks/useRoute.ts';
import { useExperience } from '../stores/experienceStore.ts';
import { uiStore } from '../stores/uiStore.ts';
import { currentRoute, tidyCanonical, type Route } from '../utils/nav.ts';
import { setSuspended } from '../features/interview/lifecycle.ts';
import { SoundProvider } from '../features/sound/index.ts';
import { ChatHost } from '../features/chat/index.ts';
import { ExperienceHost } from './ExperienceHost.tsx';
import { RouteView } from './routes.tsx';

const viewKey = (r: Route) =>
  r.view === 'chapters' ? `chapters/${r.chapter}` : r.view === 'resume' ? `resume/${r.print}` : r.view;
const hasPanel = (r: Route) => r.view === 'projects' && r.slug !== null;
/** The tab, bookmark and history name of each view. */
function titleOf(route: Route): string {
  const name = textOf(content.profile.name);
  const view = {
    home: null, projects: 'Projects', skills: 'Skills', education: 'Education', resume: 'Résumé', contact: 'Contact',
    chapters: 'Chapters', journey: '3D village', missing: 'Page not found',
  }[route.view];
  const project = route.view === 'projects' && route.slug ? findProject(content.projects, route.slug) : undefined;
  const chapter = route.view === 'chapters' ? content.chapters.find((c) => c.id === route.chapter) : undefined;
  return view ? `${project ? textOf(project.name) : (chapter?.title ?? view)} | ${name}` : `${name} | ${textOf(content.profile.headline)}`;
}
const HOME: Route = { view: 'home' };

/**
 * The 3D world and a case study are layers: the page the visitor left stays rendered underneath, so its
 * scroll position and focus targets survive. A deep link to either has no page yet and gets a default one.
 */
function useLayers(route: Route) {
  const canRender3d = useExperience((s) => s.canRender3d);
  const [last, setLast] = useState<{ page: Route | null; world: boolean }>({ page: null, world: false });
  const world = canRender3d && (route.view === 'journey' || (last.world && hasPanel(route)));
  const page = world ? (last.page ?? HOME) : hasPanel(route) ? (last.page ?? route) : route;
  if (page !== last.page || world !== last.world) setLast({ page, world });
  return { page, world };
}

export function App() {
  const route = useRoute();
  const { page, world } = useLayers(route);
  const project = route.view === 'projects' && route.slug ? findProject(content.projects, route.slug) : undefined;
  const main = useRef<HTMLElement>(null);
  const previous = useRef(page);

  // The landing runs nothing (mic, voice, frame loops, listeners) while the world or a case study covers it.
  const covered = world || project !== undefined;
  useEffect(() => setSuspended(covered), [covered]);

  useEffect(() => {
    document.title = titleOf(route);
    tidyCanonical(route);
  }, [route]);

  // A new view starts at the top with focus on its heading.
  useEffect(() => {
    const from = previous.current;
    previous.current = page;
    if (viewKey(from) === viewKey(page)) return;
    uiStore.getState().setMenuOpen(false);
    window.scrollTo(0, 0);
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [page]);

  // In the world the page cannot scroll. Coming back, it is where the visitor left it, with focus on the way in.
  useEffect(() => {
    if (!world) return;
    const y = window.scrollY;
    const entry = viewKey(previous.current);
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    uiStore.getState().setMenuOpen(false);
    return () => {
      root.style.overflow = overflow;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      // Leaving for another view (or a 2D fallback) is handled by the view change above.
      if (viewKey(currentRoute()) !== entry) return;
      window.scrollTo(0, y);
      const back = main.current?.querySelector<HTMLElement>('[data-enter-world]') ?? main.current?.querySelector<HTMLElement>('h1');
      back?.focus({ preventScroll: true });
    };
  }, [world]);

  return (
    <SoundProvider inWorld={world && !isWorld2(location.search)}>
      <div className={`relative flex min-h-dvh flex-col ${page.view === 'home' ? 'theme-graphite' : 'theme-graphite theme-page'} ${world ? 'invisible' : ''}`} inert={world || project !== undefined}>
        <SkipLink target={main} />
        <SiteHeader route={page} />
        <main id="content" ref={main} tabIndex={-1} className="flex-1">
          <WorldNotice />
          {page.view !== 'home' && <BackLink />}
          <RouteView route={page} />
        </main>
        {page.view !== 'home' && <SiteFooter />}
      </div>
      <ExperienceHost route={route} open={world} covered={project !== undefined} />
      {project && <CaseStudy key={project.slug} project={project} />}
      {/* The robot lives in the world only. */}
      {!project && world && <ChatHost />}
    </SoundProvider>
  );
}

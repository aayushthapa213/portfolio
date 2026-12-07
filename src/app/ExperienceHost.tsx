import { lazy, Suspense, useEffect, useRef } from 'react';
import { LoadingVeil } from '../components/overlays/LoadingVeil.tsx';
import { WorldNotice } from '../components/overlays/WorldNotice.tsx';
import { BUILT_3D } from '../data/chapters.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { chapterHash, replaceHash, type Route } from '../utils/nav.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

// three, R3F, drei and gsap live behind this import and nowhere else.
const ExperienceCanvas = lazy(() => import('../experience/ExperienceCanvas.tsx'));

/** The 3D stage stays for the journey, the map, built chapters, and a case study opened over them. */
const keeps3d = (r: Route) =>
  r.view === 'journey' ||
  (r.view === 'chapters' && (r.chapter === null || BUILT_3D.includes(r.chapter))) ||
  (r.view === 'projects' && r.slug !== null);

function exitTo2d() {
  const { chapter, exit3d } = experienceStore.getState();
  exit3d();
  if (location.hash === '#journey') replaceHash(chapterHash(chapter));
  document.querySelector<HTMLElement>('main h1')?.focus();
}

/** Decides when the 3D stage is mounted. The HTML view below it is always rendered. */
export function ExperienceHost({ route }: { route: Route }) {
  const mode = useExperience((s) => s.mode);
  const ready = useExperience((s) => s.sceneReady);
  const stage = useRef<HTMLElement>(null);
  const { view } = route;
  const keep = keeps3d(route);

  // Only #journey (or the Explore button) enters 3D. A chapter link never does.
  useEffect(() => {
    if (view === 'journey') experienceStore.getState().enter3d();
    else experienceStore.getState().dismissNotice();
  }, [view]);

  useEffect(() => {
    if (!keep) experienceStore.getState().exit3d();
  }, [keep]);

  const show = mode === '3d' && keep;
  // On a direct #journey load there is no view change to move focus, so the stage takes it here.
  useEffect(() => {
    if (show && location.hash === '#journey') stage.current?.focus({ preventScroll: true });
  }, [show]);

  if (!show) return <WorldNotice />;
  return (
    <section ref={stage} data-stage tabIndex={-1} aria-label="3D journey" aria-busy={!ready} className="stage">
      <ErrorBoundary onError={() => experienceStore.getState().fail3d('load-failed')}>
        <Suspense fallback={null}>
          <ExperienceCanvas
            chapter={route.view === 'chapters' ? route.chapter : route.view === 'journey' ? 'prologue' : null}
            caseStudyOpen={route.view === 'projects'}
            onExit={exitTo2d}
          />
        </Suspense>
      </ErrorBoundary>
      {!ready && <LoadingVeil onContinue={exitTo2d} />}
      <button type="button" className="btn hud-btn fixed right-3 bottom-3 z-20 max-[479px]:absolute max-[479px]:top-3 max-[479px]:bottom-auto" onClick={exitTo2d}>
        Exit 3D
      </button>
    </section>
  );
}

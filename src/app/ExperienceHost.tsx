import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrivalVeil } from '../components/overlays/ArrivalVeil.tsx';
import { LoadingVeil } from '../components/overlays/LoadingVeil.tsx';
import { stopIdForPlace } from '../data/places.ts';
import { isWorld2 } from '../data/worldBridge.ts';
import { STOPS } from '../experience/cameraStops.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { chapterHash, closeWorld, replaceHash, type Route } from '../utils/nav.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';


// three, R3F, drei and gsap live behind this import and nowhere else.
const ExperienceCanvas = lazy<React.ComponentType<{ caseStudyOpen: boolean; onExit: () => void }>>(() =>
  isWorld2(location.search)
    ? import('../world2/World2.tsx')
    : import('../experience/ExperienceCanvas.tsx'),
);

/** Gives up on a slow 3D view and shows the chapter it was on as text. */
const continueIn2d = () => replaceHash(chapterHash(experienceStore.getState().chapter));

/** Until the 3D chunk arrives there are no journey controls, so Esc is handled here. */
function EscapeWhileLoading() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      closeWorld();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return null;
}

interface Props {
  route: Route;
  open: boolean;
  /** A case study is on top of the world. */
  covered: boolean;
}

/** Mounts the full-screen 3D world over the page. */
export function ExperienceHost({ route, open, covered }: Props) {
  const ready = useExperience((s) => s.sceneReady);
  const stage = useRef<HTMLElement>(null);
  const { view } = route;
  const place = route.view === 'journey' ? route.place : null;
  /** The visit has been pointed at its first stop (0, or the place in a deep link) before the canvas mounts. */
  const [begun, setBegun] = useState(false);
  /** This visit opens at the village gate, the view in the hero picture. Decided once: walking rewrites the place. */
  const [arriving, setArriving] = useState(false);

  // #journey asks for 3D; where it is not allowed, the store keeps 2D and says why.
  useEffect(() => {
    if (view === 'journey') experienceStore.getState().enter3d();
    else experienceStore.getState().dismissNotice();
  }, [view]);

  useEffect(() => {
    // Focus goes into the world, so its keys work at once.
    if (open) {
      const id = place ? stopIdForPlace(place) : null;
      const index = id ? STOPS.findIndex((s) => s.id === id) : -1;
      setArriving(isWorld2(location.search) && (!place || place === 'intro'));
      experienceStore.getState().beginJourney(Math.max(index, 0));
      setBegun(true);
      stage.current?.focus({ preventScroll: true });
    } else {
      setBegun(false);
      setArriving(false);
      experienceStore.getState().exit3d();
    }
  }, [open]);

  if (!open) return null;
  return (
    <section ref={stage} data-stage tabIndex={-1} aria-label="3D journey" aria-busy={!ready} className="stage" inert={covered}>
      <ErrorBoundary onError={() => experienceStore.getState().fail3d('load-failed')}>
        <Suspense fallback={<EscapeWhileLoading />}>
          {begun && <ExperienceCanvas caseStudyOpen={covered} onExit={closeWorld} />}
        </Suspense>
      </ErrorBoundary>
      {arriving ? <ArrivalVeil onContinue={continueIn2d} /> : !ready && <LoadingVeil onContinue={continueIn2d} plain={isWorld2(location.search)} />}
      <button
        type="button"
        className="btn hud-btn stage-exit absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-20 min-w-20"
        onClick={closeWorld}
      >
        <svg className="stage-exit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 12H4M10 6l-6 6 6 6" />
        </svg>
        Exit world
      </button>
    </section>
  );
}

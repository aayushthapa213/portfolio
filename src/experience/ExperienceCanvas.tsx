/** The lazy 3D chunk: one canvas, the active scene and its HTML controls. */
import { ContactShadows, useGLTF } from '@react-three/drei';
import { addAfterEffect, Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { content } from '../data/content.ts';
import type { ChapterId } from '../data/types.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { openProject } from '../utils/nav.ts';
import { cameraReducer, journeyReducer, startJourney, STOPS, stopForChapter, type CameraAction, type SceneId, type Vec3 } from './cameraStops.ts';
import { onContextLost } from './contextLoss.ts';
import { JourneyHud, type Panel } from './JourneyHud.tsx';
import { mark } from './perf.ts';
import { CameraRig } from './scene/CameraRig.tsx';
import { Kiri } from './scene/Kiri.tsx';
import { kiriUrl } from './scene/KiriModel.tsx';
import { Ticker } from './scene/Ticker.tsx';
import { loadedScene, loadScene, neighbourScenes } from './scene/registry.ts';
import { useScene } from './scene/useScene.ts';
import { renderBudget } from './tiers.ts';

mark('chunk-loaded');

/** Records which GPU and which settings the canvas actually started with. */
function onCreated({ gl }: RootState) {
  const ctx = gl.getContext();
  const info = ctx.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
  const { tier, quality } = experienceStore.getState();
  mark('canvas-created', { renderer, tier, quality, dpr: gl.getPixelRatio() });
}

/** How long the screen takes to darken before the next scene is mounted. */
const FADE_MS = 550;

const SHADOW_AT: Record<SceneId, Vec3> = { prologue: [1.5, 0.05, -2], valley: [0, 0.05, 1], gallery: [0, 0.02, -1] };

/** Reports the first drawn frame, so the veil can lift. `useFrame` runs before a draw, the after-effect once it is done. */
function SceneReady() {
  const drawing = useRef(false);
  useFrame(() => void (drawing.current = true));
  useEffect(() => {
    const stop = addAfterEffect(() => {
      if (!drawing.current) return;
      stop();
      mark('first-frame');
      experienceStore.getState().setSceneReady(true);
    });
    return () => {
      stop();
      experienceStore.getState().setSceneReady(false);
    };
  }, []);
  return null;
}

/** The listener is removed on unmount, so the context R3F releases on exit is not reported as a loss. */
function ContextLossGuard() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    el.addEventListener('webglcontextlost', onContextLost);
    return () => el.removeEventListener('webglcontextlost', onContextLost);
  }, [gl]);
  return null;
}

interface Props {
  /** Chapter named by the route; null (a case study) leaves the camera where it is. */
  chapter: ChapterId | null;
  caseStudyOpen: boolean;
  onExit: () => void;
}

export default function ExperienceCanvas({ chapter, caseStudyOpen, onExit }: Props) {
  const quality = useExperience((s) => s.quality);
  const ready = useExperience((s) => s.sceneReady);
  // The veil is gone by the time this effect runs.
  useEffect(() => {
    if (ready) mark('veil-lifted');
  }, [ready]);
  const reducedMotion = useExperience((s) => s.reducedMotion);
  const budget = renderBudget(quality);
  const [journey, send] = useReducer(journeyReducer, startJourney((chapter && stopForChapter(chapter)) || 0));
  const [panel, setPanel] = useState<Panel>(null);
  const { stop, shown } = journey;
  const scene = STOPS[shown]!.scene;
  const { Scene, fail } = useScene(scene);

  // Entering 3D starts the model download beside the scene build, with the same loader options as KiriModel.
  useState(() => useGLTF.preload(kiriUrl(), false, true));

  // Reduced motion cuts, except to a scene still downloading: that one waits behind the threshold.
  const dispatch = useCallback(
    (action: CameraAction) => {
      const next = STOPS[cameraReducer(stop, action)]!.scene;
      send({ ...action, instant: reducedMotion && loadedScene(next) !== undefined });
    },
    [stop, reducedMotion],
  );

  // Returning from a case study restores the same chapter, which must not move the camera.
  const routed = useRef(chapter);
  useEffect(() => {
    if (!chapter || chapter === routed.current) return;
    routed.current = chapter;
    const index = stopForChapter(chapter);
    if (index !== null) dispatch({ type: 'goto', index });
  }, [chapter, dispatch]);

  useEffect(() => {
    if (stop === shown) return;
    let cancelled = false;
    const faded = new Promise((done) => window.setTimeout(done, reducedMotion ? 0 : FADE_MS));
    Promise.all([loadScene(STOPS[stop]!.scene), faded]).then(
      () => !cancelled && send({ type: 'swap' }),
      (error: Error) => !cancelled && fail(error),
    );
    return () => void (cancelled = true);
  }, [stop, shown, reducedMotion, fail]);

  // Reaching a stop fetches the scenes either side of it. A failure here is left for the real visit to report.
  useEffect(() => {
    if (Scene) for (const id of neighbourScenes(shown)) loadScene(id).catch(() => {});
  }, [Scene, shown]);

  useEffect(() => experienceStore.getState().setStopChapter(STOPS[stop]!.chapter), [stop]);
  useEffect(() => () => experienceStore.getState().setStopChapter(null), []);

  // Story cards belong to their shot (Kiri and the map carry over), and nothing stays open under a case study.
  useEffect(() => setPanel((p) => (p === 'map' || p === 'kiri' ? p : null)), [stop]);
  useEffect(() => {
    if (caseStudyOpen) setPanel(null);
  }, [caseStudyOpen]);

  return (
    <>
      {/* Decorative and not focusable: the HTML controls carry every interaction. */}
      <div className="absolute inset-0" aria-hidden="true">
        {/* Antialiasing is fixed when the context is created, so a quality change needs a new canvas. */}
        <Canvas
          key={quality}
          frameloop="demand"
          onCreated={onCreated}
          dpr={budget.dpr}
          gl={{ antialias: budget.antialias, powerPreference: 'high-performance' }}
          camera={{ position: STOPS[shown]!.position, fov: 42, near: 0.1, far: 300 }}
        >
          <CameraRig journey={journey} reducedMotion={reducedMotion} />
          {/* Only the active scene is mounted; leaving it disposes its geometry and materials. */}
          {Scene && <Scene onCard={setPanel} onOpen={() => openProject(content.projects[0]!.slug)} />}
          <Kiri at={STOPS[shown]!.kiri} scene={scene} animate={!reducedMotion} onSelect={() => setPanel('kiri')} />
          {Scene && budget.contactShadow && (
            <ContactShadows key={scene} position={SHADOW_AT[scene]} scale={6} blur={2.4} far={2.5} opacity={0.6} frames={1} />
          )}
          {!reducedMotion && <Ticker />}
          <ContextLossGuard />
          {Scene && <SceneReady />}
        </Canvas>
      </div>
      {/* The threshold between scenes fades through dark, never through white. */}
      <div
        aria-hidden="true"
        data-testid="threshold"
        className={`pointer-events-none absolute inset-0 bg-void transition-opacity duration-500 ${stop === shown ? 'opacity-0' : 'opacity-100'}`}
      />
      <JourneyHud stop={stop} dispatch={dispatch} panel={panel} setPanel={setPanel} caseStudyOpen={caseStudyOpen} onExit={onExit} />
    </>
  );
}

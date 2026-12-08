/** The lazy 3D chunk: one canvas, the active scene and its HTML controls. */
import { ContactShadows, useGLTF } from '@react-three/drei';
import { addAfterEffect, Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AgXToneMapping, SRGBColorSpace } from 'three';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { openProject } from '../utils/nav.ts';
import { cameraReducer, journeyReducer, startJourney, STOPS, type CameraAction, type SceneId, type Vec3 } from './cameraStops.ts';
import { onContextLost } from './contextLoss.ts';
import { JourneyHud, type Panel } from './JourneyHud.tsx';
import { CARDS } from './StoryCard.tsx';
import { mark } from './perf.ts';
import { CameraRig } from './scene/CameraRig.tsx';
import { Kiri } from './scene/Kiri.tsx';
import { kiriUrl } from './scene/KiriModel.tsx';
import { Ticker } from './scene/Ticker.tsx';
import { loadedScene, loadScene, modelsToPrefetch, neighbourScenes } from './scene/registry.ts';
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

/** Only the scenes without a baked floor get a live contact shadow; another pass would darken a baked one twice. */
const SHADOW_AT: Partial<Record<SceneId, Vec3>> = { prologue: [1.5, 0.05, -2], valley: [0, 0.05, 1] };

/** Kiri is smaller indoors. */
const KIRI_SCALE: Partial<Record<SceneId, number>> = { gallery: 0.6, workshop: 0.6, chamber: 0.7, finale: 0.8 };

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
  caseStudyOpen: boolean;
  onExit: () => void;
}

export default function ExperienceCanvas({ caseStudyOpen, onExit }: Props) {
  const quality = useExperience((s) => s.quality);
  const ready = useExperience((s) => s.sceneReady);
  // The veil is gone by the time this effect runs.
  useEffect(() => {
    if (ready) mark('veil-lifted');
  }, [ready]);
  const reducedMotion = useExperience((s) => s.reducedMotion);
  const budget = renderBudget(quality);
  const [journey, send] = useReducer(journeyReducer, startJourney(0));
  const [panel, setPanel] = useState<Panel>(null);
  /** The exhibit under the pointer or holding focus; otherwise the one the camera is at. */
  const [pointed, setPointed] = useState<string | null>(null);
  const { stop, shown } = journey;
  const scene = STOPS[shown]!.scene;
  const { Scene, fail } = useScene(scene);

  const highlight = pointed ?? STOPS[stop]!.exhibit ?? null;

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
    if (!Scene) return;
    for (const id of neighbourScenes(shown)) loadScene(id).catch(() => {});
    for (const url of modelsToPrefetch(shown)) useGLTF.preload(url, false, true);
  }, [Scene, shown]);

  // "Continue in 2D" opens the chapter of the current shot.
  useEffect(() => experienceStore.getState().setChapter(STOPS[stop]!.chapter), [stop]);

  // Story cards belong to their shot (Kiri and the map carry over). Under a case study only a card with project
  // links stays, so that focus can return to the link that opened it.
  // The last shot opens the finale's links by itself: it is where a visitor is most likely to leave from.
  useEffect(() => setPanel((p) => (p === 'map' || p === 'kiri' || p === 'menu' ? p : STOPS[stop]!.id === 'finale_1' ? 'finale' : null)), [stop]);
  useEffect(() => setPointed(null), [stop]);
  useEffect(() => {
    if (caseStudyOpen) setPanel((p) => (p && p !== 'kiri' && p !== 'map' && p !== 'menu' && CARDS[p].links ? p : null));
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
          gl={{ antialias: budget.antialias, powerPreference: 'high-performance', outputColorSpace: SRGBColorSpace, toneMapping: AgXToneMapping }}
          camera={{ position: STOPS[shown]!.position, fov: 42, near: 0.1, far: 300 }}
        >
          <CameraRig journey={journey} reducedMotion={reducedMotion} />
          {/* Only the active scene is mounted; leaving it disposes its geometry and materials. */}
          {Scene && <Scene onCard={setPanel} onOpen={openProject} highlight={highlight} onHighlight={setPointed} />}
          <Kiri at={STOPS[shown]!.kiri} scale={KIRI_SCALE[scene] ?? 1} scene={scene} animate={!reducedMotion} onSelect={() => setPanel('kiri')} />
          {Scene && SHADOW_AT[scene] && budget.contactShadow && (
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
      <JourneyHud
        stop={stop}
        dispatch={dispatch}
        panel={panel}
        setPanel={setPanel}
        caseStudyOpen={caseStudyOpen}
        onExit={onExit}
        highlight={highlight}
        onHighlight={setPointed}
      />
    </>
  );
}

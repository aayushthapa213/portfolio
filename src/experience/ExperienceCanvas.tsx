/** The lazy 3D chunk: one canvas, the Prologue scene and its HTML controls. */
import { ContactShadows } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { ChapterId } from '../data/types.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { cameraReducer, STOPS, stopForChapter } from './cameraStops.ts';
import { onContextLost } from './contextLoss.ts';
import { JourneyHud, type Panel } from './JourneyHud.tsx';
import { CameraRig } from './scene/CameraRig.tsx';
import { Kiri } from './scene/Kiri.tsx';
import { PrologueScene } from './scene/PrologueScene.tsx';
import { Ticker } from './scene/Ticker.tsx';
import { renderBudget } from './tiers.ts';

/** Reports the first drawn frame, so the loading veil can lift. */
function SceneReady() {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    experienceStore.getState().setSceneReady(true);
  });
  useEffect(() => () => experienceStore.getState().setSceneReady(false), []);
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
  /** Chapter named by the route; null leaves the camera where it is. */
  chapter: ChapterId | null;
  caseStudyOpen: boolean;
  onExit: () => void;
}

export default function ExperienceCanvas({ chapter, caseStudyOpen, onExit }: Props) {
  const quality = useExperience((s) => s.quality);
  const reducedMotion = useExperience((s) => s.reducedMotion);
  const budget = renderBudget(quality);
  const [stop, dispatch] = useReducer(cameraReducer, chapter ? stopForChapter(chapter) : 0);
  const [panel, setPanel] = useState<Panel>(null);

  useEffect(() => {
    if (chapter) dispatch({ type: 'goto', index: stopForChapter(chapter) });
  }, [chapter]);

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
          dpr={budget.dpr}
          gl={{ antialias: budget.antialias, powerPreference: 'high-performance' }}
          camera={{ position: STOPS[stop]!.position, fov: 42, near: 0.1, far: 300 }}
        >
          <CameraRig stop={stop} reducedMotion={reducedMotion} />
          <PrologueScene />
          <Kiri animate={!reducedMotion} onSelect={() => setPanel('kiri')} />
          {budget.contactShadow && <ContactShadows position={[1.5, 0.05, -2]} scale={6} blur={2.4} far={2.5} opacity={0.6} frames={1} />}
          {!reducedMotion && <Ticker />}
          <ContextLossGuard />
          <SceneReady />
        </Canvas>
      </div>
      <JourneyHud stop={stop} dispatch={dispatch} panel={panel} setPanel={setPanel} caseStudyOpen={caseStudyOpen} onExit={onExit} />
    </>
  );
}

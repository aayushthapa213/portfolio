/** World 2, the cinematic story village: the site’s world. Loaded lazily; the first world is behind `?world=1`. */
import '../styles/world2.css';
import { useFrame, useThree } from '@react-three/fiber';
import { Canvas } from '../experience/Canvas.tsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { AgXToneMapping, Plane, Raycaster, SRGBColorSpace, Vector2, Vector3, type Camera, type Object3D } from 'three';
import { onContextLost } from '../experience/contextLoss.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { GO_TO_EVENT, roamStore } from '../stores/roamStore.ts';
import { parseHash } from '../utils/nav.ts';
import { audio } from './audio/index.ts';
import { BOARDS, CHAPTERS } from './content/index.ts';
import type { BoardContent, Chapter, LayoutFile, Tier } from './contracts.ts';
import { dragLook, isDrag } from './controls.ts';
import { createGovernor } from './governor.ts';
import { Hud } from './Hud.tsx';
import { createRuntime, ui, useUi, type Runtime } from './runtime.ts';
import { Atmosphere } from './scene/Atmosphere.tsx';
import { Companion } from './scene/Companion.tsx';
import { Marker } from './scene/Marker.tsx';
import { Player } from './scene/Player.tsx';
import { Range } from './scene/Range.tsx';
import { Town, townUrl } from './scene/Town.tsx';
import { PingHud } from './ping/PingHud.tsx';
import { isPortrait } from './opening.ts';
import { createSession, type Session } from './session.ts';

const Post = lazy(() => import('./scene/Post.tsx'));
const Ping = lazy(() => import('./ping/Ping.tsx'));

/** After the first view: how long the robot has the connection to itself, then the boards and villagers, then the full town. */
const CONTENT_AFTER_MS = 1200;
const PING_AFTER_MS = 3000;
const UPGRADE_AFTER_MS = 6000;

function useAfter(start: boolean, ms: number): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!start) return;
    const timer = window.setTimeout(() => setDone(true), ms);
    return () => window.clearTimeout(timer);
  }, [start, ms]);
  return done;
}

/** The real-browser check supplies its own small village and chapters here, so it does not depend on other tracks. */
interface Fixture {
  layout?: LayoutFile;
  chapters?: Chapter[];
  boards?: BoardContent[];
}
// Both mount only after the first view, so neither is in the way of it.
const WorldContent = lazy(() => import('./content/WorldContent.tsx').then((m) => ({ default: m.WorldContent })));
const GateDressing = lazy(() => import('./scene/GateDressing.tsx').then((m) => ({ default: m.GateDressing })));

type TestWindow = Window & { __w2Fixture?: Fixture; __w2?: Runtime };

async function loadLayout(): Promise<LayoutFile> {
  const fixture = (window as TestWindow).__w2Fixture?.layout;
  if (fixture) return fixture;
  const response = await fetch(`${import.meta.env.BASE_URL}models/env/town.layout.json`);
  if (!response.ok) throw new Error(`town.layout.json: ${response.status}`);
  return (await response.json()) as LayoutFile;
}

function Loop({ session, tier, townReady }: { session: Session; tier: Tier; townReady: boolean }) {
  const governor = useMemo(() => createGovernor(tier), [tier]);
  const since = useRef(0);
  const settled = useRef(0);
  const frames = useRef(0);
  const setDpr = useThree((s) => s.setDpr);
  useEffect(() => {
    ui.setState({ effects: governor.effects });
  }, [governor]);
  useFrame((_, delta) => {
    if (!townReady) return;
    if (!experienceStore.getState().sceneReady) experienceStore.getState().setSceneReady(true);
    // The town's first frame uploads it and compiles its shaders; a chapter may start from the frame after.
    if (!ui.getState().ready && ++frames.current > 2) ui.setState({ ready: true });
    // The first seconds compile shaders and upload textures; they say nothing about the device.
    settled.current += delta;
    if (settled.current > 4 && governor.frame(delta * 1000)) {
      ui.setState({ effects: governor.effects });
      setDpr(Math.min(window.devicePixelRatio, governor.effects.dpr));
    }
    since.current += delta;
    if (since.current < 0.25) return;
    since.current = 0;
    if (settled.current > 0.8) session.tick();
  });
  return null;
}

function ContextLossGuard() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', onContextLost);
    return () => canvas.removeEventListener('webglcontextlost', onContextLost);
  }, [gl]);
  return null;
}

/** Tap or click on the ground to walk there. It only hears taps that no board or villager has taken. */
function makeTapToWalk(rt: Runtime, session: () => Session, view: { camera: Camera | null }) {
  const ray = new Raycaster();
  const ndc = new Vector2();
  const hit = new Vector3();
  return (clientX: number, clientY: number, canvas: HTMLCanvasElement) => {
    if (!view.camera || ui.getState().chapter || ui.getState().riding) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), view.camera);
    const ground = rt.ground as Object3D | null;
    const found = ground ? ray.intersectObject(ground, true)[0]?.point : ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -rt.layout.spawn.position[1]), hit);
    if (!found || found.distanceTo(view.camera.position) > 70) return;
    session().walkTo([found.x, found.y, found.z]);
  };
}

function CameraHandle({ view }: { view: { camera: Camera | null } }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    view.camera = camera;
  }, [camera, view]);
  return null;
}

function Visit({ layout }: { layout: LayoutFile }) {
  const quality = useExperience((s) => s.quality);
  const reduced = useExperience((s) => s.reducedMotion);
  // A phone always gets the light village: half the bytes, no film look, smaller boards.
  const tier: Tier = quality === 'high' && !window.matchMedia?.('(pointer: coarse)').matches ? 2 : 1;
  const effects = useUi((s) => s.effects);
  const fixture = (window as TestWindow).__w2Fixture;
  const chapters = fixture?.chapters ?? CHAPTERS;
  const boards = fixture?.boards ?? BOARDS;

  const rt = useMemo(() => createRuntime(layout, experienceStore.getState().reducedMotion, !fixture?.layout && isPortrait()), [layout, fixture]);
  rt.reduced = reduced;
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const s = createSession(rt, chapters, boards, tier);
    setSession(s);
    (window as TestWindow).__w2 = rt;
    const onGoTo = (e: Event) => s.goToPlace((e as CustomEvent<string>).detail);
    window.addEventListener(GO_TO_EVENT, onGoTo);
    const waiting = roamStore.getState().setMounted(true);
    const linked = parseHash(location.hash);
    const place = waiting ?? (linked.view === 'journey' ? linked.place : null);
    if (place && place !== 'intro') s.goToPlace(place);
    return () => {
      window.removeEventListener(GO_TO_EVENT, onGoTo);
      roamStore.getState().setMounted(false);
      s.dispose();
      delete (window as TestWindow).__w2;
    };
  }, [rt, chapters, boards, tier]);

  useEffect(() => {
    experienceStore.getState().setSceneReady(false);
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true],.aj-talk')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      audio.unlock();
      if (e.key === 'Escape') {
        if (ui.getState().card) ui.setState({ card: null });
        return;
      }
      // Walking keys work while a HUD button or the info card has the focus, or they would go dead after every click.
      if (e.target instanceof HTMLElement && e.target.closest('[role=dialog]:not(.w2-card)')) return;
      if (e.code === 'KeyM') {
        if (!e.repeat && !ui.getState().chapter && !ui.getState().riding) ui.setState({ map: !ui.getState().map });
        return;
      }
      rt.input.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => void rt.input.keys.delete(e.code);
    const blur = () => rt.input.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [rt]);

  // Esc skips a chapter, wherever the focus is.
  useEffect(() => {
    if (!session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !session.director.playing) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      session.director.skip();
      void audio.narrate('');
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [session]);

  // Tap, click, Space or Enter moves a chapter on to its next beat. Buttons and links keep their own meaning.
  useEffect(() => {
    if (!session) return;
    const next = (e: Event) => {
      if (!session.director.playing) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('button, a, input, textarea, select, [role="button"]')) return;
      if (e instanceof KeyboardEvent) {
        if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      session.director.advance();
    };
    document.addEventListener('keydown', next, true);
    document.addEventListener('pointerdown', next, true);
    return () => {
      document.removeEventListener('keydown', next, true);
      document.removeEventListener('pointerdown', next, true);
    };
  }, [session]);

  const [townReady, setTownReady] = useState(false);
  const onTownReady = useCallback(() => setTownReady(true), []);
  // Nothing that cannot be seen from the gate competes with the village for the first view.
  const content = useAfter(townReady, CONTENT_AFTER_MS);
  const upgrade = useAfter(townReady, UPGRADE_AFTER_MS);
  const pingGround = useAfter(townReady, PING_AFTER_MS);
  const view = useMemo(() => ({ camera: null as Camera | null }), []);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const tapToWalk = useMemo(() => makeTapToWalk(rt, () => sessionRef.current!, view), [rt, view]);
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const lastMoved = useRef(0);
  const takeOver = useCallback(() => sessionRef.current?.takeOver(), []);

  if (!session) return null;
  return (
    <div
      className="w2"
      data-world2
      onPointerDown={(e) => {
        audio.unlock();
        if (e.target instanceof HTMLCanvasElement && !drag.current) {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
          // A drag that runs off the window keeps turning the view.
          e.target.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
        d.moved += Math.abs(dx) + Math.abs(dy);
        if (!isDrag(d.moved) || ui.getState().chapter || ui.getState().fade) return;
        Object.assign(rt.visitor, dragLook(rt.visitor, dx, dy, window.innerWidth, e.pointerType === 'touch'));
      }}
      onPointerUpCapture={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        lastMoved.current = drag.current.moved;
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <Canvas
        dpr={tier === 2 ? [1, 2] : [1, 1.25]}
        gl={{ antialias: false, powerPreference: 'high-performance', outputColorSpace: SRGBColorSpace, toneMapping: AgXToneMapping, toneMappingExposure: 1.05 }}
        camera={{ position: [rt.visitor.x, rt.visitor.y + 1.6, rt.visitor.z], fov: 55, near: 0.1, far: tier === 2 ? 300 : 230 }}
        onPointerMissed={(e) => {
          if (e.button === 0 && !isDrag(lastMoved.current) && e.target instanceof HTMLCanvasElement) tapToWalk(e.clientX, e.clientY, e.target);
        }}
      >
        <CameraHandle view={view} />
        <Player rt={rt} onTakeOver={takeOver} />
        <Companion rt={rt} />
        <Marker rt={rt} />
        <Atmosphere rt={rt} tier={tier} shadows={tier === 2 && content} />
        <Range rt={rt} load={content} />
        <Suspense fallback={null}>
          <Town rt={rt} tier={tier} upgrade={upgrade} onReady={onTownReady} />
        </Suspense>
        <Suspense fallback={null}>
          {content && <WorldContent api={session.api} />}
        </Suspense>
        <Suspense fallback={null}>{content && <GateDressing rt={rt} tier={tier} />}</Suspense>
        <Suspense fallback={null}>{pingGround && <Ping rt={rt} tier={tier} session={session} />}</Suspense>
        <Suspense fallback={null}>{effects?.composer && <Post rt={rt} effects={effects} />}</Suspense>
        <Loop session={session} tier={tier} townReady={townReady} />
        <ContextLossGuard />
      </Canvas>
      <Hud rt={rt} session={session} chapters={chapters} boards={boards} tier={tier} />
      <PingHud rt={rt} />
    </div>
  );
}

/** Same props as the first world’s canvas; this one has no use for them. */
export default function World2(props: { caseStudyOpen: boolean; onExit: () => void }) {
  void props;
  const [layout, setLayout] = useState<LayoutFile | null>(null);
  useEffect(() => {
    let live = true;
    // The town is the long download: it starts now, beside the layout, not after it.
    useGLTF.preload(townUrl(1), false, true);
    loadLayout().then(
      (l) => live && setLayout(l),
      () => live && experienceStore.getState().fail3d('load-failed'),
    );
    return () => {
      live = false;
    };
  }, []);
  return layout ? <Visit layout={layout} /> : null;
}

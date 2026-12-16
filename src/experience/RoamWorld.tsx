import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AgXToneMapping, DataTexture, MathUtils, MeshBasicMaterial, Ray, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, Vector3 } from 'three';
import { WORLD_LANDMARK_TO_CHAT, WORLD_PLACE_TO_CHAT, worldPlaceFor } from '../data/worldBridge.ts';
import { setLookedAtProvider } from '../features/chat/landmark.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { GO_TO_EVENT, roamStore } from '../stores/roamStore.ts';
import { openProject, parseHash, setWorldPlace } from '../utils/nav.ts';
import { renderBudget } from './tiers.ts';
import { WORLD_LANDMARKS, WORLD_PLACES, getLookedAtLandmark, setLookedAtLandmark, type WorldPlaceId } from './worldMap.ts';
import { onContextLost } from './contextLoss.ts';
import { Robot } from './scene/Robot.tsx';
import { CARDS } from './StoryCard.tsx';
import ValleyScene from './scene/ValleyScene.tsx';
import { loadedScene, loadScene, type SceneProps } from './scene/registry.ts';

type Destination = (typeof WORLD_PLACES)[number];
type Motion = { keys: Set<string>; stickX: number; stickY: number; yaw: number; pitch: number; destination: Vector3 | null; reduced: boolean; teleport: Destination | null };

function CanvasReady() {
  const drawn = useRef(false);
  useFrame(() => {
    if (drawn.current) return;
    drawn.current = true;
    experienceStore.getState().setSceneReady(true);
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

function RoamCamera({ motion, active, onLandmark, onNear }: { motion: Motion; active: Destination; onLandmark: (id: string | null) => void; onNear: (id: WorldPlaceId) => void }) {
  // The arrival point is the intro, so nothing is reported until the visitor has gone somewhere.
  const near = useRef<WorldPlaceId>('intro');
  const camera = useThree((s) => s.camera);
  const raycaster = useMemo(() => new Ray(), []);
  const forward = useMemo(() => new Vector3(), []);
  const right = useMemo(() => new Vector3(), []);
  const velocity = useMemo(() => new Vector3(), []);
  const nearest = useRef<string | null>(null);
  useFrame((_, delta) => {
    (window as Window & { __roamCamera?: Vector3 }).__roamCamera = camera.position;
    const dt = Math.min(delta, 0.05);
    if (motion.teleport) {
      // Arrive a few steps in front of the place, facing it.
      const [x, , z] = motion.teleport.position;
      camera.position.set(x, 1.6, z + 2.6);
      motion.yaw = 0; motion.pitch = 0; motion.destination = null; motion.teleport = null;
    }
    const input = motion.keys;
    if (!motion.reduced) {
      if (input.has('ArrowLeft')) motion.yaw += dt * 1.4;
      if (input.has('ArrowRight')) motion.yaw -= dt * 1.4;
      if (input.has('PageUp')) motion.pitch = Math.min(0.6, motion.pitch + dt);
      if (input.has('PageDown')) motion.pitch = Math.max(-0.6, motion.pitch - dt);
    }
    forward.set(-Math.sin(motion.yaw), 0, -Math.cos(motion.yaw));
    right.set(-forward.z, 0, forward.x);
    velocity.set(0, 0, 0);
    if (input.has('KeyW') || input.has('ArrowUp')) velocity.add(forward);
    if (input.has('KeyS') || input.has('ArrowDown')) velocity.sub(forward);
    if (input.has('KeyA')) velocity.sub(right);
    if (input.has('KeyD')) velocity.add(right);
    velocity.x += right.x * motion.stickX + forward.x * -motion.stickY;
    velocity.z += right.z * motion.stickX + forward.z * -motion.stickY;
    if (motion.destination) {
      const to = motion.destination.clone().sub(camera.position); to.y = 0;
      if (to.length() < 0.25) motion.destination = null;
      else velocity.copy(to.normalize());
    }
    if (velocity.lengthSq()) {
      velocity.normalize().multiplyScalar(2 * dt);
      const nx = MathUtils.clamp(camera.position.x + velocity.x, -10.6, 10.6);
      const nz = MathUtils.clamp(camera.position.z + velocity.z, -16.2, 23.5);
      // Keep to the valley's walkable floor and leave a safe margin from the river channel.
      const riverX = 0.55 * Math.sin(nz * 0.19);
      const crossing = Math.abs(nz + 4) < 1.1 || Math.abs(nz - 13.5) < 1.1;
      const blockedByRiver = !crossing && Math.abs(nx - riverX) < 0.85 && nz > -15 && nz < 14;
      camera.position.x = blockedByRiver ? camera.position.x : nx;
      camera.position.z = nz;
    }
    camera.position.y = active.scene === 'hub' ? 1.6 : camera.position.y;
    if (active.scene === 'hub') {
      let closest: WorldPlaceId | null = null;
      let best = 4.5;
      for (const place of WORLD_PLACES) {
        const d = Math.hypot(place.position[0] - camera.position.x, place.position[2] - camera.position.z);
        if (d < best) { best = d; closest = place.id; }
      }
      if (closest && closest !== near.current) { near.current = closest; onNear(closest); }
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.set(motion.pitch, motion.yaw, 0);
    raycaster.origin.copy(camera.position);
    camera.getWorldDirection(raycaster.direction);
    let found: string | null = null;
    let distance = 4.5;
    for (const landmark of WORLD_LANDMARKS) {
      const point = new Vector3(...landmark.position);
      const deltaTo = point.sub(camera.position);
      const along = deltaTo.dot(raycaster.direction);
      if (along < 0 || along > distance) continue;
      const miss = deltaTo.addScaledVector(raycaster.direction, -along).length();
      if (miss < 1.1) { found = landmark.id; distance = along; }
    }
    if (found !== nearest.current) { nearest.current = found; onLandmark(found); setLookedAtLandmark(found); }
  });
  return null;
}

function River({ reduced }: { reduced: boolean }) {
  const material = useMemo(() => {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const ripple = (Math.sin((y + Math.sin(x * 0.22) * 4) * 0.54) + 1) * 0.5;
      const i = (y * size + x) * 4;
      pixels[i] = 80; pixels[i + 1] = 157 + Math.round(ripple * 45); pixels[i + 2] = 151 + Math.round(ripple * 40); pixels[i + 3] = 255;
    }
    const texture = new DataTexture(pixels, size, size);
    texture.wrapS = texture.wrapT = RepeatWrapping; texture.repeat.set(1, 5); texture.needsUpdate = true;
    return new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.87, toneMapped: false });
  }, []);
  const shape = useMemo(() => {
    const river = new Shape();
    const point = (z: number, edge: number) => 0.55 * Math.sin(z * 0.19) + edge;
    river.moveTo(point(-17, -0.95), -17); river.lineTo(point(15, -0.95), 15);
    river.lineTo(point(15, 0.95), 15); river.lineTo(point(-17, 0.95), -17); river.closePath();
    const geometry = new ShapeGeometry(river, 32);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);
  useFrame((_, dt) => { if (!reduced && material.map) { material.map.offset.y = (material.map.offset.y + dt * 0.035) % 1; } });
  useEffect(() => () => { shape.dispose(); material.map?.dispose(); material.dispose(); }, [shape, material]);
  return <mesh geometry={shape} material={material} position={[0, 0.035, 0]} raycast={() => null} />;
}

function ClickWalk({ motion }: { motion: Motion }) {
  const reduced = useExperience((s) => s.reducedMotion);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} onPointerDown={(e: ThreeEvent<PointerEvent>) => {
    if (reduced || e.button !== 0 || e.nativeEvent.pointerType === 'mouse' && e.nativeEvent.buttons === 2) return;
    e.stopPropagation();
    motion.destination = new Vector3(e.point.x, 1.6, e.point.z);
  }}>
    <planeGeometry args={[80, 100]} />
    <meshBasicMaterial transparent opacity={0} depthWrite={false} />
  </mesh>;
}

function DoorMarker({ destination, onEnter }: { destination: Destination; onEnter: (id: WorldPlaceId) => void }) {
  const [x, y, z] = destination.position;
  return <group position={[x, y, z]}>
    <Html center distanceFactor={10} zIndexRange={[5, 0]}>
      <button type="button" className="btn hud-btn whitespace-nowrap" onClick={() => onEnter(destination.id)}>{destination.label}</button>
    </Html>
  </group>;
}

/** Free-roam first-person hub. Existing baked valley and interior GLBs remain the visible environments. */
export default function RoamWorld() {
  const quality = useExperience((s) => s.quality);
  const reduced = useExperience((s) => s.reducedMotion);
  const budget = renderBudget(quality);
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const lastPointer = useRef<[number, number]>([0, 0]);
  const motion = useRef<Motion>({ keys: new Set(), stickX: 0, stickY: 0, yaw: 0, pitch: 0, destination: null, reduced: false, teleport: null });
  motion.current.reduced = reduced;
  const [current, setCurrent] = useState<Destination>(WORLD_PLACES[0]!);
  const [landmark, setLandmark] = useState<string | null>(null);
  const [message, setMessage] = useState(() => window.matchMedia?.('(pointer: coarse)').matches ? 'Drag to look, joystick to walk' : 'Walk with me. Use WASD or the arrow keys, drag to look, or click the ground.');
  const [hint, setHint] = useState(true);
  const [places, setPlaces] = useState(false);
  const placesButton = useRef<HTMLButtonElement>(null);
  const ready = useExperience((s) => s.sceneReady);
  // A message is shown for a few seconds, counted from when the visitor can see it, then gets out of the way.
  useEffect(() => {
    setHint(true);
    if (!ready) return;
    const id = window.setTimeout(() => setHint(false), 4000);
    return () => window.clearTimeout(id);
  }, [message, landmark, ready]);
  const [card, setCard] = useState<keyof typeof CARDS | null>(null);
  const [interior, setInterior] = useState<React.ComponentType<SceneProps> | null>(null);
  const [busy, setBusy] = useState(false);
  const Interior = interior;
  const currentRef = useRef(current);
  const cardRef = useRef(card);
  const actions = useRef<{ leaveInterior: () => void } | null>(null);
  currentRef.current = current;
  cardRef.current = card;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('button,input,textarea,[role=dialog]')) return;
      if (e.key === 'Escape' && cardRef.current) { e.preventDefault(); setCard(null); return; }
      if (e.key === 'Escape' && currentRef.current.scene !== 'hub') { e.preventDefault(); actions.current?.leaveInterior(); return; }
      if (e.key.toLowerCase() === 'e' || e.key === 'Enter') { const near = nearestDoor(); if (near) void enterPlace(near.id); }
      motion.current.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => motion.current.keys.delete(e.code);
    const onBlur = () => motion.current.keys.clear();
    // "Take me to X" from the chat or the robot: step outside if needed, then put the visitor in front of the place.
    const guideTo = (id: string) => {
      const place = WORLD_PLACES.find((p) => p.id === id);
      if (!place) return;
      setInterior(null); setCard(null); setCurrent(WORLD_PLACES[0]!);
      motion.current.teleport = place;
      setMessage(`Here’s the ${place.label}.`);
    };
    const onGuide = (e: Event) => guideTo((e as CustomEvent<string>).detail);
    const waiting = roamStore.getState().setMounted(true);
    // A request from the chat wins; otherwise a #journey/<place> link says where to stand.
    const route = parseHash(location.hash);
    const linked = route.view === 'journey' && route.place ? worldPlaceFor(route.place) : null;
    if (waiting) guideTo(waiting);
    else if (linked && linked !== 'intro') guideTo(linked);
    setLookedAtProvider(() => {
      const here = currentRef.current;
      if (here.scene !== 'hub') return WORLD_PLACE_TO_CHAT[here.id] ?? null;
      const looked = getLookedAtLandmark();
      if (looked) return WORLD_LANDMARK_TO_CHAT[looked.id] ?? null;
      const at = cameraPosition();
      const distance = (p: Destination) => Math.hypot(p.position[0] - at.x, p.position[2] - at.z);
      const nearest = [...WORLD_PLACES].sort((a, b) => distance(a) - distance(b))[0]!;
      return WORLD_PLACE_TO_CHAT[nearest.id] ?? null;
    });
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    window.addEventListener(GO_TO_EVENT, onGuide);
    experienceStore.getState().setSceneReady(false);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); window.removeEventListener(GO_TO_EVENT, onGuide); roamStore.getState().setMounted(false); setLookedAtProvider(null); setLookedAtLandmark(null); };
  }, []);

  function nearestDoor() {
    return WORLD_PLACES.filter((p) => p.scene !== 'hub').find((p) => Math.hypot(p.position[0] - cameraPosition().x, p.position[2] - cameraPosition().z) < 3.2) ?? null;
  }
  function cameraPosition() { return (window as Window & { __roamCamera?: Vector3 }).__roamCamera ?? new Vector3(0, 1.6, 14); }
  async function goTo(id: string) {
    const query = id.toLowerCase().replace(/[^a-z0-9]/g, '');
    const place = WORLD_PLACES.find((p) => p.id.toLowerCase().replace(/[^a-z0-9]/g, '') === query || p.label.toLowerCase().replace(/[^a-z0-9]/g, '').includes(query));
    if (!place) return;
    motion.current.destination = new Vector3(...place.position); setMessage(`Heading to ${place.label}.`);
    if (motion.current.reduced) { motion.current.destination = null; if (stage.current) { (window as Window & { __roamCamera?: Vector3 }).__roamCamera?.set(...place.position); } }
  }
  async function enterPlace(id: WorldPlaceId) {
    const place = WORLD_PLACES.find((p) => p.id === id); if (!place || place.scene === 'hub') { if (place) void goTo(id); return; }
    setBusy(true); setMessage(`Entering ${place.label}.`);
    const camera = cameraPosition();
    camera.set(0, 1.6, 5.8);
    const sceneId = place.scene === 'studio' ? 'workshop' : place.scene;
    await loadScene(sceneId);
    const scene = loadedScene(sceneId);
    if (scene) setInterior(() => scene);
    setCard(id === 'story' ? 'origin' : null);
    setCurrent(place); motion.current.destination = null;
    setWorldPlace(place.id);
    experienceStore.getState().setSceneReady(true); setBusy(false);
  }
  function leaveInterior() {
    setInterior(null); setCurrent(WORLD_PLACES[0]!); motion.current.destination = null;
    const camera = (window as Window & { __roamCamera?: Vector3 }).__roamCamera;
    const place = current; if (camera) camera.set(place.position[0], 1.6, place.position[2] + 2.6);
    setMessage(`Back outside ${place.label}.`);
  }
  actions.current = { leaveInterior };
  function closePlaces() {
    setPlaces(false);
    placesButton.current?.focus({ preventScroll: true });
  }
  function pick(place: Destination) {
    closePlaces();
    if (place.scene === 'hub') void goTo(place.id);
    else void enterPlace(place.id);
  }

  const sceneProps: SceneProps = { onCard: setCard, onOpen: openProject, highlight: null, onHighlight: () => {} };
  return <div ref={stage} className="absolute inset-0 touch-none" style={{ touchAction: 'none' }} onPointerDown={(e) => { if (e.target instanceof HTMLCanvasElement) { dragging.current = true; lastPointer.current = [e.clientX, e.clientY]; } }} onPointerMove={(e) => {
    if (!dragging.current || reduced) return;
    const dx = e.clientX - lastPointer.current[0]; const dy = e.clientY - lastPointer.current[1]; lastPointer.current = [e.clientX, e.clientY];
    motion.current.yaw -= MathUtils.clamp(dx * 0.003, -0.15, 0.15); motion.current.pitch = MathUtils.clamp(motion.current.pitch - dy * 0.003, -0.6, 0.6);
  }} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
    <Canvas frameloop="always" dpr={budget.dpr} gl={{ antialias: budget.antialias, powerPreference: 'high-performance', outputColorSpace: SRGBColorSpace, toneMapping: AgXToneMapping }} camera={{ position: [0, 1.6, 14], fov: 70, near: 0.1, far: 180 }}>
      <RoamCamera motion={motion.current} active={current} onLandmark={setLandmark} onNear={setWorldPlace} />
      <Suspense fallback={null}>
        <CanvasReady />
        {!Interior ? <><ValleyScene {...sceneProps} /><River reduced={reduced} /><ClickWalk motion={motion.current} />{WORLD_PLACES.filter((p) => p.scene !== 'hub').map((p) => <DoorMarker key={p.id} destination={p} onEnter={enterPlace} />)}</> : <Interior {...sceneProps} />}
      </Suspense>
      <Robot at={[0, 0, 0]} scene={current.scene === 'hub' ? 'valley' : current.scene === 'studio' ? 'workshop' : current.scene} animate={!reduced} onSelect={() => setMessage('I’m here. Ask me about anything you see.')} />
      <ContextLossGuard />
    </Canvas>
    <div className="pointer-events-none absolute inset-0 z-10">
      {current.scene !== 'hub' && <button className="btn hud-btn pointer-events-auto absolute left-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)]" onClick={leaveInterior}>Leave {current.label}</button>}
      <p aria-live="polite" data-world-hint className={`absolute inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+7rem)] mx-auto w-fit max-w-md rounded-full bg-black/55 px-4 py-2 text-center text-sm text-white transition-opacity duration-500 motion-reduce:transition-none sm:bottom-5 ${hint && !places ? 'opacity-100' : 'opacity-0'}`}>
        {message}{landmark ? ` Looking at ${WORLD_LANDMARKS.find((l) => l.id === landmark)?.id.replace('lm_', '').replaceAll('_', ' ')}.` : ''}
      </p>
      {busy && <span className="sr-only" role="status">Loading {current.label}</span>}
        <div role="group" aria-label="Left thumb movement joystick" className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 h-24 w-24 rounded-full border border-white/60 bg-black/35 sm:hidden" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => {
          if (!e.buttons) return;
          const rect = e.currentTarget.getBoundingClientRect(); const radius = rect.width * 0.36;
          const dx = e.clientX - (rect.left + rect.width / 2); const dy = e.clientY - (rect.top + rect.height / 2);
          const length = Math.hypot(dx, dy); const scale = length > radius ? radius / length : 1;
          motion.current.stickX = MathUtils.clamp(dx * scale / radius, -1, 1); motion.current.stickY = MathUtils.clamp(dy * scale / radius, -1, 1);
          const knob = e.currentTarget.firstElementChild as HTMLElement | null;
          if (knob) knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
        }} onPointerUp={(e) => { motion.current.stickX = 0; motion.current.stickY = 0; const knob = e.currentTarget.firstElementChild as HTMLElement | null; if (knob) knob.style.transform = 'translate(0, 0)'; }} onPointerCancel={(e) => { motion.current.stickX = 0; motion.current.stickY = 0; const knob = e.currentTarget.firstElementChild as HTMLElement | null; if (knob) knob.style.transform = 'translate(0, 0)'; }}>
          <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/40" />
        </div>
      {places && <div aria-hidden="true" data-places-outside className="pointer-events-auto absolute inset-0" onClick={closePlaces} />}
      <div className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 flex flex-col items-end gap-2 sm:right-auto sm:left-5 sm:items-start" onKeyDown={(e) => { if (e.key === 'Escape' && places) { e.stopPropagation(); closePlaces(); } }}>
        {places && <ul id="world-places" aria-label="Places" className="flex w-56 flex-col gap-1 rounded-2xl border border-white/25 bg-black/70 p-2 backdrop-blur-sm">
          {WORLD_PLACES.filter((p) => p.id !== 'intro').map((place) => <li key={place.id}><button type="button" className="min-h-11 w-full rounded-xl px-3 text-left text-sm text-white hover:bg-white/15 focus-visible:bg-white/15" onClick={() => pick(place)}>{place.label}</button></li>)}
        </ul>}
        <button ref={placesButton} type="button" className="btn hud-btn" aria-expanded={places} aria-controls="world-places" onClick={() => setPlaces(!places)}>Places</button>
      </div>
    </div>
      {card && <section role="dialog" aria-modal="true" aria-label={CARDS[card].title} className="hud-panel pointer-events-auto absolute left-1/2 top-1/2 z-20 max-h-[75dvh] w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl text-ink">
        <h2 className="mb-3 font-display text-3xl">{CARDS[card].title}</h2>
        {CARDS[card].body({ onChapter: (chapter) => experienceStore.getState().goToChapter(chapter), onRestart: () => experienceStore.getState().goToChapter('prologue') })}
        <button type="button" className="btn mt-4" onClick={() => setCard(null)}>Close</button>
      </section>}
  </div>;
}

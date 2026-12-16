/**
 * Renders the active robot adapter's GLB and plays the clip for the current state.
 * Contract (see adapters.ts): origin near the feet, faces +Z, size normalised by bounding box.
 * Anything that goes wrong here is caught by the caller's ModelFallback.
 */
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Box3, LoopOnce, Vector3, type AnimationAction, type Group, type Mesh, type Object3D } from 'three';
import { robotStore, useRobot } from '../../stores/robotStore.ts';
import { ModelFallback } from '../scene/ModelFallback.tsx';
import { registerRobotMouthAnchor } from './mouthAnchor.ts';
import { Thrusters } from './Thrusters.tsx';
import { activeRobot, robotExpressive, robotUrl, type RobotAdapter, type RobotState } from './adapters.ts';

/** No Draco: drei would fetch that decoder from a CDN. Meshopt is bundled. */
export const preloadRobot = (adapter: RobotAdapter = activeRobot) => useGLTF.preload(robotUrl(adapter), false, true);

function morphMeshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.morphTargetDictionary) out.push(m);
  });
  return out;
}

interface Props {
  adapter?: RobotAdapter;
  /** False under reduced motion: a still pose, no clips. */
  animate: boolean;
  /** Overrides the shared robot state (the landing and the world each pass their own). */
  state?: RobotState;
  /** 0..1 thrust, written by whoever flies the robot. Without it the robot hovers at a steady idle thrust. */
  thrust?: { current: number };
}

const IDLE_THRUST = { current: 0.35 };

function RobotAsset({ adapter, animate, state, thrust = IDLE_THRUST }: Props & { adapter: RobotAdapter }) {
  const shared = useRobot((s) => s.state);
  const current = state ?? shared;
  const { scene, animations } = useGLTF(robotUrl(adapter), false, true);
  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const mouthAnchor = useMemo(() => scene.getObjectByName('Mouth') ?? null, [scene]);
  const holder = useRef<Group | null>(null);
  const [holderObj, setHolderObj] = useState<Group | null>(null);
  const idleAction = useRef<AnimationAction | null>(null);
  const plan = adapter.states[current];
  const morphs = useMemo(() => morphMeshes(scene), [scene]);

  useEffect(() => mouthAnchor ? registerRobotMouthAnchor(mouthAnchor) : undefined, [mouthAnchor]);

  const fit = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const scale = size.y > 0 ? adapter.height / size.y : 1;
    return { scale, y: adapter.feet - box.min.y * scale };
  }, [scene, adapter]);

  useEffect(() => {
    const find = (name: string | null) => (name ? animations.find((c) => c.name === name) : undefined);
    const idleClip = find(adapter.idle);
    const rest = idleClip ? mixer.clipAction(idleClip) : null;
    idleAction.current = rest;
    const clip = find(plan.clip);
    let back: (() => void) | undefined;
    if (!animate) {
      rest?.play();
      mixer.update(0); // a still pose is all there is
      return () => void mixer.stopAllAction();
    }
    if (clip && plan.once) {
      const shot = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1);
      shot.clampWhenFinished = true;
      shot.play();
      back = () => {
        shot.fadeOut(0.25);
        rest?.reset().fadeIn(0.25).play();
      };
      mixer.addEventListener('finished', back);
    } else {
      (clip ? mixer.clipAction(clip) : rest)?.reset().fadeIn(0.2).play();
    }
    return () => {
      if (back) mixer.removeEventListener('finished', back);
      mixer.stopAllAction();
    };
  }, [mixer, animations, animate, adapter, plan]);

  // Facial morphs (the stand-in has Angry, Surprised, Sad) follow the state.
  useEffect(() => {
    for (const mesh of morphs) {
      const dict = mesh.morphTargetDictionary!;
      const influences = mesh.morphTargetInfluences!;
      for (const name of Object.keys(dict)) influences[dict[name]!] = animate ? (plan.morph?.[name] ?? 0) : 0;
    }
  }, [morphs, plan, animate]);

  // The Ticker asks for frames only while motion is allowed; the clamp absorbs gaps between them.
  useFrame(({ clock }, delta) => {
    if (!animate) return;
    mixer.update(Math.min(delta, 0.1));
    const g = holder.current;
    // Talking follows the loudness of the voice when there is audio, and is a plain loop when there is not.
    const level = robotStore.getState().level;
    if (g) g.rotation.z = plan.talk ? Math.sin(clock.elapsedTime * 9) * 0.035 * (level === null ? 1 : 0.2 + level * 2.2) : 0;
  });

  return (
    // The loader caches the scene, so R3F must not dispose it on unmount.
    <group
      ref={(g) => {
        holder.current = g;
        setHolderObj(g);
      }}
      dispose={null}
    >
      <group scale={fit.scale} position={[0, fit.y, 0]} rotation={[0, adapter.yaw, 0]}>
        <primitive object={scene} />
      </group>
      <Thrusters scene={scene} holder={holderObj} thrust={thrust} animate={animate} height={adapter.height} />
    </group>
  );
}

export function RobotModel({ adapter = activeRobot, animate, state, thrust = IDLE_THRUST }: Props) {
  if (adapter === robotExpressive) {
    return <RobotAsset adapter={adapter} animate={animate} state={state} thrust={thrust} />;
  }
  return (
    <ModelFallback
      fallback={<RobotAsset adapter={robotExpressive} animate={animate} state={state} thrust={thrust} />}
    >
      <RobotAsset adapter={adapter} animate={animate} state={state} thrust={thrust} />
    </ModelFallback>
  );
}

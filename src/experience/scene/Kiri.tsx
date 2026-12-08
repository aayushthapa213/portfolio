import { useFrame, useThree } from '@react-three/fiber';
import { gsap } from 'gsap/gsap-core';
import { useLayoutEffect, useRef } from 'react';
import type { Group } from 'three';
import { useExperience } from '../../stores/experienceStore.ts';
import type { SceneId, Vec3 } from '../cameraStops.ts';
import { KiriModel } from './KiriModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';

/** Placeholder: a lopsided stone-and-copper creature with a small warm-red core. */
function Primitive({ animate }: { animate: boolean }) {
  const body = useRef<Group>(null);

  useFrame(({ clock }) => {
    const g = body.current;
    if (!g) return;
    const t = animate ? clock.elapsedTime : 0;
    g.position.y = Math.sin(t * 1.6) * 0.06;
    g.rotation.y = -0.35 + Math.sin(t * 0.5) * 0.18;
    g.rotation.z = Math.sin(t * 0.9) * 0.04;
  });

  return (
    <group ref={body}>
      <mesh scale={[1, 0.86, 0.9]}>
        <icosahedronGeometry args={[0.42, 1]} />
        <meshStandardMaterial color="#8b8a86" roughness={0.9} flatShading />
      </mesh>
      <mesh position={[-0.12, 0.42, 0]} scale={[1, 0.85, 1]}>
        <dodecahedronGeometry args={[0.25]} />
        <meshStandardMaterial color="#a29d94" roughness={0.85} flatShading />
      </mesh>
      {/* One tall copper ear and one stub: the silhouette is deliberately uneven. */}
      <mesh position={[-0.34, 0.76, 0]} rotation={[0, 0, 0.45]}>
        <coneGeometry args={[0.09, 0.55, 5]} />
        <meshStandardMaterial color="#b87349" roughness={0.45} metalness={0.6} flatShading />
      </mesh>
      <mesh position={[0.06, 0.66, 0]} rotation={[0, 0, -0.55]}>
        <coneGeometry args={[0.08, 0.2, 5]} />
        <meshStandardMaterial color="#b87349" roughness={0.45} metalness={0.6} flatShading />
      </mesh>
      <mesh position={[0.36, -0.05, 0]} rotation={[0, 0, -0.9]}>
        <capsuleGeometry args={[0.07, 0.22, 3, 6]} />
        <meshStandardMaterial color="#9c6644" roughness={0.5} metalness={0.5} />
      </mesh>
      {[-0.2, -0.02].map((x) => (
        <mesh key={x} position={[x, 0.45, 0.235]}>
          <sphereGeometry args={[0.032, 8, 8]} />
          <meshBasicMaterial color="#f1f0ea" />
        </mesh>
      ))}
      <mesh position={[0.02, 0.02, 0.38]}>
        <octahedronGeometry args={[0.09]} />
        <meshStandardMaterial color="#e5483b" emissive="#e5483b" emissiveIntensity={1.6} />
      </mesh>
    </group>
  );
}

interface KiriProps {
  at: Vec3;
  /** Smaller indoors, where the camera stands close. */
  scale?: number;
  scene: SceneId;
  /** False under reduced motion: Kiri holds a still pose. */
  animate: boolean;
  onSelect: () => void;
}

/** The companion. The placeholder stands in until, or unless, the model file loads. */
export function Kiri({ at, scale = 1, scene, animate, onSelect }: KiriProps) {
  const root = useRef<Group>(null);
  const placed = useRef<SceneId | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  // The model downloads early but joins after the first frame, so its upload and shaders do not hold the veil.
  const ready = useExperience((s) => s.sceneReady);

  // Glides to the next shot within a scene; appears in place on a new scene or under reduced motion.
  useLayoutEffect(() => {
    const g = root.current;
    if (!g) return;
    const [x, y, z] = at;
    const jump = !animate || placed.current !== scene;
    placed.current = scene;
    if (jump) {
      g.position.set(x, y, z);
      invalidate();
      return;
    }
    const tween = gsap.to(g.position, { x, y, z, duration: 1.8, ease: 'power2.inOut', onUpdate: () => invalidate() });
    return () => void tween.kill();
  }, [at, scene, animate, invalidate]);

  return (
    <group ref={root} scale={scale}>
      <Hotspot radius={0.8} onSelect={onSelect}>
        {/* A small soft fill so the stone and copper read against the backlight. */}
        <pointLight position={[-0.5, 0.6, 1.1]} color="#ffe2c4" intensity={2.4} distance={3} decay={2} />
        {ready ? (
          <ModelFallback fallback={<Primitive animate={animate} />}>
            <KiriModel animate={animate} cue={at.join()} />
          </ModelFallback>
        ) : (
          <Primitive animate={animate} />
        )}
      </Hotspot>
    </group>
  );
}

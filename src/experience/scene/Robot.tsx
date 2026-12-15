import { useThree } from '@react-three/fiber';
import { gsap } from 'gsap/gsap-core';
import { useLayoutEffect, useRef } from 'react';
import type { Group } from 'three';
import { useExperience } from '../../stores/experienceStore.ts';
import type { SceneId, Vec3 } from '../cameraStops.ts';
import { RobotModel } from '../robot/RobotModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';

interface RobotProps {
  /** The placement point of this shot: data on the stop, so a redesigned world only changes the table. */
  at: Vec3;
  /** Smaller indoors, where the camera stands close. */
  scale?: number;
  scene: SceneId;
  /** False under reduced motion: the robot holds a still pose. */
  animate: boolean;
  onSelect: () => void;
}

/**
 * The companion in the world. If the model fails to load the guide is simply absent (no placeholder shape),
 * and the HUD button still opens its line for the shot.
 */
export function Robot({ at, scale = 1, scene, animate, onSelect }: RobotProps) {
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
        {/* A small soft fill so the robot reads against the backlight. */}
        <pointLight position={[-0.5, 0.6, 1.1]} color="#ffe2c4" intensity={2.4} distance={3} decay={2} />
        {ready && (
          <ModelFallback fallback={null}>
            <RobotModel animate={animate} />
          </ModelFallback>
        )}
      </Hotspot>
    </group>
  );
}

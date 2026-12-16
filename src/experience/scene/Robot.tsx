import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MathUtils, Vector3, type Group } from 'three';
import { useExperience } from '../../stores/experienceStore.ts';
import type { SceneId, Vec3 } from '../cameraStops.ts';
import { bob } from '../robot/flight.ts';
import { RobotModel } from '../robot/RobotModel.tsx';
import { MouthTracker } from '../bubble/MouthTracker.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';

interface RobotProps {
  /**
   * The ground anchor of this shot (data on the stop). The guide no longer stands there: it hovers beside the camera.
   * It is kept so a redesigned world, or the "Guide me" fallback, can still place the robot by place.
   */
  at: Vec3;
  /** Smaller indoors, where the camera stands close. */
  scale?: number;
  scene: SceneId;
  /** False under reduced motion: the robot holds a still pose and jumps to where it should be. */
  animate: boolean;
  onSelect: () => void;
}

/** Where the robot hovers, in the camera's own frame: ahead, to the right, a little below eye level. */
const HOVER = { ahead: 2.3, right: 0.95, up: -0.4 };
/** A portrait screen sees only about 0.75 m to each side at that distance, and the HUD fills its middle: fly higher and closer in. */
const HOVER_PORTRAIT = { ahead: 2.3, right: 0.42, up: 0.9 };
/** Robot size in the world, as a share of its authored size. */
const SIZE = 0.36;

/**
 * The companion in the world: it flies beside the camera, a little ahead, and trails it when the camera moves
 * (a damped follow, so it never snaps). If the model fails to load the guide is simply absent (no placeholder
 * shape), and the HUD button still opens its line for the shot.
 */
export function Robot({ scale = 1, scene, animate, onSelect }: RobotProps) {
  const root = useRef<Group>(null);
  const camera = useThree((s) => s.camera);
  const sceneSeen = useRef<SceneId | null>(null);
  const thrust = useRef(0.35);
  // The model downloads early but joins after the first frame, so its upload and shaders do not hold the veil.
  const ready = useExperience((s) => s.sceneReady);
  const tmp = useMemo(() => ({ target: new Vector3(), right: new Vector3(), forward: new Vector3(), up: new Vector3(0, 1, 0), last: new Vector3() }), []);

  useFrame(({ clock, size }, delta) => {
    const hover = size.width < size.height ? HOVER_PORTRAIT : HOVER;
    const g = root.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    const { target, right, forward } = tmp;
    camera.getWorldDirection(forward);
    right.crossVectors(forward, tmp.up).normalize();
    target.copy(camera.position).addScaledVector(forward, hover.ahead).addScaledVector(right, hover.right);
    target.y += hover.up + (animate ? bob(clock.elapsedTime) : 0);
    // A new scene, or reduced motion, is a cut: the robot is simply there.
    const jump = !animate || sceneSeen.current !== scene;
    sceneSeen.current = scene;
    tmp.last.copy(g.position);
    if (jump) g.position.copy(target);
    else {
      const k = 1 - Math.exp(-3.2 * dt);
      g.position.lerp(target, k);
    }
    const v = tmp.last.distanceTo(g.position) / Math.max(dt, 1e-3);
    thrust.current = animate ? Math.min(1, 0.35 + v * 0.25) : 0.3;
    // Faces the camera, leaning a little into the direction it is drifting.
    g.lookAt(camera.position.x, g.position.y, camera.position.z);
    g.rotation.z = animate ? MathUtils.clamp(-(g.position.x - tmp.last.x) * 4, -0.3, 0.3) : 0;
  });

  return (
    <group ref={root} scale={SIZE * (0.75 + 0.25 * scale)}>
      <Hotspot radius={0.8} onSelect={onSelect}>
        {/* A small soft fill so the robot reads against the backlight. */}
        <pointLight position={[-0.5, 0.6, 1.1]} color="#ffe2c4" intensity={0.7} distance={3} decay={2} />
        {ready && <MouthTracker root={root} />}
        {ready && (
          <ModelFallback fallback={null}>
            <RobotModel animate={animate} thrust={thrust} />
          </ModelFallback>
        )}
      </Hotspot>
    </group>
  );
}

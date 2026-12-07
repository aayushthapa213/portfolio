import { useThree } from '@react-three/fiber';
import { gsap } from 'gsap/gsap-core'; // core only: no CSSPlugin or other plugins
import { useLayoutEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import { DOORS, STOPS, type Journey, type Pose, type SceneId } from '../cameraStops.ts';

const flat = ({ position: [px, py, pz], target: [tx, ty, tz] }: Pose) => ({ px, py, pz, tx, ty, tz });

/**
 * Moves the camera between shots: a short eased move, or a cut under reduced motion.
 * Between scenes it heads for the door while the screen fades, then arrives through the next door.
 */
export function CameraRig({ journey: { stop, shown }, reducedMotion }: { journey: Journey; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const pose = useRef<ReturnType<typeof flat> | null>(null);
  const scene = useRef<SceneId>(STOPS[shown]!.scene);

  useLayoutEffect(() => {
    const here = STOPS[shown]!;
    const leaving = stop !== shown;
    const to = flat(leaving ? DOORS[here.scene] : here);
    const first = pose.current === null;
    const from = (pose.current ??= { ...to });
    if (scene.current !== here.scene) {
      scene.current = here.scene;
      Object.assign(from, flat(DOORS[here.scene]));
    }
    const apply = () => {
      camera.position.set(from.px, from.py, from.pz);
      camera.lookAt(from.tx, from.ty, from.tz);
      invalidate();
    };
    if (first || reducedMotion) {
      Object.assign(from, to);
      apply();
      return;
    }
    apply();
    const tween = gsap.to(from, { ...to, duration: leaving ? 0.9 : 1.8, ease: leaving ? 'power1.in' : 'power2.out', onUpdate: apply });
    return () => void tween.kill();
  }, [stop, shown, reducedMotion, camera, invalidate]);

  // Portrait screens get a wider lens so the focal object and Kiri stay in frame.
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = aspect < 0.8 ? 66 : aspect < 1.2 ? 52 : 42;
    camera.updateProjectionMatrix();
    invalidate();
  }, [aspect, camera, invalidate]);

  return null;
}

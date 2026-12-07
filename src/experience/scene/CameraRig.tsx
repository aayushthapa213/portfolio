import { useThree } from '@react-three/fiber';
import { gsap } from 'gsap/gsap-core'; // core only: no CSSPlugin or other plugins
import { useLayoutEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import { STOPS } from '../cameraStops.ts';

/** Moves the camera between shots: a short eased move, or a cut under reduced motion. */
export function CameraRig({ stop, reducedMotion }: { stop: number; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const pose = useRef<{ px: number; py: number; pz: number; tx: number; ty: number; tz: number } | null>(null);

  useLayoutEffect(() => {
    const { position: [px, py, pz], target: [tx, ty, tz] } = STOPS[stop]!;
    const to = { px, py, pz, tx, ty, tz };
    const first = pose.current === null;
    const from = (pose.current ??= { ...to });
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
    const tween = gsap.to(from, { ...to, duration: 1.8, ease: 'power2.inOut', onUpdate: apply });
    return () => void tween.kill();
  }, [stop, reducedMotion, camera, invalidate]);

  // Portrait screens get a wider lens so the cave mouth and Kiri stay in frame.
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = aspect < 0.8 ? 66 : aspect < 1.2 ? 52 : 42;
    camera.updateProjectionMatrix();
    invalidate();
  }, [aspect, camera, invalidate]);

  return null;
}

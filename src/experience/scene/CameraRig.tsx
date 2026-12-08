import { useThree } from '@react-three/fiber';
import { gsap } from 'gsap/gsap-core'; // core only: no CSSPlugin or other plugins
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { PerspectiveCamera } from 'three';
import { DOORS, STOPS, type Journey, type Pose, type SceneId } from '../cameraStops.ts';
import { readAnchors, subscribeAnchors, type EnvironmentAnchors } from './anchors.ts';

const flat = ({ position: [px, py, pz], target: [tx, ty, tz] }: Pose) => ({ px, py, pz, tx, ty, tz });

/** The shot authored in the environment model (`cam_<stop>`), or the built-in one before it has loaded. */
function authored(stop: (typeof STOPS)[number], anchors: EnvironmentAnchors): Pose {
  const position = anchors[`cam_${stop.id}`];
  const target = anchors[`cam_${stop.id}_target`];
  return position && target ? { position, target } : stop;
}

/** Vertical field of view. Landscape matches the 35 mm lens of the baked scenes; portrait widens. */
const lens = (aspect: number, scene: SceneId) =>
  aspect < 0.8 ? 64 : aspect < 1.2 ? 48 : scene === 'gallery' ? 42 : 34;

/**
 * Moves the camera between shots: a short eased move, or a cut under reduced motion.
 * Between scenes it heads for the door while the screen fades, then arrives through the next door.
 */
export function CameraRig({ journey: { stop, shown }, reducedMotion }: { journey: Journey; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const anchors = useSyncExternalStore(subscribeAnchors, readAnchors);
  const pose = useRef<ReturnType<typeof flat> | null>(null);
  const scene = useRef<SceneId>(STOPS[shown]!.scene);

  useLayoutEffect(() => {
    const here = STOPS[shown]!;
    const leaving = stop !== shown;
    const to = flat(leaving ? DOORS[here.scene] : authored(here, anchors));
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
  }, [stop, shown, reducedMotion, anchors, camera, invalidate]);

  const sceneId = STOPS[shown]!.scene;
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = lens(aspect, sceneId);
    camera.far = 2000; // the baked sky dome and the summit sit beyond the default
    camera.updateProjectionMatrix();
    invalidate();
  }, [aspect, sceneId, camera, invalidate]);

  return null;
}

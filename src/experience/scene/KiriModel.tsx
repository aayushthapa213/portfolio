/**
 * The authored Kiri (public/models/kiri.glb). Contract: origin at the feet, faces +Z, clips `Idle` and `Look`.
 * Size is normalised by bounding box. Anything that goes wrong here is caught by ModelFallback.
 */
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AnimationMixer, Box3, LoopOnce, Vector3 } from 'three';

const HEIGHT = 1.3;
const FEET = -0.38; // where the placeholder's underside sits
export const kiriUrl = () => `${import.meta.env.BASE_URL}models/kiri.glb`;

interface Props {
  animate: boolean;
  /** Changes when the camera moves on: Kiri looks up once. */
  cue: string;
}

export function KiriModel({ animate, cue }: Props) {
  // No Draco: drei would fetch that decoder from a CDN. Meshopt is bundled.
  const { scene, animations } = useGLTF(kiriUrl(), false, true);
  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const fit = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const scale = size.y > 0 ? HEIGHT / size.y : 1;
    return { scale, y: FEET - box.min.y * scale };
  }, [scene]);

  useEffect(() => {
    const idle = animations.find((c) => c.name === 'Idle');
    const look = animations.find((c) => c.name === 'Look');
    const rest = idle && mixer.clipAction(idle).play();
    mixer.update(0); // under reduced motion this still pose is all there is
    if (!animate || !look) return () => void mixer.stopAllAction();
    const glance = mixer.clipAction(look).reset().setLoop(LoopOnce, 1).play();
    rest?.stop();
    const back = () => {
      glance.stop();
      rest?.reset().play();
    };
    mixer.addEventListener('finished', back);
    return () => {
      mixer.removeEventListener('finished', back);
      mixer.stopAllAction();
    };
  }, [mixer, animations, animate, cue]);

  // The Ticker asks for frames only while motion is allowed; the clamp absorbs gaps between them.
  useFrame((_, delta) => {
    if (animate) mixer.update(Math.min(delta, 0.1));
  });

  return (
    // The loader caches the scene, so R3F must not dispose it on unmount.
    <group scale={fit.scale} position={[0, fit.y, 0]} dispose={null}>
      <primitive object={scene} />
    </group>
  );
}

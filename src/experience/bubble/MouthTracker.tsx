/** Projects the robot's mouth to the screen every frame, for the speech bubble. Lives inside a Canvas. */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Vector3, type Object3D } from 'three';
import { mouthWorldPosition, publishMouth, ROBOT_HEIGHT } from '../../features/bubble/anchor.ts';

export function MouthTracker({ root }: { root: React.RefObject<Object3D | null> }) {
  const gl = useThree((s) => s.gl);
  const v = useMemo(() => ({ mouth: new Vector3(), foot: new Vector3(), head: new Vector3() }), []);
  useEffect(() => () => publishMouth(null), []);
  useFrame(({ camera }) => {
    const g = root.current;
    if (!g) return;
    g.updateWorldMatrix(true, false);
    if (!mouthWorldPosition(g, v.mouth)) return publishMouth(null);
    v.mouth.project(camera);
    g.localToWorld(v.foot.set(0, 0, 0)).project(camera);
    g.localToWorld(v.head.set(0, ROBOT_HEIGHT, 0)).project(camera);
    if (v.mouth.z > 1 || Math.abs(v.mouth.x) > 1.5 || Math.abs(v.mouth.y) > 1.5) return publishMouth(null);
    const r = gl.domElement.getBoundingClientRect();
    publishMouth({
      x: r.left + ((v.mouth.x + 1) / 2) * r.width,
      y: r.top + ((1 - v.mouth.y) / 2) * r.height,
      h: (Math.abs(v.head.y - v.foot.y) / 2) * r.height,
    });
  });
  return null;
}

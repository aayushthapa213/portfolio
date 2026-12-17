/** The ring on the ground where a click is taking the visitor. */
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import type { Runtime } from '../runtime.ts';

export function Marker({ rt }: { rt: Runtime }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const at = rt.marker;
    g.visible = at !== null;
    if (!at) return;
    g.position.set(at[0], at[1] + 0.05, at[2]);
    g.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.08);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={2}>
        <ringGeometry args={[0.3, 0.42, 40]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.95} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} renderOrder={2}>
        <circleGeometry args={[0.13, 24]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

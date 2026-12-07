/** A stub Gallery room with one pedestal. The artefact is abstract on purpose: it depicts no project feature. */
import { Hotspot } from './parts.tsx';
import type { SceneProps } from './registry.ts';

const SIGNAL = '#e5483b';

/** [x, y, size, turn] */
const FORM = [[0, 0, 0.46, 0.3], [0.2, 0.34, 0.3, 0.9], [-0.1, 0.58, 0.2, 0.2]] as const;

export default function GalleryScene({ onOpen }: SceneProps) {
  return (
    <>
      <color attach="background" args={['#0d1422']} />
      <hemisphereLight args={['#8fa8d9', '#1a1712', 0.7]} />
      <directionalLight position={[3, 6, 4]} intensity={1.8} color="#ffd29a" />
      <directionalLight position={[-5, 3, 1]} intensity={0.5} color="#8fa8ff" />
      <pointLight position={[0, 3.2, 0]} intensity={8} distance={6} color="#ffe2c4" />

      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14, 16]} />
        <meshStandardMaterial color="#3a3430" roughness={0.9} />
      </mesh>
      <mesh position={[0, 3, -4.5]}>
        <planeGeometry args={[14, 6]} />
        <meshStandardMaterial color="#232c40" roughness={1} />
      </mesh>
      {[-5, 5].map((x) => (
        <mesh key={x} position={[x, 3, 0]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <planeGeometry args={[16, 6]} />
          <meshStandardMaterial color="#1b2335" roughness={1} />
        </mesh>
      ))}

      <Hotspot position={[0, 1.3, -1]} radius={0.9} onSelect={onOpen}>
        <mesh position={[0, -0.8, 0]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#8b8a86" roughness={0.8} />
        </mesh>
        <mesh position={[0, -0.28, 0]}>
          <boxGeometry args={[1.12, 0.06, 1.12]} />
          <meshStandardMaterial color="#b87349" roughness={0.45} metalness={0.6} />
        </mesh>
        {FORM.map(([x, y, size, turn]) => (
          <mesh key={y} position={[x, y, 0]} rotation={[turn, turn, 0]}>
            <boxGeometry args={[size, size, size]} />
            <meshStandardMaterial color="#c9c4b8" roughness={0.35} metalness={0.4} flatShading />
          </mesh>
        ))}
        <mesh position={[-0.28, 0.4, 0.1]}>
          <octahedronGeometry args={[0.07]} />
          <meshStandardMaterial color={SIGNAL} emissive={SIGNAL} emissiveIntensity={1.6} />
        </mesh>
      </Hotspot>
    </>
  );
}

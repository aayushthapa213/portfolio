import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { Group } from 'three';

const HOME: [number, number, number] = [0.9, 0.62, -1.4];
const setCursor = (pointer: boolean) => void (document.body.style.cursor = pointer ? 'pointer' : '');

/** Placeholder companion: a lopsided stone-and-copper creature with a small warm-red core. */
export function Kiri({ animate, onSelect }: { animate: boolean; onSelect: () => void }) {
  const body = useRef<Group>(null);

  useFrame(({ clock }) => {
    const g = body.current;
    if (!g) return;
    const t = animate ? clock.elapsedTime : 0;
    g.position.y = Math.sin(t * 1.6) * 0.06;
    g.rotation.y = -0.35 + Math.sin(t * 0.5) * 0.18;
    g.rotation.z = Math.sin(t * 0.9) * 0.04;
  });

  useEffect(() => () => setCursor(false), []);

  return (
    <group
      position={HOME}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={() => setCursor(true)}
      onPointerOut={() => setCursor(false)}
    >
      {/* A small soft fill so the stone and copper read against the backlight. */}
      <pointLight position={[-0.5, 0.6, 1.1]} color="#ffe2c4" intensity={2.4} distance={3} decay={2} />
      {/* A larger invisible target for fingers. */}
      <mesh>
        <sphereGeometry args={[0.8, 8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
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
    </group>
  );
}

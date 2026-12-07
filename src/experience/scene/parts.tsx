/** Pieces shared by the scenes: a seeded layout, instanced rocks and trees, and a clickable hotspot. */
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshStandardMaterial, Object3D, type InstancedMesh } from 'three';
import type { Vec3 } from '../cameraStops.ts';

export interface Item {
  position: Vec3;
  scale: Vec3;
  rotation: Vec3;
}

/** Fixed seed: the composition is the same on every visit. */
export function seeded(seed: number) {
  let s = seed;
  return (min = 0, max = 1) => {
    s = (s * 16807) % 2147483647;
    return min + ((s - 1) / 2147483646) * (max - min);
  };
}

/** One white material for every instanced mesh in a scene; each mesh tints its own instances. */
export function useSharedMaterial() {
  const material = useMemo(() => new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

interface InstancesProps {
  items: Item[];
  color: string;
  shape: 'rock' | 'tree';
  material: MeshStandardMaterial;
}

export function Instances({ items, color, shape, material }: InstancesProps) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new Object3D();
    const tint = new Color(color);
    items.forEach((item, i) => {
      o.position.set(...item.position);
      o.scale.set(...item.scale);
      o.rotation.set(...item.rotation);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, tint);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [items, color, invalidate]);
  return (
    // The material is shared, so R3F must not dispose it with this mesh.
    <instancedMesh ref={mesh} args={[undefined, undefined, items.length]} material={material} dispose={null}>
      {shape === 'rock' ? <dodecahedronGeometry args={[1]} /> : <coneGeometry args={[1, 1, 6]} />}
    </instancedMesh>
  );
}

const setCursor = (pointer: boolean) => void (document.body.style.cursor = pointer ? 'pointer' : '');

interface HotspotProps {
  position?: Vec3;
  radius: number;
  onSelect: () => void;
  children: React.ReactNode;
}

/** Click or tap target, with a larger invisible sphere for fingers. The HUD has a button for the same action. */
export function Hotspot({ position, radius, onSelect, children }: HotspotProps) {
  useEffect(() => () => setCursor(false), []);
  return (
    <group
      position={position}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={() => setCursor(true)}
      onPointerOut={() => setCursor(false)}
    >
      <mesh>
        <sphereGeometry args={[radius, 8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {children}
    </group>
  );
}

import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
} from 'three';
import type { Vec3 } from '../cameraStops.ts';
import { publishAnchors, type EnvironmentAnchors } from './anchors.ts';

export type { EnvironmentAnchors };

interface Props {
  url: string;
  children: (anchors: EnvironmentAnchors) => ReactNode;
}

/**
 * The material name is the contract with tools/blender/env_bake.py:
 * BAKED_ is already lit and tone mapped (shown as is); LIT_ and FOLIAGE_ are instanced props
 * that the scene's matched lights and fog finish in the browser.
 */
function webMaterial(source: MeshStandardMaterial, anisotropy: number): Material {
  const { name, map } = source;
  if (map) {
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = anisotropy;
  }
  const common = { name, map, color: source.color };
  if (name.startsWith('BAKED_')) {
    return new MeshBasicMaterial({ ...common, color: 0xffffff, side: source.side, toneMapped: false, fog: false });
  }
  const cutout = name.startsWith('FOLIAGE_') ? { alphaTest: 0.4 } : {};
  // Distant forest cards carry their own lighting; only the haze is added here.
  if (name.startsWith('FOLIAGE_impostor')) {
    return new MeshBasicMaterial({ ...common, ...cutout, side: DoubleSide, toneMapped: false });
  }
  if (name.startsWith('LIT_signal')) return new MeshBasicMaterial({ ...common, toneMapped: false });
  return new MeshLambertMaterial({ ...common, ...cutout, side: source.side });
}

export function anchorPosition(anchors: EnvironmentAnchors, name: string): Vec3 {
  const position = anchors[name];
  if (!position) throw new Error(`Missing environment anchor: ${name}`);
  return position;
}

export function EnvironmentModel({ url, children }: Props) {
  const { scene } = useGLTF(url, false, true);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const { model, anchors, materials } = useMemo(() => {
    const model = scene.clone(true);
    model.updateMatrixWorld(true);
    const anchors: Record<string, Vec3> = {};
    const materials = new Map<Material, Material>();
    const anisotropy = gl.capabilities.getMaxAnisotropy();
    model.traverse((object) => {
      if (object.name.startsWith('anchor_') || object.name.startsWith('cam_')) {
        const point = object.getWorldPosition(new Vector3());
        anchors[object.name] = [point.x, point.y, point.z];
      }
      if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
      const source = object.material;
      let replaced = materials.get(source);
      if (!replaced) materials.set(source, (replaced = webMaterial(source, anisotropy)));
      object.material = replaced;
    });
    return { model, anchors, materials };
  }, [scene, gl]);

  useLayoutEffect(() => publishAnchors(anchors), [anchors]);
  useEffect(() => {
    invalidate();
    return () => materials.forEach((material) => material.dispose());
  }, [materials, invalidate]);

  return (
    <>
      <primitive object={model} />
      {children(anchors)}
    </>
  );
}

import { useGLTF } from '@react-three/drei';
import { useMemo, type ReactNode } from 'react';
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Vec3 } from '../cameraStops.ts';

export type EnvironmentAnchors = Readonly<Record<string, Vec3>>;

interface Props {
  url: string;
  children: (anchors: EnvironmentAnchors) => ReactNode;
}

function bakedMaterial(source: MeshStandardMaterial): MeshBasicMaterial {
  if (source.map) source.map.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({
    map: source.map,
    color: source.map ? 0xffffff : source.color,
    side: source.side,
    transparent: source.transparent,
    opacity: source.opacity,
    alphaTest: source.alphaTest,
    depthWrite: source.depthWrite,
    toneMapped: false,
  });
}

export function anchorPosition(anchors: EnvironmentAnchors, name: string): Vec3 {
  const position = anchors[name];
  if (!position) throw new Error(`Missing environment anchor: ${name}`);
  return position;
}

export function EnvironmentModel({ url, children }: Props) {
  const { scene } = useGLTF(url, false, true);
  const { bakedScene, anchors } = useMemo(() => {
    const bakedScene = scene.clone(true);
    bakedScene.updateMatrixWorld(true);
    const anchors: Record<string, Vec3> = {};
    bakedScene.traverse((object) => {
      if (object.name.startsWith('anchor_') || object.name.startsWith('cam_')) {
        const point = object.getWorldPosition(new Vector3());
        anchors[object.name] = [point.x, point.y, point.z];
      }
      if (!(object instanceof Mesh)) return;
      const replace = (material: typeof object.material) =>
        material instanceof MeshStandardMaterial ? bakedMaterial(material) : material;
      object.material = Array.isArray(object.material)
        ? object.material.map(replace)
        : replace(object.material);
    });
    return { bakedScene, anchors };
  }, [scene]);

  return (
    <>
      <primitive object={bakedScene} />
      {children(anchors)}
    </>
  );
}

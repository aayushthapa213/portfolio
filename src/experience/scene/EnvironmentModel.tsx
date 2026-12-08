import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import {
  DoubleSide,
  Box3,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import type { Vec3 } from '../cameraStops.ts';
import { publishAnchors, type EnvironmentAnchors } from './anchors.ts';

export type { EnvironmentAnchors };

export const GEM = 'LIT_signal';

interface Props {
  url: string;
  /** A little extra contrast and saturation on top of the bake (0 or absent leaves it untouched). */
  contrast?: number;
  /** One-off changes to this clone of the model, after its materials are in place. */
  prepare?: (model: Object3D) => void;
  children: (anchors: EnvironmentAnchors) => ReactNode;
}

/**
 * The material name is the contract with tools/blender/env_bake.py:
 * BAKED_ is already lit and tone mapped (shown as is); LIT_ and FOLIAGE_ are instanced props
 * that the scene's matched lights and fog finish in the browser. UNLIT_ is a flat colour for surfaces too minor to
 * bake, and GLASS_ a thin clear shell that only catches highlights.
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
  if (name.startsWith('UNLIT_')) {
    return new MeshBasicMaterial({ ...common, toneMapped: false, fog: false });
  }
  if (name.startsWith('GLASS_')) {
    const opacity = name === 'GLASS_pet' ? 0.34 : 0.1;
    return new MeshPhongMaterial({ ...common, transparent: true, opacity, shininess: 140, specular: 0xffffff, depthWrite: false });
  }
  const cutout = name.startsWith('FOLIAGE_') ? { alphaTest: 0.4 } : {};
  // Distant forest cards carry their own lighting; only the haze is added here.
  if (name.startsWith('FOLIAGE_impostor')) {
    return new MeshBasicMaterial({ ...common, ...cutout, side: DoubleSide, toneMapped: false });
  }
  if (name.startsWith('LIT_signal')) return new MeshBasicMaterial({ ...common, toneMapped: false });
  return new MeshLambertMaterial({ ...common, ...cutout, side: source.side });
}

/** An S-curve around middle grey in display space, applied before fog so the haze stays soft. */
function addContrast(material: Material, contrast: number) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `vec3 graded = pow( clamp( gl_FragColor.rgb, 0.0, 1.0 ), vec3( ${(1 + contrast * 0.4).toFixed(3)} ) );
      graded -= ${(contrast / (2 * Math.PI)).toFixed(4)} * sin( 6.2831853 * graded );
      float grey = dot( graded, vec3( 0.2126, 0.7152, 0.0722 ) );
      gl_FragColor.rgb = clamp( mix( vec3( grey ), graded, ${(1 + contrast * 0.5).toFixed(3)} ), 0.0, 1.0 );
      #include <fog_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `contrast-${contrast}`;
}

/**
 * The picture beyond the cave mouth is framed for the first shot. Side-on shots look past its edges, so the card
 * grows about its centre and mirrors the picture outwards; the part inside the original frame does not move.
 */
function widenVista(card: Mesh, grow: number) {
  const centre = new Box3().setFromObject(card).getCenter(new Vector3());
  card.position.sub(centre).multiplyScalar(grow).add(centre);
  card.scale.multiplyScalar(grow);
  const map = (card.material as MeshBasicMaterial).map;
  if (!map) return;
  map.wrapS = map.wrapT = MirroredRepeatWrapping;
  map.repeat.setScalar(grow);
  map.offset.setScalar((1 - grow) / 2);
  map.needsUpdate = true;
}

/** Applies the material contract to every mesh under `root`; returns the materials made, for disposal. */
export function applyMaterials(root: Object3D, anisotropy: number, contrast = 0): Map<Material, Material> {
  const materials = new Map<Material, Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const source = object.material;
    let replaced = materials.get(source);
    if (!replaced) {
      replaced = webMaterial(source, anisotropy);
      // The distant land carries the whole of the baked haze and needs far more of the same grade to hold its depth.
      if (contrast) addContrast(replaced, source.name === 'BAKED_valley_land' ? contrast * 3.4 : contrast);
      materials.set(source, replaced);
    }
    object.material = replaced;
  });
  return materials;
}

export function anchorPosition(anchors: EnvironmentAnchors, name: string): Vec3 {
  const position = anchors[name];
  if (!position) throw new Error(`Missing environment anchor: ${name}`);
  return position;
}

export function EnvironmentModel({ url, contrast = 0, prepare, children }: Props) {
  const { scene } = useGLTF(url, false, true);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const { model, anchors, materials } = useMemo(() => {
    const model = scene.clone(true);
    model.updateMatrixWorld(true);
    const anchors: Record<string, Vec3> = {};
    const materials = applyMaterials(model, gl.capabilities.getMaxAnisotropy(), contrast);
    model.traverse((object) => {
      if (object.name.startsWith('anchor_') || object.name.startsWith('cam_')) {
        const point = object.getWorldPosition(new Vector3());
        anchors[object.name] = [point.x, point.y, point.z];
      }
      if (!(object instanceof Mesh)) return;
      const { name } = object.material as Material;
      if (name === 'BAKED_cave_vista') widenVista(object, 1.9);
      // The plain red gem of the cave bake: the lantern takes its place.
      if (name === GEM) {
        const centre = new Box3().setFromObject(object).getCenter(new Vector3());
        anchors.anchor_gem = [centre.x, centre.y, centre.z];
      }
    });
    prepare?.(model);
    return { model, anchors, materials };
  }, [scene, gl, contrast, prepare]);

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

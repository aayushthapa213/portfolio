/** The hand-made props of tools/blender/env_props.py. Each stands on its origin; a primitive is the fallback. */
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { AdditiveBlending, Mesh, type Material } from 'three';
import type { Vec3 } from '../cameraStops.ts';
import { applyMaterials, GEM } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { softDot } from './parts.tsx';

export const propsUrl = () => `${import.meta.env.BASE_URL}models/env/props.glb`;

export type PropName = 'prop_marker' | 'prop_telescope' | 'prop_lantern' | 'prop_lantern_core';

function Model({ name, contrast }: { name: PropName; contrast: number }) {
  const { scene } = useGLTF(propsUrl(), false, true);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const { model, materials } = useMemo(() => {
    const source = scene.getObjectByName(name);
    if (!source) throw new Error(`Missing prop: ${name}`);
    const model = source.clone(true);
    return { model, materials: applyMaterials(model, gl.capabilities.getMaxAnisotropy(), contrast) };
  }, [scene, name, gl, contrast]);
  useEffect(() => {
    invalidate();
    return () => materials.forEach((material) => material.dispose());
  }, [materials, invalidate]);
  return <primitive object={model} />;
}

interface PropProps {
  name: PropName;
  position?: Vec3;
  /** The grade of the scene the prop stands in. */
  contrast?: number;
  fallback?: React.ReactNode;
}

export function Prop({ name, position, contrast = 0, fallback = null }: PropProps) {
  return (
    <ModelFallback fallback={fallback}>
      <group position={position}>
        <Model name={name} contrast={contrast} />
      </group>
    </ModelFallback>
  );
}

/** Hides the baked gem only once the lantern itself is on screen. */
function HideGem() {
  const scene = useThree((s) => s.scene);
  useGLTF(propsUrl(), false, true); // suspends with the lantern, so the gem stays until there is something to show
  useLayoutEffect(() => {
    const gems: Mesh[] = [];
    scene.traverse((o) => {
      if (o instanceof Mesh && (o.material as Material).name === GEM) gems.push(o);
    });
    gems.forEach((gem) => (gem.visible = false));
    return () => gems.forEach((gem) => (gem.visible = true));
  }, [scene]);
  return null;
}

/** The signal: a copper lantern on the cave's cairn with its red core and a faint halo. */
export function Lantern({ gem: [x, y, z] }: { gem: Vec3 }) {
  const halo = useMemo(softDot, []);
  useEffect(() => () => halo.dispose(), [halo]);
  const foot: Vec3 = [x, y - 0.27, z]; // the gem floated this far above the top stone
  return (
    <ModelFallback fallback={null}>
      <HideGem />
      <group position={foot} scale={1.1}>
        <Prop name="prop_lantern" />
        <Prop name="prop_lantern_core" />
        <sprite position={[0, 0.2, 0]} scale={0.95} raycast={() => null}>
          <spriteMaterial map={halo} color="#e5483b" transparent opacity={0.38} blending={AdditiveBlending} depthWrite={false} fog={false} />
        </sprite>
      </group>
    </ModelFallback>
  );
}

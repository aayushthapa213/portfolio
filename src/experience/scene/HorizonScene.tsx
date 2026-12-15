/**
 * Chapter 05: the baked lake of tools/blender/env_horizon.py. The water is not a reflective material: it is a flat,
 * see-through colour over a mirrored copy of the scene, which costs no extra render pass and holds from every shot.
 * A plain primitive shore stands in until, or unless, the model loads.
 */
import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import { Group, Mesh, Plane, Vector3, type Material, type MeshBasicMaterial, type Object3D } from 'three';
import { EnvironmentModel } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { modelUrl } from './registry.ts';

/** Horizon haze of the bake after tone mapping (printed by tools/blender/env_export.py). */
const BAKE_HAZE = '#a297b3';

const materialName = (object: Object3D) => (object instanceof Mesh ? (object.material as Material).name : '');

/** Cuts at the water line: the land keeps what is above it, the mirror what is below. */
const ABOVE = [new Plane(new Vector3(0, 1, 0), 0)];
const BELOW = [new Plane(new Vector3(0, -1, 0), 0)];

function addReflection(model: Object3D) {
  const mirrored = new Map<Material, Material>();
  const mirror = (object: Object3D) => {
    if (!(object instanceof Mesh)) return;
    const source = object.material as Material;
    let copy = mirrored.get(source);
    if (!copy) {
      copy = source.clone();
      copy.clippingPlanes = BELOW;
      source.addEventListener('dispose', () => copy!.dispose());
      mirrored.set(source, copy);
    }
    object.material = copy;
  };
  model.traverse((object) => {
    const name = materialName(object);
    if (!name) return;
    const material = (object as Mesh).material as MeshBasicMaterial;
    // The tree pictures were taken close to the shore's fill light and come out far paler than the slopes.
    if (name.startsWith('FOLIAGE_impostor')) material.color.setRGB(0.2, 0.19, 0.32);
    // The ground under the lake was baked in its shadow and must not show through.
    if (name === 'BAKED_horizon_shore' || name === 'BAKED_horizon_land') material.clippingPlanes = ABOVE;
    if (name === 'UNLIT_water') {
      material.transparent = true;
      material.opacity = 0.42;
      material.depthWrite = false;
    }
  });
  const land = model.clone(true);
  const sky = new Group();
  const unwanted: Object3D[] = [];
  land.traverse((object) => {
    const name = materialName(object);
    // Rocks and tufts are too small to show in the water.
    if (name === 'UNLIT_water' || name.startsWith('LIT_') || name === 'BAKED_horizon_sky') unwanted.push(object);
  });
  for (const object of unwanted) {
    if (materialName(object) === 'BAKED_horizon_sky') sky.add(object.clone());
    object.removeFromParent();
  }
  land.scale.y = -1;
  // A little inside the real dome, whose lower rim also reaches under the water.
  sky.scale.set(0.98, -0.98, 0.98);
  land.traverse(mirror);
  sky.traverse(mirror);
  model.add(land, sky);
}

const PEAKS: ReadonlyArray<[x: number, z: number, height: number, radius: number, color: string]> = [
  [-8, -90, 30, 22, '#b9a9c4'],
  [-34, -60, 15, 20, '#3c3a5c'],
  [30, -55, 17, 22, '#35355a'],
];

function PrimitiveHorizonScene() {
  return (
    <group name="horizon-stub">
      <color attach="background" args={[BAKE_HAZE]} />
      <fog attach="fog" args={[BAKE_HAZE, 30, 220]} />
      <hemisphereLight args={['#b7a6e0', '#3a3038', 1.4]} />
      <directionalLight position={[-9, 3, -5]} intensity={2.2} color="#ffb072" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -60]}>
        <planeGeometry args={[220, 110]} />
        <meshStandardMaterial color="#33405f" roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.15, 5]}>
        <boxGeometry args={[40, 0.4, 20]} />
        <meshStandardMaterial color="#5b5248" roughness={1} />
      </mesh>
      {PEAKS.map(([x, z, height, radius, color]) => (
        <mesh key={x} position={[x, height / 2 - 0.5, z]}>
          <coneGeometry args={[radius, height, 7]} />
          <meshStandardMaterial color={color} roughness={1} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Lights only the guide robot and the instanced pines, tufts and rocks; the land and water are baked. */
function BakedAtmosphere() {
  return (
    <>
      <color attach="background" args={[BAKE_HAZE]} />
      <fog attach="fog" args={[BAKE_HAZE, 40, 360]} />
      <hemisphereLight args={['#b3a4e4', '#4a3a3c', 1.5]} />
      <directionalLight position={[-8.2, 1.7, -4.2]} intensity={2.8} color="#ffac70" />
    </>
  );
}

/** Material clipping planes are off in the renderer until a scene asks for them. */
function Clipping() {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    gl.localClippingEnabled = true;
    return () => {
      gl.localClippingEnabled = false;
    };
  }, [gl]);
  return null;
}

export default function HorizonScene() {
  return (
    <ModelFallback fallback={<PrimitiveHorizonScene />}>
      <EnvironmentModel url={modelUrl('horizon')} prepare={addReflection}>{() => (
        <>
          <Clipping />
          <BakedAtmosphere />
        </>
      )}</EnvironmentModel>
    </ModelFallback>
  );
}

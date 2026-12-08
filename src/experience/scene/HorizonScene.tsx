/**
 * Chapter 05: the baked lake of tools/blender/env_horizon.py. The reflection is part of the water's texture, so
 * nothing here is reflective. A plain primitive shore stands in until, or unless, the model loads.
 */
import { EnvironmentModel } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';

export const horizonUrl = () => `${import.meta.env.BASE_URL}models/env/horizon.glb`;

/** Horizon haze of the bake after tone mapping (printed by tools/blender/env_export.py). */
const BAKE_HAZE = '#8a7894';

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

/** Lights only Kiri and the instanced pines, tufts and rocks; the land and water are baked. */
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

export default function HorizonScene() {
  return (
    <ModelFallback fallback={<PrimitiveHorizonScene />}>
      <EnvironmentModel url={horizonUrl()}>{() => <BakedAtmosphere />}</EnvironmentModel>
    </ModelFallback>
  );
}

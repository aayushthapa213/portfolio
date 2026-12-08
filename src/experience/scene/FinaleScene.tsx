/**
 * The Finale: the baked pavilion of tools/blender/env_finale.py. It holds no portrait or figure. The finale's words
 * and links are HTML (FinalePanel), so they do not depend on this model or on the canvas.
 */
import { EnvironmentModel } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';

export const finaleUrl = () => `${import.meta.env.BASE_URL}models/env/finale.glb`;

/** Horizon haze of the bake after tone mapping (printed by tools/blender/env_export.py). */
const BAKE_HAZE = '#c9b3a2';

const POSTS: ReadonlyArray<[x: number, z: number]> = [
  [-3.1, -1.8],
  [3.1, -1.8],
  [-3.1, -7],
  [3.1, -7],
];

function PrimitiveFinaleScene() {
  return (
    <group name="finale-stub">
      <color attach="background" args={[BAKE_HAZE]} />
      <fog attach="fog" args={[BAKE_HAZE, 25, 160]} />
      <hemisphereLight args={['#d6d0e8', '#6a5230', 1.5]} />
      <directionalLight position={[-8, 5, -2]} intensity={2.6} color="#ffc48a" />
      <mesh position={[0, -0.2, -2]}>
        <cylinderGeometry args={[11, 9, 0.4, 24]} />
        <meshStandardMaterial color="#7d7448" roughness={1} />
      </mesh>
      <mesh position={[0, 0.16, -4.4]}>
        <boxGeometry args={[6.8, 0.32, 5.8]} />
        <meshStandardMaterial color="#9a8a76" roughness={1} />
      </mesh>
      {POSTS.map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, 1.8, z]}>
          <boxGeometry args={[0.24, 3, 0.24]} />
          <meshStandardMaterial color="#6e4a32" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 4, -4.4]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[5.4, 1.6, 4]} />
        <meshStandardMaterial color="#4c4950" roughness={0.9} flatShading />
      </mesh>
    </group>
  );
}

/** Lights only Kiri and the instanced pines, tufts and rocks; the rest is baked. */
function BakedAtmosphere() {
  return (
    <>
      <color attach="background" args={[BAKE_HAZE]} />
      <fog attach="fog" args={[BAKE_HAZE, 30, 340]} />
      <hemisphereLight args={['#cfd2ee', '#6a5230', 2]} />
      <directionalLight position={[-7.8, 3, -2]} intensity={3.4} color="#ffc084" />
    </>
  );
}

export default function FinaleScene() {
  return (
    <ModelFallback fallback={<PrimitiveFinaleScene />}>
      <EnvironmentModel url={finaleUrl()}>{() => <BakedAtmosphere />}</EnvironmentModel>
    </ModelFallback>
  );
}

/**
 * Chapter 04: the baked chamber of tools/blender/env_chamber.py. The great ring is a pointer target with the same
 * action as its HTML button. A plain primitive chamber stands in until, or unless, the model loads.
 */
import type { Vec3 } from '../cameraStops.ts';
import { anchorPosition, EnvironmentModel } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';
import { modelUrl, type SceneProps } from './registry.ts';

const RING: Vec3 = [0, 2.05, -2.8];

function Ring({ at, onCard }: { at: Vec3; onCard: SceneProps['onCard'] }) {
  return (
    <Hotspot position={at} radius={1} onSelect={() => onCard('explorations')}>
      {null}
    </Hotspot>
  );
}

function PrimitiveChamberScene({ onCard }: Pick<SceneProps, 'onCard'>) {
  return (
    <group name="chamber-stub">
      <color attach="background" args={['#090c16']} />
      <hemisphereLight args={['#8fa8ff', '#141218', 0.9]} />
      <directionalLight position={[-3, 5, 4]} intensity={1.6} color="#f1f0ea" />
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[8, 48]} />
        <meshStandardMaterial color="#33353f" roughness={0.5} />
      </mesh>
      <mesh position={RING}>
        <torusGeometry args={[1.5, 0.1, 12, 72]} />
        <meshStandardMaterial color="#b9b6ae" roughness={0.5} />
      </mesh>
      <mesh position={RING}>
        <sphereGeometry args={[0.2, 24, 16]} />
        <meshBasicMaterial color="#ffe9c8" />
      </mesh>
      {[-3.1, 3.2].map((x) => (
        <mesh key={x} position={[x, 2, -3.8]} rotation={[0, x / 7, x / 40]}>
          <boxGeometry args={[0.7, 2.4, 0.3]} />
          <meshStandardMaterial color="#a8a6a0" roughness={0.6} />
        </mesh>
      ))}
      <Ring at={RING} onCard={onCard} />
    </group>
  );
}

/** Lights only the guide robot: the chamber is baked. */
function BakedAtmosphere() {
  return (
    <>
      <color attach="background" args={['#06070d']} />
      <hemisphereLight args={['#9db1ff', '#1b1820', 1.1]} />
      <directionalLight position={[-2, 4, 3]} intensity={2} color="#f6ead8" />
    </>
  );
}

export default function ChamberScene({ onCard }: SceneProps) {
  return (
    <ModelFallback fallback={<PrimitiveChamberScene onCard={onCard} />}>
      <EnvironmentModel url={modelUrl('chamber')}>
        {(anchors) => (
          <>
            <BakedAtmosphere />
            <Ring at={anchorPosition(anchors, 'anchor_ring')} onCard={onCard} />
          </>
        )}
      </EnvironmentModel>
    </ModelFallback>
  );
}

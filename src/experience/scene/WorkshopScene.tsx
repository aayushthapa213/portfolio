/**
 * Chapter 02: the baked workshop of tools/blender/env_workshop.py. Each station is a pointer target with the same
 * action as its HTML button. A plain primitive room stands in until, or unless, the model loads.
 */
import type { CardId, Vec3 } from '../cameraStops.ts';
import { anchorPosition, EnvironmentModel, type EnvironmentAnchors } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';
import { modelUrl, type SceneProps } from './registry.ts';

/** Where each station stands when the model is not there: the fallback camera looks at the same places. */
const STATIONS: { card: CardId; at: Vec3 }[] = [
  { card: 'web', at: [-1.7, 1.2, -3.2] },
  { card: 'data', at: [2.55, 1.5, -3.7] },
  { card: 'tools', at: [-3.5, 1.1, 0.4] },
];

function Stations({ stations, onCard }: { stations: typeof STATIONS; onCard: SceneProps['onCard'] }) {
  return (
    <>
      {stations.map(({ card, at }) => (
        <Hotspot key={card} position={at} radius={0.7} onSelect={() => onCard(card)}>
          {null}
        </Hotspot>
      ))}
    </>
  );
}

function PrimitiveWorkshopScene({ onCard }: Pick<SceneProps, 'onCard'>) {
  return (
    <group name="workshop-stub">
      <color attach="background" args={['#17110c']} />
      <hemisphereLight args={['#d9b48c', '#2a1d12', 1.1]} />
      <directionalLight position={[4, 5, 2]} intensity={1.8} color="#ffd29a" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1.5]}>
        <planeGeometry args={[8.6, 11]} />
        <meshStandardMaterial color="#5a3d28" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.85, -4]}>
        <planeGeometry args={[8.6, 3.7]} />
        <meshStandardMaterial color="#6d6256" roughness={1} />
      </mesh>
      {STATIONS.map(({ card, at: [x, y, z] }) => (
        <mesh key={card} position={[x, (y - 0.3) / 2, z]}>
          <boxGeometry args={card === 'tools' ? [0.8, y - 0.3, 2.2] : [2.4, y - 0.3, 0.85]} />
          <meshStandardMaterial color="#9a6c44" roughness={0.8} />
        </mesh>
      ))}
      <Stations stations={STATIONS} onCard={onCard} />
    </group>
  );
}

/** Lights only the guide robot: the room is baked. */
function BakedAtmosphere() {
  return (
    <>
      <color attach="background" args={['#120c08']} />
      <hemisphereLight args={['#e0b98c', '#2a1c11', 1.2]} />
      <directionalLight position={[3, 4, 3]} intensity={2.2} color="#ffd6a8" />
    </>
  );
}

function BakedStations({ anchors, onCard }: { anchors: EnvironmentAnchors; onCard: SceneProps['onCard'] }) {
  const stations = STATIONS.map(({ card }) => ({ card, at: anchorPosition(anchors, `anchor_station_${card}`) }));
  return <Stations stations={stations} onCard={onCard} />;
}

export default function WorkshopScene({ onCard }: SceneProps) {
  return (
    <ModelFallback fallback={<PrimitiveWorkshopScene onCard={onCard} />}>
      <EnvironmentModel url={modelUrl('workshop')}>
        {(anchors) => (
          <>
            <BakedAtmosphere />
            <BakedStations anchors={anchors} onCard={onCard} />
          </>
        )}
      </EnvironmentModel>
    </ModelFallback>
  );
}

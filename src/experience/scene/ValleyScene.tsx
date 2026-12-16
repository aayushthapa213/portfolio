/**
 * Chapter 01, grey-boxed: a sheltered valley whose trail climbs to an observation terrace.
 * Earth and moss colours, warm key, cool fill. The cave mouth the visitor arrives through is behind.
 */
import { useMemo } from 'react';
import type { Vec3 } from '../cameraStops.ts';
import { anchorPosition, EnvironmentModel, type EnvironmentAnchors } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Prop } from './Props.tsx';
import { Hotspot, Instances, seeded, useSharedMaterial, type Item } from './parts.tsx';
import { modelUrl, type SceneProps } from './registry.ts';
import { Sky } from './Sky.tsx';
import { GoldenSky } from './GoldenSky.tsx';

const SIGNAL = '#e5483b';
const TIMBER = '#7a5436';
const COPPER = '#b87349';
/** The small contrast lift the valley bake gets in the browser. */
const GRADE = 0.15;

function trees(): Item[] {
  const r = seeded(53);
  return Array.from({ length: 110 }, (_, i): Item => {
    const h = r(0.8, 2.4);
    return {
      position: [(i % 2 ? 1 : -1) * r(4.5, 20), h / 2, r(-34, 8)],
      scale: [h * 0.32, h, h * 0.32],
      rotation: [0, r(0, 3), 0],
    };
  });
}

function rocks(): Item[] {
  const r = seeded(91);
  const items: Item[] = Array.from({ length: 46 }, (_, i): Item => {
    const s = r(0.15, 0.7);
    return { position: [(i % 2 ? 1 : -1) * r(2.8, 9), s * 0.3, r(-20, 9)], scale: [s, s * 0.7, s], rotation: [r(0, 3), r(0, 3), r(0, 3)] };
  });
  // The cave mouth behind the arrival point.
  for (let i = 0; i < 18; i++) {
    const a = (i / 17) * Math.PI;
    const s = r(1.4, 2.2);
    items.push({ position: [Math.cos(a) * 5.4, Math.sin(a) * 5, 12], scale: [s, s, s], rotation: [r(0, 3), r(0, 3), r(0, 3)] });
  }
  return items;
}

/** [x, z, height, radius, colour] */
const RIDGES = [
  [-18, -26, 14, 11, '#4a5a3c'], [19, -28, 15, 12, '#556246'],
  [-14, -52, 24, 20, '#5b6c66'], [17, -58, 26, 21, '#66787c'], [0, -82, 30, 28, '#7a8ba5'],
] as const;

interface HandMade {
  /** Draw the Blender prop, with the primitive standing in until it loads or if it fails. */
  crafted?: boolean;
  onSelect: () => void;
}

/** A trail marker. The primitive is a timber post with a small signal cap. */
function Marker({ position, crafted, onSelect }: HandMade & { position: Vec3 }) {
  const plain = (
    <>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.11, 0.14, 1.2, 6]} />
        <meshStandardMaterial color={TIMBER} roughness={0.9} flatShading />
      </mesh>
      <mesh position={[0, 0.5, 0.02]}>
        <boxGeometry args={[0.7, 0.42, 0.1]} />
        <meshStandardMaterial color="#9a7550" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <octahedronGeometry args={[0.12]} />
        <meshStandardMaterial color={SIGNAL} emissive={SIGNAL} emissiveIntensity={1.4} />
      </mesh>
    </>
  );
  return (
    <Hotspot position={position} radius={1} onSelect={onSelect}>
      {crafted ? <Prop name="prop_marker" position={[0, -0.52, 0]} contrast={GRADE} fallback={plain} /> : plain}
    </Hotspot>
  );
}

/** A camera on a tripod, from the video-editing years. Primitives only: it is small and stands far off. */
function TripodCamera({ position, onSelect }: { position: Vec3; onSelect: () => void }) {
  return (
    <Hotspot position={position} radius={1.1} onSelect={onSelect}>
      {[0, 2.1, 4.2].map((a) => (
        <group key={a} rotation={[0, a, 0]}>
          <mesh position={[0, -0.61, 0.18]} rotation={[-0.373, 0, 0]}>
            <cylinderGeometry args={[0.028, 0.04, 0.99, 6]} />
            <meshStandardMaterial color={TIMBER} roughness={0.8} />
          </mesh>
        </group>
      ))}
      <group rotation={[0, -0.5, 0]}>
        <mesh position={[0, -0.09, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
          <meshStandardMaterial color={COPPER} roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[0.46, 0.3, 0.22]} />
          <meshStandardMaterial color="#343a40" roughness={0.55} />
        </mesh>
        <mesh position={[-0.11, 0.35, 0]}>
          <boxGeometry args={[0.16, 0.11, 0.16]} />
          <meshStandardMaterial color="#343a40" roughness={0.55} />
        </mesh>
        <mesh position={[0.06, 0.14, 0.22]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.115, 0.125, 0.24, 16]} />
          <meshStandardMaterial color={COPPER} roughness={0.35} metalness={0.6} />
        </mesh>
        <mesh position={[0.06, 0.14, 0.345]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.085, 0.085, 0.02, 16]} />
          <meshStandardMaterial color="#9fdbe6" roughness={0.15} />
        </mesh>
        <mesh position={[0.17, 0.32, 0.02]}>
          <cylinderGeometry args={[0.035, 0.035, 0.05, 10]} />
          <meshStandardMaterial color={SIGNAL} roughness={0.5} />
        </mesh>
      </group>
    </Hotspot>
  );
}

function PrimitiveValleyScene({ onCard }: Pick<SceneProps, 'onCard'>) {
  const pines = useMemo(trees, []);
  const stones = useMemo(rocks, []);
  const material = useSharedMaterial();
  return (
    <>
      <color attach="background" args={['#a9b4bd']} />
      <fog attach="fog" args={['#b7bfb4', 22, 120]} />
      <hemisphereLight args={['#8fa8d9', '#3a3220', 1.1]} />
      <directionalLight position={[-8, 10, 6]} intensity={2.4} color="#ffd29a" />
      <directionalLight position={[9, 5, -4]} intensity={0.6} color="#8fa8ff" />
      <Sky />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -40]}>
        <planeGeometry args={[200, 160]} />
        <meshStandardMaterial color="#6f7f4c" roughness={1} />
      </mesh>
      {/* The trail, then steps up to the terrace. */}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[Math.sin(i * 0.9) * 0.6, 0.02, 7 - i * 1.7]} rotation={[0, i, 0]}>
          <cylinderGeometry args={[0.55, 0.65, 0.08, 7]} />
          <meshStandardMaterial color="#9a8c74" roughness={1} flatShading />
        </mesh>
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[0, (i + 1) * 0.15, -7 - i * 0.55]}>
          <boxGeometry args={[2.4, (i + 1) * 0.3, 0.55]} />
          <meshStandardMaterial color="#8d7d62" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 0.95, -13.3]}>
        <cylinderGeometry args={[3.6, 4.2, 1.9, 9]} />
        <meshStandardMaterial color="#857a68" roughness={1} flatShading />
      </mesh>
      {/* A low timber rail along the far edge. */}
      <mesh position={[0, 2.55, -15.6]}>
        <boxGeometry args={[3.6, 0.08, 0.08]} />
        <meshStandardMaterial color={TIMBER} roughness={0.9} />
      </mesh>
      {[-1.7, 0, 1.7].map((x) => (
        <mesh key={x} position={[x, 2.22, -15.6]}>
          <boxGeometry args={[0.09, 0.66, 0.09]} />
          <meshStandardMaterial color={TIMBER} roughness={0.9} />
        </mesh>
      ))}

      <Marker position={[-1.7, 0.5, 1.2]} onSelect={() => onCard('origin')} />
      <Marker position={[1.8, 0.5, -1.8]} onSelect={() => onCard('education')} />
      <TripodCamera position={[0.2, 3.1, -13]} onSelect={() => onCard('interests')} />

      <Instances items={pines} color="#3c5434" shape="tree" material={material} />
      <Instances items={stones} color="#5d574c" shape="rock" material={material} />

      {RIDGES.map(([x, z, height, radius, color]) => (
        <mesh key={`${x}:${z}`} position={[x, height / 2 - 0.5, z]} rotation={[0, x, 0]}>
          <coneGeometry args={[radius, height, 7]} />
          <meshStandardMaterial color={color} roughness={1} flatShading />
        </mesh>
      ))}
    </>
  );
}

/** Lights only the guide robot and the loose props; the sun matches the bake, the fog the baked horizon haze. */
function BakedAtmosphere() {
  return (
    <>
      <GoldenSky />
      <hemisphereLight args={['#c4d2ea', '#6a5636', 2.1]} />
      <directionalLight position={[7.6, 3.7, 5]} intensity={3.4} color="#ffd0a0" />
    </>
  );
}

function BakedInteractions({ anchors, onCard }: { anchors: EnvironmentAnchors; onCard: SceneProps['onCard'] }) {
  const first = anchorPosition(anchors, 'anchor_trail_1');
  const second = anchorPosition(anchors, 'anchor_trail_2');
  const terrace = anchorPosition(anchors, 'anchor_terrace');
  return (
    <>
      <Marker crafted position={[first[0], first[1] + 0.5, first[2]]} onSelect={() => onCard('origin')} />
      <Marker crafted position={[second[0], second[1] + 0.5, second[2]]} onSelect={() => onCard('education')} />
      <TripodCamera position={[terrace[0] + 0.7, terrace[1] + 1.1, terrace[2]]} onSelect={() => onCard('interests')} />
    </>
  );
}

export default function ValleyScene({ onCard }: SceneProps) {
  return (
    <ModelFallback fallback={<PrimitiveValleyScene onCard={onCard} />}>
      <EnvironmentModel url={modelUrl('valley')} contrast={GRADE}>
        {(anchors) => (
          <>
            <BakedAtmosphere />
            <BakedInteractions anchors={anchors} onCard={onCard} />
          </>
        )}
      </EnvironmentModel>
    </ModelFallback>
  );
}

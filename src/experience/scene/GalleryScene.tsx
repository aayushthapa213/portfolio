/**
 * Chapter 03: the baked exhibition hall of tools/blender/env_gallery.py, one bay per project. Every bay is a pointer
 * target with the same action as its HTML button. The plain primitive hall stands in until, or unless, the model loads.
 */
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, DataTexture, DoubleSide, Quaternion, Vector3 } from 'three';
import { EXHIBITS, STOPS, type Vec3 } from '../cameraStops.ts';
import { anchorPosition, EnvironmentModel, type EnvironmentAnchors } from './EnvironmentModel.tsx';
import { ModelFallback } from './ModelFallback.tsx';
import { Hotspot } from './parts.tsx';
import { galleryUrl, type SceneProps } from './registry.ts';

/** Top of each plinth when the model is not there: the fallback camera looks at the same bays. */
const PLINTHS = EXHIBITS.map(({ slug }): { slug: string; at: Vec3 } => {
  const [x, , z] = STOPS.find((s) => s.exhibit === slug)!.target;
  return { slug, at: [Math.sign(x) * 2.75, 0.86, z] };
});

type Bay = (typeof PLINTHS)[number];
type BayProps = Pick<SceneProps, 'highlight' | 'onHighlight' | 'onOpen'> & { bays: Bay[] };

/** A soft round falloff for the pool of light on a plinth. */
function poolTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const d = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) / (size / 2);
    data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d) ** 1.5)], i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
}

/**
 * The turned-up spotlight: an additive cone from the lamp and a pool on the plinth. No real light, which would cost
 * every lit fragment and leave the baked surfaces untouched anyway.
 */
function Spotlight({ at: [x, y, z] }: { at: Vec3 }) {
  const pool = useMemo(poolTexture, []);
  useEffect(() => () => pool.dispose(), [pool]);
  // The baked lamp hangs up and towards the aisle, a little nearer the entrance.
  const cone = useMemo(() => {
    const foot = new Vector3(x, y, z);
    const lamp = new Vector3(x - Math.sign(x) * 1.8, y + 2.86, z + 0.75);
    const axis = lamp.clone().sub(foot);
    return {
      length: axis.length(),
      middle: foot.add(lamp).multiplyScalar(0.5),
      turn: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()),
    };
  }, [x, y, z]);
  return (
    <group>
      <mesh position={cone.middle} quaternion={cone.turn} raycast={() => null}>
        <cylinderGeometry args={[0.09, 0.72, cone.length, 32, 1, true]} />
        <meshBasicMaterial color="#ffc98a" transparent opacity={0.055} blending={AdditiveBlending} depthWrite={false} side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[x, y + 0.012, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[1.7, 1.5]} />
        <meshBasicMaterial map={pool} color="#ffc98a" transparent opacity={0.4} blending={AdditiveBlending} depthWrite={false} fog={false} />
      </mesh>
    </group>
  );
}

function Bays({ bays, highlight, onHighlight, onOpen }: BayProps) {
  return (
    <>
      {bays.map(({ slug, at: [x, y, z] }) => (
        <group key={slug} onPointerOver={() => onHighlight(slug)} onPointerOut={() => onHighlight(null)}>
          <Hotspot position={[x, y + 0.35, z]} radius={0.7} onSelect={() => onOpen(slug)}>
            {null}
          </Hotspot>
        </group>
      ))}
      {bays.filter((b) => b.slug === highlight).map((b) => <Spotlight key={b.slug} at={b.at} />)}
    </>
  );
}

function PrimitiveGalleryScene(props: Omit<BayProps, 'bays'>) {
  return (
    <group name="gallery-stub">
      <color attach="background" args={['#0d1422']} />
      <hemisphereLight args={['#8fa8d9', '#1a1712', 0.9]} />
      <directionalLight position={[3, 6, 4]} intensity={1.8} color="#ffd29a" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -6]}>
        <planeGeometry args={[8.6, 30]} />
        <meshStandardMaterial color="#3a3430" roughness={0.9} />
      </mesh>
      {[-4.3, 4.3].map((x) => (
        <mesh key={x} position={[x, 2, -6]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <planeGeometry args={[30, 4]} />
          <meshStandardMaterial color="#232c40" roughness={1} />
        </mesh>
      ))}
      {PLINTHS.map(({ slug, at: [x, y, z] }) => (
        <group key={slug} position={[x, 0, z]}>
          <mesh position={[0, y / 2, 0]}>
            <boxGeometry args={[1.2, y, 0.95]} />
            <meshStandardMaterial color="#8b8a86" roughness={0.8} />
          </mesh>
          <mesh position={[0, y + 0.2, 0]} rotation={[0.4, 0.6, 0]}>
            <boxGeometry args={[0.32, 0.32, 0.32]} />
            <meshStandardMaterial color="#c9c4b8" roughness={0.35} metalness={0.4} flatShading />
          </mesh>
        </group>
      ))}
      <Bays bays={PLINTHS} {...props} />
    </group>
  );
}

/** Lights only Kiri and the glass: everything else in the hall is baked. */
function BakedAtmosphere() {
  return (
    <>
      <color attach="background" args={['#0c0907']} />
      <hemisphereLight args={['#d9b48c', '#241a12', 1.2]} />
      <directionalLight position={[1.5, 5, 4]} intensity={2.2} color="#ffd6a8" />
    </>
  );
}

function BakedBays({ anchors, ...props }: Omit<BayProps, 'bays'> & { anchors: EnvironmentAnchors }) {
  const bays = EXHIBITS.map(({ slug }) => ({ slug, at: anchorPosition(anchors, `anchor_exhibit_${slug}`) }));
  return <Bays bays={bays} {...props} />;
}

export default function GalleryScene({ highlight, onHighlight, onOpen }: SceneProps) {
  const props = { highlight, onHighlight, onOpen };
  return (
    <ModelFallback fallback={<PrimitiveGalleryScene {...props} />}>
      <EnvironmentModel url={galleryUrl()}>
        {(anchors) => (
          <>
            <BakedAtmosphere />
            <BakedBays anchors={anchors} {...props} />
          </>
        )}
      </EnvironmentModel>
    </ModelFallback>
  );
}

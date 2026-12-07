/**
 * The Entrance, grey-boxed from primitives: a dark cavern mouth framing a hazy sunlit valley.
 * Warm key from the valley, cool fill from the cave, a faint rim, light fog. One red beacon.
 * R3F disposes the geometries and materials declared in JSX when the scene unmounts.
 */
import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { BackSide, Color, Float32BufferAttribute, Object3D, SphereGeometry, type InstancedMesh } from 'three';

const HAZE = '#a9b4bd';
const SIGNAL = '#e5483b';

interface Item {
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
}

/** Fixed seed: the composition is the same on every visit. */
function seeded(seed: number) {
  let s = seed;
  return (min = 0, max = 1) => {
    s = (s * 16807) % 2147483647;
    return min + ((s - 1) / 2147483646) * (max - min);
  };
}

function caveRocks(): Item[] {
  const r = seeded(7);
  const spin = (): Item['rotation'] => [r(0, 3), r(0, 3), r(0, 3)];
  const items: Item[] = [];
  // Rings around the opening: [multiple of a 5.6 x 5 arch, depth, rock count, rock size].
  for (const [ring, z, count, size] of [
    [1.12, 0, 22, 1.25], [1.45, 0.4, 24, 1.9], [1.95, 0.2, 24, 2.8], [2.6, -0.2, 26, 3.8],
    [1.38, 3.5, 18, 1.8], [1.55, 7, 18, 2.1], [1.7, 11, 16, 2.4],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const a = -0.15 + (i / (count - 1)) * (Math.PI + 0.3);
      const s = size * r(0.75, 1.2);
      items.push({
        position: [Math.cos(a) * 5.6 * ring + r(-0.4, 0.4), Math.sin(a) * 5 * ring + r(-0.3, 0.4), z + r(-0.6, 0.6)],
        scale: [s, s * r(0.7, 1.15), s * r(0.7, 1)],
        rotation: spin(),
      });
    }
  }
  // Rubble at the foot of both jambs.
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1;
    const s = r(0.15, 0.6);
    items.push({ position: [side * r(3.4, 5.6), s * 0.4, r(-1, 6)], scale: [s, s * 0.7, s], rotation: spin() });
  }
  return items;
}

function valleyTrees(): Item[] {
  const r = seeded(31);
  return Array.from({ length: 90 }, (_, i): Item => {
    const h = r(0.7, 1.7);
    return {
      position: [(i % 2 ? 1 : -1) * r(4, 22), h / 2, r(-48, -9)],
      scale: [h * 0.35, h, h * 0.35],
      rotation: [0, r(0, 3), 0],
    };
  });
}

function Instances({ items, color, shape }: { items: Item[]; color: string; shape: 'rock' | 'tree' }) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new Object3D();
    items.forEach((item, i) => {
      o.position.set(...item.position);
      o.scale.set(...item.scale);
      o.rotation.set(...item.rotation);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [items, invalidate]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, items.length]}>
      {shape === 'rock' ? <dodecahedronGeometry args={[1]} /> : <coneGeometry args={[1, 1, 6]} />}
      <meshStandardMaterial color={color} roughness={0.95} flatShading />
    </instancedMesh>
  );
}

/** Gradient sky: warm at the horizon, cool overhead. */
function Sky() {
  const geometry = useMemo(() => {
    const g = new SphereGeometry(180, 24, 16);
    const horizon = new Color('#f3d3a4');
    const zenith = new Color('#4d6f9e');
    const c = new Color();
    const position = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < position.count; i++) {
      c.lerpColors(horizon, zenith, Math.min(1, Math.max(0, position.getY(i) / 75)));
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  }, []);
  // Built by hand, so disposed by hand.
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}

/** [x, z, height, radius, colour]: three layers that leave a V open down the middle. */
const RIDGES = [
  [-17, -30, 11, 12, '#4f6150'], [18, -34, 13, 13, '#55664f'],
  [-30, -52, 22, 21, '#586b74'], [27, -58, 24, 22, '#5d7078'], [4, -80, 14, 24, '#71849a'],
  [-20, -90, 36, 30, '#7a8ba5'], [34, -95, 32, 30, '#8191aa'],
] as const;

/** [height, radius, thickness] of the cairn stones under the beacon. */
const CAIRN = [[0.2, 0.62, 0.4], [0.56, 0.46, 0.32], [0.86, 0.32, 0.26]] as const;

export function PrologueScene() {
  const rocks = useMemo(caveRocks, []);
  const trees = useMemo(valleyTrees, []);
  return (
    <>
      <color attach="background" args={['#080b12']} />
      <fog attach="fog" args={[HAZE, 16, 130]} />

      {/* Cool fill, warm low key from the valley, restrained rim from the side. */}
      <hemisphereLight args={['#7d98c9', '#1a1712', 0.75]} />
      <directionalLight position={[-9, 8, -10]} intensity={2.6} color="#ffd29a" />
      <directionalLight position={[4, 4, 10]} intensity={0.55} color="#8fa8ff" />
      <directionalLight position={[10, 3, -3]} intensity={0.5} color="#ffb78a" />

      <Sky />
      <mesh position={[-9, 17, -120]}>
        <circleGeometry args={[5, 32]} />
        <meshBasicMaterial color="#fff0cf" fog={false} />
      </mesh>

      {/* Cave floor, then the valley meadow beyond the threshold. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 7]}>
        <planeGeometry args={[30, 18]} />
        <meshStandardMaterial color="#2c2e35" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -72]}>
        <planeGeometry args={[220, 140]} />
        <meshStandardMaterial color="#6f7f4c" roughness={1} />
      </mesh>
      {/* Stepping stones lead the eye from the cave into the valley. */}
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[Math.sin(i * 0.8) * 1.1 - 0.4, 0.02, 4 - i * 2.4]} rotation={[0, i, 0]}>
          <cylinderGeometry args={[0.55, 0.65, 0.08, 7]} />
          <meshStandardMaterial color="#9a8c74" roughness={1} flatShading />
        </mesh>
      ))}

      <Instances items={rocks} color="#3a3e4a" shape="rock" />
      <Instances items={trees} color="#31462f" shape="tree" />

      {RIDGES.map(([x, z, height, radius, color]) => (
        <mesh key={`${x}:${z}`} position={[x, height / 2 - 0.5, z]} rotation={[0, x, 0]}>
          <coneGeometry args={[radius, height, 7]} />
          <meshStandardMaterial color={color} roughness={1} flatShading />
        </mesh>
      ))}

      {/* The beacon: a small cairn holding the one signal light. */}
      <group position={[2.4, 0, -2.6]}>
        {CAIRN.map(([y, radius, thickness], i) => (
          <mesh key={y} position={[0, y, 0]} rotation={[0, i * 1.3, 0]}>
            <cylinderGeometry args={[radius * 0.75, radius, thickness, 6]} />
            <meshStandardMaterial color="#6b6a68" roughness={0.95} flatShading />
          </mesh>
        ))}
        <mesh position={[0, 1.35, 0]}>
          <octahedronGeometry args={[0.2]} />
          <meshStandardMaterial color={SIGNAL} emissive={SIGNAL} emissiveIntensity={2.2} fog={false} />
        </mesh>
        <pointLight position={[0, 1.4, 0]} color={SIGNAL} intensity={5} distance={6} decay={2} />
      </group>
    </>
  );
}

/**
 * The village itself: town.glb from Track W, at the resolution this tier can hold. Until that file exists (or if it
 * fails) a plain ground with the layout's paths and walls is drawn, so the world is always walkable.
 */
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Component, useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { DoubleSide, type InstancedMesh, type Mesh, type Object3D } from 'three';
import type { Tier } from '../contracts.ts';
import { useUi, type Runtime } from '../runtime.ts';

export const townUrl = (tier: Tier) => `${import.meta.env.BASE_URL}models/env/town${tier === 1 ? '@1024' : ''}.glb`;

function Model({ rt, tier, onReady }: { rt: Runtime; tier: Tier; onReady: () => void }) {
  const { scene } = useGLTF(townUrl(tier), false, true);
  const vegetation = useUi((s) => s.effects?.vegetation ?? 1);
  useLayoutEffect(() => {
    const collider = scene.getObjectByName('COLLIDER_ground') ?? null;
    if (collider) {
      collider.visible = false;
      // It is only ever raycast, and must be found whichever way its faces were exported.
      collider.traverse((o) => {
        const material = (o as Mesh).material;
        if (material && !Array.isArray(material)) material.side = DoubleSide;
      });
    }
    scene.updateMatrixWorld(true);
    rt.ground = collider;
    const terrain: Object3D[] = [];
    scene.traverse((o) => {
      if ((o as Mesh).isMesh && /COLLIDER_ground|earth|terrain|hill/i.test(o.name)) terrain.push(o);
    });
    rt.terrain = terrain;
    onReady();
    return () => {
      rt.ground = null;
      rt.terrain = [];
    };
  }, [scene, rt, onReady]);
  useEffect(() => {
    scene.traverse((o: Object3D) => {
      const mesh = o as InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      mesh.userData.fullCount ??= mesh.count;
      mesh.count = Math.ceil((mesh.userData.fullCount as number) * vegetation);
    });
  }, [scene, vegetation]);
  return <primitive object={scene} />;
}

function Greybox({ rt, onReady }: { rt: Runtime; onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    onReady();
    invalidate();
  }, [onReady, invalidate]);
  const { layout } = rt;
  const strips = useMemo(
    () =>
      layout.paths.flatMap((path) =>
        path.points.slice(1).map((b, i) => {
          const a = path.points[i]!;
          return { key: `${path.id}:${i}`, x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, length: Math.hypot(b[0] - a[0], b[2] - a[2]), yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) };
        }),
      ),
    [layout],
  );
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, layout.spawn.position[1], 0]}>
        <planeGeometry args={[layout.size[0] + 160, layout.size[1] + 160]} />
        <meshStandardMaterial color="#8d9a58" roughness={0.95} />
      </mesh>
      {strips.map((s) => (
        <mesh key={s.key} position={[s.x, layout.spawn.position[1] + 0.02, s.z]} rotation={[0, s.yaw, 0]}>
          <boxGeometry args={[2.2, 0.04, s.length + 1.6]} />
          <meshStandardMaterial color="#c9a878" roughness={0.95} />
        </mesh>
      ))}
      {layout.walls.map(([x1, z1, x2, z2], i) => (
        <mesh key={i} position={[(x1 + x2) / 2, layout.spawn.position[1] + 0.35, (z1 + z2) / 2]} rotation={[0, Math.atan2(x2 - x1, z2 - z1), 0]}>
          <boxGeometry args={[0.35, 0.7, Math.hypot(x2 - x1, z2 - z1)]} />
          <meshStandardMaterial color="#9b8b76" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/** Shows the fallback only if the model fails. While it is loading nothing else may mount, or both files download. */
class IfItFails extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function Town({ rt, tier, onReady }: { rt: Runtime; tier: Tier; onReady: () => void }) {
  const full = (
    <IfItFails fallback={<Greybox rt={rt} onReady={onReady} />}>
      <Model rt={rt} tier={2} onReady={onReady} />
    </IfItFails>
  );
  if (tier === 2) return full;
  // Without the phone-sized export, the full town is still far better than no town.
  return (
    <IfItFails fallback={full}>
      <Model rt={rt} tier={1} onReady={onReady} />
    </IfItFails>
  );
}

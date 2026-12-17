/**
 * The village itself: town.glb from Track W. Both tiers open on the phone-sized export, which is half the bytes; a
 * desktop then fetches the full one behind the running view and swaps it in. Each file's shaders are compiled before
 * it is shown, so neither arrival freezes the picture. If no file loads, a plain ground with the layout's paths and
 * walls is drawn, so the world is always walkable.
 */
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { DoubleSide, HalfFloatType, WebGLRenderTarget, type Camera, type InstancedMesh, type Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { Tier } from '../contracts.ts';
import { ui, useUi, type Runtime } from '../runtime.ts';
import { dressSurfaces } from './surfaces.ts';

export const townUrl = (tier: Tier) => `${import.meta.env.BASE_URL}models/env/town${tier === 1 ? '@1024' : ''}.glb`;

/** A driver that never answers must not keep the visitor behind the veil. */
const COMPILE_LIMIT_MS = 8000;

/** Compiles what `object` needs to be drawn in `scene`, off the main thread where the browser can. */
export async function precompile(gl: WebGLRenderer, object: Object3D, camera: Camera, scene: Scene): Promise<void> {
  if (typeof gl.compileAsync !== 'function') return;
  // A program depends on what it draws into: with the film look on, that is a half-float target, not the canvas.
  const target = ui.getState().effects?.composer ? new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }) : null;
  const previous = gl.getRenderTarget();
  let done: Promise<unknown>;
  try {
    if (target) gl.setRenderTarget(target);
    done = gl.compileAsync(object, camera, scene);
  } finally {
    gl.setRenderTarget(previous);
  }
  try {
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, COMPILE_LIMIT_MS))]);
  } catch {
    /* it will compile on first draw instead */
  } finally {
    target?.dispose();
  }
}

function Model({ rt, url, onReady }: { rt: Runtime; url: string; onReady: () => void }) {
  const { scene } = useGLTF(url, false, true);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const root = useThree((s) => s.scene);
  const [compiled, setCompiled] = useState<Object3D | null>(null);
  const vegetation = useUi((s) => s.effects?.vegetation ?? 1);
  useEffect(() => {
    let live = true;
    dressSurfaces(scene);
    void precompile(gl, scene, camera, root).then(() => live && setCompiled(scene));
    return () => {
      live = false;
    };
  }, [scene, gl, camera, root]);
  const shown = compiled === scene;
  useLayoutEffect(() => {
    if (!shown) return;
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
      // The other export may already have taken over.
      if (rt.ground === collider) {
        rt.ground = null;
        rt.terrain = [];
      }
    };
  }, [shown, scene, rt, onReady]);
  useEffect(() => {
    scene.traverse((o: Object3D) => {
      const mesh = o as InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      mesh.userData.fullCount ??= mesh.count;
      mesh.count = Math.ceil((mesh.userData.fullCount as number) * vegetation);
    });
  }, [scene, vegetation]);
  return shown ? <primitive object={scene} /> : null;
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

/**
 * `onReady` fires when there is a village to stand in. `upgrade` says the page has nothing more urgent to download, so
 * a desktop may start on the full export.
 */
export function Town({ rt, tier, upgrade, onReady }: { rt: Runtime; tier: Tier; upgrade: boolean; onReady: () => void }) {
  const [full, setFull] = useState(false);
  // Dropping to the light tier after the swap brings the light town back.
  if (full && tier !== 2) setFull(false);
  const onFull = useMemo(
    () => () => {
      setFull(true);
      onReady();
    },
    [onReady],
  );
  const greybox = <Greybox rt={rt} onReady={onReady} />;
  const big = (fallback: ReactNode, ready: () => void) => (
    <IfItFails fallback={fallback}>
      <Suspense fallback={null}>
        <Model rt={rt} url={townUrl(2)} onReady={ready} />
      </Suspense>
    </IfItFails>
  );
  return (
    <>
      {!full && (
        // Without the phone-sized export, the full town is still far better than no town.
        <IfItFails fallback={big(greybox, onReady)}>
          <Suspense fallback={null}>
            <Model rt={rt} url={townUrl(1)} onReady={onReady} />
          </Suspense>
        </IfItFails>
      )}
      {/* If the full export never arrives, the light one simply stays. */}
      {tier === 2 && upgrade && big(null, onFull)}
    </>
  );
}

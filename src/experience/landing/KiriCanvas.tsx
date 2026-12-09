/** The live Kiri. Lazy chunk: three, R3F and drei are never part of the initial graph. */
import { useGLTF } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AnimationMixer, Box3, Euler, MathUtils, Quaternion, Vector3, type Object3D } from 'three';
import { experienceStore } from '../../stores/experienceStore.ts';
import { look, trackPointer } from './lookTarget.ts';

const url = () => `${import.meta.env.BASE_URL}models/kiri.glb`;
const MAX = MathUtils.degToRad(25);
const HEIGHT = 1.5;

interface GazeState {
  last: Quaternion | null;
  inverse: Quaternion;
}
const PARENT = new Quaternion();
const LOCAL = new Quaternion();
const newGaze = (): GazeState => ({ last: null, inverse: new Quaternion() });

/**
 * Adds the gaze on top of the animated pose. The mixer only rewrites a bone when its animated value changes, so the
 * previous offset is taken off first, unless the mixer has just written a fresh pose.
 */
function gaze(bone: Object3D, st: GazeState, offset: Quaternion) {
  if (st.last && bone.quaternion.equals(st.last)) bone.quaternion.premultiply(st.inverse);
  // The offset is a turn in the scene's own axes; the rig's bones have their own, so it is carried into the parent's frame.
  bone.parent?.getWorldQuaternion(PARENT);
  LOCAL.copy(PARENT).invert().multiply(offset).multiply(PARENT);
  st.inverse.copy(LOCAL).invert();
  bone.quaternion.premultiply(LOCAL);
  st.last = (st.last ?? new Quaternion()).copy(bone.quaternion);
}

function Kiri({ onFrame }: { onFrame: () => void }) {
  const { scene, animations } = useGLTF(url(), false, true);
  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const bones = useMemo(
    () => ({ head: scene.getObjectByName('head') as Object3D | undefined, body: scene.getObjectByName('body') as Object3D | undefined }),
    [scene],
  );
  const fit = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const scale = size.y > 0 ? HEIGHT / size.y : 1;
    return { scale, y: -box.min.y * scale - HEIGHT / 2 };
  }, [scene]);
  const cur = useRef({ x: 0, y: 0 });
  const q = useMemo(() => new Quaternion(), []);
  const e = useMemo(() => new Euler(), []);
  const first = useRef(true);
  const state = useMemo(() => ({ head: newGaze(), body: newGaze() }), []);

  useEffect(() => {
    const idle = animations.find((c) => c.name === 'Idle');
    if (idle) mixer.clipAction(idle).play();
    return () => void mixer.stopAllAction();
  }, [mixer, animations]);

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1);
    mixer.update(dt);
    const now = performance.now();
    let tx = look.x;
    let ty = look.y;
    // Idle sway when nobody has moved a pointer for a while; a touch holds its target briefly, then lets go.
    if (!look.active || now - look.last > 2500) {
      const t = now / 1000;
      tx = Math.sin(t * 0.45) * 0.35;
      ty = Math.sin(t * 0.3) * 0.12;
    }
    cur.current.x = MathUtils.damp(cur.current.x, tx, 5, dt);
    cur.current.y = MathUtils.damp(cur.current.y, ty, 5, dt);
    const yaw = cur.current.x * MAX;
    const pitch = cur.current.y * MAX * 0.6;
    if (bones.head) gaze(bones.head, state.head, q.setFromEuler(e.set(pitch, yaw * 0.7, 0)));
    if (bones.body) gaze(bones.body, state.body, q.setFromEuler(e.set(0, yaw * 0.3, 0)));
    if (first.current) {
      first.current = false;
      onFrame();
    }
  });

  return (
    <group scale={fit.scale} position={[0, fit.y, 0]} dispose={null}>
      <primitive object={scene} />
    </group>
  );
}

/** Frames are asked for by a rAF loop that runs only while the stage is on screen and the tab is visible. */
function Driver({ host }: { host: HTMLElement }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let visible = true;
    let raf = 0;
    const loop = () => {
      if (visible && !document.hidden) invalidate();
      raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([en]) => void (visible = !!en?.isIntersecting));
    io.observe(host);
    raf = requestAnimationFrame(loop);
    const stop = trackPointer();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      stop();
    };
  }, [host, invalidate]);
  return null;
}

export default function KiriCanvas({ host, onReady, onLost }: { host: HTMLElement; onReady: () => void; onLost: () => void }) {
  const high = experienceStore.getState().quality === 'high';
  return (
    <Canvas
      frameloop="demand"
      dpr={high ? [1, 2] : [1, 1.25]}
      gl={{ alpha: true, antialias: high, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0.05, 4.2], fov: 30 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener('webglcontextlost', (ev) => {
          ev.preventDefault();
          onLost();
        });
      }}
      aria-hidden="true"
    >
      <ambientLight intensity={0.85} color="#ffe9d2" />
      {/* A warm key from the front left and a stronger amber rim from behind, so Kiri keeps an edge of light on dark ground. */}
      <directionalLight position={[-2.5, 2.5, 3]} intensity={2} color="#ffd9b0" />
      <directionalLight position={[3, 1.5, -2.5]} intensity={3.2} color="#ff9a4a" />
      <directionalLight position={[-3, 0.5, -2]} intensity={1.4} color="#ff8a50" />
      <pointLight position={[0.4, 0.2, 2]} intensity={2.4} color="#ffc99a" distance={6} />
      <Kiri onFrame={onReady} />
      <Driver host={host} />
    </Canvas>
  );
}

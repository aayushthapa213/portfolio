/** The live robot. Lazy chunk: three, R3F and drei are never part of the initial graph. */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { MathUtils, type Group } from 'three';
import { RobotModel } from '../robot/RobotModel.tsx';
import { useRobot } from '../../stores/robotStore.ts';
import { experienceStore } from '../../stores/experienceStore.ts';
import { look, trackPointer } from './lookTarget.ts';

const MAX = MathUtils.degToRad(25);

/** A gentle turn of the whole robot toward the pointer, or an idle sway when nobody is moving one. */
function Robot({ onFrame }: { onFrame: () => void }) {
  const turn = useRef<Group>(null);
  const cur = useRef(0);
  const first = useRef(true);
  const state = useRobot((s) => s.state);
  const animate = !experienceStore.getState().reducedMotion;
  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1);
    const now = performance.now();
    let tx = look.x;
    if (!look.active || now - look.last > 2500) tx = Math.sin(now / 1000 * 0.45) * 0.35;
    cur.current = MathUtils.damp(cur.current, tx, 5, dt);
    if (turn.current) turn.current.rotation.y = cur.current * MAX * (animate ? 1 : 0);
    if (first.current) {
      first.current = false;
      onFrame();
    }
  });
  return (
    <group ref={turn} position={[0, -0.05, 0]} scale={1.18}>
      <RobotModel animate={animate} state={state} />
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

export default function RobotCanvas({ host, onReady, onLost }: { host: HTMLElement; onReady: () => void; onLost: () => void }) {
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
      <ambientLight intensity={1.15} color="#fff4e6" />
      <directionalLight position={[-2.5, 2.5, 3]} intensity={2.4} color="#fff1dd" />
      <directionalLight position={[3, 1.5, -2.5]} intensity={1.6} color="#ffd9b0" />
      <pointLight position={[0.4, 0.2, 2]} intensity={1.2} color="#ffe8d0" distance={6} />
      <Robot onFrame={onReady} />
      <Driver host={host} />
    </Canvas>
  );
}

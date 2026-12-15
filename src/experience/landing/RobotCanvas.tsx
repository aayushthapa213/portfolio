/**
 * The live robot on the hero. Lazy chunk: three, R3F and drei are never part of the initial graph.
 * The canvas covers the whole hero (it never takes a click), and the robot flies across it: in from off-screen,
 * to two or three spots, then settles in the stage frame and points at Explore. On Explore it flies at the camera.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MathUtils, type Group } from 'three';
import { attitude, bob, HERO_ROAM, OFFSCREEN, Plan, stepBody, thrustFor, type Body } from '../robot/flight.ts';
import { RobotModel } from '../robot/RobotModel.tsx';
import { activeRobot } from '../robot/adapters.ts';
import { experienceStore } from '../../stores/experienceStore.ts';
import { landingStore } from '../../features/landing/landingStore.ts';
import { robotStore, useRobot } from '../../stores/robotStore.ts';
import { look, trackPointer } from './lookTarget.ts';

const FOV = 30;
const DIST = 7;
/** Visible height of the canvas at the robot's plane. */
const VIEW_H = 2 * Math.tan(MathUtils.degToRad(FOV / 2)) * DIST;
/** Where the model's visual centre sits above its origin, as a share of its height. */
const CENTRE = 0.195 / 1.15;

interface Anchor {
  x: number;
  y: number;
  /** The robot's height in canvas heights while settled. */
  h: number;
}

/** The stage frame's centre and size in canvas coordinates. */
function readAnchor(host: HTMLElement, frame: HTMLElement): Anchor {
  const c = host.getBoundingClientRect();
  const f = frame.getBoundingClientRect();
  const x = ((f.left + f.width / 2 - c.left) / c.width) * 2 - 1;
  const y = -(((f.top + f.height * 0.56 - c.top) / c.height) * 2 - 1);
  return { x, y, h: Math.min(0.5, (f.height * 0.62) / c.height) };
}

function Flyer({ host, frame, onFrame }: { host: HTMLElement; frame: HTMLElement; onFrame: () => void }) {
  const aspect = useThree((s) => s.size.width / s.size.height);
  const root = useRef<Group>(null);
  const turn = useRef<Group>(null);
  const first = useRef(true);
  const thrust = useRef(0.35);
  const animate = !experienceStore.getState().reducedMotion;
  const state = useRobot((s) => s.state);
  const anchor = useRef<Anchor>({ x: 0.5, y: 0, h: 0.4 });
  const body = useMemo<Body>(() => ({ x: OFFSCREEN.x, y: OFFSCREEN.y, vx: 0, vy: 0 }), []);
  const plan = useRef<Plan | null>(null);
  const settled = useRef(false);
  const dive = useRef(0);
  const yaw = useRef(0);

  useEffect(() => {
    const measure = () => {
      anchor.current = readAnchor(host, frame);
      const a = anchor.current;
      plan.current = new Plan([OFFSCREEN, ...HERO_ROAM, { x: a.x, y: a.y, hold: 0 }]);
      if (!animate) {
        body.x = a.x;
        body.y = a.y;
        settled.current = true;
      }
    };
    measure();
    const ro = new ResizeObserver(() => {
      const a = (anchor.current = readAnchor(host, frame));
      // After a resize only the final spot moves; the plan keeps going.
      if (settled.current) {
        body.x = a.x;
        body.y = a.y;
      }
    });
    ro.observe(host);
    ro.observe(frame);
    return () => ro.disconnect();
  }, [host, frame, animate, body]);

  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const t = clock.elapsedTime;
    const a = anchor.current;
    const leaving = landingStore.getState().leaving;
    if (animate && !settled.current && plan.current) {
      plan.current.update(body, dt);
      const p = plan.current.current;
      // The last point follows the frame if the layout moves.
      const target = plan.current.done ? a : p;
      stepBody(body, target.x, target.y, dt);
      if (plan.current.done) {
        settled.current = true;
        // Settled beside the headline: point at Explore, then rest.
        robotStore.getState().set('pointing');
        window.setTimeout(() => robotStore.getState().state === 'pointing' && robotStore.getState().set('idle'), 2600);
      }
    } else if (animate && settled.current && !leaving) {
      stepBody(body, a.x, a.y, dt, { k: 22, c: 7 });
    }
    // Explore: fly at the camera, growing, with a long ease-in.
    if (leaving) dive.current = Math.min(1, dive.current + dt / 0.65);
    const d = dive.current * dive.current;
    const scaleToCanvas = a.h * (1 + d * 5);
    const s = (scaleToCanvas * VIEW_H) / activeRobot.height;
    const wobble = animate ? bob(t) : 0;
    const x = ((body.x * VIEW_H * aspect) / 2) * (1 - d * 0.9);
    const y = (body.y * VIEW_H) / 2 + wobble - CENTRE * activeRobot.height * s + d * 0.4;
    const g = root.current;
    if (g) {
      g.position.set(x, y, d * 5.5);
      g.scale.setScalar(s);
    }
    thrust.current = animate ? thrustFor(body) : 0.3;
    const att = attitude(body);
    // Face the pointer a little, or sway when nobody is moving one.
    const idleTurn = !look.active || performance.now() - look.last > 2500 ? Math.sin(t * 0.45) * 0.35 : look.x;
    yaw.current = MathUtils.damp(yaw.current, animate ? idleTurn * MathUtils.degToRad(25) : 0, 5, dt);
    if (turn.current) {
      turn.current.rotation.set(animate ? att.pitch : 0, yaw.current, animate ? att.roll : 0);
    }
    if (first.current) {
      first.current = false;
      onFrame();
    }
  });

  return (
    <group ref={root}>
      <group ref={turn}>
        <RobotModel animate={animate} state={state} thrust={thrust} />
      </group>
    </group>
  );
}

/** Frames are asked for by a rAF loop that runs only while the hero is on screen and the tab is visible. */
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

export default function RobotCanvas({
  host,
  frame,
  onReady,
  onLost,
}: {
  host: HTMLElement;
  frame: HTMLElement;
  onReady: () => void;
  onLost: () => void;
}) {
  const high = experienceStore.getState().quality === 'high';
  return (
    <Canvas
      frameloop="demand"
      dpr={high ? [1, 2] : [1, 1.25]}
      gl={{ alpha: true, antialias: high, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0, DIST], fov: FOV }}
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
      <Flyer host={host} frame={frame} onFrame={onReady} />
      <Driver host={host} />
    </Canvas>
  );
}

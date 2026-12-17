/**
 * The live robot on the hero. Lazy chunk: three, R3F and drei are never part of the initial graph.
 * The canvas covers the whole hero (it never takes a click). The robot enters from off-screen, loops once around the
 * name, then settles big in the dock beside its speech bubble and points at Explore. On Explore it turns
 * away and flies through the village gate, shrinking into the depth.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MathUtils, type Group } from 'three';
import { attitude, bob, orbit, Plan, stepBody, thrustFor, type Body, type Waypoint } from '../robot/flight.ts';
import { RobotModel } from '../robot/RobotModel.tsx';
import { activeRobot } from '../robot/adapters.ts';
import { experienceStore } from '../../stores/experienceStore.ts';
import { landingStore } from '../../features/landing/landingStore.ts';
import { robotStore, useRobot } from '../../stores/robotStore.ts';
import { look, trackPointer } from './lookTarget.ts';
import { MouthTracker } from '../bubble/MouthTracker.tsx';

const FOV = 30;
const DIST = 7;
/** Visible height of the canvas at the robot's plane. */
const VIEW_H = 2 * Math.tan(MathUtils.degToRad(FOV / 2)) * DIST;
/** Where the model's visual centre sits above its origin, as a share of its height. */
const CENTRE = (activeRobot.height / 2 + activeRobot.feet) / activeRobot.height;
/** Seconds the flight through the gate takes. Matches DIVE_MS in the landing. */
const DIVE_S = 1.1;
/** The gate's opening, as a point in each hero picture (fractions of the image) with that picture's size. */
const GATE = {
  landscape: { u: 0.5, v: 0.53, w: 1920, h: 960 },
  portrait: { u: 0.5, v: 0.5, w: 750, h: 1250 },
};

interface Layout {
  /** Where the robot settles, in canvas coordinates (-1..1, y up), and its height as a share of the canvas. */
  dock: { x: number; y: number; h: number };
  roam: { points: Waypoint[]; h: number };
  gate: { x: number; y: number };
}

function readLayout(host: HTMLElement, zone: HTMLElement, dock: HTMLElement): Layout {
  const c = host.getBoundingClientRect();
  const z = zone.getBoundingClientRect();
  const d = dock.getBoundingClientRect();
  const at = (px: number, py: number) => ({ x: ((px - c.left) / c.width) * 2 - 1, y: -(((py - c.top) / c.height) * 2 - 1) });
  // The dock box is sized by the page (at least 35% of the viewport height on desktop, 28% on phones).
  const dockH = d.height * 0.94;
  const roamH = dockH * 0.46;
  const clearance = roamH * 0.6;
  // Keep the loop above the copy and leave clearance for the robot's arms and spring overshoot.
  const maxY = Math.max(c.top + clearance, z.top - clearance);
  const clampX = (x: number) => Math.min(c.right - clearance, Math.max(c.left + clearance, x));
  const clampY = (y: number) => Math.min(maxY, Math.max(c.top + clearance, y));
  const bubble = host.parentElement?.querySelector<HTMLElement>('.bubble')?.getBoundingClientRect();
  const avoidBubble = (x: number, y: number) => {
    if (
      !bubble ||
      x + clearance <= bubble.left ||
      x - clearance >= bubble.right ||
      y + clearance <= bubble.top ||
      y - clearance >= bubble.bottom
    ) {
      return { x, y };
    }
    const right = bubble.right + clearance;
    if (right <= c.right - clearance) return { x: right, y };
    const left = bubble.left - clearance;
    if (left >= c.left + clearance) return { x: left, y };
    return { x, y: Math.min(maxY, Math.max(c.top + clearance, bubble.top - clearance)) };
  };
  const points: Waypoint[] = orbit(z, { x: clearance, y: clearance }).map((p) => {
    const point = avoidBubble(clampX(p.x), clampY(p.y));
    return { ...at(point.x, point.y), hold: 0.01, pass: 0.24 };
  });
  // Where the gate's opening lands on screen under object-fit: cover.
  const gate = window.matchMedia?.('(orientation: portrait)').matches ? GATE.portrait : GATE.landscape;
  const img = host.parentElement?.querySelector<HTMLElement>('.hero-view');
  const [px = 0.5, py = 0.5] = img ? getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100) : [];
  const s = Math.max(c.width / gate.w, c.height / gate.h);
  return {
    dock: { ...at(d.left + d.width / 2, d.top + d.height * 0.44), h: dockH / c.height },
    roam: { points, h: roamH / c.height },
    gate: at(c.left + (c.width - gate.w * s) * px + gate.u * gate.w * s, c.top + (c.height - gate.h * s) * py + gate.v * gate.h * s),
  };
}

function Flyer({ host, zone, dock, onFrame }: { host: HTMLElement; zone: HTMLElement; dock: HTMLElement; onFrame: () => void }) {
  const aspect = useThree((s) => s.size.width / s.size.height);
  const root = useRef<Group>(null);
  const turn = useRef<Group>(null);
  const first = useRef(true);
  const thrust = useRef(0.35);
  const animate = !experienceStore.getState().reducedMotion;
  const state = useRobot((s) => s.state);
  const layout = useRef<Layout | null>(null);
  const body = useMemo<Body>(() => ({ x: 1.6, y: 0.6, vx: 0, vy: 0 }), []);
  const plan = useRef<Plan | null>(null);
  const settled = useRef(false);
  const size = useRef(0);
  const dive = useRef<{ t: number; x: number; y: number; h: number } | null>(null);
  const yaw = useRef(0);
  const lookPitch = useRef(0);

  useEffect(() => {
    const l = (layout.current = readLayout(host, zone, dock));
    // In from beyond the right edge, level with the first roam.
    body.x = 1.6;
    body.y = l.roam.points[0]!.y;
    size.current = l.roam.h;
    plan.current = new Plan([...l.roam.points, { x: l.dock.x, y: l.dock.y, hold: 0 }]);
    // After a resize the plan keeps going; only the dock and the gate move.
    const ro = new ResizeObserver(() => void (layout.current = readLayout(host, zone, dock)));
    for (const el of [host, zone, dock]) ro.observe(el);
    return () => ro.disconnect();
  }, [host, zone, dock, body]);

  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const t = clock.elapsedTime;
    const l = layout.current;
    if (!l || !plan.current) return;
    const leaving = animate && landingStore.getState().leaving;
    let wobble = animate ? bob(t) : 0;
    let h: number;
    let turnAway = 0;
    let z = 0;
    if (leaving) {
      // Explore: turn away from the visitor, then fly a rising curve through the gate and shrink into it.
      const from = (dive.current ??= { t: 0, x: body.x, y: body.y, h: size.current });
      from.t = Math.min(1, from.t + dt / DIVE_S);
      turnAway = Math.PI * MathUtils.smootherstep(from.t, 0, 0.32);
      const u = MathUtils.smootherstep(from.t, 0.16, 1);
      const lift = Math.sin(Math.PI * u) * 0.22;
      body.x = MathUtils.lerp(from.x, l.gate.x, u);
      body.y = MathUtils.lerp(from.y, l.gate.y, u) + lift;
      body.vx = body.vy = 0;
      h = from.h * MathUtils.lerp(1, 0.035, Math.pow(u, 0.72));
      wobble *= 1 - u;
      z = -u * 0.5;
      thrust.current = 1;
    } else {
      if (!animate || settled.current) {
        if (!animate) {
          body.x = l.dock.x;
          body.y = l.dock.y;
        } else stepBody(body, l.dock.x, l.dock.y, dt, { k: 22, c: 7 });
      } else {
        plan.current.update(body, dt);
        const p = plan.current.current;
        const target = plan.current.done ? l.dock : p;
        stepBody(body, target.x, target.y, dt);
        if (plan.current.done) {
          settled.current = true;
          // Settled beside its speech bubble: point at Explore, then rest.
          if (robotStore.getState().state !== 'speaking') robotStore.getState().set('pointing');
          window.setTimeout(() => robotStore.getState().state === 'pointing' && robotStore.getState().set('idle'), 2600);
        }
      }
      const last = plan.current.current;
      const landing = settled.current || (last.hold === 0 && Math.hypot(body.x - last.x, body.y - last.y) < 0.6);
      size.current = animate ? MathUtils.damp(size.current, landing ? l.dock.h : l.roam.h, 3, dt) : l.dock.h;
      h = size.current;
      thrust.current = animate ? thrustFor(body) : 0.3;
    }
    const s = (h * VIEW_H) / activeRobot.height;
    const g = root.current;
    if (g) {
      g.position.set((body.x * VIEW_H * aspect) / 2, (body.y * VIEW_H) / 2 + wobble - CENTRE * activeRobot.height * s, z);
      g.scale.setScalar(s);
    }
    const att = attitude(body);
    // Face the pointer a little, or sway when nobody is moving one.
    const idleTurn = !look.active || performance.now() - look.last > 2500 ? Math.sin(t * 0.45) * 0.35 : look.x;
    yaw.current = MathUtils.damp(yaw.current, animate ? idleTurn * MathUtils.degToRad(25) : 0, 5, dt);
    // And nod toward it: a finger low on a phone, the cursor on Explore.
    const fresh = look.active && performance.now() - look.last < 2500;
    lookPitch.current = MathUtils.damp(lookPitch.current, fresh ? look.y * 0.18 : 0, 4, dt);
    if (turn.current) {
      turn.current.rotation.set(animate ? att.pitch + (leaving ? 0.35 : lookPitch.current) : 0, yaw.current + turnAway, animate ? att.roll : 0);
    }
    if (first.current) {
      first.current = false;
      onFrame();
    }
  });

  return (
    <group ref={root}>
      <MouthTracker root={turn} />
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
  zone,
  dock,
  onReady,
  onLost,
}: {
  host: HTMLElement;
  zone: HTMLElement;
  dock: HTMLElement;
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
      // R3F gives its wrapper an inline pointer-events:auto, which beats the parent's class: the canvas then sat over
      // every hero control and swallowed the taps. The robot reads the pointer from window listeners instead.
      style={{ pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.style.setProperty('pointer-events', 'none', 'important');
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
      <Flyer host={host} zone={zone} dock={dock} onFrame={onReady} />
      <Driver host={host} />
    </Canvas>
  );
}

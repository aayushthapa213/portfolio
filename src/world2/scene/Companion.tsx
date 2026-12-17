/**
 * Aayush Jr. in world2: follows at the visitor's right, leads the way, points and turns to what a chapter names.
 * Follow slot, spring and the 1.2 m no-go sphere are from feasibility.md section (c).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import { MathUtils, Raycaster, Vector3, type Group, type Object3D } from 'three';
import { openingWeight, standingSpot } from '../gateView.ts';
import { ui } from '../runtime.ts';
import { MouthTracker } from '../../experience/bubble/MouthTracker.tsx';
import { bob } from '../../experience/robot/flight.ts';
import type { RobotState } from '../../experience/robot/adapters.ts';
import { RobotModel } from '../../experience/robot/RobotModel.tsx';
import { ModelFallback } from '../../experience/scene/ModelFallback.tsx';
import { useExperience } from '../../stores/experienceStore.ts';
import { pathLength, pointAlong, route } from '../nav.ts';
import { anchorOf, type RobotJob, type Runtime } from '../runtime.ts';
import type { Vec3 } from '../contracts.ts';

const SIZE = 0.36;
const NO_GO = 1.2;
const LEAD_AHEAD = 4;
const chevronId = 'w2-chevron';
/** Scale while it stands at the gate to greet the visitor: about waist to chest height on them. */
const STANDING_SIZE = 1.2;
/** Seconds from the start of one wave to the start of the next. */
const WAVE_EVERY = 4.2;

export function Companion({ rt }: { rt: Runtime }) {
  const root = useRef<Group>(null);
  const camera = useThree((s) => s.camera);
  const ready = useExperience((s) => s.sceneReady);
  const [state, setState] = useState<RobotState>('idle');
  const thrust = useRef(0.35);
  const job = useRef<{ job: RobotJob; t: number; path?: Vec3[]; face?: Vector3 } | null>(null);
  const face = useRef<Vector3 | null>(null);
  const v = useMemo(() => ({ target: new Vector3(), vel: new Vector3(), fwd: new Vector3(), away: new Vector3(), mark: new Vector3() }), []);
  const placed = useRef(false);
  const mark = useRef<{ at: Vector3; until: number } | null>(null);
  const greet = useRef({ on: false, wave: false, ground: null as number | null, ray: new Raycaster() });

  useFrame(({ clock, size }, delta) => {
    const g = root.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const now = clock.elapsedTime;

    if (rt.robot.job) {
      job.current?.job.done();
      const next = rt.robot.job;
      rt.robot.job = null;
      job.current = { job: next, t: 0 };
      const { cue } = next;
      if (cue.do === 'state') {
        rt.robot.state = cue.state;
        setState(cue.state);
      } else if (cue.do === 'lead') {
        const a = anchorOf(rt, cue.to);
        if (a) job.current.path = route(rt.layout.paths, [rt.visitor.x, rt.visitor.y, rt.visitor.z], a.position);
      } else {
        const a = cue.at === 'visitor' ? null : anchorOf(rt, cue.at);
        face.current = a ? new Vector3(...a.position) : null;
        setState(cue.do === 'point' ? 'pointing' : 'idle');
        if (cue.do === 'point' && a) mark.current = { at: new Vector3(a.position[0], a.position[1] + 2, a.position[2]), until: now + 2 };
      }
    }

    const me = rt.visitor;
    const active = job.current;
    // At the gate, before the visitor has gone anywhere, the companion stands beside the path and waves.
    const hello = greet.current;
    const standing = !active && !ui.getState().chapter && rt.ground !== null && rt.robot.state === 'idle' && openingWeight(rt.opening.spawn, me) > 0.55;
    const wave = standing && !rt.reduced && now % WAVE_EVERY < 2.6;
    if (standing !== hello.on || wave !== hello.wave) {
      hello.on = standing;
      hello.wave = wave;
      setState(wave ? 'greeting' : rt.robot.state);
    }
    const grow = standing ? STANDING_SIZE : SIZE;
    g.scale.setScalar(rt.reduced || !placed.current ? grow : MathUtils.damp(g.scale.x, grow, 5, dt));
    if (active?.path) {
      // Stay a few steps ahead of the visitor on the way to the anchor, and wait there if they stop.
      const total = pathLength(active.path);
      let best = 0, bestD = Infinity;
      for (let d = 0; d <= total; d += 0.5) {
        const p = pointAlong(active.path, d);
        const gap = Math.hypot(p[0] - me.x, p[2] - me.z);
        if (gap < bestD) {
          bestD = gap;
          best = d;
        }
      }
      const p = pointAlong(active.path, best + LEAD_AHEAD);
      v.target.set(p[0], p[1] + 1.45, p[2]);
    } else if (standing) {
      const [x, z] = standingSpot(rt.opening.spawn, size.width < size.height);
      hello.ray.set(v.away.set(x, me.y + 6, z), v.fwd.set(0, -1, 0));
      hello.ground = hello.ray.intersectObject(rt.ground as Object3D, true)[0]?.point.y ?? me.y;
      v.target.set(x, hello.ground, z);
    } else {
      // The follow slot: about 2 m out, to the right of where the camera looks. Portrait screens are narrow.
      camera.getWorldDirection(v.fwd);
      const yaw = Math.atan2(-v.fwd.x, -v.fwd.z);
      const portrait = size.width < size.height;
      const angle = yaw - MathUtils.degToRad(portrait ? 8 : 30);
      const dist = portrait ? 3.2 : 2.1;
      v.target.set(camera.position.x - Math.sin(angle) * dist, camera.position.y + (portrait ? 0.1 : -0.35), camera.position.z - Math.cos(angle) * dist);
    }
    if (!rt.reduced && !standing) v.target.y += bob(now);

    if (!placed.current || rt.reduced || g.position.distanceTo(v.target) > 25) {
      g.position.copy(v.target);
      v.vel.set(0, 0, 0);
      placed.current = true;
    } else {
      // Near-critically damped spring, damping ratio about 0.8.
      const stiffness = 14, damping = 2 * 0.8 * Math.sqrt(stiffness);
      v.vel.addScaledVector(v.away.subVectors(v.target, g.position), stiffness * dt).multiplyScalar(Math.exp(-damping * dt));
      g.position.addScaledVector(v.vel, dt);
    }
    v.away.subVectors(g.position, camera.position);
    const d = v.away.length();
    if (d < NO_GO && d > 1e-4) g.position.copy(camera.position).addScaledVector(v.away, NO_GO / d);
    rt.robot.position[0] = g.position.x;
    rt.robot.position[1] = g.position.y;
    rt.robot.position[2] = g.position.z;
    thrust.current = rt.reduced || standing ? 0 : Math.min(1, 0.35 + v.vel.length() * 0.25);

    const look = face.current ?? camera.position;
    g.lookAt(look.x, g.position.y, look.z);

    if (active) {
      active.t += dt;
      let over: boolean;
      if (active.path) {
        const end = active.path[active.path.length - 1]!;
        over = Math.hypot(end[0] - me.x, end[2] - me.z) < LEAD_AHEAD || active.t > 90;
      } else over = active.t > (active.job.cue.do === 'point' ? 2 : 0.4);
      if (over) {
        if (active.job.cue.do === 'point') {
          face.current = null;
          setState(rt.robot.state);
        }
        active.job.done();
        job.current = null;
      }
    }

    const chevron = document.getElementById(chevronId);
    if (chevron) {
      const m = mark.current;
      if (m && now < m.until) {
        v.mark.copy(m.at).project(camera);
        const x = MathUtils.clamp((v.mark.x + 1) / 2, 0.08, 0.92), y = MathUtils.clamp((1 - v.mark.y) / 2, 0.14, 0.8);
        chevron.style.display = v.mark.z < 1 ? 'block' : 'none';
        chevron.style.left = `${x * 100}%`;
        chevron.style.top = `${y * 100}%`;
      } else chevron.style.display = 'none';
    }
  }, -1);

  return (
    <group ref={root}>
      <pointLight position={[-0.5, 0.6, 1.1]} color="#ffe2c4" intensity={0.7} distance={3} decay={2} />
      {ready && <MouthTracker root={root} />}
      {ready && (
        <ModelFallback fallback={null}>
          <RobotModel animate={!rt.reduced} thrust={thrust} state={state} />
        </ModelFallback>
      )}
    </group>
  );
}

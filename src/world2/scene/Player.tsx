/** The visitor: first-person walking over the ground collider, and the camera, including the Director's shots. */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { PerspectiveCamera} from 'three';
import { MathUtils, Matrix4, Quaternion, Raycaster, Vector3, type Object3D } from 'three';
import { PITCH_LIMIT, TURN_SPEED, drive, nearestAngle } from '../controls.ts';
import { cameraLift, slide, yawToward } from '../nav.ts';
import { openingWeight } from '../gateView.ts';
import { endWalk, ui, type Runtime } from '../runtime.ts';

const EYE = 1.6;
const STEP_UP = 0.35;
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'];
const held = (keys: ReadonlySet<string>, a: string, b: string) => keys.has(a) || keys.has(b);
const smooth = (t: number) => t * t * (3 - 2 * t);

export function Player({ rt, onTakeOver }: { rt: Runtime; onTakeOver: () => void }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const t = useMemo(
    () => ({
      ray: new Raycaster(), origin: new Vector3(), m: new Matrix4(),
      eyePos: new Vector3(), eyeQuat: new Quaternion(), fromPos: new Vector3(), fromQuat: new Quaternion(),
      toPos: new Vector3(), toQuat: new Quaternion(), look: new Vector3(),
    }),
    [],
  );
  const body = useRef({ vx: 0, vz: 0, yaw: rt.visitor.yaw, pitch: 0, stuck: 0, still: 0, shotId: -1, shotT: 1, shotSeconds: 1, lift: 0 });

  function groundAt(x: number, z: number, y: number): number {
    const ground = rt.ground as Object3D | null;
    if (!ground) return rt.layout.spawn.position[1];
    t.ray.set(t.origin.set(x, y + 1, z), DOWN);
    const hit = t.ray.intersectObject(ground, true)[0];
    return hit ? hit.point.y : y;
  }

  function guard(position: Vector3, subject: Vector3) {
    const terrain = rt.terrain as Object3D[];
    if (!terrain.length) return;
    t.ray.far = Infinity;
    t.ray.set(t.origin.set(position.x, position.y + 80, position.z), DOWN);
    const ground = t.ray.intersectObjects(terrain, false)[0]?.point.y ?? null;
    const blocked = (y: number) => {
      t.origin.set(position.x, y, position.z);
      const far = t.origin.distanceTo(subject) - 0.75;
      if (far <= 0) return false;
      t.ray.set(t.origin, t.look.subVectors(subject, t.origin).normalize());
      t.ray.far = far;
      return t.ray.intersectObjects(terrain, false).length > 0;
    };
    const safe = cameraLift(position.y, ground, body.current.lift, blocked);
    t.ray.far = Infinity;
    body.current.lift = safe.lift;
    position.y = safe.y;
  }

  useFrame(({ size, clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const v = rt.visitor, b = body.current, { keys } = rt.input;
    const locked = ui.getState().chapter !== null || ui.getState().fade || ui.getState().riding;

    if (!locked) {
      if (held(keys, 'ArrowLeft', 'KeyQ')) v.yaw += dt * TURN_SPEED;
      if (held(keys, 'ArrowRight', 'KeyE')) v.yaw -= dt * TURN_SPEED;
      if (keys.has('PageUp')) v.pitch = Math.min(PITCH_LIMIT, v.pitch + dt);
      if (keys.has('PageDown')) v.pitch = Math.max(-PITCH_LIMIT, v.pitch - dt);
      if (keys.has('Home')) v.pitch = 0;
    }

    if (rt.snap && rt.ground) {
      // Set down from well above, so a place on the hill is not looked for underneath it.
      rt.snap = false;
      v.y = groundAt(v.x, v.z, v.y + 30);
      b.vx = b.vz = 0;
      b.yaw = v.yaw;
      b.pitch = v.pitch;
    }

    const input = drive(keys, rt.input.stickX, rt.input.stickY);
    const fwd = locked ? 0 : input.forward, side = locked ? 0 : input.side;
    const steering = MOVE_KEYS.some((k) => keys.has(k)) || Math.hypot(rt.input.stickX, rt.input.stickY) > 0.15;
    if (steering && !locked) {
      onTakeOver();
      if (rt.walk.length) endWalk(rt);
    }

    let wx = 0, wz = 0;
    const next = rt.walk[0];
    if (next && !locked) {
      const dx = next[0] - v.x, dz = next[2] - v.z, d = Math.hypot(dx, dz);
      if (d < 0.35) {
        rt.walk.shift();
        if (!rt.walk.length) endWalk(rt);
      } else {
        wx = dx / d;
        wz = dz / d;
        // On a guided walk the view turns gently to face the way.
        if (rt.steerView) {
          v.yaw += (nearestAngle(v.yaw, yawToward([v.x, 0, v.z], next)) - v.yaw) * (1 - Math.exp(-2.5 * dt));
          v.pitch *= Math.exp(-2.5 * dt);
        }
      }
    } else if (fwd || side) {
      const len = Math.max(1, Math.hypot(fwd, side));
      wx = (-Math.sin(v.yaw) * fwd + Math.cos(v.yaw) * side) / len;
      wz = (-Math.cos(v.yaw) * fwd - Math.sin(v.yaw) * side) / len;
    }

    const ease = 1 - Math.exp(-dt / 0.1);
    b.vx += (wx * input.speed - b.vx) * ease;
    b.vz += (wz * input.speed - b.vz) * ease;
    const moving = Math.hypot(b.vx, b.vz) > 0.02;
    if (moving && !locked) {
      const [x, z] = slide([v.x, v.z], [v.x + b.vx * dt, v.z + b.vz * dt], rt.layout.walls);
      const y = groundAt(x, z, v.y);
      // A rise taller than a step is a wall, whatever the collider says.
      if (y - v.y <= STEP_UP) {
        const moved = Math.hypot(x - v.x, z - v.z);
        b.stuck = rt.walk.length && moved < input.speed * dt * 0.15 ? b.stuck + dt : 0;
        v.x = x;
        v.z = z;
        v.y += (y - v.y) * (1 - Math.exp(-dt / 0.06));
      } else b.stuck += dt;
      if (b.stuck > 2.5) {
        b.stuck = 0;
        endWalk(rt);
      }
      b.still = 0;
    } else b.still += dt;

    // Turns ease on a short spring; reduced motion follows the input exactly.
    const k = rt.reduced ? 1 : 1 - Math.exp(-dt / 0.06);
    // Not wrapped: a fast drag can turn more than half a circle between frames, and must not unwind.
    b.yaw += (v.yaw - b.yaw) * k;
    b.pitch += (v.pitch - b.pitch) * k;

    const drift = !rt.reduced && b.still > 1 ? Math.sin(clock.elapsedTime * 1.26) * 0.006 : 0;
    const back = rt.opening.pullBack * openingWeight(rt.opening.spawn, v);
    t.eyePos.set(v.x + Math.sin(b.yaw) * back, v.y + EYE + drift, v.z + Math.cos(b.yaw) * back);
    t.eyeQuat.setFromEuler(camera.rotation.set(b.pitch, b.yaw, 0, 'YXZ'));

    if (b.shotId !== rt.shotId) {
      b.shotId = rt.shotId;
      b.lift = 0;
      b.shotT = rt.reduced ? 1 : 0;
      b.shotSeconds = rt.shot?.seconds ?? rt.releaseSeconds ?? 1.2;
      if (!rt.shot) rt.releaseSeconds = undefined;
      t.fromPos.copy(camera.position);
      t.fromQuat.copy(camera.userData.lastQuat instanceof Quaternion ? camera.userData.lastQuat : t.eyeQuat);
    }
    if (rt.shot) {
      t.toPos.fromArray(rt.shot.position);
      t.m.lookAt(t.toPos, t.look.fromArray(rt.shot.lookAt), UP);
      t.toQuat.setFromRotationMatrix(t.m);
    } else {
      t.toPos.copy(t.eyePos);
      t.toQuat.copy(t.eyeQuat);
    }
    b.shotT = Math.min(1, b.shotT + dt / b.shotSeconds);
    const s = smooth(b.shotT);
    camera.position.lerpVectors(t.fromPos, t.toPos, s);
    camera.quaternion.slerpQuaternions(t.fromQuat, t.toQuat, s);
    if (rt.shot) {
      t.toPos.fromArray(rt.shot.lookAt);
      guard(camera.position, t.toPos);
      // Wherever the guard put it, the camera still looks at its subject.
      t.m.lookAt(camera.position, t.toPos, UP);
      t.toQuat.setFromRotationMatrix(t.m);
      camera.quaternion.slerpQuaternions(t.fromQuat, t.toQuat, s);
    }
    (camera.userData.lastQuat ??= new Quaternion()).copy(camera.quaternion);

    // A longer lens than a game's; portrait needs a wider one to show the street at all.
    const fov = size.width < size.height ? 68 : 55;
    if (camera.fov !== fov) {
      camera.fov = MathUtils.clamp(fov, 30, 90);
      camera.updateProjectionMatrix();
    }
  }, -2);
  return null;
}

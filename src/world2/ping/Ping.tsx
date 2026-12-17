/**
 * The Ping ground: the bamboo swing, the people waiting for a turn on it, and the ride. Loaded after the first view;
 * nothing here is needed to draw the village.
 */
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BufferAttribute, DoubleSide, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Mesh, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { Tier } from '../contracts.ts';
import { ui, type Runtime } from '../runtime.ts';
import type { Session } from '../session.ts';
import { makePerson, pose, type Body, type Look, type Person, type Pose } from './people.ts';
import { amplitude, atRest, GENTLE_ANGLE, MAX_ANGLE, PIVOT_HEIGHT, ROPE_LENGTH, step, villagerPumps, type Pendulum } from './pendulum.ts';
import { advance, createQueue, riderOf, type Queue } from './queue.ts';
import { clearSpot } from './space.ts';
import { makeTufts } from './tufts.ts';
import { getOff, getOn, ping } from './store.ts';

// TODO(audio): a rope creak on each pass and children's laughter on a high swing, once the captain takes audio up again.

/** Within this many metres the Ride button shows. */
const REACH = 7.5;
/** Where the visitor stands after getting off, from the middle of the ping. */
const OFF: [number, number] = [3.3, 0.6];
/** Past this the whole thing is hidden; past SLOW the people move at a quarter of the frame rate. */
const HIDE = 95;
const SLOW = 26;

type Role = { queue: true } | { stand: [number, number] } | { loop: [number, number]; radius: number; speed: number };

const CAST: (Look & { role: Role; phone: boolean })[] = [
  { body: 'youth', size: 0.99, phone: false, role: { queue: true }, dye: { '#1d6a4c': '#8e2f2a', '#2f4466': '#3b3b42' } },
  { body: 'youth', size: 0.7, phone: true, role: { queue: true }, dye: { '#1d6a4c': '#d8432b', '#2f4466': '#4a3a2c' } },
  { body: 'didi', size: 0.96, phone: true, role: { queue: true }, dye: { '#a3242c': '#c2185b', '#e3a020': '#f2c14e', '#1d5b4a': '#2c3e75' } },
  { body: 'didi', size: 0.66, phone: true, role: { loop: [7.6, -5.5], radius: 2.3, speed: 2.5 }, dye: { '#a3242c': '#2d6cb5', '#e3a020': '#e8457a', '#1d5b4a': '#f0e6d2' } },
  { body: 'youth', size: 0.62, phone: true, role: { loop: [7.2, 6.4], radius: 1.9, speed: -2.2 }, dye: { '#1d6a4c': '#e9a11b', '#2f4466': '#27314d' } },
  { body: 'baje', size: 0.95, phone: true, role: { stand: [-4.6, 0.8] }, dye: { '#3f4048': '#5b4636' } },
];

/** Where the line waits, nearest first, and where it stands while the visitor has the ping. */
const LINE: [number, number][] = [[4.4, 2.3], [5.1, 3.6], [6.0, 4.6]];
const ROOM: [number, number][] = [[6.0, 1.6], [6.6, 3.1], [7.3, 4.4]];
/** How high each body likes to swing, in radians. */
const LIKES: Record<Body, number> = { youth: 1.05, didi: 0.78, baje: 0.6 };

interface Member {
  person: Person;
  role: Role;
  x: number;
  z: number;
  yaw: number;
  phase: number;
  onSeat: boolean;
}

interface Loaded {
  root: Group;
  swing: Object3D;
  leaves: InstancedMesh;
  tufts: ReturnType<typeof makeTufts>;
  time: { value: number };
  members: Member[];
  /** The visitor's own body, shown in the view from behind. */
  you: Person;
}

const BODIES: Body[] = ['baje', 'didi', 'youth'];
const url = (path: string) => `${import.meta.env.BASE_URL}world2/${path}.glb`;

const urls = (tier: Tier) => [url(tier === 2 ? 'ping/ping' : 'ping/ping@lite'), ...BODIES.map((b) => url(tier === 2 ? `villagers/${b}@lite` : `ping/${b}@crowd`))];

function build(files: { scene: Object3D }[], tier: Tier): Loaded {
  const [file, ...people] = files;
  // The loader keeps what it loaded for the next visit, and this takes the model apart.
  const model = { scene: file!.scene.clone(true) };
  const of = (b: Body) => people[BODIES.indexOf(b)]!.scene;

  const root = new Group();
  root.name = 'ping';
  root.add(model.scene);
  // Compression leaves a scale and offset on the model's own node, so the ropes turn on a pivot of their own.
  const swing = new Group();
  swing.position.y = PIVOT_HEIGHT;
  root.add(swing);
  root.updateMatrixWorld(true);
  swing.attach(model.scene.getObjectByName('PING_swing')!);
  // The village draws its shadow map once, so nothing that moves may cast into it.
  swing.traverse((o) => void (o.userData.cast = false));
  const card = model.scene.getObjectByName('PING_leaf') as Mesh;
  const sprays = JSON.parse(card.userData.leaves as string) as [number, number, number, number, number][];
  const material = card.material as MeshStandardMaterial;
  material.side = DoubleSide;
  material.alphaTest = 0.45;
  material.transparent = false;
  const time = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <project_vertex>',
      `#ifdef USE_INSTANCING
        float hang = clamp(-transformed.y, 0.0, 2.0);
        float seed = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
        transformed.z += hang * hang * 0.055 * sin(uTime * 1.3 + seed);
        transformed.x += hang * hang * 0.035 * sin(uTime * 0.9 + seed * 1.3);
      #endif
      #include <project_vertex>`,
    );
  };
  // The card's own node may carry the decoder's scale and offset; bake it in so instances are placed in metres.
  card.updateMatrix();
  const geometry = card.geometry.clone();
  for (const name of ['position', 'normal']) {
    const attr = geometry.getAttribute(name);
    if (!attr) continue;
    const plain = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i++) plain.set([attr.getX(i), attr.getY(i), attr.getZ(i)], i * 3);
    geometry.setAttribute(name, new BufferAttribute(plain, 3));
  }
  geometry.applyMatrix4(card.matrix);
  const leaves = new InstancedMesh(geometry, material, sprays.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  sprays.forEach(([x, y, z, yaw, s], i) => leaves.setMatrixAt(i, m.compose(new Vector3(x, y, z), q.setFromAxisAngle(up, yaw), new Vector3(s, s, s))));
  leaves.computeBoundingSphere();
  leaves.raycast = () => {};
  card.removeFromParent();
  root.add(leaves);
  const grass = model.scene.getObjectByName('PING_grass');
  grass?.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.raycast = () => {};
    // See-through at its edges, and flat on the ground: it takes shadows and casts none.
    mesh.userData.cast = false;
    const mat = mesh.material as MeshStandardMaterial;
    mat.depthWrite = false;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
  });

  const members: Member[] = CAST.filter((c) => tier === 2 || c.phone).map((c, i) => {
    const person = makePerson(of(c.body), c);
    root.add(person.root);
    const at = 'stand' in c.role ? c.role.stand : 'loop' in c.role ? c.role.loop : LINE[0]!;
    return { person, role: c.role, x: at[0], z: at[1], yaw: 0, phase: i * 1.7, onSeat: false };
  });
  const you = makePerson(of('youth'), { body: 'youth', size: 0.97, dye: { '#1d6a4c': '#d9cbb0', '#2f4466': '#3a3f4a' } });
  you.root.visible = false;
  root.add(you.root);
  const tufts = makeTufts(tier === 2);
  root.add(tufts.mesh);
  return { root, swing, leaves, tufts, time, members, you };
}

/** The village's scattered trees, bushes and stones were planted before there was a ping; none may stand in it. */
function clearGround(scene: Scene, x: number, z: number, own: Object3D): void {
  const m = new Matrix4(), p = new Vector3(), none = new Matrix4().makeScale(0, 0, 0);
  const inside = (at: Vector3) => ((at.x - x) / 7.5) ** 2 + ((at.z - z) / 10) ** 2 < 1;
  scene.traverse((o) => {
    // A kind of plant that occurs once is exported as a plain node.
    if (o.name.startsWith('INSTANCE_') && !(o as InstancedMesh).isInstancedMesh && !o.children.some((c) => (c as InstancedMesh).isInstancedMesh)) {
      o.updateWorldMatrix(true, false);
      if (inside(p.setFromMatrixPosition(o.matrixWorld))) o.visible = false;
    }
    const mesh = o as InstancedMesh;
    if (!mesh.isInstancedMesh || mesh.userData.pingCleared || mesh.parent === own) return;
    mesh.userData.pingCleared = true;
    mesh.updateWorldMatrix(true, false);
    const count = (mesh.userData.fullCount as number | undefined) ?? mesh.count;
    let hit = false;
    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m.premultiply(mesh.matrixWorld));
      if (inside(p)) {
        mesh.setMatrixAt(i, none);
        hit = true;
      }
    }
    if (hit) mesh.instanceMatrix.needsUpdate = true;
  });
}

const eye = new Vector3(), head = new Vector3(), look = new Vector3(), m4 = new Matrix4(), UP = new Vector3(0, 1, 0);

type Props = { rt: Runtime; tier: Tier; session: Session };

/** If the files never come, the Ping ground is simply an open field. */
class OpenField extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function Ping(props: Props) {
  return (
    <OpenField>
      <Ground {...props} />
    </OpenField>
  );
}

function Ground({ rt, tier, session }: Props) {
  const files = useGLTF(urls(tier), false, true);
  const anchor = useMemo(() => rt.layout.anchors.find((a) => a.id === 'ping'), [rt]);
  const scene = useThree((s) => s.scene);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const state = useRef<{ swing: Pendulum; queue: Queue; t: number; frame: number; sweep: number; waited: number; riding: boolean; blend: number }>(null);

  useEffect(() => {
    if (anchor) setLoaded(build(files, tier));
  }, [anchor, files, tier]);

  useEffect(() => {
    if (!loaded || !anchor) return;
    const ids = loaded.members.flatMap((mb, i) => ('queue' in mb.role ? [i] : []));
    state.current = { swing: { ...atRest(), angle: 0.5, idle: 0 }, queue: createQueue(ids), t: 0, frame: 0, sweep: 0, waited: 0, riding: false, blend: 1 };
    // The four feet of the frame stop the visitor like any wall.
    const [cx, , cz] = anchor.position;
    const feet: [number, number, number, number][] = [];
    for (const sx of [-2.1, 2.1]) for (const sz of [-4.65, 4.65]) feet.push([cx + sx - 0.12, cz + sz, cx + sx + 0.12, cz + sz]);
    const walls = rt.layout.walls;
    walls.push(...feet);
    return () => {
      for (const f of feet) walls.splice(walls.indexOf(f), 1);
      for (const mb of loaded.members) mb.person.dispose();
      loaded.you.dispose();
      loaded.leaves.geometry.dispose();
      loaded.leaves.dispose();
      loaded.tufts.dispose();
      getOff();
      ping.setState({ near: false });
    };
  }, [loaded, anchor, rt]);

  useFrame(({ camera }, delta) => {
    const s = state.current;
    if (!loaded || !anchor || !s) return;
    const [cx, cy, cz] = anchor.position;
    const v = rt.visitor;
    const dt = Math.min(delta, 0.05);
    s.t += dt;
    s.frame++;
    s.sweep -= dt;
    if (s.sweep <= 0) {
      s.sweep = 1;
      clearGround(scene, cx, cz, loaded.root);
    }

    const far = Math.hypot(camera.position.x - cx, camera.position.z - cz);
    loaded.root.visible = far < HIDE;
    loaded.time.value = rt.reduced ? 0 : s.t;

    const store = ping.getState();
    const { chapter, fade } = ui.getState();
    // A chapter, or being taken somewhere else, ends the ride, and the visitor is not put down beside the ping.
    if (ui.getState().riding && (chapter || fade)) {
      getOff();
      s.riding = false;
    }
    const riding = ui.getState().riding;
    const distance = Math.hypot(v.x - cx, v.z - cz);
    const near = !chapter && distance < REACH;
    if (near !== store.near) ping.setState({ near });

    if (riding !== s.riding) {
      s.riding = riding;
      s.blend = rt.reduced ? 1 : 0;
      if (riding) {
        session.takeOver();
        s.swing = atRest();
        rt.walk = [];
        rt.marker = null;
        v.yaw = 0;
        v.pitch = 0;
      } else {
        // Down beside the ping, facing it.
        v.x = cx + OFF[0];
        v.z = cz + OFF[1];
        v.yaw = Math.PI / 2;
        v.pitch = 0.1;
        rt.snap = true;
      }
    }

    // ---- whose turn it is, and the swing under them
    const before = s.queue.turn;
    s.waited += dt;
    s.queue = advance(s.queue, s.waited, { distance, riding: s.riding, still: amplitude(s.swing) < 0.09 });
    s.waited = 0;
    const rider = riderOf(s.queue);
    const cap = rt.reduced ? GENTLE_ANGLE : MAX_ANGLE;
    if (s.queue.turn === 'visitor') {
      if (step(s.swing, dt, store.pump, cap)) ping.setState({ pushes: store.pushes + 1 });
      const height = Math.round((amplitude(s.swing) * 180) / Math.PI);
      if (height !== store.height) ping.setState({ height });
    } else if (s.queue.turn === 'swinging' && rider !== null) {
      const want = rt.reduced ? GENTLE_ANGLE : LIKES[CAST.filter((c) => tier === 2 || c.phone)[rider]!.body];
      if (before !== 'swinging' && amplitude(s.swing) < 0.12) s.swing.speed = 0.35;
      step(s.swing, dt, villagerPumps(s.swing, want), want + 0.08);
    } else {
      step(s.swing, dt, false, cap, true);
    }
    const theta = s.swing.angle;
    loaded.swing.rotation.x = theta;

    // ---- the people
    const skip = far > SLOW && s.frame % 4 !== 0;
    const step4 = far > SLOW ? dt * 4 : dt;
    if (loaded.root.visible) {
      const high = amplitude(s.swing) > 0.72 && Math.abs(theta) > 0.5;
      const held = s.queue.turn === 'yours' || s.queue.turn === 'visitor';
      // The visitor's feet and, when it is down at head height, the camera. On the ride they are not standing here.
      const avoid: [number, number][] = [];
      if (!s.riding) {
        avoid.push([v.x - cx, v.z - cz]);
        if (camera.position.y - cy < 2.6) avoid.push([camera.position.x - cx, camera.position.z - cz]);
      }
      loaded.members.forEach((mb, i) => {
        if (i === rider) {
          // On the footboard, facing north to the mountains, legs working with the swing.
          mb.onSeat = true;
          const r = mb.person.root;
          r.position.set(0, PIVOT_HEIGHT - ROPE_LENGTH * Math.cos(theta), -ROPE_LENGTH * Math.sin(theta));
          r.rotation.set(theta, Math.PI, 0, 'XYZ');
          if (!skip) pose(mb.person, { kind: 'ride', crouch: 0.28 + 0.42 * Math.abs(Math.cos((theta / Math.max(0.2, amplitude(s.swing))) * 1.3)) });
          return;
        }
        if (mb.onSeat) {
          mb.onSeat = false;
          [mb.x, mb.z] = clearSpot(1.4, 0.3, avoid);
        }
        mb.person.root.visible = true;
        if (skip) return;
        let next: Pose;
        const role = mb.role;
        let face = Math.atan2(-mb.x, -mb.z);
        if ('loop' in role && !rt.reduced && !(high && amplitude(s.swing) > 0.9)) {
          // Round and round, with a stop for breath now and then.
          const resting = (s.t + i * 5) % 17 > 13;
          if (!resting) mb.phase += (step4 * role.speed) / role.radius;
          const ang = mb.phase * 1;
          const tx = role.loop[0] + Math.cos(ang) * role.radius, tz = role.loop[1] + Math.sin(ang) * role.radius;
          if (!resting) face = Math.atan2(tx - mb.x, tz - mb.z);
          [mb.x, mb.z] = clearSpot(tx, tz, avoid);
          next = resting ? { kind: 'wave', t: s.t } : { kind: 'move', phase: s.t * 11 + i, run: 1 };
        } else {
          let goal: [number, number] | null = null;
          if ('queue' in role) {
            const place = s.queue.line.indexOf(i) - (rider === null ? 0 : 1);
            goal = (held ? ROOM : LINE)[Math.max(0, place)] ?? LINE[2]!;
            if (s.queue.turn === 'changing' && place === 0) goal = [1.4, 0.2];
          } else if ('stand' in role) goal = role.stand;
          if (goal) goal = clearSpot(goal[0], goal[1], avoid);
          const dx = goal ? goal[0] - mb.x : 0, dz = goal ? goal[1] - mb.z : 0, d = Math.hypot(dx, dz);
          if (d > 0.08) {
            const move = Math.min(d, step4 * 1.5);
            mb.x += (dx / d) * move;
            mb.z += (dz / d) * move;
            face = Math.atan2(dx, dz);
            mb.phase += move * 4.6;
            [mb.x, mb.z] = clearSpot(mb.x, mb.z, avoid);
            next = { kind: 'move', phase: mb.phase, run: 0 };
          } else if (!rt.reduced && high) next = { kind: 'cheer', t: s.t + i * 0.6 };
          else if (!rt.reduced && s.queue.turn === 'yours' && (s.t + i * 2.3) % 7 < 2.2) {
            // Come on, it's your turn.
            face = Math.atan2(v.x - cx - mb.x, v.z - cz - mb.z);
            next = { kind: 'wave', t: s.t };
          } else next = { kind: 'stand', t: rt.reduced ? 0 : s.t + i * 2 };
        }
        const turnBy = Math.atan2(Math.sin(face - mb.yaw), Math.cos(face - mb.yaw));
        mb.yaw += turnBy * (1 - Math.exp(-8 * step4));
        const r = mb.person.root;
        r.position.set(mb.x, 0, mb.z);
        r.rotation.set(0, mb.yaw, 0);
        pose(mb.person, next);
      });
      // Last resort, for a frame in which the camera has jumped: nobody is drawn with their head in the lens.
      for (const { person } of loaded.members) {
        head.set(0, 1.5 * person.size, 0).applyQuaternion(person.root.quaternion).add(person.root.position);
        head.x += cx;
        head.y += cy;
        head.z += cz;
        person.root.visible = head.distanceTo(camera.position) > 0.75;
      }
    }

    // ---- the ride camera, over the top of the walking one
    const you = loaded.you;
    you.root.visible = s.riding && store.view === 'behind';
    if (!s.riding) return;
    if (you.root.visible) {
      you.root.position.set(0, PIVOT_HEIGHT - ROPE_LENGTH * Math.cos(theta), -ROPE_LENGTH * Math.sin(theta));
      you.root.rotation.set(theta, Math.PI, 0, 'XYZ');
      pose(you, { kind: 'ride', crouch: 0.28 + 0.42 * Math.abs(Math.cos((theta / Math.max(0.2, amplitude(s.swing))) * 1.3)) });
    }
    const lookYaw = Math.max(-1.4, Math.min(1.4, v.yaw)), lookPitch = v.pitch;
    const quat = camera.quaternion.clone(), from = camera.position.clone();
    if (store.view === 'seat') {
      const r = ROPE_LENGTH - 1.42;
      camera.position.set(cx, cy + PIVOT_HEIGHT - r * Math.cos(theta), cz - r * Math.sin(theta));
      // The head tips with the swing, but only part of the way: the horizon stays believable.
      camera.rotation.set(theta * 0.55 + lookPitch - 0.04, lookYaw, 0, 'YXZ');
    } else {
      eye.set(cx + 3.6, cy + 3.1, cz + 9.6);
      look.set(cx, cy + PIVOT_HEIGHT - ROPE_LENGTH * Math.cos(theta) * 0.75, cz - ROPE_LENGTH * Math.sin(theta) * 0.55);
      camera.position.copy(eye);
      camera.quaternion.setFromRotationMatrix(m4.lookAt(eye, look, UP));
    }
    if (s.blend < 1) {
      s.blend = Math.min(1, s.blend + dt / 0.7);
      const k = 1 - s.blend * s.blend * (3 - 2 * s.blend);
      camera.position.lerp(from, k * 0.85);
      camera.quaternion.slerp(quat, k * 0.85);
    }
    const lens = camera as PerspectiveCamera;
    if (lens.near !== 0.1) lens.near = 0.1;
  }, -1);

  if (!loaded || !anchor) return null;
  return (
    <primitive
      object={loaded.root}
      position={anchor.position}
      onClick={(e: { stopPropagation(): void; delta: number }) => {
        e.stopPropagation();
        if (e.delta > 6 || ui.getState().riding) return;
        // Picking the ping gets on it from close by, and walks over to it from further off.
        if (ping.getState().near) getOn();
        else session.walkTo([anchor.position[0] + OFF[0], anchor.position[1], anchor.position[2] + OFF[1]]);
      }}
    />
  );
}

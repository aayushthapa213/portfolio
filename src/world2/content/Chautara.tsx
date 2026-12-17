/** Three villagers on the chautara ledge, and their everyday talk (captions only). */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Group, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Object3D, type SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Tier, WorldApi } from '../contracts.ts';
import { isNarrating } from '../audio/index.ts';
import { isContentPaused } from './control.ts';
import { headTurn, nodAngle } from './gaze.ts';
import { AMBIENT, SPEAKERS, readingMs } from './story.ts';

/** Who sits where. The models are built by tools/blender/villagers.py; all three share the clips in clips.glb. */
const VILLAGERS = [
  { anchor: 'villager_elder', model: 'baje' },
  { anchor: 'villager_didi', model: 'didi' },
  { anchor: 'villager_youth', model: 'youth' },
];

interface Models {
  scenes: Object3D[];
  clips: AnimationClip[];
}

interface Person {
  root: Group;
  mixer: AnimationMixer;
  idle: AnimationAction;
  talk: AnimationAction;
  talking: boolean;
  /** Seconds until this person next changes between listening and talking. */
  turn: number;
  /** Neck and head, with the pose the clip gave them: the look and the nod are laid on top of it each frame. */
  joints: { bone: Object3D; share: number; posed: Quaternion }[];
  yaw: number;
  pitch: number;
  clock: number;
}

function makePerson(scene: Object3D, clips: AnimationClip[], i: number): Person {
  const body = clone(scene);
  let pelvis: Object3D | undefined;
  const joints: Person['joints'] = [];
  body.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
    if (o.name === 'pelvis') pelvis = o;
    if (o.name === 'neck_01' || o.name === 'Head') joints.push({ bone: o, share: o.name === 'Head' ? 0.65 : 0.35, posed: new Quaternion() });
  });

  const mixer = new AnimationMixer(body);
  const clip = (name: string) => mixer.clipAction(clips.find((a) => a.name === name)!);
  const idle = clip('Sitting_Idle_Loop').play();
  const talk = clip('Sitting_Talking_Loop').play();
  talk.setEffectiveWeight(0);
  // Out of step with each other, so they never move as one.
  mixer.update(i * 1.37);
  for (const j of joints) j.posed.copy(j.bone.quaternion);

  // The anchor is where the hips touch the ledge: shift the body so its pelvis sits just above it.
  body.updateMatrixWorld(true);
  const hip = pelvis ? pelvis.getWorldPosition(new Vector3()) : new Vector3(0, 0.55, 0);
  body.position.set(-hip.x, 0.1 - hip.y, -hip.z);
  const root = new Group();
  root.add(body);
  return { root, mixer, idle, talk, talking: false, turn: 2 + i * 2.5, joints, yaw: 0, pitch: 0, clock: i * 2.3 };
}

const shared = new Map<Tier, Promise<Models>>();
function loadVillagers(tier: Tier): Promise<Models> {
  let models = shared.get(tier);
  if (!models) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const load = (name: string) => loader.loadAsync(`${import.meta.env.BASE_URL}world2/villagers/${name}.glb`);
    const suffix = tier === 2 ? '' : '@lite';
    models = Promise.all([load('clips'), ...VILLAGERS.map((v) => load(v.model + suffix))]).then(
      ([clips, ...people]) => ({ clips: clips!.animations, scenes: people.map((g) => g.scene) }),
      (error: unknown) => {
        shared.delete(tier);
        throw error;
      },
    );
    shared.set(tier, models);
  }
  return models;
}

const UP = new Vector3(0, 1, 0);
const axis = new Vector3();
const frame = new Quaternion();
const offset = new Quaternion();
const extra = new Quaternion();
const eye = new Vector3();

/** Turns a joint by a yaw about the world's up and a pitch about the sitter's own left-right axis, on top of its pose. */
function aim(bone: Object3D, root: Object3D, yaw: number, pitch: number) {
  root.getWorldQuaternion(frame);
  axis.set(1, 0, 0).applyQuaternion(frame);
  offset.setFromAxisAngle(UP, yaw).multiply(extra.setFromAxisAngle(axis, pitch));
  bone.parent!.getWorldQuaternion(frame);
  offset.premultiply(extra.copy(frame).invert()).multiply(frame);
  bone.quaternion.premultiply(offset);
  bone.updateMatrixWorld(true);
}

function useAmbientTalk(api: WorldApi) {
  useEffect(() => {
    let live = true;
    let timer = 0;
    let next = 0;
    const wait = (ms: number) => new Promise<void>((r) => (timer = window.setTimeout(r, ms)));
    const near = () => {
      const centre = api.anchor('lm_pipal');
      if (!centre || isContentPaused() || isNarrating() || document.hidden) return false;
      const [x, , z] = api.visitor().position;
      return Math.hypot(x - centre.position[0], z - centre.position[2]) < 12;
    };
    void (async () => {
      while (live) {
        await wait(8000 + Math.random() * 6000);
        if (!live || !near()) continue;
        for (const line of AMBIENT[next++ % AMBIENT.length]!) {
          if (!live || !near()) break;
          void api.say(SPEAKERS[line.who], line.say);
          await wait(readingMs(line.say));
        }
      }
    })();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [api]);
}

export function Chautara({ api }: { api: WorldApi }) {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    let live = true;
    // Without the models the chautara is simply empty; the robot's chapter still plays.
    loadVillagers(api.tier).then((m) => live && setModels(m), () => {});
    return () => {
      live = false;
    };
  }, [api]);
  useAmbientTalk(api);

  const people = useMemo(() => {
    if (!models) return [];
    return VILLAGERS.flatMap((v, i) => {
      const anchor = api.anchor(v.anchor);
      return anchor ? [{ anchor, person: makePerson(models.scenes[i]!, models.clips, i) }] : [];
    });
  }, [models, api]);
  useEffect(
    () => () => {
      for (const { person } of people) person.mixer.stopAllAction();
    },
    [people],
  );

  const settled = useRef(false);
  useFrame(({ camera }, delta) => {
    if (api.reduced) {
      if (!settled.current) people.forEach(({ person }) => person.mixer.update(0));
      settled.current = people.length > 0;
      return;
    }
    const dt = Math.min(delta, 0.05);
    camera.getWorldPosition(eye);
    for (const { anchor, person } of people) {
      person.clock += dt;
      person.turn -= dt;
      if (person.turn <= 0) {
        person.talking = !person.talking;
        person.turn = person.talking ? 3 + Math.random() * 3 : 5 + Math.random() * 7;
      }
      const target = person.talking ? 1 : 0;
      const w = person.talk.getEffectiveWeight();
      const nextWeight = w + (target - w) * (1 - Math.exp(-4 * dt));
      person.talk.setEffectiveWeight(nextWeight);
      person.idle.setEffectiveWeight(1 - nextWeight);
      // The mixer only writes a joint when its value changes, so hand it back the pose without last frame's look.
      for (const j of person.joints) j.bone.quaternion.copy(j.posed);
      person.mixer.update(dt);
      for (const j of person.joints) j.posed.copy(j.bone.quaternion);

      const look = headTurn(eye.x - anchor.position[0], eye.y - (anchor.position[1] + 0.75), eye.z - anchor.position[2], anchor.yaw);
      const ease = 1 - Math.exp(-3.5 * dt);
      person.yaw += (look.yaw - person.yaw) * ease;
      person.pitch += (look.pitch - person.pitch) * ease;
      const nod = nodAngle(person.clock) * (1 - nextWeight);
      person.root.updateWorldMatrix(true, true);
      for (const j of person.joints) aim(j.bone, person.root, person.yaw * j.share, (person.pitch + nod) * j.share);
    }
  });

  return (
    <>
      {people.map(({ anchor, person }) => (
        <group key={anchor.id} position={anchor.position} rotation={[0, anchor.yaw, 0]}>
          <primitive object={person.root} />
        </group>
      ))}
    </>
  );
}

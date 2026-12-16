/** Three villagers on the chautara ledge, and their everyday talk (captions only). */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimationMixer, BufferAttribute, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3,
  type AnimationAction, type Object3D, type SkinnedMesh,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { WorldApi } from '../contracts.ts';
import { isNarrating } from '../audio/index.ts';
import { isContentPaused } from './control.ts';
import { AMBIENT, SPEAKERS, readingMs } from './story.ts';

interface Look {
  anchor: string;
  skin: string;
  top: string;
  sleeves: string;
  bottom: string;
  feet: string;
  head: { kind: 'topi' | 'hair'; color: string };
}

const VILLAGERS: Look[] = [
  // daura suruwal and topi
  { anchor: 'villager_elder', skin: '#a9714d', top: '#e9ddc6', sleeves: '#e9ddc6', bottom: '#d9c9a8', feet: '#4a3222', head: { kind: 'topi', color: '#8f3426' } },
  // kurta
  { anchor: 'villager_didi', skin: '#b47a55', top: '#a8432c', sleeves: '#a8432c', bottom: '#2f5a48', feet: '#5b3a26', head: { kind: 'hair', color: '#1e140e' } },
  // football shirt
  { anchor: 'villager_youth', skin: '#9f6845', top: '#1f5a45', sleeves: '#9f6845', bottom: '#3d4a5c', feet: '#e8e0d0', head: { kind: 'hair', color: '#17100b' } },
];

function colourFor(bone: string, look: Look): string {
  if (/^(Head|neck|hand|index|middle|pinky|ring|thumb)/.test(bone)) return look.skin;
  if (/^lowerarm/.test(bone)) return look.sleeves;
  if (/^(foot|ball)/.test(bone)) return look.feet;
  if (/^(pelvis|thigh|calf)/.test(bone)) return look.bottom;
  return look.top;
}

/** Clothes without textures: every vertex takes the colour of the body part whose bone moves it most. */
function dress(mesh: SkinnedMesh, look: Look, material: MeshStandardMaterial) {
  const geometry = mesh.geometry.clone();
  const index = geometry.getAttribute('skinIndex');
  const weight = geometry.getAttribute('skinWeight');
  const colours = new Float32Array(index.count * 3);
  const c = new Color();
  for (let v = 0; v < index.count; v++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(v, k) > weight.getComponent(v, best)) best = k;
    c.set(colourFor(mesh.skeleton.bones[index.getComponent(v, best)]?.name ?? '', look)).toArray(colours, v * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  mesh.geometry = geometry;
  mesh.material = material;
  mesh.frustumCulled = false;
}

function headwear(look: Look): Mesh {
  const material = new MeshStandardMaterial({ color: look.head.color, roughness: 0.95 });
  if (look.head.kind === 'topi') {
    const topi = new Mesh(new CylinderGeometry(0.088, 0.104, 0.1, 20), material);
    topi.position.set(0, 0.185, 0.005);
    topi.rotation.x = -0.12;
    return topi;
  }
  const hair = new Mesh(new SphereGeometry(0.108, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), material);
  hair.position.set(0, 0.155, -0.005);
  hair.rotation.x = -0.25;
  return hair;
}

interface Person {
  root: Group;
  mixer: AnimationMixer;
  idle: AnimationAction;
  talk: AnimationAction;
  talking: boolean;
  /** Seconds until this person next changes between listening and talking. */
  turn: number;
  owned: { dispose(): void }[];
}

function makePerson(gltf: GLTF, look: Look, i: number): Person {
  const body = clone(gltf.scene);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const owned: { dispose(): void }[] = [material];
  let head: Object3D | undefined;
  let pelvis: Object3D | undefined;
  body.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) {
      dress(o as SkinnedMesh, look, material);
      owned.push((o as SkinnedMesh).geometry);
    }
    if (o.name === 'Head') head = o;
    if (o.name === 'pelvis') pelvis = o;
  });
  const hat = headwear(look);
  owned.push(hat.geometry, hat.material as MeshStandardMaterial);
  head?.add(hat);

  const mixer = new AnimationMixer(body);
  const clip = (name: string) => mixer.clipAction(gltf.animations.find((a) => a.name === name)!);
  const idle = clip('Sitting_Idle_Loop').play();
  const talk = clip('Sitting_Talking_Loop').play();
  talk.setEffectiveWeight(0);
  // Out of step with each other, so they never move as one.
  mixer.update(i * 1.37);

  // The anchor is where the hips touch the ledge: shift the body so its pelvis sits just above it.
  body.updateMatrixWorld(true);
  const hip = pelvis ? pelvis.getWorldPosition(new Vector3()) : new Vector3(0, 0.55, 0);
  body.position.set(-hip.x, 0.1 - hip.y, -hip.z);
  const root = new Group();
  root.add(body);
  return { root, mixer, idle, talk, talking: false, turn: 2 + i * 2.5, owned };
}

let shared: Promise<GLTF> | null = null;
function loadVillager(): Promise<GLTF> {
  shared ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}world2/villagers/villager.glb`).catch((error: unknown) => {
    shared = null;
    throw error;
  });
  return shared;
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
  const [gltf, setGltf] = useState<GLTF | null>(null);
  useEffect(() => {
    let live = true;
    // Without the model the chautara is simply empty; the robot's chapter still plays.
    loadVillager().then((g) => live && setGltf(g), () => {});
    return () => {
      live = false;
    };
  }, []);
  useAmbientTalk(api);

  const people = useMemo(() => {
    if (!gltf) return [];
    return VILLAGERS.slice(0, api.tier === 2 ? 3 : 2).flatMap((look, i) => {
      const anchor = api.anchor(look.anchor);
      return anchor ? [{ anchor, person: makePerson(gltf, look, i) }] : [];
    });
  }, [gltf, api]);
  useEffect(
    () => () => {
      for (const { person } of people) {
        person.mixer.stopAllAction();
        person.owned.forEach((o) => o.dispose());
      }
    },
    [people],
  );

  const settled = useRef(false);
  useFrame((_, delta) => {
    if (api.reduced) {
      if (!settled.current) people.forEach(({ person }) => person.mixer.update(0));
      settled.current = people.length > 0;
      return;
    }
    const dt = Math.min(delta, 0.05);
    for (const { person } of people) {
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
      person.mixer.update(dt);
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

/**
 * The people round the ping: the chautara villagers' CC0 models, re-dressed, the children scaled to a child's
 * proportions, and posed in code (standing, running, waving, cheering, riding), so no animation files are downloaded.
 */
import type { Mesh} from 'three';
import { BufferAttribute, Color, Group, Quaternion, Vector3, type MeshStandardMaterial, type Object3D, type SkinnedMesh } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type Body = 'baje' | 'didi' | 'youth';

export interface Look {
  body: Body;
  /** Height relative to the model. Under 0.8 is a child, with a larger head. */
  size: number;
  /** Garment colour in the model -> colour on this person. */
  dye: Record<string, string>;
}

export type Pose =
  | { kind: 'stand'; t: number }
  | { kind: 'move'; phase: number; run: number }
  | { kind: 'wave'; t: number }
  | { kind: 'cheer'; t: number }
  | { kind: 'ride'; crouch: number };

const LIMBS = [
  ['spine_02', 'neck_01'],
  ['upperarm_l', 'lowerarm_l'],
  ['lowerarm_l', 'hand_l'],
  ['upperarm_r', 'lowerarm_r'],
  ['lowerarm_r', 'hand_r'],
  ['thigh_l', 'calf_l'],
  ['calf_l', 'foot_l'],
  ['thigh_r', 'calf_r'],
  ['calf_r', 'foot_r'],
] as const;
type Limb = (typeof LIMBS)[number][0];

interface Joint {
  bone: Object3D;
  child: Object3D;
  rest: Quaternion;
}

export interface Person {
  root: Group;
  body: Object3D;
  joints: Map<Limb, Joint>;
  size: number;
  dispose(): void;
}

function dye(mesh: Mesh, colours: Look['dye']): void {
  const source = mesh.geometry.getAttribute('color');
  if (!source) return;
  const pairs = Object.entries(colours).map(([from, to]) => [new Color(from), new Color(to)] as const);
  const out = new Float32Array(source.count * 3);
  for (let i = 0; i < source.count; i++) {
    let r = source.getX(i), g = source.getY(i), b = source.getZ(i);
    for (const [from, to] of pairs) {
      if (Math.abs(r - from.r) + Math.abs(g - from.g) + Math.abs(b - from.b) < 0.035) {
        ({ r, g, b } = to);
        break;
      }
    }
    out.set([r, g, b], i * 3);
  }
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.setAttribute('color', new BufferAttribute(out, 3));
}

export function makePerson(model: Object3D, look: Look): Person {
  const body = clone(model);
  const owned: Mesh['geometry'][] = [];
  body.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    // A posed limb can leave the rest pose's bounds; the whole crowd is hidden by distance instead.
    mesh.frustumCulled = false;
    if ((mesh.material as MeshStandardMaterial).name.includes('cloth')) {
      const before = mesh.geometry;
      dye(mesh, look.dye);
      if (mesh.geometry !== before) owned.push(mesh.geometry);
    }
  });
  const joints = new Map<Limb, Joint>();
  for (const [name, childName] of LIMBS) {
    const bone = body.getObjectByName(name), child = body.getObjectByName(childName);
    if (bone && child) joints.set(name, { bone, child, rest: bone.quaternion.clone() });
  }
  if (look.size < 0.8) body.getObjectByName('Head')?.scale.setScalar(1.24);
  body.scale.multiplyScalar(look.size);
  const root = new Group();
  root.add(body);
  return { root, body, joints, size: look.size, dispose: () => owned.forEach((g) => g.dispose()) };
}

const a = new Vector3(), b = new Vector3(), want = new Vector3();
const turn = new Quaternion(), frame = new Quaternion(), inverse = new Quaternion();

/** Turns a bone so it points along (x, y, z) in the person's own space: +x their left, +y up, +z the way they face. */
function aim(p: Person, limb: Limb, x: number, y: number, z: number): void {
  const j = p.joints.get(limb);
  if (!j) return;
  j.bone.updateWorldMatrix(true, false);
  j.child.updateWorldMatrix(false, false);
  a.setFromMatrixPosition(j.bone.matrixWorld);
  b.setFromMatrixPosition(j.child.matrixWorld).sub(a).normalize();
  want.set(x, y, z).normalize().applyQuaternion(p.root.getWorldQuaternion(frame));
  turn.setFromUnitVectors(b, want);
  j.bone.parent!.getWorldQuaternion(frame);
  turn.premultiply(inverse.copy(frame).invert()).multiply(frame);
  j.bone.quaternion.premultiply(turn);
}

function leg(p: Person, side: 'l' | 'r', swing: number, knee: number): void {
  const out = side === 'l' ? 0.04 : -0.04;
  aim(p, `thigh_${side}`, out, -Math.cos(swing), Math.sin(swing));
  aim(p, `calf_${side}`, out * 0.5, -Math.cos(swing - knee), Math.sin(swing - knee));
}

function arm(p: Person, side: 'l' | 'r', upper: [number, number, number], lower: [number, number, number]): void {
  const s = side === 'l' ? 1 : -1;
  aim(p, `upperarm_${side}`, s * upper[0], upper[1], upper[2]);
  aim(p, `lowerarm_${side}`, s * lower[0], lower[1], lower[2]);
}

/** Puts the person in a pose. Sets the body's own height offset; where the root stands is the caller's business. */
export function pose(p: Person, to: Pose): void {
  for (const j of p.joints.values()) j.bone.quaternion.copy(j.rest);
  p.root.updateWorldMatrix(true, true);
  let lift = 0;
  switch (to.kind) {
    case 'stand': {
      const s = Math.sin(to.t * 1.1) * 0.03;
      aim(p, 'spine_02', s, 1, 0.03);
      leg(p, 'l', 0.02, 0.04);
      leg(p, 'r', -0.02, 0.04);
      arm(p, 'l', [0.2, -1, 0.02 + s], [0.1, -1, 0.2]);
      arm(p, 'r', [0.2, -1, 0.02 - s], [0.1, -1, 0.2]);
      break;
    }
    case 'move': {
      const amp = 0.38 + 0.42 * to.run, s = Math.sin(to.phase), c = Math.cos(to.phase);
      aim(p, 'spine_02', 0, 1, 0.06 + 0.22 * to.run);
      leg(p, 'l', amp * s, 0.12 + (0.5 + 0.8 * to.run) * Math.max(0, c));
      leg(p, 'r', -amp * s, 0.12 + (0.5 + 0.8 * to.run) * Math.max(0, -c));
      const bend = 0.25 + 1.05 * to.run;
      for (const [side, k] of [['l', -1], ['r', 1]] as const) {
        const q = k * amp * s;
        arm(p, side, [0.2, -Math.cos(q), Math.sin(q)], [0.08, -Math.cos(q + bend), Math.sin(q + bend)]);
      }
      lift = Math.abs(c) * 0.05 * to.run;
      break;
    }
    case 'wave': {
      leg(p, 'l', 0.02, 0.04);
      leg(p, 'r', -0.02, 0.04);
      arm(p, 'l', [0.2, -1, 0.02], [0.1, -1, 0.2]);
      arm(p, 'r', [0.75, 0.75, 0.2], [0.15 + 0.5 * Math.sin(to.t * 7), 1, 0.15]);
      break;
    }
    case 'cheer': {
      const hop = Math.abs(Math.sin(to.t * 5.2));
      const knee = 0.55 * (1 - hop);
      leg(p, 'l', knee * 0.5, knee);
      leg(p, 'r', knee * 0.5, knee);
      arm(p, 'l', [0.55, 0.85, 0.1], [0.12, 1, 0.12]);
      arm(p, 'r', [0.55, 0.85, 0.1], [0.12, 1, 0.12]);
      lift = hop * 0.16;
      break;
    }
    case 'ride': {
      const k = to.crouch;
      aim(p, 'spine_02', 0, 1, 0.1 + 0.35 * k);
      leg(p, 'l', k, 2 * k);
      leg(p, 'r', k, 2 * k);
      // Hands out and up, on the two ropes.
      arm(p, 'l', [0.55, -0.15, 0.6], [-0.15, 0.85, 0.3]);
      arm(p, 'r', [0.55, -0.15, 0.6], [-0.15, 0.85, 0.3]);
      // The hips come down as the knees fold, so the feet stay on the board.
      lift = -0.82 * (1 - Math.cos(k));
      break;
    }
  }
  p.body.position.y = lift * p.size;
}

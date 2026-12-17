/**
 * What grows and lies in front of the gate: tall grass, ferns, marigold beds and two runs of dry-stone wall. Built in
 * code from three instanced meshes and three small canvas textures, so it adds no download and about 2,200 triangles.
 * It mounts after the first view and is set down on the town's ground collider.
 */
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, MeshLambertMaterial, Object3D, Raycaster, SRGBColorSpace, Vector3, type Material } from 'three';
import { standingSpot } from '../gateView.ts';
import type { Runtime } from '../runtime.ts';

/** A small deterministic generator: the same garden on every visit. */
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function picture(draw: (g: CanvasRenderingContext2D, r: () => number) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  draw(c.getContext('2d')!, dice(7));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function blades(g: CanvasRenderingContext2D, r: () => number) {
  for (let i = 0; i < 26; i++) {
    const x = 14 + r() * 100, h = 55 + r() * 70, lean = (r() - 0.5) * 50;
    g.fillStyle = `hsl(${72 + r() * 30} ${38 + r() * 18}% ${22 + r() * 17}%)`;
    g.beginPath();
    g.moveTo(x - 3.2, 128);
    g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
    g.quadraticCurveTo(x + lean * 0.3 + 3, 128 - h * 0.55, x + 3.2, 128);
    g.fill();
  }
}

function fern(g: CanvasRenderingContext2D, r: () => number) {
  for (let f = 0; f < 7; f++) {
    const a = -Math.PI / 2 + (f - 3) * 0.38, len = 85 + r() * 35;
    g.strokeStyle = g.fillStyle = `hsl(${92 + r() * 25} 42% ${20 + r() * 13}%)`;
    for (let s = 0.12; s < 1; s += 0.07) {
      const bend = (f - 3) * 14 * s * s;
      const x = 64 + Math.cos(a) * len * s + bend, y = 126 + Math.sin(a) * len * s + Math.abs(bend) * 0.7;
      const leaf = 17 * (1 - s) + 3;
      for (const side of [-1, 1]) {
        g.save();
        g.translate(x, y);
        g.rotate(a + side * 1.15);
        g.beginPath();
        g.ellipse(leaf / 2, 0, leaf / 2, 2.6, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
}

function marigolds(g: CanvasRenderingContext2D, r: () => number) {
  for (let i = 0; i < 34; i++) {
    g.fillStyle = `hsl(${95 + r() * 25} 40% ${18 + r() * 16}%)`;
    g.beginPath();
    g.ellipse(12 + r() * 104, 60 + r() * 64, 11 + r() * 7, 5 + r() * 4, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 17; i++) {
    const x = 16 + r() * 96, y = 24 + r() * 74, size = 8 + r() * 5;
    for (const [k, light] of [[1, 43], [0.68, 51], [0.36, 59]] as const) {
      g.fillStyle = `hsl(${26 + r() * 16} 96% ${light}%)`;
      g.beginPath();
      g.arc(x, y, size * k, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Two upright quads at right angles, standing on the origin, lit as if they faced up so neither goes black. */
function cross(): BufferGeometry {
  const p: number[] = [], uv: number[] = [], n: number[] = [], index: number[] = [];
  for (const [dx, dz] of [[0.5, 0], [0, 0.5]] as const) {
    const at = p.length / 3;
    p.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) n.push(0, 1, 0);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}

/** Low walls, from the spawn: [x1, z1, x2, z2] as offsets (x to the right, z towards the camera). */
const WALLS = [
  [-9.2, -2.7, -4.1, -2.7],
  [-4.1, -2.7, -4.1, 0.6],
  [5.3, -2.3, 10.4, -2.3],
  [5.3, -2.3, 5.3, 1],
] as const;
const BEDS = [
  [-6, -3.5, 11],
  [7.6, -3.1, 11],
] as const;

function build(rt: Runtime): { group: Group; dispose: () => void } {
  const r = dice(31);
  const [sx, , sz] = rt.layout.spawn.position;
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const ground = rt.ground as Object3D;
  const at = (x: number, z: number) => {
    ray.set(new Vector3(x, 40, z), down);
    return ray.intersectObject(ground, true)[0]?.point.y ?? rt.layout.spawn.position[1];
  };
  const group = new Group();
  const owned: { dispose: () => void }[] = [];
  const dummy = new Object3D();
  const plants = (texture: CanvasTexture, spots: [number, number, number][]) => {
    const material: Material = new MeshLambertMaterial({ map: texture, alphaTest: 0.4, side: DoubleSide });
    const geometry = cross();
    const mesh = new InstancedMesh(geometry, material, spots.length);
    spots.forEach(([x, z, size], i) => {
      dummy.position.set(x, at(x, z) - 0.03, z);
      dummy.rotation.set(0, r() * Math.PI, 0);
      dummy.scale.set(size * 1.15, size, size * 1.15);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.raycast = () => {};
    group.add(mesh);
    owned.push(texture, material, geometry, mesh);
  };
  /** Anywhere in front of the gate except the path down the middle. */
  const clear = [standingSpot(rt.layout.spawn, false), standingSpot(rt.layout.spawn, true)];
  const scatter = (n: number, min: number, max: number) => {
    const out: [number, number, number][] = [];
    while (out.length < n) {
      const x = (r() * 2 - 1) * 13, z = -9.5 + r() * 12.5;
      if (Math.abs(x) < 2.3 + r() * 0.5) continue;
      // Room for the companion to stand in, on a wide screen and on a narrow one.
      if (x > 0 && clear.some(([cx, cz]) => Math.hypot(sx + x - cx, (sz + z - cz) * 0.6) < 1.15)) continue;
      out.push([sx + x, sz + z, min + r() * (max - min)]);
    }
    return out;
  };
  plants(picture(blades), scatter(230, 0.28, 0.62));
  plants(picture(fern), [...scatter(14, 0.6, 0.95), [sx - 3.7, sz - 1.6, 1.05], [sx - 3.6, sz + 0.2, 0.9], [sx + 4.9, sz - 0.6, 0.95], [sx + 4.9, sz + 0.9, 0.85]]);
  plants(
    picture(marigolds),
    BEDS.flatMap(([x, z, n]) => Array.from({ length: n }, () => [sx + x + (r() - 0.5) * 2.8, sz + z + (r() - 0.5) * 1.1, 0.55 + r() * 0.3] as [number, number, number])),
  );

  const stones: { x: number; y: number; z: number; yaw: number; size: [number, number, number] }[] = [];
  for (const [x1, z1, x2, z2] of WALLS) {
    const length = Math.hypot(x2 - x1, z2 - z1), yaw = -Math.atan2(z2 - z1, x2 - x1);
    for (let course = 0; course < 3; course++) {
      for (let d = course * 0.2; d < length; ) {
        const w = 0.45 + r() * 0.35;
        const k = (d + w / 2) / length;
        const x = sx + x1 + (x2 - x1) * k, z = sz + z1 + (z2 - z1) * k;
        stones.push({ x, z, y: at(x, z) + 0.09 + course * 0.175, yaw: yaw + (r() - 0.5) * 0.12, size: [w * 0.97, 0.16 + r() * 0.05, 0.4 + r() * 0.12] });
        d += w;
      }
    }
  }
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshLambertMaterial();
  const wall = new InstancedMesh(geometry, material, stones.length);
  const colour = new Color();
  stones.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set((r() - 0.5) * 0.08, s.yaw, (r() - 0.5) * 0.08);
    dummy.scale.set(...s.size);
    dummy.updateMatrix();
    wall.setMatrixAt(i, dummy.matrix);
    wall.setColorAt(i, colour.setHSL(0.09, 0.08 + r() * 0.08, 0.2 + r() * 0.17));
  });
  wall.raycast = () => {};
  group.add(wall);
  owned.push(geometry, material, wall);
  return { group, dispose: () => owned.forEach((o) => o.dispose()) };
}

export function GateDressing({ rt }: { rt: Runtime }) {
  const [made, setMade] = useState<{ group: Group; dispose: () => void } | null>(null);
  // The collider arrives with the town; a village without one (the greybox) gets no garden.
  useFrame(() => {
    if (!made && rt.ground && rt.layout.areas.some((a) => a.id === 'gate')) setMade(build(rt));
  });
  useEffect(() => () => made?.dispose(), [made]);
  return made ? <primitive object={made.group} dispose={null} /> : null;
}

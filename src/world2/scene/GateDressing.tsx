/**
 * What is added around the gate after the first view: grass blades that sway, ferns and marigolds, dry-stone walls, edge
 * stones along every path, shutters on the two houses, a tree at each side and terraced hills with pines behind them.
 * Everything is built in code or cloned from the town's own kit, instanced, and set down on the ground collider.
 */
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Raycaster, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3, type Material, type Scene } from 'three';
import type { Tier } from '../contracts.ts';
import { standingSpot } from '../gateView.ts';
import type { Runtime } from '../runtime.ts';
import { relief, reliefStrength } from './surfaces.ts';

/** A small deterministic generator: the same garden on every visit. */
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function picture(draw: (g: CanvasRenderingContext2D, r: () => number) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  draw(c.getContext('2d')!, dice(7));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function fern(g: CanvasRenderingContext2D, r: () => number) {
  for (let f = 0; f < 7; f++) {
    const a = -Math.PI / 2 + (f - 3) * 0.38, len = 85 + r() * 35;
    g.fillStyle = `hsl(${92 + r() * 25} 42% ${20 + r() * 13}%)`;
    for (let s = 0.12; s < 1; s += 0.07) {
      const bend = (f - 3) * 14 * s * s;
      const leaf = 17 * (1 - s) + 3;
      for (const side of [-1, 1]) {
        g.save();
        g.translate(64 + Math.cos(a) * len * s + bend, 126 + Math.sin(a) * len * s + Math.abs(bend) * 0.7);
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

/** Geometry from flat lists. Normals point up, so thin leaves and blades never go black from behind. */
function sheet(p: number[], index: number[], uv?: number[], colour?: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  if (colour) g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.setIndex(index);
  return g;
}

const cross = () => sheet([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);

/** A clump of curved blades, dark at the root and light at the tip. Three triangles a blade, one on a phone. */
export function clump(blades: number, curved: boolean): BufferGeometry {
  const r = dice(5), p: number[] = [], c: number[] = [], index: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * Math.PI * 2, out = r() * 0.55, x = Math.cos(a) * out, z = Math.sin(a) * out;
    const h = 0.55 + r() * 0.6, w = 0.045 + r() * 0.035, lean = 0.15 + r() * 0.35;
    const sx = -Math.sin(a) * w, sz = Math.cos(a) * w, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    const at = p.length / 3;
    p.push(x - sx, 0, z - sz, x + sx, 0, z + sz);
    c.push(0.05, 0.11, 0.015, 0.05, 0.11, 0.015);
    if (curved) {
      p.push(x + lx * 0.3 - sx * 0.6, h * 0.6, z + lz * 0.3 - sz * 0.6, x + lx * 0.3 + sx * 0.6, h * 0.6, z + lz * 0.3 + sz * 0.6);
      c.push(0.16, 0.28, 0.04, 0.16, 0.28, 0.04);
      index.push(at, at + 1, at + 3, at, at + 3, at + 2, at + 2, at + 3, at + 4);
    } else index.push(at, at + 1, at + 2);
    p.push(x + lx, h, z + lz);
    c.push(0.36, 0.45, 0.1);
  }
  return sheet(p, index, undefined, c);
}

const sway = { value: 0 };

/** From the spawn: [x1, z1, x2, z2], x to the right, z towards the camera. */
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
/** Ribbon widths in the town model, by path id. */
const PATH_WIDTH: Record<string, number> = { main: 3.6, ghat: 2.7, bazaar_loop: 3.4 };

/**
 * A terraced hill beyond each side of the village, high enough to show over the roofs from the gate:
 * centre x and z, radius, height, shape, tree size. Both stand further out than they look, with their feet off the
 * places a visitor can stand (the west one used to cover the workshop, the east one the Ping ground).
 */
export const SIDE_HILLS = [[-141, -97.4, 80, 66, -108, 1.25], [144.5, -87.4, 100, 70, 116, 1.25]] as const;

/** How far a side hill reaches from its centre, at step `k` of its height and angle `a`. */
export const hillRing = (radius: number, phase: number, k: number, a: number, steps = 15) =>
  radius * (1 - k / (steps + 1)) * (1 + 0.13 * Math.sin(a * 3 + phase) + 0.07 * Math.sin(a * 7 + k * 0.3));

function build(rt: Runtime, tier: Tier, scene: Scene): { group: Group; dispose: () => void } {
  const r = dice(31);
  const rich = tier === 2;
  const [sx, sy, sz] = rt.layout.spawn.position;
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const at = (x: number, z: number) => {
    ray.set(new Vector3(x, 40, z), down);
    return ray.intersectObject(rt.ground as Object3D, true)[0]?.point.y ?? sy;
  };
  const group = new Group();
  const owned: { dispose: () => void }[] = [];
  const dummy = new Object3D();
  const colour = new Color();
  type Spot = { x: number; y: number; z: number; yaw?: number; size: [number, number, number]; colour?: Color | number };
  const scatterMesh = (geometry: BufferGeometry, material: Material, spots: Spot[], cast = false) => {
    const mesh = new InstancedMesh(geometry, material, spots.length);
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw ?? 0, 0);
      dummy.scale.set(...s.size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (s.colour !== undefined) mesh.setColorAt(i, colour.set(s.colour));
    });
    mesh.raycast = () => {};
    mesh.userData.cast = cast;
    group.add(mesh);
    owned.push(geometry, material, mesh);
    return mesh;
  };

  const clear = [standingSpot(rt.layout.spawn, false), standingSpot(rt.opening.spawn, true)];
  /** Anywhere in front of the gate except the path down the middle; short around the companion's spot. */
  const scatter = (n: number, min: number, max: number) => {
    const out: Spot[] = [];
    while (out.length < n) {
      const dx = (r() * 2 - 1) * 15, x = sx + dx, z = sz - 11 + r() * 15.5;
      if (Math.abs(dx) < 1.95 + r() * 0.3) continue;
      const near = clear.some(([cx, cz]) => Math.hypot(x - cx, (z - cz) * 0.6) < 0.75);
      const size = (min + r() * (max - min)) * (near ? 0.45 : 1);
      out.push({ x, z, y: at(x, z) - 0.03, yaw: r() * Math.PI, size: [size * 1.15, size, size * 1.15] });
    }
    return out;
  };

  const grass = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  if (rich && !rt.reduced)
    grass.onBeforeCompile = (shader) => {
      shader.uniforms.sway = sway;
      shader.vertexShader = 'uniform float sway;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 root = instanceMatrix[3];\ntransformed.xz += transformed.y * transformed.y * 0.16 * vec2(sin(sway * 1.7 + root.x * 0.6 + root.z * 0.4), cos(sway * 1.3 + root.z * 0.7));');
    };
  scatterMesh(rich ? clump(7, true) : clump(5, false), grass, scatter(rich ? 1500 : 420, 0.22, 0.46));

  const cards = (texture: CanvasTexture, spots: Spot[]) => {
    owned.push(texture);
    scatterMesh(cross(), new MeshLambertMaterial({ map: texture, alphaTest: 0.4, side: DoubleSide }), spots);
  };
  const one = (dx: number, dz: number, size: number): Spot => ({ x: sx + dx, z: sz + dz, y: at(sx + dx, sz + dz) - 0.03, yaw: r() * 3, size: [size * 1.15, size, size * 1.15] });
  cards(picture(fern), [...scatter(14, 0.6, 0.95), one(-3.7, -1.6, 1.05), one(-3.6, 0.2, 0.9), one(4.9, -0.6, 0.95), one(4.9, 0.9, 0.85)]);
  cards(picture(marigolds), BEDS.flatMap(([x, z, n]) => Array.from({ length: n }, () => one(x + (r() - 0.5) * 2.8, z + (r() - 0.5) * 1.1, 0.55 + r() * 0.3))));

  const stones: Spot[] = [];
  const grey = () => new Color().setHSL(0.09, 0.08 + r() * 0.08, 0.2 + r() * 0.17);
  for (const [x1, z1, x2, z2] of WALLS) {
    const length = Math.hypot(x2 - x1, z2 - z1), yaw = -Math.atan2(z2 - z1, x2 - x1);
    for (let course = 0; course < 3; course++)
      for (let d = course * 0.2; d < length; ) {
        const w = 0.45 + r() * 0.35, k = (d + w / 2) / length;
        const x = sx + x1 + (x2 - x1) * k, z = sz + z1 + (z2 - z1) * k;
        stones.push({ x, z, y: at(x, z) + 0.09 + course * 0.175, yaw, size: [w * 0.97, 0.16 + r() * 0.05, 0.4 + r() * 0.12], colour: grey() });
        d += w;
      }
  }
  scatterMesh(new BoxGeometry(), new MeshLambertMaterial(), stones, true);

  const edges: Spot[] = [];
  for (const path of rt.layout.paths) {
    const half = (PATH_WIDTH[path.id] ?? 2.9) / 2;
    path.points.slice(1).forEach((b, i) => {
      const a = path.points[i]!, length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const nx = -(b[2] - a[2]) / length, nz = (b[0] - a[0]) / length;
      for (let d = r(); d < length; d += (rich ? 0.65 : 1.5) + r() * 0.5)
        for (const side of [-1, 1]) {
          const off = side * (half + r() * 0.3);
          const x = a[0] + ((b[0] - a[0]) * d) / length + nx * off, z = a[2] + ((b[2] - a[2]) * d) / length + nz * off;
          // Not in the river, and not across the paved square.
          if (x > 61 || (x > -15 && x < 17 && z > 13 && z < 32)) continue;
          const s = 0.075 + r() * 0.075;
          edges.push({ x, z, y: at(x, z) + s * 0.2, yaw: r() * 3, size: [s * 1.4, s * 0.65, s], colour: grey() });
        }
    });
  }
  scatterMesh(new IcosahedronGeometry(1, 0), new MeshLambertMaterial({ flatShading: true }), edges);

  // Green shutters and a dark frame on the upstairs windows that face the gate road (the backs of the two shops).
  const joinery: Spot[] = [];
  for (const [hx, w, face] of [[-10.5, 8, 38.75], [13.5, 8.5, 38.65]] as const)
    for (const side of [-0.25, 0.25]) {
      const x = hx + side * w, z = face;
      joinery.push({ x, z: z + 0.03, y: 4.17, size: [0.87, 0.97, 0.06], colour: 0x140e0a });
      joinery.push({ x, z: z + 0.07, y: 4.17, size: [0.06, 0.97, 0.08], colour: 0x3b2314 });
      joinery.push({ x, z: z + 0.07, y: 4.17, size: [0.87, 0.06, 0.08], colour: 0x3b2314 });
      joinery.push({ x, z: z + 0.11, y: 4.72, size: [1.35, 0.14, 0.24], colour: 0x3b2314 });
      joinery.push({ x, z: z + 0.11, y: 3.63, size: [1.2, 0.12, 0.24], colour: 0x3b2314 });
      for (const leaf of [-1, 1]) {
        joinery.push({ x: x + leaf * 0.74, z: z + 0.06, y: 4.17, size: [0.5, 1, 0.07], colour: 0x2f5a33 });
        for (let slat = 0; slat < 5; slat++) joinery.push({ x: x + leaf * 0.74, z: z + 0.105, y: 3.83 + slat * 0.17, size: [0.4, 0.07, 0.04], colour: 0x3f7442 });
      }
    }
  scatterMesh(new BoxGeometry(), new MeshLambertMaterial(), joinery, true);

  // Trees are cloned from the ones the town already carries.
  let bark: InstancedMesh | undefined, pine: InstancedMesh | undefined;
  scene.traverse((o) => {
    const m = o as InstancedMesh;
    if (!m.isInstancedMesh) return;
    const name = (m.material as Material).name;
    if (name === 'kit Bark_NormalTree' && m.parent!.children.some((c) => ((c as Mesh).material as Material | undefined)?.name === 'pipal leaves')) bark ??= m;
    if (name === 'kit Leaves_Pine' && m.geometry.index?.count === 135) pine ??= m;
  });
  const plant = (parts: InstancedMesh[], spots: [number, number, number, number, number][], cast: boolean) => {
    const measure = parts[0]!;
    measure.geometry.computeBoundingBox();
    const first = new Matrix4();
    measure.getMatrixAt(0, first);
    const box = measure.geometry.boundingBox!.clone().applyMatrix4(first.premultiply(measure.matrixWorld));
    // Takes the first instance back to the origin, standing on it, one unit tall.
    const k = 1 / (box.max.y - box.min.y);
    const unit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
    for (const part of parts) {
      const mesh = new InstancedMesh(part.geometry, part.material, spots.length);
      const own = new Matrix4();
      part.getMatrixAt(0, own);
      own.premultiply(part.matrixWorld).premultiply(unit);
      spots.forEach(([x, y, z, height, yaw], i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(height);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix.clone().multiply(own));
      });
      mesh.raycast = () => {};
      mesh.frustumCulled = false;
      mesh.userData.cast = cast;
      group.add(mesh);
      owned.push(mesh);
    }
  };
  const trees: [number, number, number][] = [[-6.9, -5.4, 4.5], [-8.3, -6.8, 3.6], [6.7, -5.4, 4.8]];
  if (bark)
    plant(
      bark.parent!.children as InstancedMesh[],
      trees.map(([dx, dz, h], i) => [sx + dx, at(sx + dx, sz + dz), sz + dz, h, i * 2.1]),
      true,
    );

  const hp: number[] = [], hc: number[] = [], hi: number[] = [];
  const pines: [number, number, number, number, number][] = [];
  for (const [cx, cz, radius, top, phase, scale] of SIDE_HILLS) {
    const steps = 15, seg = 40, start = hp.length / 3;
    const ring = (k: number, a: number) => hillRing(radius, phase, k, a, steps);
    for (let k = 0; k <= steps; k++)
      for (let lip = 0; lip < 2; lip++)
        for (let s = 0; s <= seg; s++) {
          const a = (s / seg) * Math.PI * 2, d = ring(k, a);
          hp.push(cx + Math.cos(a) * d, ((k + lip) / (steps + 1)) * top, cz + Math.sin(a) * d * 0.8);
          const g = lip ? 0.3 + 0.08 * Math.sin(k * 2.3 + s * 0.4) : 0.24;
          hc.push(lip ? g * 0.78 : 0.2, g, lip ? 0.1 : 0.07);
          if (s < seg && (k < steps || !lip)) {
            const v = start + (k * 2 + lip) * (seg + 1) + s;
            hi.push(v, v + seg + 1, v + 1, v + 1, v + seg + 1, v + seg + 2);
          }
        }
    for (let n = 0; n < (rich ? 55 : 22); n++) {
      const k = r() * steps, a = r() * Math.PI * 2, d = ring(k, a);
      pines.push([cx + Math.cos(a) * d, (k / (steps + 1)) * top, cz + Math.sin(a) * d * 0.8, (6 + r() * 5) * scale, r() * 6]);
    }
  }
  const hills = new Mesh(sheet(hp, hi, undefined, hc), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  hills.raycast = () => {};
  hills.userData.cast = false;
  group.add(hills);
  owned.push(hills.geometry, hills.material as Material);
  if (pine) plant([pine], pines, false);
  else scatterMesh(new ConeGeometry(0.3, 1, 5).translate(0, 0.5, 0), new MeshLambertMaterial({ color: 0x2c4a22 }), pines.map(([x, y, z, h]) => ({ x, y, z, size: [h, h, h] })));

  if (rich) {
    // The cobbles' relief is desktop-only and comes late; until then the paths are flat.
    new TextureLoader().load(`${import.meta.env.BASE_URL}world2/cobble-normal.webp`, (t) => {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 4;
      relief.value = t;
      reliefStrength.value = 0.75;
    });
  } else {
    // No shadow map on a phone: a soft pool of shade under each tree, leaning away from the sun.
    scatterMesh(
      new CircleGeometry(1, 20).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0x1b1606, transparent: true, opacity: 0.28, depthWrite: false }),
      trees.map(([dx, dz, h]) => ({ x: sx + dx + h * 0.55, z: sz + dz - h * 0.42, y: at(sx + dx + h * 0.55, sz + dz - h * 0.42) + 0.06, yaw: 0.65, size: [h * 0.85, 1, h * 0.36] })),
    );
  }

  return { group, dispose: () => owned.forEach((o) => o.dispose()) };
}

export function GateDressing({ rt, tier }: { rt: Runtime; tier: Tier }) {
  const [made, setMade] = useState<{ group: Group; dispose: () => void } | null>(null);
  // The collider arrives with the town; a village without one (the greybox) gets no garden.
  useFrame(({ scene }, delta) => {
    sway.value += delta;
    if (!made && rt.ground && rt.layout.areas.some((a) => a.id === 'gate')) setMade(build(rt, tier, scene));
  });
  useEffect(() => () => made?.dispose(), [made]);
  return made ? <primitive object={made.group} dispose={null} /> : null;
}

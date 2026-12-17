/** Walking maths for world2: areas, wall sliding and routes along the layout's paths. No three.js, so it is tested on its own. */
import type { AreaId, LayoutFile, Vec3 } from './contracts.ts';

type Wall = LayoutFile['walls'][number];

export const BODY_RADIUS = 0.3;

export function inPolygon(x: number, z: number, polygon: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i]!;
    const [xj, zj] = polygon[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function areaAt(layout: LayoutFile, x: number, z: number): AreaId | null {
  return layout.areas.find((a) => inPolygon(x, z, a.polygon))?.id ?? null;
}

function slideStep(x: number, z: number, walls: readonly Wall[], radius: number): [number, number] {
  // Two passes settle a corner, where leaving one wall can push the body into the other.
  for (let pass = 0; pass < 2; pass++) {
    for (const [x1, z1, x2, z2] of walls) {
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz;
      const t = len2 ? Math.min(1, Math.max(0, ((x - x1) * dx + (z - z1) * dz) / len2)) : 0;
      const px = x1 + dx * t, pz = z1 + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d >= radius || d === 0) continue;
      x = px + ((x - px) / d) * radius;
      z = pz + ((z - pz) / d) * radius;
    }
  }
  return [x, z];
}

/** Moves a circular body from one point toward another, sliding along walls. Long moves are cut up so none is jumped. */
export function slide(from: readonly [number, number], to: readonly [number, number], walls: readonly Wall[], radius = BODY_RADIUS): [number, number] {
  const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (radius * 0.5)));
  const sx = (to[0] - from[0]) / n, sz = (to[1] - from[1]) / n;
  let [x, z] = from;
  for (let i = 0; i < n; i++) [x, z] = slideStep(x + sx, z + sz, walls, radius);
  return [x, z];
}

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Path points closer than this are treated as joined, so lanes that meet in Blender meet here too. */
const JOIN = 3;

/**
 * The shortest walk from `from` to `to` along the layout's paths, both ends included.
 * With no paths, or none that connects the two, it is the straight line.
 */
export function route(paths: LayoutFile['paths'], from: Vec3, to: Vec3): Vec3[] {
  const nodes: Vec3[] = [];
  const edges: Map<number, number>[] = [];
  const link = (a: number, b: number) => {
    const d = flat(nodes[a]!, nodes[b]!);
    edges[a]!.set(b, d);
    edges[b]!.set(a, d);
  };
  for (const path of paths) {
    path.points.forEach((p, i) => {
      nodes.push(p);
      edges.push(new Map());
      if (i > 0) link(nodes.length - 1, nodes.length - 2);
    });
  }
  if (!nodes.length) return [from, to];
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++) if (flat(nodes[a]!, nodes[b]!) <= JOIN) link(a, b);

  const nearest = (p: Vec3) => nodes.reduce((best, n, i) => (flat(n, p) < flat(nodes[best]!, p) ? i : best), 0);
  const start = nearest(from), goal = nearest(to);
  const dist = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  dist[start] = 0;
  while (open.size) {
    let u = -1;
    for (const i of open) if (u < 0 || dist[i]! < dist[u]!) u = i;
    if (dist[u] === Infinity || u === goal) break;
    open.delete(u);
    for (const [v, w] of edges[u]!) {
      if (dist[u]! + w < dist[v]!) {
        dist[v] = dist[u]! + w;
        prev[v] = u;
      }
    }
  }
  if (dist[goal] === Infinity) return [from, to];
  const via: Vec3[] = [];
  for (let i = goal; i >= 0; i = prev[i]!) via.unshift(nodes[i]!);
  // Walking to the path only to walk straight back is longer than not using it.
  const along = flat(from, via[0]!) + dist[goal]! + flat(via[via.length - 1]!, to);
  if (flat(from, to) < JOIN * 2 && along > flat(from, to) * 1.5) return [from, to];
  return [from, ...via, to];
}

export function pathLength(points: readonly Vec3[]): number {
  return points.reduce((sum, p, i) => (i ? sum + flat(points[i - 1]!, p) : 0), 0);
}

/** The point `distance` metres along a polyline (clamped to its ends). */
export function pointAlong(points: readonly Vec3[], distance: number): Vec3 {
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const d = flat(a, b);
    if (left <= d && d > 0) {
      const t = left / d;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    left -= d;
  }
  return points[points.length - 1]!;
}

/** Whether a body walking straight from one point to the other gets there without a wall turning it aside. */
export function clearWalk(from: Vec3, to: Vec3, walls: readonly Wall[]): boolean {
  const [x, z] = slide([from[0], from[2]], [to[0], to[2]], walls);
  return Math.hypot(x - to[0], z - to[2]) < 0.4;
}

/**
 * The points to walk through to reach a clicked spot: straight there if nothing is in the way, otherwise along the
 * paths, leaving out every path point that can be cut past.
 */
export function planWalk(layout: Pick<LayoutFile, 'paths' | 'walls'>, from: Vec3, to: Vec3): Vec3[] {
  if (clearWalk(from, to, layout.walls)) return [to];
  const path = route(layout.paths, from, to);
  const walk: Vec3[] = [];
  let at = 0;
  while (at < path.length - 1) {
    let next = path.length - 1;
    while (next > at + 1 && !clearWalk(path[at]!, path[next]!, layout.walls)) next--;
    walk.push(path[next]!);
    at = next;
  }
  return walk;
}

/** How far a chapter camera stays above the ground. */
export const CAMERA_CLEARANCE = 1.6;

/**
 * A height for a chapter camera that wants to be at `y`: never closer to the ground than the clearance, and raised
 * further while `blocked` says terrain is between it and its subject. `lift` is what earlier frames of the same shot
 * needed; pass the result back in, so a shot only ever rises and does not bob as the line clears and blocks.
 */
export function cameraLift(y: number, ground: number | null, lift: number, blocked: (y: number) => boolean, max = 24): { y: number; lift: number } {
  const base = ground === null ? y : Math.max(y, ground + CAMERA_CLEARANCE);
  let up = lift;
  while (up < max && blocked(base + up)) up = Math.min(max, up + 0.75);
  return { y: base + up, lift: up };
}

/** Yaw (about +y, 0 facing north / -z) that looks from one point toward another. */
export const yawToward = (from: Vec3, to: Vec3): number => Math.atan2(from[0] - to[0], from[2] - to[2]);

/**
 * The big map: the camera its painting was rendered through, and the places pinned on it. The pins are projected
 * through the same camera, so they sit on their places whatever the layout says. No React and no three.js.
 */
import type { BoardContent, LayoutFile, Vec3 } from './contracts.ts';
import { areaPlaces, boardPlaces, type Place } from './places.ts';

export interface MapCamera {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Width over height of the painting. */
  aspect: number;
}

/** public/world2/map.webp is the village seen through this. Change it and the painting must be rendered again. */
export const MAP_CAMERA: MapCamera = { position: [0, 112, 158], target: [0, 0, -5], fov: 38, aspect: 1.6 };

/** Where a world point falls on the painting: 0 to 1 from the left and from the top. */
export function project(camera: MapCamera, p: Vec3): { x: number; y: number } {
  const [ex, ey, ez] = camera.position;
  let fx = camera.target[0] - ex, fy = camera.target[1] - ey, fz = camera.target[2] - ez;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // Right is forward x up; the camera never looks straight down, so this is never zero.
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz);
  rx /= rl;
  rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const dx = p[0] - ex, dy = p[1] - ey, dz = p[2] - ez;
  const depth = dx * fx + dy * fy + dz * fz;
  const half = Math.tan((camera.fov * Math.PI) / 360) * depth;
  return { x: 0.5 + (dx * rx + dz * rz) / (2 * half * camera.aspect), y: 0.5 - (dx * ux + dy * uy + dz * uz) / (2 * half) };
}

export interface MapPin {
  place: Place;
  label: string;
  line: string;
  x: number;
  y: number;
}

/** Plain descriptions of what stands in each place. */
const LINES: Record<string, string> = {
  'area:gate': 'The way into the village',
  'area:studio_lane': 'A lane of houses on the west side',
  'area:bazaar': 'The market square',
  'area:chautara': 'The stone rest place under the pipal tree',
  'area:workshop_yard': 'The yard with the workshop',
  'area:river_ghat': 'The steps and bridge by the river',
  'area:hill_view': 'The pavilion facing the mountains',
  'area:ping_ground': 'The bamboo swing put up for Dashain',
  projects: 'Project boards at the edge of the square',
};

export function mapPins(layout: LayoutFile, boards: readonly BoardContent[], camera: MapCamera = MAP_CAMERA): MapPin[] {
  const y = layout.spawn.position[1];
  const pins = areaPlaces(layout).map((place) => {
    const area = layout.areas.find((a) => a.id === place.area)!;
    const n = area.polygon.length;
    const at: Vec3 = [area.polygon.reduce((s, p) => s + p[0], 0) / n, y, area.polygon.reduce((s, p) => s + p[1], 0) / n];
    return { place, label: place.label, line: LINES[place.key] ?? '', ...project(camera, at) };
  });
  // The boards on the square are one destination: stand back far enough to see them together.
  const square = boardPlaces(layout, boards).filter((p) => layout.areas.find((a) => a.id === 'bazaar' && inside(a.polygon, p.focus)));
  if (square.length) {
    const n = square.length;
    const focus: Vec3 = [square.reduce((s, p) => s + p.focus[0], 0) / n, square.reduce((s, p) => s + p.focus[1], 0) / n, square.reduce((s, p) => s + p.focus[2], 0) / n];
    const place: Place = { key: 'projects', label: 'Projects', stand: [focus[0], y, focus[2] + 8], focus, area: null, board: null };
    // Pinned on the right-hand board, clear of the Bazaar's own pin.
    const right = square.reduce((a, b) => (b.focus[0] > a.focus[0] ? b : a));
    pins.push({ place, label: 'Projects', line: LINES.projects!, ...project(camera, [right.focus[0] + 19, y, right.focus[2] - 6]) });
  }
  return pins;
}

function inside(polygon: readonly [number, number][], p: Vec3): boolean {
  const xs = polygon.map((q) => q[0]), zs = polygon.map((q) => q[1]);
  return p[0] >= Math.min(...xs) && p[0] <= Math.max(...xs) && p[2] >= Math.min(...zs) && p[2] <= Math.max(...zs);
}

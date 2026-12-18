/** Where quick travel puts the visitor, and what they are facing when the picture comes back. */
import type { AreaId, BoardContent, LayoutFile, Vec3 } from './contracts.ts';
import { yawToward } from './nav.ts';

export interface Place {
  key: string;
  label: string;
  /** Where the visitor stands. */
  stand: Vec3;
  /** What they face. */
  focus: Vec3;
  area: AreaId | null;
  board: BoardContent | null;
}

/**
 * Hand-placed for the village: each stand is on open ground inside its area, far enough back to see the focus, and
 * outside its chapter's trigger where there is room, so the visitor sees the place before the film starts.
 */
const AREAS: Record<AreaId, { label: string; stand: [number, number]; focus: Vec3 }> = {
  gate: { label: 'Gate', stand: [2, 56], focus: [2, 2, 39] },
  studio_lane: { label: 'Studio lane', stand: [-40.5, 19.6], focus: [-52, 1.8, 18] },
  bazaar: { label: 'Bazaar', stand: [0, 30], focus: [0, 2, 15] },
  chautara: { label: 'Chautara', stand: [-4.6, -4.6], focus: [8, 3, -4] },
  workshop_yard: { label: 'Workshop yard', stand: [-42, -19], focus: [-52, 1.8, -28] },
  river_ghat: { label: 'River ghat', stand: [56, -2.5], focus: [70, 0.7, 3] },
  hill_view: { label: 'Hill view', stand: [9.5, -43], focus: [7.5, 4.5, -63] },
  ping_ground: { label: 'Ping ground', stand: [39.75, -23.95], focus: [41, 4.6, -33] },
};

/** How far in front of a board to stand. */
const BOARD_GAP = 4;

export function areaPlaces(layout: LayoutFile): Place[] {
  return layout.areas.map((area) => {
    const known = AREAS[area.id];
    const n = area.polygon.length;
    const cx = area.polygon.reduce((s, p) => s + p[0], 0) / n, cz = area.polygon.reduce((s, p) => s + p[1], 0) / n;
    const y = layout.spawn.position[1];
    // A layout these points were not made for (a test village, a later town): stand in the middle of the area.
    const fits = known && inBox(known.stand, area.polygon);
    const stand: Vec3 = fits ? [known.stand[0], y, known.stand[1]] : [cx, y, cz];
    const focus: Vec3 = fits ? known.focus : [cx, y + 1.6, cz - 6];
    return { key: `area:${area.id}`, label: known?.label ?? area.label, stand, focus, area: area.id, board: null };
  });
}

export function boardPlaces(layout: LayoutFile, boards: readonly BoardContent[]): Place[] {
  return boards.flatMap((board) => {
    const a = layout.anchors.find((x) => x.id === board.anchor);
    if (!a) return [];
    const stand: Vec3 = [a.position[0] + Math.sin(a.yaw) * BOARD_GAP, layout.spawn.position[1], a.position[2] + Math.cos(a.yaw) * BOARD_GAP];
    return [{ key: `board:${board.id}`, label: board.title, stand, focus: a.position, area: null, board }];
  });
}

/**
 * How far (px, down is positive) a map label must move so the visitor's arrow does not cover it. Coordinates are px in
 * the map field: `top` is where the label normally starts, `dot` its place's marker.
 */
export function labelShift(
  label: { left: number; top: number; width: number; height: number },
  dot: number,
  arrow: { x: number; y: number; r: number },
  field: number,
): number {
  const gap = 2;
  const clear = arrow.x + arrow.r < label.left || arrow.x - arrow.r > label.left + label.width || arrow.y + arrow.r < label.top || arrow.y - arrow.r > label.top + label.height;
  if (clear) return 0;
  const down = arrow.y + arrow.r + gap - label.top;
  const up = Math.min(dot - 6, arrow.y - arrow.r - gap) - label.height - label.top;
  // Below the arrow unless that runs off the map or is the longer way.
  return label.top + down + label.height <= field + 10 && down <= -up ? down : up;
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * How far each map label moves so that none covers another or, where there is room, the visitor's arrow. The label
 * of the area the visitor is in is placed first and the rest give way to it, each by as little as it can.
 */
export function labelShifts(labels: readonly (Box & { dot: number; current: boolean })[], arrow: { x: number; y: number; r: number }, field: number): number[] {
  const gap = 1;
  const placed: Box[] = [];
  const out = labels.map(() => 0);
  const order = labels.map((_, i) => i).sort((a, b) => Number(labels[b]!.current) - Number(labels[a]!.current) || labels[a]!.top - labels[b]!.top);
  for (const i of order) {
    const l = labels[i]!;
    const first = labelShift(l, l.dot, arrow, field);
    const free = (shift: number) => {
      const top = l.top + shift;
      return top >= -10 && top + l.height <= field + 10 && placed.every((p) => p.left >= l.left + l.width + gap || l.left >= p.left + p.width + gap || p.top >= top + l.height + gap || top >= p.top + p.height + gap);
    };
    let best: number | null = null;
    for (const offArrow of [true, false]) {
      for (let d = 0; best === null && d <= field; d++) {
        for (const shift of d ? [first + d, first - d] : [first]) {
          if (!free(shift) || (offArrow && labelShift({ ...l, top: l.top + shift }, l.dot, arrow, field) !== 0)) continue;
          best = Math.round(shift);
          break;
        }
      }
    }
    out[i] = best ?? Math.round(first);
    placed.push({ ...l, top: l.top + out[i]! });
  }
  return out;
}

function inBox([x, z]: [number, number], polygon: readonly [number, number][]): boolean {
  const xs = polygon.map((p) => p[0]), zs = polygon.map((p) => p[1]);
  return x >= Math.min(...xs) && x <= Math.max(...xs) && z >= Math.min(...zs) && z <= Math.max(...zs);
}

/** The view that faces `focus` from eye height above `stand`. */
export function facing(stand: Vec3, focus: Vec3, eye = 1.6): { yaw: number; pitch: number } {
  const flat = Math.hypot(focus[0] - stand[0], focus[2] - stand[2]);
  return { yaw: yawToward(stand, focus), pitch: Math.min(0.6, Math.max(-0.6, Math.atan2(focus[1] - (stand[1] + eye), flat))) };
}

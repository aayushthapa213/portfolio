import { labelShift, labelShifts } from '../../src/world2/places.ts';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LayoutFile, Vec3 } from '../../src/world2/contracts.ts';
import { DRAG_THRESHOLD, PITCH_LIMIT, RUN_SPEED, WALK_SPEED, dragLook, drive, isDrag, nearestAngle } from '../../src/world2/controls.ts';
import { clearWalk, planWalk, slide } from '../../src/world2/nav.ts';
import { areaPlaces, boardPlaces, facing } from '../../src/world2/places.ts';
import { BOARDS } from '../../src/world2/content/story.ts';
import { createRuntime } from '../../src/world2/runtime.ts';
import { areaAt } from '../../src/world2/nav.ts';

const town = JSON.parse(readFileSync('public/models/env/town.layout.json', 'utf8')) as LayoutFile;

describe('drag to look', () => {
  const flat = { yaw: 0, pitch: 0 };

  it('turns 180 degrees in half the screen width with a mouse', () => {
    expect(dragLook(flat, 720, 0, 1440, false).yaw).toBeCloseTo(Math.PI);
    expect(dragLook(flat, -720, 0, 1440, false).yaw).toBeCloseTo(-Math.PI);
  });

  it('turns 180 degrees in the whole width with a finger', () => {
    expect(dragLook(flat, 390, 0, 390, true).yaw).toBeCloseTo(Math.PI);
  });

  it('does not clamp a fast drag: one big event equals many small ones', () => {
    let many = flat;
    for (let i = 0; i < 60; i++) many = dragLook(many, 10, 0, 1440, false);
    expect(dragLook(flat, 600, 0, 1440, false).yaw).toBeCloseTo(many.yaw);
  });

  it('looks up and down, clamped to the pitch limit', () => {
    expect(dragLook(flat, 0, 60, 1440, false).pitch).toBeCloseTo((60 * Math.PI) / 720);
    expect(dragLook(flat, 0, 5000, 1440, false).pitch).toBe(PITCH_LIMIT);
    expect(dragLook(flat, 0, -5000, 1440, false).pitch).toBe(-PITCH_LIMIT);
  });

  it('eases to a new direction the short way round', () => {
    expect(nearestAngle(3, -3)).toBeCloseTo(2 * Math.PI - 3);
    expect(nearestAngle(4 * Math.PI + 0.1, 0)).toBeCloseTo(4 * Math.PI);
  });
});

describe('walking and running', () => {
  const keys = (...codes: string[]) => new Set(codes);

  it('walks at 4 m/s and runs at 8 m/s with Shift', () => {
    expect(WALK_SPEED).toBe(4);
    expect(RUN_SPEED).toBe(8);
    expect(drive(keys('KeyW'), 0, 0)).toEqual({ forward: 1, side: 0, speed: 4 });
    expect(drive(keys('KeyW', 'ShiftLeft'), 0, 0).speed).toBe(8);
    expect(drive(keys('ArrowUp', 'ShiftRight'), 0, 0).speed).toBe(8);
  });

  it('runs on the phone only past 85% of the joystick', () => {
    expect(drive(keys(), 0, -0.8).speed).toBe(WALK_SPEED);
    expect(drive(keys(), 0, -0.85).forward).toBeCloseTo(1);
    expect(drive(keys(), 0, -0.9).speed).toBe(RUN_SPEED);
  });

  it('walks slowly on a light push', () => {
    expect(drive(keys(), 0, -0.425).forward).toBeCloseTo(0.5);
  });

  it('is no faster diagonally', () => {
    const d = drive(keys('KeyW', 'KeyD'), 0, 0);
    expect(Math.hypot(d.forward, d.side)).toBeCloseTo(1);
  });

  it('a running step is still stopped by a wall', () => {
    expect(slide([0, 0.5], [0, 0.5 - RUN_SPEED * 0.05], [[-5, 0, 5, 0]])[1]).toBeGreaterThan(0.29);
  });
});

describe('click or drag', () => {
  it('a still press and a shaky one are clicks', () => {
    expect(isDrag(0)).toBe(false);
    expect(isDrag(DRAG_THRESHOLD - 1)).toBe(false);
  });

  it('a press that travels the threshold is a drag', () => {
    expect(isDrag(DRAG_THRESHOLD)).toBe(true);
    expect(isDrag(300)).toBe(true);
  });
});

describe('click to go', () => {
  const walls: LayoutFile['walls'] = [[-10, 0, 8, 0]];
  const paths: LayoutFile['paths'] = [{ id: 'round', points: [[0, 0, 6], [6, 0, 6], [11, 0, 3], [11, 0, -3], [6, 0, -6], [0, 0, -6]] }];

  it('goes straight when nothing is in the way', () => {
    expect(planWalk({ walls, paths }, [0, 0, 6], [3, 0, 2])).toEqual([[3, 0, 2]]);
  });

  it('goes round a wall by the paths, with every leg walkable', () => {
    const from: Vec3 = [0, 0, 4], to: Vec3 = [0, 0, -4];
    const walk = planWalk({ walls, paths }, from, to);
    expect(walk.length).toBeGreaterThan(1);
    expect(walk.at(-1)).toEqual(to);
    [from, ...walk].slice(1).forEach((p, i) => expect(clearWalk([from, ...walk][i]!, p, walls)).toBe(true));
  });
});

describe('quick travel', () => {
  const places = areaPlaces(town);

  it('has all eight areas by their short names', () => {
    expect(places.map((p) => p.label).sort()).toEqual(['Bazaar', 'Chautara', 'Gate', 'Hill view', 'Ping ground', 'River ghat', 'Studio lane', 'Workshop yard']);
  });

  for (const place of places) {
    it(`lands in ${place.label} on open ground, facing its focus`, () => {
      expect(areaAt(town, place.stand[0], place.stand[2])).toBe(place.area);
      const [x, z] = slide([place.stand[0], place.stand[2]], [place.stand[0], place.stand[2] + 0.001], town.walls);
      expect(Math.hypot(x - place.stand[0], z - place.stand[2])).toBeLessThan(0.05);
      const { yaw } = facing(place.stand, place.focus);
      const dx = place.focus[0] - place.stand[0], dz = place.focus[2] - place.stand[2], d = Math.hypot(dx, dz);
      expect(-Math.sin(yaw)).toBeCloseTo(dx / d);
      expect(-Math.cos(yaw)).toBeCloseTo(dz / d);
    });
  }

  it('looks up at something high and keeps within the pitch limit', () => {
    expect(facing([0, 0, 0], [0, 4, -8]).pitch).toBeGreaterThan(0.2);
    expect(facing([0, 0, 0], [0, 40, -1]).pitch).toBe(PITCH_LIMIT);
  });

  it('puts the visitor in front of each project board, facing it', () => {
    const boards = boardPlaces(town, BOARDS);
    expect(boards).toHaveLength(BOARDS.length);
    for (const p of boards) {
      const a = town.anchors.find((x) => x.id === p.board!.anchor)!;
      const front = (p.stand[0] - a.position[0]) * Math.sin(a.yaw) + (p.stand[2] - a.position[2]) * Math.cos(a.yaw);
      expect(front).toBeGreaterThan(3);
    }
  });
});

describe('spawn', () => {
  it('is set down on the ground before the first step: the layout height is below the slope at the gate', () => {
    expect(createRuntime(town, false).snap).toBe(true);
  });
});

describe('map labels', () => {
  const label = { left: 100, top: 156, width: 40, height: 16 };
  const hits = (shift: number, arrow: { x: number; y: number; r: number }) =>
    arrow.x + arrow.r > label.left && arrow.x - arrow.r < label.left + label.width && arrow.y + arrow.r > label.top + shift && arrow.y - arrow.r < label.top + shift + label.height;

  it('leaves a label alone while the arrow is elsewhere', () => {
    expect(labelShift(label, 150, { x: 30, y: 40, r: 11 }, 198)).toBe(0);
  });

  it('moves it clear wherever the arrow stands on it', () => {
    for (let y = 135; y <= 185; y++) {
      const arrow = { x: 120, y, r: 11 };
      expect(hits(labelShift(label, 150, arrow, 198), arrow), `arrow at ${y}`).toBe(false);
    }
  });
});

describe('mini-map labels', () => {
  const at = (left: number, top: number, width: number, current = false) => ({ left, top, width, height: 16, dot: top - 6, current });
  const overlapping = (labels: ReturnType<typeof at>[], shifts: number[]) =>
    labels.flatMap((a, i) =>
      labels.slice(i + 1).flatMap((b, k) => {
        const j = i + k + 1;
        const x = a.left < b.left + b.width && b.left < a.left + a.width, y = a.top + shifts[i]! < b.top + shifts[j]! + b.height && b.top + shifts[j]! < a.top + shifts[i]! + a.height;
        return x && y ? [[i, j]] : [];
      }),
    );
  const away = { x: -500, y: -500, r: 6 };

  it('leaves labels that already fit where they are', () => {
    expect(labelShifts([at(0, 20, 60), at(0, 80, 60), at(120, 20, 60)], away, 200)).toEqual([0, 0, 0]);
  });
  it('moves River ghat out from under the wider "Ping ground (current)", and not the other way round', () => {
    const labels = [at(180, 116, 66), at(126, 105, 138, true)];
    const shifts = labelShifts(labels, away, 215);
    expect(shifts[1]).toBe(0);
    expect(shifts[0]).not.toBe(0);
    expect(overlapping(labels, shifts)).toEqual([]);
  });
  it('separates a pile of labels, wherever the visitor’s arrow is', () => {
    const labels = [at(100, 90, 90), at(120, 96, 90), at(90, 101, 90, true), at(140, 108, 70)];
    for (const arrow of [away, { x: 140, y: 100, r: 7 }, { x: 150, y: 130, r: 7 }]) expect(overlapping(labels, labelShifts(labels, arrow, 260))).toEqual([]);
  });
});

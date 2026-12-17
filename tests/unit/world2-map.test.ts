import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LayoutFile } from '../../src/world2/contracts.ts';
import { BOARDS } from '../../src/world2/content/index.ts';
import { MAP_CAMERA, mapPins, project } from '../../src/world2/mapView.ts';

const layout = JSON.parse(readFileSync('public/models/env/town.layout.json', 'utf8')) as LayoutFile;
const pins = mapPins(layout, BOARDS);
const pin = (label: string) => pins.find((p) => p.label === label)!;

describe('the world map', () => {
  it('puts the point the camera looks at in the middle of the painting', () => {
    const at = project(MAP_CAMERA, MAP_CAMERA.target);
    expect(at.x).toBeCloseTo(0.5, 6);
    expect(at.y).toBeCloseTo(0.5, 6);
  });

  it('pins every area once, and the project boards', () => {
    expect(pins.flatMap((p) => p.place.area ?? []).sort()).toEqual(layout.areas.map((a) => a.id).sort());
    expect(pins.filter((p) => p.place.area === null).map((p) => p.label)).toEqual(['Projects']);
  });

  it('pins an area it has never heard of, from the layout alone', () => {
    const extra = { id: 'somewhere_new', label: 'Somewhere new', polygon: [[30, 30], [40, 30], [40, 40], [30, 40]] } as unknown as LayoutFile['areas'][number];
    expect(mapPins({ ...layout, areas: [...layout.areas, extra] }, BOARDS).some((p) => p.label === 'Somewhere new')).toBe(true);
  });

  it('keeps every pin on the painting, west on the left and north at the top', () => {
    for (const p of pins) {
      expect(p.x).toBeGreaterThan(0.05);
      expect(p.x).toBeLessThan(0.95);
      expect(p.y).toBeGreaterThan(0.05);
      expect(p.y).toBeLessThan(0.95);
    }
    expect(pin('Studio lane').x).toBeLessThan(pin('Bazaar').x);
    expect(pin('River ghat').x).toBeGreaterThan(pin('Chautara').x);
    expect(pin('Hill view').y).toBeLessThan(pin('Chautara').y);
    expect(pin('Chautara').y).toBeLessThan(pin('Gate').y);
  });

  it('follows the layout: moving an area moves its pin', () => {
    const moved: LayoutFile = { ...layout, areas: layout.areas.map((a) => (a.id === 'gate' ? { ...a, polygon: a.polygon.map(([x, z]) => [x + 20, z]) } : a)) };
    expect(mapPins(moved, BOARDS).find((p) => p.place.area === 'gate')!.x).toBeGreaterThan(pin('Gate').x + 0.05);
  });

  it('keeps the Projects pin apart from the Bazaar pin', () => {
    expect(Math.hypot((pin('Projects').x - pin('Bazaar').x) * 1.6, pin('Projects').y - pin('Bazaar').y)).toBeGreaterThan(0.14);
  });
});

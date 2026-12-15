// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { isPlaceId, PLACES, placeForStop, stopIdForPlace } from '../../src/data/places.ts';
import { STOPS } from '../../src/experience/cameraStops.ts';
import { experienceStore, navBridge } from '../../src/stores/experienceStore.ts';
import { parseHash } from '../../src/utils/nav.ts';

const order = STOPS.map((s) => s.id);

describe('semantic places', () => {
  it('maps every place to a real stop, and no raw stop id is a public id', () => {
    for (const p of PLACES) expect(STOPS.some((s) => s.id === p.stop)).toBe(true);
    expect(isPlaceId('workshop_2')).toBe(false);
    expect(isPlaceId('skills')).toBe(true);
    expect(stopIdForPlace('project:buildmypc')).toBe('gallery_1');
    expect(stopIdForPlace('nowhere')).toBeNull();
  });
  it('names a place for every stop', () => {
    for (const s of STOPS) expect(isPlaceId(placeForStop(s.id, order))).toBe(true);
    expect(placeForStop('workshop_3', order)).toBe('skills');
  });
  it('parses deep links, ignoring unknown places', () => {
    expect(parseHash('#journey/skills')).toEqual({ view: 'journey', place: 'skills' });
    expect(parseHash('#journey/project:buildmypc')).toEqual({ view: 'journey', place: 'project:buildmypc' });
    expect(parseHash('#journey/workshop_2')).toEqual({ view: 'journey', place: null });
    expect(parseHash('#journey')).toEqual({ view: 'journey', place: null });
  });
});

describe('navigation API', () => {
  beforeEach(() => {
    experienceStore.setState({ mode: '3d', reducedMotion: false, canRender3d: true });
    experienceStore.getState().beginJourney(0);
  });
  it('goToStop, stepStop, goToChapter and snapshot work on place ids', () => {
    const s = experienceStore.getState();
    expect(s.goToStop('nowhere')).toBe(false);
    expect(s.goToStop('skills')).toBe(true);
    expect(experienceStore.getState().journey.stop).toBe(STOPS.findIndex((x) => x.id === 'workshop_0'));
    s.stepStop('next');
    expect(experienceStore.getState().snapshot()).toMatchObject({ mode: '3d', place: 'skills' });
    expect(s.goToChapter('finale')).toBe(true);
    expect(experienceStore.getState().snapshot().place).toBe('contact');
  });
  it('from the landing it enters through the bridge, or shows the 2D chapter', () => {
    const calls: string[] = [];
    navBridge.openWorld = (p) => void calls.push(`world:${p}`);
    navBridge.show2dChapter = (c) => void calls.push(`2d:${c}`);
    experienceStore.setState({ mode: '2d', canRender3d: true });
    experienceStore.getState().goToStop('projects');
    experienceStore.setState({ canRender3d: false });
    experienceStore.getState().goToStop('projects');
    expect(calls).toEqual(['world:projects', '2d:creations']);
  });
});

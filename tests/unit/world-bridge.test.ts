// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLACE_IDS } from '../../src/data/places.ts';
import { areaFor, isWorld2, PLACE_TABLE, WORLD_LANDMARK_TO_CHAT, WORLD_PLACE_TO_CHAT, worldPlaceFor } from '../../src/data/worldBridge.ts';
import { markerFilter } from '../../worker/stream.ts';
import { WORLD_LANDMARKS, WORLD_PLACES } from '../../src/experience/worldMap.ts';
import { GO_PLACES, LANDMARKS, matchIntent } from '../../src/features/chat/intents.ts';
import { goToPlace } from '../../src/features/chat/navigate.ts';
import { experienceStore, navBridge } from '../../src/stores/experienceStore.ts';
import { GO_TO_EVENT, roamStore } from '../../src/stores/roamStore.ts';

const worldIds: string[] = WORLD_PLACES.map((p) => p.id);

describe('the semantic place table', () => {
  const layout = JSON.parse(readFileSync('public/models/env/town.layout.json', 'utf8')) as { areas: { id: string }[] };
  const areas = layout.areas.map((a) => a.id);

  it('sends every id the Worker can emit to an area that exists in the village', () => {
    for (const id of GO_PLACES) expect(areas, id).toContain(areaFor(id));
  });
  it('sends every public deep-link place to an area that exists in the village', () => {
    for (const id of PLACE_IDS) expect(areas, id).toContain(areaFor(id));
  });
  it('knows nothing about ids that are not places', () => {
    for (const id of ['', 'moon', 'toString', '__proto__']) expect(areaFor(id)).toBeNull();
  });
  it('still knows the first world’s places, for ?world=1', () => {
    for (const id of GO_PLACES) expect(worldIds, id).toContain(worldPlaceFor(id));
    for (const { v1 } of Object.values(PLACE_TABLE)) if (v1) expect(worldIds).toContain(v1);
  });
  it('gives every first-world landmark and place a description', () => {
    expect(Object.keys(WORLD_LANDMARK_TO_CHAT).sort()).toEqual(WORLD_LANDMARKS.map((l) => l.id).sort());
    expect(Object.keys(WORLD_PLACE_TO_CHAT).sort()).toEqual([...worldIds].sort());
    for (const id of [...Object.values(WORLD_LANDMARK_TO_CHAT), ...Object.values(WORLD_PLACE_TO_CHAT)]) expect(LANDMARKS).toHaveProperty([id]);
  });
  it.each([
    ['take me to the museum', 'bazaar'],
    ['take me to the bazaar', 'bazaar'],
    ['take me to the gate', 'gate'],
    ['take me to the hill view', 'hill_view'],
    ['take me to the ghat', 'river_ghat'],
    ['take me to the workshop', 'workshop_yard'],
    ['take me to the studio', 'studio_lane'],
    ['take me to the meeting spot', 'hill_view'],
    ['take me to the pavilion', 'hill_view'],
    ['take me to the river', 'river_ghat'],
    ['take me to the river bend', 'river_ghat'],
    ['show me shopit', 'bazaar'],
    ['take me back to the start', 'gate'],
    ['take me to the swing', 'ping_ground'],
    ['take me to the ping', 'ping_ground'],
    ['show me the linge ping', 'ping_ground'],
    ['jhula', 'ping_ground'],
  ])('%s -> %s', (said, area) => {
    expect(areaFor(matchIntent(said)!.go!)).toBe(area);
  });
  it.each(GO_PLACES)('a model reply ending in [[goTo:%s]] lands in the village', (id) => {
    const split = markerFilter();
    split.push(`Sure. [[goTo:${id}]]`);
    expect(areaFor(split.end().place!)).not.toBeNull();
  });
});

describe('which world opens', () => {
  it.each(['', '?world=2', '?utm=x'])('the village for "%s"', (search) => expect(isWorld2(search)).toBe(true));
  it('the first world only for ?world=1', () => expect(isWorld2('?world=1')).toBe(false));
});

describe('going there', () => {
  afterEach(() => {
    roamStore.setState({ mounted: false, pending: null });
    navBridge.openWorld = undefined;
    navBridge.show2dChapter = undefined;
  });
  it('from a page: opens the world and keeps the destination until the world has mounted', () => {
    navBridge.openWorld = vi.fn();
    experienceStore.setState({ mode: '2d', canRender3d: true });
    goToPlace('project:shopit-nepal');
    expect(navBridge.openWorld).toHaveBeenCalledOnce();
    expect(roamStore.getState().setMounted(true)).toBe('project:shopit-nepal');
    expect(roamStore.getState().pending).toBeNull();
  });
  it('inside the world: tells it at once and opens nothing', () => {
    navBridge.openWorld = vi.fn();
    experienceStore.setState({ mode: '3d', canRender3d: true });
    roamStore.getState().setMounted(true);
    const heard: unknown[] = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    addEventListener(GO_TO_EVENT, on);
    goToPlace('contact');
    removeEventListener(GO_TO_EVENT, on);
    expect(heard).toEqual(['contact']);
    expect(navBridge.openWorld).not.toHaveBeenCalled();
  });
  it.each([
    ['', 'ping'],
    ['?world=1', 'horizon'],
  ])('asks for the ping as the open world knows it ("%s" -> %s)', (search, id) => {
    history.replaceState(null, '', `/${search}`);
    navBridge.openWorld = vi.fn();
    experienceStore.setState({ mode: '2d', canRender3d: true });
    goToPlace('ping');
    history.replaceState(null, '', '/');
    expect(roamStore.getState().pending).toBe(id);
  });
  it('without 3D: shows the text chapter and queues nothing', () => {
    navBridge.show2dChapter = vi.fn();
    experienceStore.setState({ mode: '2d', canRender3d: false });
    goToPlace('skills');
    expect(navBridge.show2dChapter).toHaveBeenCalledOnce();
    expect(roamStore.getState().pending).toBeNull();
  });
});

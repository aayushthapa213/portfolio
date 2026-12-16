// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAT_PLACE_TO_WORLD, WORLD_LANDMARK_TO_CHAT, WORLD_PLACE_TO_CHAT } from '../../src/data/worldBridge.ts';
import { WORLD_LANDMARKS, WORLD_PLACES } from '../../src/experience/worldMap.ts';
import { GO_PLACES, LANDMARKS, matchIntent } from '../../src/features/chat/intents.ts';
import { goToPlace } from '../../src/features/chat/navigate.ts';
import { experienceStore, navBridge } from '../../src/stores/experienceStore.ts';
import { GO_TO_EVENT, roamStore } from '../../src/stores/roamStore.ts';

const worldIds: string[] = WORLD_PLACES.map((p) => p.id);

describe('the chat-to-world id table', () => {
  it('covers every place the chat can send a visitor to, with real world places', () => {
    expect(Object.keys(CHAT_PLACE_TO_WORLD).sort()).toEqual([...GO_PLACES].sort());
    for (const id of Object.values(CHAT_PLACE_TO_WORLD)) expect(worldIds).toContain(id);
  });
  it('gives every world landmark and place a description', () => {
    expect(Object.keys(WORLD_LANDMARK_TO_CHAT).sort()).toEqual(WORLD_LANDMARKS.map((l) => l.id).sort());
    expect(Object.keys(WORLD_PLACE_TO_CHAT).sort()).toEqual([...worldIds].sort());
    for (const id of [...Object.values(WORLD_LANDMARK_TO_CHAT), ...Object.values(WORLD_PLACE_TO_CHAT)]) expect(LANDMARKS).toHaveProperty([id]);
  });
  it.each([
    ['take me to the museum', 'projects'],
    ['take me to the workshop', 'skills'],
    ['take me to the studio', 'story'],
    ['take me to the meeting spot', 'contact'],
    ['take me to the pavilion', 'contact'],
    ['take me to the river', 'horizon'],
    ['take me to the river bend', 'horizon'],
  ])('%s -> %s', (said, world) => {
    expect(CHAT_PLACE_TO_WORLD[matchIntent(said)!.go!]).toBe(world);
  });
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
    expect(roamStore.getState().setMounted(true)).toBe('projects');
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
  it('without 3D: shows the text chapter and queues nothing', () => {
    navBridge.show2dChapter = vi.fn();
    experienceStore.setState({ mode: '2d', canRender3d: false });
    goToPlace('skills');
    expect(navBridge.show2dChapter).toHaveBeenCalledOnce();
    expect(roamStore.getState().pending).toBeNull();
  });
});

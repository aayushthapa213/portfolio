/** State shared by the 2D views and the 3D scene: chapter, journey, quality, mode and 2D fallback. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { stopIdForPlace, placeForStop } from '../data/places.ts';
import type { ChapterId } from '../data/types.ts';
import { cameraReducer, journeyReducer, startJourney, STOPS, stopForChapter, type CameraAction, type Journey } from '../experience/cameraStops.ts';
import { loadedScene } from '../experience/scene/registry.ts';

export type Quality = 'high' | 'balanced' | 'lite';
/** 0 = no WebGL, or a software renderer. */
export type Tier = 0 | 1 | 2;
export type ViewMode = '2d' | '3d';
/** Why the visitor is seeing 2D when they asked for 3D. */
export type Notice = 'unavailable' | 'context-lost' | 'load-failed';

export interface ExperienceState {
  chapter: ChapterId;
  introDone: boolean;
  quality: Quality;
  tier: Tier;
  reducedMotion: boolean;
  /** Whether this device, the visitor's choice and this session allow a 3D scene. */
  canRender3d: boolean;
  mode: ViewMode;
  /** Sticky for the session after a 3D failure, so a broken GPU cannot loop: mount, fail, mount. */
  fallback2d: boolean;
  notice: Notice | null;
  /** The scene has drawn its first frame. */
  sceneReady: boolean;
  /** Switches to 3D if allowed; otherwise stays in 2D and says why. */
  enter3d(): void;
  exit3d(): void;
  fail3d(reason: Exclude<Notice, 'unavailable'>): void;
  dismissNotice(): void;
  setSceneReady(ready: boolean): void;
  setChapter(chapter: ChapterId): void;
  setIntroDone(done: boolean): void;
  /** Where the visitor is in the world. Input (gestures, buttons, later voice) only ever calls the methods below. */
  journey: Journey;
  /** Starts a visit at a stop index (a deep link, or 0). */
  beginJourney(stop: number): void;
  /** Applies a camera action. `instant` cuts instead of fading between scenes. */
  move(action: CameraAction & { instant?: boolean }): void;
  /** The scene swap finished. */
  settle(): void;
  /** A semantic place id (see data/places.ts). Unknown ids return false and change nothing. */
  goToStop(place: string, opts?: { instant?: boolean }): boolean;
  goToChapter(id: ChapterId, opts?: { instant?: boolean }): boolean;
  stepStop(dir: 'next' | 'previous', opts?: { instant?: boolean }): void;
  /** A small read-only picture of the world for a brain to describe or act on. */
  snapshot(): WorldSnapshot;
  setQuality(quality: Quality): void;
}

/**
 * How the store reaches the address bar. Stores may not import utils, so the app connects this once at start-up
 * (src/app/navBridge.ts). Unconnected, the calls are no-ops.
 */
export const navBridge = {
  openWorld: undefined as ((place: string) => void) | undefined,
  show2dChapter: undefined as ((chapter: ChapterId) => void) | undefined,
};

export interface WorldSnapshot {
  mode: ViewMode;
  /** Public place id for the current stop, null on the landing. */
  place: string | null;
  stopIndex: number;
  stopCount: number;
  chapter: ChapterId;
  transitioning: boolean;
}

const QUALITY_KEY = 'fa:quality';
const FALLBACK_KEY = 'fa:fallback2d';

type Reader = Pick<Storage, 'getItem'> | undefined;
type Writer = Pick<Storage, 'setItem'> | undefined;

/** Private mode and blocked storage throw; a missing saved choice is not an error. */
function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function read(key: string, storage: Reader): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string, storage: Writer = safeStorage()): void {
  try {
    storage?.setItem(key, value);
  } catch {
    /* the choice lives for this page only */
  }
}

export function readSavedQuality(storage: Reader = safeStorage()): Quality | null {
  const v = read(QUALITY_KEY, storage);
  return v === 'high' || v === 'balanced' || v === 'lite' ? v : null;
}

export const saveQuality = (q: Quality, storage?: Writer) => write(QUALITY_KEY, q, storage);

function safeSession(): Storage | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}

/** A lost context is remembered for this tab, across reloads. A failed download is not: a reload may fix it. */
export const readSavedFallback = (storage: Reader = safeSession()): boolean => read(FALLBACK_KEY, storage) === 'true';

export const allows3d = (quality: Quality, tier: Tier, fallback2d: boolean): boolean =>
  quality !== 'lite' && tier > 0 && !fallback2d;

/** Set by boot(): finds out what the GPU can do now, if it is not known yet. Call it before a click relies on canRender3d. */
export const gpuBridge: { settle?: () => void } = {};

export const experienceStore = createStore<ExperienceState>((set, get) => ({
  journey: startJourney(0),
  beginJourney: (stop) => set({ journey: startJourney(Math.min(STOPS.length - 1, Math.max(0, stop))) }),
  // Reduced motion cuts, except to a scene still downloading: that one waits behind the threshold.
  move: (action) =>
    set((s) => {
      const next = STOPS[cameraReducer(s.journey.stop, action)]!.scene;
      const instant = action.instant ?? (s.reducedMotion && loadedScene(next) !== undefined);
      return { journey: journeyReducer(s.journey, { ...action, instant }) };
    }),
  settle: () => set((s) => ({ journey: journeyReducer(s.journey, { type: 'swap' }) })),
  goToStop: (place, opts) => {
    const id = stopIdForPlace(place);
    const index = id ? STOPS.findIndex((st) => st.id === id) : -1;
    if (index < 0) return false;
    const s = get();
    if (s.mode === '3d') s.move({ type: 'goto', index, instant: opts?.instant });
    else {
      s.beginJourney(index);
      if (s.canRender3d) navBridge.openWorld?.(place);
      else navBridge.show2dChapter?.(STOPS[index]!.chapter);
    }
    return true;
  },
  goToChapter: (id, opts) => {
    const index = stopForChapter(id);
    if (index === null) return false;
    const place = placeForStop(STOPS[index]!.id, STOPS.map((st) => st.id));
    return get().goToStop(place, opts);
  },
  stepStop: (dir, opts) => get().move({ type: dir, instant: opts?.instant }),
  snapshot: () => {
    const { mode, journey, chapter } = get();
    return {
      mode,
      place: mode === '3d' ? placeForStop(STOPS[journey.stop]!.id, STOPS.map((st) => st.id)) : null,
      stopIndex: journey.stop,
      stopCount: STOPS.length,
      chapter,
      transitioning: journey.stop !== journey.shown,
    };
  },
  chapter: 'prologue',
  introDone: true,
  quality: 'balanced',
  tier: 0,
  reducedMotion: false,
  canRender3d: false,
  mode: '2d',
  fallback2d: false,
  notice: null,
  sceneReady: false,
  enter3d: () => set((s) => (s.canRender3d ? { mode: '3d', notice: null } : { mode: '2d', notice: s.notice ?? 'unavailable' })),
  exit3d: () => set({ mode: '2d', sceneReady: false }),
  fail3d: (reason) => {
    if (reason === 'context-lost') write(FALLBACK_KEY, 'true', safeSession());
    set({ mode: '2d', sceneReady: false, fallback2d: true, canRender3d: false, notice: reason });
  },
  dismissNotice: () => set({ notice: null }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setChapter: (chapter) => set({ chapter }),
  setIntroDone: (introDone) => set({ introDone }),
  setQuality: (quality) => {
    saveQuality(quality);
    set((s) => {
      const canRender3d = allows3d(quality, s.tier, s.fallback2d);
      return canRender3d ? { quality, canRender3d, notice: null } : { quality, canRender3d, mode: '2d', sceneReady: false, notice: s.mode === '3d' ? 'unavailable' : s.notice };
    });
  },
}));

export function useExperience<T>(selector: (s: ExperienceState) => T): T {
  return useStore(experienceStore, selector);
}

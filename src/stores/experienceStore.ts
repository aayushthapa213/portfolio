/** State shared by the 2D views and the 3D scene: chapter, intro, sound, quality, mode and 2D fallback. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ChapterId } from '../data/types.ts';

export type Quality = 'high' | 'balanced' | 'lite';
/** 0 = no WebGL, or a software renderer. */
export type Tier = 0 | 1 | 2;
export type ViewMode = '2d' | '3d';
/** Why the visitor is seeing 2D when they asked for 3D. */
export type Notice = 'unavailable' | 'context-lost' | 'load-failed';

export interface ExperienceState {
  chapter: ChapterId;
  /** Chapter of the shot the 3D camera is on; null without a scene. The text under the stage follows it. */
  stopChapter: ChapterId | null;
  introDone: boolean;
  /** Muted by default. There is no audio yet. */
  muted: boolean;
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
  setStopChapter(chapter: ChapterId | null): void;
  setIntroDone(done: boolean): void;
  setMuted(muted: boolean): void;
  setQuality(quality: Quality): void;
}

const QUALITY_KEY = 'fa:quality';
const MUTED_KEY = 'fa:muted';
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

export const readSavedMuted = (storage: Reader = safeStorage()): boolean => read(MUTED_KEY, storage) !== 'false';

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

export const experienceStore = createStore<ExperienceState>((set) => ({
  chapter: 'prologue',
  stopChapter: null,
  introDone: true, // there is no intro yet
  muted: true,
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
  setStopChapter: (stopChapter) => set((s) => ({ stopChapter, chapter: stopChapter ?? s.chapter })),
  setIntroDone: (introDone) => set({ introDone }),
  setMuted: (muted) => {
    write(MUTED_KEY, String(muted));
    set({ muted });
  },
  setQuality: (quality) => {
    saveQuality(quality);
    set((s) => {
      const canRender3d = allows3d(quality, s.tier, s.fallback2d);
      return canRender3d ? { quality, canRender3d, notice: null } : { quality, canRender3d, mode: '2d', sceneReady: false };
    });
  },
}));

export function useExperience<T>(selector: (s: ExperienceState) => T): T {
  return useStore(experienceStore, selector);
}

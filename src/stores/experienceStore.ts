/** State the 3D scene will share in Phase 2: chapter, intro, sound, quality and 2D fallback. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ChapterId } from '../data/types.ts';

export type Quality = 'high' | 'balanced' | 'lite';
/** 0 = no WebGL, or a software renderer. */
export type Tier = 0 | 1 | 2;

export interface ExperienceState {
  chapter: ChapterId;
  introDone: boolean;
  /** Muted by default. There is no audio yet. */
  muted: boolean;
  quality: Quality;
  tier: Tier;
  reducedMotion: boolean;
  /** Whether this device and the visitor's choice would allow a 3D scene. Phase 1 always renders 2D. */
  canRender3d: boolean;
  setChapter(chapter: ChapterId): void;
  setIntroDone(done: boolean): void;
  setMuted(muted: boolean): void;
  setQuality(quality: Quality): void;
}

const QUALITY_KEY = 'fa:quality';
const MUTED_KEY = 'fa:muted';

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

export const experienceStore = createStore<ExperienceState>((set) => ({
  chapter: 'prologue',
  introDone: true, // there is no intro yet
  muted: true,
  quality: 'balanced',
  tier: 0,
  reducedMotion: false,
  canRender3d: false,
  setChapter: (chapter) => set({ chapter }),
  setIntroDone: (introDone) => set({ introDone }),
  setMuted: (muted) => {
    write(MUTED_KEY, String(muted));
    set({ muted });
  },
  setQuality: (quality) => {
    saveQuality(quality);
    set((s) => ({ quality, canRender3d: quality !== 'lite' && s.tier > 0 }));
  },
}));

export function useExperience<T>(selector: (s: ExperienceState) => T): T {
  return useStore(experienceStore, selector);
}

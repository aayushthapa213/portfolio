import { describe, expect, it } from 'vitest';
import { decideQuality, isSoftwareRenderer, tierFromSignals } from '../../src/app/boot.ts';
import { experienceStore, readSavedMuted, readSavedQuality, saveQuality } from '../../src/stores/experienceStore.ts';
import { uiStore } from '../../src/stores/uiStore.ts';

const base = { webgl2: true, renderer: 'NVIDIA GeForce', coarsePointer: false, screenWidth: 1920 };

describe('capability detection', () => {
  it('is tier 0 without WebGL2 or on a software renderer', () => {
    expect(tierFromSignals({ ...base, webgl2: false })).toBe(0);
    expect(tierFromSignals({ ...base, renderer: 'ANGLE (Google, Vulkan, SwiftShader)' })).toBe(0);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15)')).toBe(true);
  });

  it('is tier 1 on low-spec signals and 2 otherwise', () => {
    expect(tierFromSignals({ ...base, deviceMemory: 4 })).toBe(1);
    expect(tierFromSignals({ ...base, hardwareConcurrency: 4 })).toBe(1);
    expect(tierFromSignals({ ...base, coarsePointer: true, screenWidth: 400 })).toBe(1);
    expect(tierFromSignals({ ...base, renderer: 'Intel(R) UHD Graphics 620' })).toBe(1);
    expect(tierFromSignals({ ...base, deviceMemory: 8, hardwareConcurrency: 12 })).toBe(2);
  });

  it('prefers ?lite=1, then the saved choice, then the device', () => {
    expect(decideQuality({ tier: 2, liteParam: true, saved: 'high' })).toBe('lite');
    expect(decideQuality({ tier: 0, liteParam: false, saved: 'high' })).toBe('high');
    expect(decideQuality({ tier: 0, liteParam: false, saved: null })).toBe('lite');
    expect(decideQuality({ tier: 1, liteParam: false, saved: null })).toBe('balanced');
    expect(decideQuality({ tier: 2, liteParam: false, saved: null })).toBe('high');
  });
});

describe('stores', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it('round-trips the saved quality and ignores junk', () => {
    const s = memory();
    expect(readSavedQuality(s)).toBeNull();
    saveQuality('lite', s);
    expect(readSavedQuality(s)).toBe('lite');
    s.m.set('fa:quality', 'banana');
    expect(readSavedQuality(s)).toBeNull();
  });

  it('survives storage that throws, and is muted by default', () => {
    const deny = () => {
      throw new Error('denied');
    };
    const bad = { getItem: deny, setItem: deny };
    expect(readSavedQuality(bad)).toBeNull();
    expect(readSavedMuted(bad)).toBe(true);
    expect(() => saveQuality('high', bad)).not.toThrow();
  });

  it('only allows 3D on a capable device that did not choose Lite', () => {
    experienceStore.setState({ tier: 2 });
    experienceStore.getState().setQuality('high');
    expect(experienceStore.getState().canRender3d).toBe(true);
    experienceStore.getState().setQuality('lite');
    expect(experienceStore.getState().canRender3d).toBe(false);
    experienceStore.setState({ tier: 0 });
    experienceStore.getState().setQuality('high');
    expect(experienceStore.getState().canRender3d).toBe(false);
  });

  it('keeps mute, chapter and menu state', () => {
    experienceStore.getState().setMuted(false);
    experienceStore.getState().setChapter('finale');
    uiStore.getState().setMenuOpen(true);
    expect(experienceStore.getState()).toMatchObject({ muted: false, chapter: 'finale' });
    expect(uiStore.getState().menuOpen).toBe(true);
  });
});

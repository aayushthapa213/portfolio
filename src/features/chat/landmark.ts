/**
 * What "this" means when a visitor asks "what is this?". The first-person world registers its centre raycast with
 * setLookedAtProvider(getLookedAtLandmark); until then, and whenever it returns null, the current place is used.
 */
import { experienceStore } from '../../stores/experienceStore.ts';

let provider: (() => string | null) | null = null;

export function setLookedAtProvider(fn: (() => string | null) | null): void {
  provider = fn;
}

export function currentLandmark(): string | null {
  const looked = provider?.();
  if (looked) return looked;
  const s = experienceStore.getState();
  return s.mode === '3d' ? s.snapshot().place : null;
}

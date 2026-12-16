/**
 * Frame governor: watches the average frame time over 3 seconds and gives up the most expensive thing left when it is
 * too slow. It only ever steps down within a visit, so the picture never flickers between two qualities.
 */
import type { Tier } from './contracts.ts';

export interface Effects {
  composer: boolean;
  bloom: boolean;
  dof: boolean;
  /** Cap on the device pixel ratio. */
  dpr: number;
  /** Share of instanced vegetation that is drawn. */
  vegetation: number;
  godRays: boolean;
}

const STEPS: Record<Tier, Effects[]> = {
  2: [
    { composer: true, bloom: true, dof: true, dpr: 2, vegetation: 1, godRays: true },
    { composer: true, bloom: true, dof: false, dpr: 2, vegetation: 1, godRays: true },
    { composer: true, bloom: false, dof: false, dpr: 2, vegetation: 1, godRays: true },
    { composer: false, bloom: false, dof: false, dpr: 1.5, vegetation: 1, godRays: false },
  ],
  1: [
    { composer: false, bloom: false, dof: false, dpr: 1.25, vegetation: 1, godRays: false },
    { composer: false, bloom: false, dof: false, dpr: 1, vegetation: 0.5, godRays: false },
  ],
};

const LIMIT_MS: Record<Tier, number> = { 2: 22, 1: 28 };
const WINDOW_MS = 3000;

export function createGovernor(tier: Tier) {
  let step = 0, frames = 0, total = 0;
  return {
    get effects(): Effects {
      return STEPS[tier][step]!;
    },
    /** Feed one frame's duration. Returns true when the effects just changed. */
    frame(ms: number): boolean {
      // A background tab or a shader compile is not a slow device.
      if (ms > 250) return false;
      frames++;
      total += ms;
      if (total < WINDOW_MS) return false;
      const slow = total / frames > LIMIT_MS[tier];
      frames = total = 0;
      if (!slow || step >= STEPS[tier].length - 1) return false;
      step++;
      return true;
    },
  };
}

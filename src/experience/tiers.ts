/** What each quality setting costs to render. Lite never mounts a canvas; it falls back to Balanced here. */
import type { Quality } from '../stores/experienceStore.ts';

export interface RenderBudget {
  /** [min, max] device pixel ratio. */
  dpr: [number, number];
  antialias: boolean;
  /** One soft ground shadow, rendered once. There are no real-time shadow maps. */
  contactShadow: boolean;
}

const BALANCED: RenderBudget = { dpr: [1, 1.25], antialias: false, contactShadow: false };
const HIGH: RenderBudget = { dpr: [1, 2], antialias: true, contactShadow: true };

export const renderBudget = (quality: Quality): RenderBudget => (quality === 'high' ? HIGH : BALANCED);

/**
 * The landing stays mounted under the 3D world and under a case study (the page keeps its place). App tells this store when it
 * is covered; the landing then stops everything it runs: session, mic, audio, requests, frame loops and window listeners.
 */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface LandingLife {
  /** Covered by the world or a case study. */
  suspended: boolean;
  /** The intro film slot: true until the film (or its skip) hands over to the idle landing. */
  intro: boolean;
  /** Where in the Skills topic a case study was opened from: Close brings that back. */
  back: { group: string | null; slug: string } | null;
}
export const landingLife = createStore<LandingLife>(() => ({ suspended: false, intro: false, back: null }));
export const useLandingLife = <T,>(select: (s: LandingLife) => T): T => useStore(landingLife, select);
export const setSuspended = (suspended: boolean) => landingLife.setState({ suspended });
/** For the film: hold the landing in `intro`, then call setIntro(false) to let the face assemble. */
export const setIntro = (intro: boolean) => landingLife.setState({ intro });

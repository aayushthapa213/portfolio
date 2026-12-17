/**
 * The hand-over from the hero picture to the live village. The loading veil shows the picture and sets `covered`; the
 * village holds its opening shot until the veil has let go, and tells the veil when the far view (the range) is drawn.
 */
import { createStore } from 'zustand/vanilla';

export const arrivalStore = createStore(() => ({
  /** The hero picture is over the village, fully or part faded. */
  covered: false,
  /** The snow range has its picture, so the live view matches the hero's. */
  farViewReady: false,
}));

/** Track C's Director sets this while a chapter plays, so ambient villager talk keeps out of its way. */
let paused = false;
export const setContentPaused = (next: boolean): void => {
  paused = next;
};
export const isContentPaused = (): boolean => paused;

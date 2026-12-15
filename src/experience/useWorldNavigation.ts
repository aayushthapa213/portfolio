import { useEffect, useRef } from 'react';
import { experienceStore } from '../stores/experienceStore.ts';
import { attachGestures, type Intent } from './input/gestures.ts';

/**
 * The consumer: maps input intents onto today's world, which is a list of discrete stops.
 * `progress` is ignored here on purpose; a scroll-driven world would read it instead.
 */
export function applyIntent(intent: Intent): void {
  const s = experienceStore.getState();
  if (intent.type === 'step') {
    if (s.journey.stop !== s.journey.shown) return; // mid-fade: one flick is one stop
    s.stepStop(intent.dir === 1 ? 'next' : 'previous');
  } else if (intent.type === 'goTo') s.goToStop(intent.place);
}

/** Attaches wheel and swipe navigation to the stage that contains the sentinel element. */
export function useWorldNavigation(blocked: () => boolean) {
  const sentinel = useRef<HTMLDivElement>(null);
  const isBlocked = useRef(blocked);
  isBlocked.current = blocked;
  useEffect(() => {
    const stage = sentinel.current?.closest<HTMLElement>('[data-stage]');
    if (!stage) return;
    return attachGestures({
      stage,
      emit: applyIntent,
      blocked: () => isBlocked.current(),
      calm: () => experienceStore.getState().reducedMotion,
    });
  }, []);
  return sentinel;
}

import { useEffect, useLayoutEffect, useState } from 'react';
import { HeroPicture } from '../../features/landing/HeroPicture.tsx';
import { arrivalStore } from '../../stores/arrivalStore.ts';
import { useExperience } from '../../stores/experienceStore.ts';

const SLOW_MS = 10_000;
/** How long a drawn village may wait for its far view before the picture lets go anyway. */
const FAR_VIEW_MS = 3500;
export const FADE_MS = 900;
export const REDUCED_FADE_MS = 300;

/**
 * Covers world2 with the hero picture until the live view behind it is drawn, then cross-fades into it: the picture
 * is a frame of the same camera. With reduced motion it is the same fade, shorter, and no camera move follows.
 */
export function ArrivalVeil({ onContinue }: { onContinue: () => void }) {
  const ready = useExperience((s) => s.sceneReady);
  const reduced = useExperience((s) => s.reducedMotion);
  const [slow, setSlow] = useState(false);
  const [phase, setPhase] = useState<'holding' | 'fading' | 'gone'>('holding');

  // Before the village mounts, so its opening shot knows there is a picture to hold for.
  useLayoutEffect(() => {
    arrivalStore.setState({ covered: true, farViewReady: false });
    return () => arrivalStore.setState({ covered: false });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || phase !== 'holding') return;
    const go = () => setPhase('fading');
    if (arrivalStore.getState().farViewReady) return go();
    const timer = window.setTimeout(go, FAR_VIEW_MS);
    const off = arrivalStore.subscribe((s) => s.farViewReady && go());
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [ready, phase]);

  useEffect(() => {
    if (phase !== 'fading') return;
    const timer = window.setTimeout(
      () => {
        arrivalStore.setState({ covered: false });
        setPhase('gone');
      },
      reduced ? REDUCED_FADE_MS : FADE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [phase, reduced]);

  if (phase === 'gone') return null;
  return (
    <div className="veil-village" data-arrival={phase} style={{ transitionDuration: `${reduced ? REDUCED_FADE_MS : FADE_MS}ms` }}>
      <HeroPicture />
      {!ready && (
        <>
          <p className="meta relative rounded-full bg-black/60 px-3 py-1" role="status">
            {slow ? 'The journey is still loading…' : 'Loading the journey…'}
          </p>
          {slow && (
            <button type="button" className="btn hud-btn relative" onClick={onContinue}>
              Continue in 2D
            </button>
          )}
        </>
      )}
    </div>
  );
}

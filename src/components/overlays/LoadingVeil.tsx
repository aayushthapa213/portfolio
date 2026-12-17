import { useEffect, useState } from 'react';
import { useExperience } from '../../stores/experienceStore.ts';

const SLOW_MS = 10_000;

/** Covers the stage until the scene has drawn its first frame. If that takes too long, it offers a way out. */
export function LoadingVeil({ onContinue, plain = false }: { onContinue: () => void; plain?: boolean }) {
  const [slow, setSlow] = useState(false);
  // At the first stop the veil is the landing's last frame, so the flight into the cave has no cut to black.
  const cave = useExperience((s) => s.journey.stop === 0) && !plain;
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-void ${cave ? 'veil-cave overflow-hidden' : ''}`}>
      {cave && <img className="cave-view absolute inset-0" src={`${import.meta.env.BASE_URL}images/hero-cave.webp`} alt="" />}
      <p className={`meta relative ${cave ? 'rounded-full bg-black/60 px-3 py-1' : ''}`} role="status">
        {slow ? 'The journey is still loading…' : 'Loading the journey…'}
      </p>
      {slow && (
        <button type="button" className="btn hud-btn relative" onClick={onContinue}>
          Continue in 2D
        </button>
      )}
    </div>
  );
}

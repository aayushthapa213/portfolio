import { useEffect, useState } from 'react';

const SLOW_MS = 10_000;

/** Covers the stage until the scene has drawn its first frame. If that takes too long, it offers a way out. */
export function LoadingVeil({ onContinue }: { onContinue: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-midnight">
      <p className="eyebrow" role="status">
        {slow ? 'The journey is still loading…' : 'Loading the journey…'}
      </p>
      {slow && (
        <button type="button" className="btn hud-btn" onClick={onContinue}>
          Continue in 2D
        </button>
      )}
    </div>
  );
}

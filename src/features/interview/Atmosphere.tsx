import { useEffect, useRef } from 'react';
import { reducedMotion } from './env.ts';
import { createWeave } from './weave.ts';

/** The coloured ground, the Dhaka weave, grain and vignette. Decorative only; the weave stops when the landing is covered. */
export function Atmosphere({ active, grain }: { active: boolean; grain: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!active) return;
    // after first paint: the words and controls never wait for the GPU to start
    let weave: ReturnType<typeof createWeave> | null = null;
    const timer = window.setTimeout(() => canvas.current && (weave = createWeave(canvas.current, reducedMotion())), 80);
    return () => {
      window.clearTimeout(timer);
      weave?.destroy();
    };
  }, [active]);
  return (
    <div className="iv-atmos" aria-hidden="true">
      <canvas ref={canvas} className="iv-weave" />
      <div className="iv-grain" style={grain ? { backgroundImage: `url(${grain})` } : undefined} />
      <div className="iv-vig" />
    </div>
  );
}

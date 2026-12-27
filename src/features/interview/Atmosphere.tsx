import { useEffect, useRef, useState } from 'react';
import { gpuTurn } from '../../utils/gpu.ts';
import { reducedMotion } from './env.ts';
import { grainTile } from './dust.ts';
import { createGround } from './ground.ts';

/** The painted ground, grain and vignette. Decorative only; it stops when the landing is covered. */
export function Atmosphere({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [grain, setGrain] = useState('');
  // drawn in a task of its own, not inside the first render
  useEffect(() => {
    const timer = window.setTimeout(() => setGrain(grainTile()));
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!active) return;
    // after first paint: the words and controls never wait for the GPU to start
    let ground: ReturnType<typeof createGround> | null = null;
    let stopped = false;
    gpuTurn(() => {
      if (stopped || !canvas.current) return;
      ground = createGround(canvas.current, reducedMotion());
      return ground.linked;
    });
    return () => {
      stopped = true;
      ground?.destroy();
    };
  }, [active]);
  return (
    <div className="iv-atmos" aria-hidden="true">
      <canvas ref={canvas} className="iv-ground" />
      <div className="iv-grain" style={grain ? { backgroundImage: `url(${grain})` } : undefined} />
      <div className="iv-vig" />
    </div>
  );
}

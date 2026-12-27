import { useEffect, useRef } from 'react';
import { gpuTurn } from '../../utils/gpu.ts';
import { reducedMotion } from './env.ts';
import { createGround } from './ground.ts';

/** The painted ground, grain and vignette. Decorative only; it stops when the landing is covered. */
export function Atmosphere({ active, grain }: { active: boolean; grain: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!active) return;
    // after first paint: the words and controls never wait for the GPU to start
    let ground: ReturnType<typeof createGround> | null = null;
    let stopped = false;
    void gpuTurn().then(() => {
      if (!stopped && canvas.current) ground = createGround(canvas.current, reducedMotion());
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

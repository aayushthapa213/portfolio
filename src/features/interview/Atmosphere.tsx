import { reducedMotion } from './env.ts';
import { useEffect, useRef } from 'react';
import { createDust } from './dust.ts';

/** Aurora, grid floor, dust, grain, vignette, corner marks. Decorative only; the loops stop when the landing is covered. */
export function Atmosphere({ active, grain }: { active: boolean; grain: string }) {
  const dust = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!active || !dust.current) return;
    const d = createDust(dust.current, reducedMotion());
    return () => d.destroy();
  }, [active]);
  return (
    <div className="iv-atmos" aria-hidden="true">
      <div className="iv-aurora">
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
      </div>
      <canvas ref={dust} className="iv-dust" />
      <div className="iv-grain" style={grain ? { backgroundImage: `url(${grain})` } : undefined} />
      <div className="iv-vig" />
    </div>
  );
}

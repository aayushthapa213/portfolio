import { useEffect, useRef, useState } from 'react';
import { experienceStore } from '../../stores/experienceStore.ts';

const NAME = 'Aayush Thapa';
const NEAR = 140; // px around the headline in which the haze wakes
const RADIUS = 210; // px of the lens around the pointer
const WARM = '(pointer: fine) and (min-width: 768px) and (prefers-reduced-motion: no-preference)';

/** Desktop pointer only, and not on the lite or no-WebGL tiers. */
function allowed(): boolean {
  return typeof matchMedia === 'function' && matchMedia(WARM).matches && experienceStore.getState().canRender3d;
}

/**
 * The H1. The real text stays in the page, sharp and selectable. Near the cursor a decorative, aria-hidden copy
 * takes its place inside a soft round lens and shimmers like warm heat haze (an SVG displacement). The copy and
 * the animation frame exist only while the pointer is near.
 */
export function HeroName() {
  const [fx] = useState(allowed);
  const h1 = useRef<HTMLHeadingElement>(null);
  const turb = useRef<SVGFETurbulenceElement>(null);
  const disp = useRef<SVGFEDisplacementMapElement>(null);

  useEffect(() => {
    const el = h1.current;
    if (!fx || !el) return;
    let raf = 0;
    let strength = 0;
    let px = -9999;
    let py = -9999;
    const near = () => {
      const r = el.getBoundingClientRect();
      return px > r.left - NEAR && px < r.right + NEAR && py > r.top - NEAR && py < r.bottom + NEAR;
    };
    const frame = (now: number) => {
      const r = el.getBoundingClientRect();
      const target = near() && !document.hidden ? 1 : 0;
      strength += (target - strength) * 0.12;
      if (target === 0 && strength < 0.01) {
        strength = 0;
        el.classList.remove('is-hot');
        raf = 0;
        return;
      }
      el.style.setProperty('--mx', `${px - r.left}px`);
      el.style.setProperty('--my', `${py - r.top}px`);
      el.style.setProperty('--r', `${RADIUS * strength}px`);
      const t = now / 1000;
      turb.current?.setAttribute('baseFrequency', `${0.004 + 0.0012 * Math.sin(t * 0.7)} ${0.014 + 0.003 * Math.sin(t * 1.1)}`);
      disp.current?.setAttribute('scale', String(13 * strength));
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      px = e.clientX;
      py = e.clientY;
      if (!raf && near()) {
        el.classList.add('is-hot');
        raf = requestAnimationFrame(frame);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [fx]);

  return (
    <h1 ref={h1} tabIndex={-1} className="hero-name font-display text-display font-light">
      <span className="hero-name-real">{NAME}</span>
      {fx && (
        <>
          <span className="hero-name-fx" aria-hidden="true">
            {NAME}
          </span>
          <svg className="absolute size-0" aria-hidden="true" focusable="false">
            <filter id="hero-heat" x="-4%" y="-25%" width="108%" height="150%" colorInterpolationFilters="sRGB">
              <feTurbulence ref={turb} type="fractalNoise" baseFrequency="0.004 0.014" numOctaves={1} seed={4} result="noise" />
              <feDisplacementMap ref={disp} in="SourceGraphic" in2="noise" scale={0} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </svg>
        </>
      )}
    </h1>
  );
}

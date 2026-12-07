import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

const FRAME_MS = 1000 / 30;

/**
 * The canvas draws on demand. This asks for 30 frames a second for the idle motion, and stops while
 * the tab is hidden or the canvas is scrolled out of view.
 */
export function Ticker() {
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);

  useEffect(() => {
    let timer: number | undefined;
    let onScreen = true;
    const sync = () => {
      const run = onScreen && !document.hidden;
      if (run && timer === undefined) timer = window.setInterval(() => invalidate(), FRAME_MS);
      if (!run && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      sync();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      window.clearInterval(timer);
    };
  }, [canvas, invalidate]);

  return null;
}

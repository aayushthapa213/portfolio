import { useEffect, useRef } from 'react';
import { reducedMotion } from './env.ts';
import { onFrame } from './frame.ts';
import { useLandingLife } from './lifecycle.ts';
import type { Phase } from './session.ts';
import { signals } from './signals.ts';

const N = 13;

/**
 * The row of dots inside the talk button, the same material as the face. At rest a low swell; listening and speaking, a wave
 * that follows signals.level; while he thinks, a slow orbit. Reduced motion: still, drawn once for each state.
 */
export function TalkDots({ phase }: { phase: Phase }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const suspended = useLandingLife((s) => s.suspended);
  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext('2d');
    // nothing on the landing runs while the world covers it
    if (suspended || !cv || !g) return;
    const live = phase === 'listening' || phase === 'speaking';
    const orbit = phase === 'thinking' || phase === 'asking';
    let level = 0;
    const css = getComputedStyle(cv);
    const ink = (live ? css.getPropertyValue('--iv-live-ink') : css.color) || '#000';
    const draw = (now: number) => {
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(w * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = ink;
      const dot = (x: number, y: number, r: number, a: number) => {
        g.globalAlpha = a;
        g.beginPath();
        g.arc(x, y, r, 0, 6.2832);
        g.fill();
      };
      const t = now / 1000;
      // a floor, so the row is a voice even before the first reading
      const target = live ? Math.max(signals.level, 0.18 + 0.12 * Math.abs(Math.sin(t * 5.3))) : 0;
      level += (target - level) * 0.3;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const x = 4 + u * (w - 8);
        const env = Math.sin(Math.PI * (0.08 + u * 0.84));
        if (orbit) {
          const a = (i / N) * 6.2832 + t * 1.7;
          const front = (Math.sin(a) + 1) / 2;
          dot(w / 2 + Math.cos(a) * w * 0.36, h / 2 + Math.sin(a) * h * 0.34, 1.2 + front * 1.7, 0.3 + front * 0.7);
        } else if (live) {
          // mirrored about the middle, so it reads as a waveform
          const amp = env * Math.min(1, level * 1.15) * (h / 2 - 1.8) * (0.3 + 0.7 * Math.abs(Math.sin(t * 7 - i * 0.75)));
          dot(x, h / 2, 1.7, 1);
          for (let k = 3.6; k <= amp; k += 3.6) {
            dot(x, h / 2 - k, 1.5, 1);
            dot(x, h / 2 + k, 1.5, 1);
          }
        } else dot(x, h / 2, 1.2 + env * 1.5 * (0.8 + 0.2 * Math.sin(t * 1.4 - i * 0.45)), 0.4 + env * 0.45);
      }
      g.globalAlpha = 1;
    };
    if (reducedMotion()) {
      draw(0);
      return;
    }
    return onFrame(draw);
  }, [phase, suspended]);
  return <canvas ref={canvas} className="iv-wave" aria-hidden="true" />;
}

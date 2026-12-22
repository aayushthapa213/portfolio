import { reducedMotion } from './env.ts';
import { useEffect, useMemo, useRef } from 'react';
import { createCursor } from './cursor.ts';
import { grainTile } from './dust.ts';
import type { FaceHandle } from './face/dotFace.ts';
import { loadPoints } from './face/points.ts';
import type { Session, SessionState } from './session.ts';

/** Everything that runs per frame or owns a GPU or audio resource. All of it is torn down when `live` goes false. */
export function useEngine(session: Session | null, state: SessionState, live: boolean, intro: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLElement | null>(null);
  const face = useRef<FaceHandle | null>(null);
  const introRef = useRef(intro);
  const phase = useRef(state.phase);
  const revealed = useRef(state.revealed);
  phase.current = state.phase;
  const staged = useRef(false);
  staged.current = state.stage !== null;
  revealed.current = state.revealed;
  const grain = useMemo(() => (typeof document === 'undefined' ? '' : grainTile()), []);

  // The face: fetched and built after first paint, so the text and controls never wait for it.
  useEffect(() => {
    if (!live || !canvas.current || !box.current) return;
    const ac = new AbortController();
    let stopped = false;
    const timer = window.setTimeout(async () => {
      const [pts, mod] = await Promise.all([loadPoints(innerWidth < 720, ac.signal), import('./face/dotFace.ts')]);
      if (stopped || !pts || !canvas.current || !box.current) return;
      face.current = mod.createFace(canvas.current, box.current, pts, { reduced: reducedMotion(), intro: introRef.current });
    }, 60);
    return () => {
      stopped = true;
      ac.abort();
      window.clearTimeout(timer);
      face.current?.destroy();
      face.current = null;
    };
  }, [live]);

  useEffect(() => {
    introRef.current = intro;
    if (!intro) face.current?.assemble();
  }, [intro]);

  // Bars, mouth and ripples follow the real loudness: the mic while listening, his voice while he speaks.
  useEffect(() => {
    if (!live || !session) return;
    let level = 0;
    let raf = 0;
    let lastPhase = phase.current;
    let lastWords = revealed.current;
    let kick = 0;
    const tick = (now: number) => {
      const p = phase.current;
      const { mic, voice } = session.levels();
      if (revealed.current !== lastWords) {
        lastWords = revealed.current;
        kick = 1;
      }
      kick *= 0.9;
      let v = 0.1;
      if (p === 'listening') v = mic > 0 ? mic : 0.25 + 0.2 * Math.abs(Math.sin(now / 260));
      else if (p === 'speaking') v = voice > 0.02 ? voice : 0.2 + 0.5 * kick;
      else if (p === 'thinking' || p === 'asking') v = 0.14 + 0.1 * Math.sin(now / 140);
      face.current?.setMouth(p === 'speaking' ? Math.min(1, v * 1.3) : 0);
      face.current?.setRipple(p === 'listening' ? v * 0.07 : 0);
      // Front while he listens; towards the stage when one is open (below on a phone, to the right on desktop).
      face.current?.lookAt(p === 'listening' ? [0, 0] : staged.current ? (innerWidth < 900 ? [0.25, 0.8] : [0.8, 0.1]) : null);
      if (p !== lastPhase) {
        if (p === 'thinking') face.current?.swirl(600);
        lastPhase = p;
      }
      // One light, on the talk control only: it follows the mic, circles while he thinks, follows his voice.
      level += (Math.min(1, v * 1.25) - level) * 0.25;
      const el = light.current;
      if (el && p !== 'idle') {
        el.style.setProperty('--lv', level.toFixed(3));
        el.style.setProperty('--lang', `${((now / 1800) % 1) * 360}deg`);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, session]);

  useEffect(() => {
    if (!live || !cursor.current) return;
    return createCursor(cursor.current, reducedMotion(), (x, y) => face.current?.overFace(x, y) ?? false);
  }, [live]);

  return { canvas, box, cursor, light, grain };
}

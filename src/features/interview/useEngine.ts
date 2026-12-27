import { reducedMotion } from './env.ts';
import { useEffect, useMemo, useRef } from 'react';
import { gpuTurn } from '../../utils/gpu.ts';
import { createCursor } from './cursor.ts';
import { grainTile } from './dust.ts';
import type { FaceHandle } from './face/dotFace.ts';
import { loadPoints } from './face/points.ts';
import type { Session, SessionState } from './session.ts';
import { signals } from './signals.ts';
import { lipsAt, SHUT, speechOf, voiced, type Lips, type Spoken } from './speech.ts';

/** Changes whenever another word is out. */
const wordKey = (s: SessionState) => (s.phase === 'speaking' ? s.revealed : 0);
const middle = (el: HTMLElement | null) => {
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left + r.width * 0.48, y: r.top + r.height * 0.6 } : { x: 0, y: 0 };
};

/** Everything that runs per frame or owns a GPU or audio resource. All of it is torn down when `live` goes false. */
export function useEngine(session: Session | null, state: SessionState, live: boolean, intro: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLElement | null>(null);
  const face = useRef<FaceHandle | null>(null);
  const introRef = useRef(intro);
  const latest = useRef(state);
  latest.current = state;
  const grain = useMemo(() => (typeof document === 'undefined' ? '' : grainTile()), []);

  // The face: fetched and built after first paint, so the text and controls never wait for it.
  useEffect(() => {
    if (!live || !canvas.current || !box.current) return;
    const ac = new AbortController();
    let stopped = false;
    const timer = window.setTimeout(async () => {
      const [pts, mod] = await Promise.all([loadPoints(innerWidth < 720, ac.signal), import('./face/dotFace.ts')]);
      if (stopped || !pts) return;
      await gpuTurn();
      if (stopped || !canvas.current || !box.current) return;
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

  // What he does now goes to the face, and to `signals` for the talk control and the background.
  useEffect(() => {
    if (!live || !session) return;
    let shown = 0;
    let raf = 0;
    let last = performance.now();
    let words = wordKey(latest.current);
    signals.phase = latest.current.phase;
    signals.level = 0;
    let word: Spoken | null = null;
    let wordFrom = 0;
    const tick = (now: number) => {
      const s = latest.current;
      const p = s.phase;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const { mic, voice, sounding } = session.levels();
      const seen = wordKey(s);
      if (seen !== words) {
        words = seen;
        const w = p === 'speaking' ? (s.caption.trim().split(/\s+/)[s.revealed - 1] ?? '') : '';
        if (w) {
          word = speechOf(w, sounding ? 300 : undefined);
          wordFrom = now;
        }
      }
      let v = 0;
      let lips: Lips = SHUT;
      if (p === 'listening') v = mic > 0 ? mic : 0.25 + 0.2 * Math.abs(Math.sin(now / 260));
      else if (p === 'speaking') {
        const shape = word && lipsAt(word, now - wordFrom);
        lips = sounding ? voiced(shape, voice) : (shape ?? SHUT);
        v = sounding ? voice : lips[0] * 0.8;
      }
      shown += (v - shown) * (1 - Math.exp(-dt * (v > shown ? 30 : 14)));
      const f = face.current;
      // Front while he listens; towards the stage when one is open (below on a phone, to the right on desktop).
      f?.drive(p, shown, p === 'listening' ? [0, 0] : s.stage ? (innerWidth < 900 ? [0.25, 0.8] : [0.8, 0.1]) : null, lips);
      if (signals.phase !== p) {
        signals.phase = p;
        signals.pulse = now;
      }
      signals.level = shown;
      const at = f ? f.mouth() : middle(box.current);
      signals.faceX = at.x;
      signals.faceY = at.y;
      const el = light.current;
      if (el && p !== 'idle') {
        el.style.setProperty('--lv', Math.min(1, p === 'thinking' || p === 'asking' ? 0.18 + 0.12 * Math.sin(now / 140) : shown * 1.25).toFixed(3));
        el.style.setProperty('--lang', `${((now / 1800) % 1) * 360}deg`);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      signals.phase = 'idle';
      signals.level = 0;
    };
  }, [live, session]);

  // A topic opens: his dots draw the edge of the stage.
  const kind = state.stage?.kind;
  useEffect(() => {
    if (live && kind) face.current?.trace(() => document.querySelector('.iv-stage'));
  }, [live, kind]);

  useEffect(() => {
    if (!live || !cursor.current) return;
    return createCursor(cursor.current, reducedMotion(), (x, y) => face.current?.overFace(x, y) ?? false);
  }, [live]);

  return { canvas, box, cursor, light, grain };
}

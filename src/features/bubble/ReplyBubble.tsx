/** The robot's answer, streaming word by word into the bubble at its mouth. Fades after a reading pause. */
import { useEffect, useRef, useState } from 'react';
import { useExperience } from '../../stores/experienceStore.ts';
import { Bubble } from './Bubble.tsx';
import { bubbleStore, useBubble, type Reply } from './bubbleStore.ts';
import { readingPause } from './pace.ts';

const WORDS_PER_SECOND = 14;
const FADE_MS = 350;

function useWords(reply: Reply, all: number, instant: boolean): number {
  const [shown, setShown] = useState(0);
  const count = useRef(0);
  const { pace } = reply;
  useEffect(() => {
    if (instant || pace === 'wait') return;
    // A recording paces its own words; a stream is revealed as it arrives, never faster than it can be read.
    const rate = typeof pace === 'number' ? all / Math.max(0.6, pace * 0.92) : WORDS_PER_SECOND;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      count.current = Math.min(all, count.current + (Math.max(0, now - last) / 1000) * rate);
      last = now;
      setShown(Math.ceil(count.current));
      if (count.current < all) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [all, pace, instant]);
  return instant ? all : pace === 'wait' ? 0 : Math.min(shown, all);
}

function Said({ reply }: { reply: Reply }) {
  const reduced = useExperience((s) => s.reducedMotion);
  const words = reply.text ? reply.text.split(/\s+/) : [];
  const shown = useWords(reply, words.length, reduced);
  const [fading, setFading] = useState(false);
  const [held, setHeld] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const finished = reply.done && reply.quiet && shown >= words.length;

  useEffect(() => {
    scroller.current?.scrollTo?.({ top: scroller.current.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [shown, reduced]);

  useEffect(() => {
    if (!finished || held) return;
    const fade = window.setTimeout(() => setFading(true), readingPause(reply.text));
    const gone = window.setTimeout(() => bubbleStore.getState().clear(), readingPause(reply.text) + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(gone);
      setFading(false);
    };
  }, [finished, held, reply.text]);

  return (
    <Bubble
      className="aj-bubble-reply"
      data-reply
      data-fading={fading}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {/* Sighted visitors get the paced words; a screen reader gets the finished sentence, once, from the live region. */}
      <div ref={scroller} className="aj-bubble-text" aria-hidden="true" data-no-nav>
        {shown === 0 ? (
          <span className="aj-bubble-dots">
            <i />
            <i />
            <i />
          </span>
        ) : (
          words.slice(0, shown).join(' ')
        )}
      </div>
      <button type="button" className="aj-bubble-close" aria-label="Dismiss answer" onClick={() => bubbleStore.getState().clear()}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </Bubble>
  );
}

export function ReplyBubble() {
  const reply = useBubble((s) => s.reply);
  return (
    <>
      <p className="sr-only" aria-live="polite" data-bubble-live>
        {reply?.done ? `Aayush Jr. says: ${reply.text}` : ''}
      </p>
      {reply && <Said key={reply.id} reply={reply} />}
    </>
  );
}

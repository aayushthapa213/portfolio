/**
 * Aayush Jr.'s speech bubble: a cloud whose tail points at the robot's mouth. It is placed every frame from the live
 * anchor, or, with `pin`, from a fixed element (the hero bubble has buttons, so it must hold still under a finger).
 */
import { useLayoutEffect, useRef } from 'react';
import { MOUTH_SHARE, readMouth, type Mouth } from './anchor.ts';
import { placeBubble, type Box, type Placement, type Side } from './place.ts';
import './bubble.css';

/** What a bubble never covers. */
const AVOID = '[data-bubble-avoid], .aj-talk, [aria-label="Left thumb movement joystick"], .aj-launch, header a, header button, .stage .hud-btn, .landing-who';

function avoidBoxes(extra: string | undefined): Box[] {
  return [...document.querySelectorAll<HTMLElement>(extra ? `${AVOID}, ${extra}` : AVOID)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
}

function pinned(el: HTMLElement): Mouth | null {
  const r = el.getBoundingClientRect();
  return r.height ? { x: r.left + r.width / 2, y: r.top + r.height * (1 - MOUTH_SHARE), h: r.height } : null;
}

interface Props extends React.ComponentProps<'div'> {
  /** Anchor to this element instead of the live robot. */
  pin?: HTMLElement | null;
  /** Extra selector for things this bubble must not cover. */
  avoid?: string;
}

export function Bubble({ pin, avoid, className = '', children, ...rest }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let shown: Placement | null = null;
    let side: Side | null = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const m = pin ? pinned(pin) : readMouth();
      const view = { w: document.documentElement.clientWidth, h: window.innerHeight };
      const size = { w: el.offsetWidth, h: el.offsetHeight };
      let next: Placement;
      if (m) next = placeBubble(m, size, view, avoidBoxes(avoid), side);
      else {
        // No robot on screen: sit above the talk bar, without a tail.
        const bar = document.querySelector('.aj-talk')?.getBoundingClientRect();
        next = { left: (view.w - size.w) / 2, top: Math.max(8, (bar ? bar.top : view.h) - size.h - 12), side: 'below', tail: -1 };
      }
      side = next.side;
      // The robot bobs; the text should not. Small moves are ignored.
      if (shown && shown.side === next.side && Math.abs(shown.left - next.left) + Math.abs(shown.top - next.top) < 10) return;
      shown = next;
      // Client coordinates to the offset parent's, so the same code serves a fixed bubble and the hero's absolute one.
      const parent = getComputedStyle(el).position === 'fixed' ? null : el.offsetParent?.getBoundingClientRect();
      el.style.left = `${Math.round(next.left - (parent?.left ?? 0))}px`;
      el.style.top = `${Math.round(next.top - (parent?.top ?? 0))}px`;
      el.style.setProperty('--tail', `${Math.round(next.tail)}px`);
      el.dataset.side = next.tail < 0 ? 'none' : next.side;
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [pin, avoid]);
  return (
    <div ref={ref} className={`aj-bubble ${className}`} {...rest}>
      {children}
      <span className="aj-bubble-tail" aria-hidden="true" />
    </div>
  );
}

/**
 * The input layer. It turns wheel, touch and keys into INTENTS and knows nothing about stops or scenes:
 *   step(+1 | -1)    one deliberate gesture
 *   progress(delta)  a continuous amount in pixels, positive is forward (for a later scroll-driven walk)
 *   goTo(place)      a semantic place id (emitted by voice or chat, never by gestures)
 * A consumer maps intents onto the world. Today that is the discrete stops; a redesigned world can consume
 * `progress` instead without this file changing.
 *
 * Listeners are passive and never call preventDefault, so pinch-zoom and native scrolling inside panels keep working.
 */
export type Intent = { type: 'step'; dir: 1 | -1 } | { type: 'progress'; delta: number } | { type: 'goTo'; place: string };

export const WHEEL_THRESHOLD = 60;
export const WHEEL_COOLDOWN = 800;
export const WHEEL_COOLDOWN_CALM = 400;
export const SWIPE_VERTICAL = 40;
export const SWIPE_HORIZONTAL = 48;
/** A pause this long between wheel events starts a new gesture. */
const WHEEL_GAP = 200;

const GUARDED = '.hud-panel, [role="dialog"], [data-no-nav], input, textarea, select, [contenteditable="true"]';

/** True when the event started somewhere that owns its own scrolling or typing, so a gesture must not navigate. */
export function startsInGuarded(target: EventTarget | null, boundary: Element): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(GUARDED)) return true;
  for (let el: Element | null = target; el && el !== boundary; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true;
  }
  return false;
}

export interface GestureOptions {
  stage: HTMLElement;
  emit(intent: Intent): void;
  /** True while something (a case study, the menu) owns input. */
  blocked?: () => boolean;
  /** Under reduced motion the cooldown is shorter: the camera cuts, but one flick must still be one stop. */
  calm?: () => boolean;
  now?: () => number;
}

export function attachGestures({ stage, emit, blocked, calm, now = () => performance.now() }: GestureOptions): () => void {
  let acc = 0;
  let lastWheel = -Infinity;
  let lockUntil = -Infinity;

  const step = (dir: 1 | -1) => {
    const t = now();
    if (t < lockUntil) return;
    lockUntil = t + (calm?.() ? WHEEL_COOLDOWN_CALM : WHEEL_COOLDOWN);
    emit({ type: 'step', dir });
  };

  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || blocked?.() || startsInGuarded(e.target, stage)) return; // ctrl+wheel is a browser zoom
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dy = e.deltaY * unit;
    const dx = e.deltaX * unit;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (!delta) return;
    const t = now();
    if (t - lastWheel > WHEEL_GAP) acc = 0;
    lastWheel = t;
    emit({ type: 'progress', delta });
    if (t < lockUntil) {
      acc = 0; // the tail of a trackpad flick
      return;
    }
    acc += delta;
    if (Math.abs(acc) >= WHEEL_THRESHOLD) {
      step(acc > 0 ? 1 : -1);
      acc = 0;
    }
  };

  let start: { x: number; y: number; ok: boolean } | null = null;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    // A second finger is a pinch: never navigate from it.
    start = e.touches.length === 1 && t && !blocked?.() && !startsInGuarded(e.target, stage) ? { x: t.clientX, y: t.clientY, ok: true } : null;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 1) start = null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = start;
    start = null;
    const t = e.changedTouches[0];
    if (!s?.ok || !t || e.touches.length > 0) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (Math.abs(dy) < SWIPE_VERTICAL) return;
      emit({ type: 'progress', delta: -dy });
      step(dy < 0 ? 1 : -1); // swipe up goes forward
    } else {
      if (Math.abs(dx) < SWIPE_HORIZONTAL) return;
      emit({ type: 'progress', delta: -dx });
      step(dx < 0 ? 1 : -1); // swipe left goes forward
    }
  };
  const onTouchCancel = () => void (start = null);

  stage.addEventListener('wheel', onWheel, { passive: true });
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchmove', onTouchMove, { passive: true });
  stage.addEventListener('touchend', onTouchEnd, { passive: true });
  stage.addEventListener('touchcancel', onTouchCancel, { passive: true });
  return () => {
    stage.removeEventListener('wheel', onWheel);
    stage.removeEventListener('touchstart', onTouchStart);
    stage.removeEventListener('touchmove', onTouchMove);
    stage.removeEventListener('touchend', onTouchEnd);
    stage.removeEventListener('touchcancel', onTouchCancel);
  };
}

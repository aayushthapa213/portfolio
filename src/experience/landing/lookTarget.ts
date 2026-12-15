/** Where the robot should look: x and y in -1..1, written by pointer events (sampled at about 30 Hz) and read per frame. */
export const look = { x: 0, y: 0, active: false, last: 0 };

const STEP = 33;
let stamp = 0;

/** Starts listening; returns stop(). */
export function trackPointer(): () => void {
  const onMove = (e: PointerEvent) => {
    if (e.timeStamp - stamp < STEP) return;
    stamp = e.timeStamp;
    look.x = Math.max(-1, Math.min(1, (e.clientX / innerWidth) * 2 - 1));
    look.y = Math.max(-1, Math.min(1, (e.clientY / innerHeight) * 2 - 1));
    look.active = true;
    look.last = performance.now();
  };
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onMove, { passive: true });
  return () => {
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerdown', onMove);
  };
}

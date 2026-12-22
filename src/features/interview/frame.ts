/** One animation loop for the weave, the talk control and the cursor. It runs only while someone listens, and the browser stops it in a hidden tab. */
type Tick = (now: number) => void;
const ticks = new Set<Tick>();
let raf = 0;

function run(now: number) {
  raf = requestAnimationFrame(run);
  for (const tick of ticks) tick(now);
}

export function onFrame(tick: Tick): () => void {
  ticks.add(tick);
  if (!raf) raf = requestAnimationFrame(run);
  return () => {
    ticks.delete(tick);
    if (ticks.size) return;
    cancelAnimationFrame(raf);
    raf = 0;
  };
}

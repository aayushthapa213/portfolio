import { useEffect, useRef, useState } from 'react';
import { KIRI_POINTS } from './loaderPoints.ts';
import { landingStore, markIntroSeen, useLanding } from './landingStore.ts';

const MIN = 1600;
const CAP = 2500;

const decode = () => {
  const raw = atob(KIRI_POINTS);
  const list = Array.from({ length: raw.length / 2 }, (_, i) => [raw.charCodeAt(i * 2) / 255, raw.charCodeAt(i * 2 + 1) / 255] as const);
  // Centre the outline on its own extent, so the horn does not pull the shape off to one side.
  const xs = list.map((p) => p[0]);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  return list.map(([x, y]) => [x - mid + 0.5, y] as const);
};

/**
 * The full-screen intro: warm particles gather into Kiri while a counter runs. It lives in the initial bundle
 * as Canvas2D, because the model and three are not loaded when it starts. It never waits past the cap.
 */
export function Loader() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const [leaving, setLeaving] = useState(false);
  const ready = useLanding((s) => s.kiriReady || s.kiriFailed);
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const pts = decode();
    let seed = 11;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const from = pts.map(() => [rnd(), rnd(), rnd()] as const);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const size = () => {
      el.width = innerWidth * dpr;
      el.height = innerHeight * dpr;
    };
    size();
    const t0 = performance.now();
    let raf = 0;
    let doneAt = 0;
    const frame = (now: number) => {
      const el_ = now - t0;
      const timeP = Math.min(el_ / MIN, 1);
      const finish = (readyRef.current && el_ >= MIN) || el_ >= CAP;
      if (finish && !doneAt) doneAt = now;
      const shown = finish ? 100 : Math.min(99, Math.floor(timeP * 99));
      if (counter.current) counter.current.textContent = String(shown).padStart(2, '0');
      // The shape is whole by about 60%; the rest of the run is a warm glow before the hand-off.
      const p = finish ? 1 : 1 - (1 - Math.min(1, shown / 58)) ** 2;
      const glow = Math.max(0, (shown - 58) / 42);
      const h = Math.min(innerHeight * 0.5, 460) * dpr;
      const cx = (innerWidth * dpr) / 2;
      const top = innerHeight * dpr * 0.5 - h / 2;
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,${176 + 50 * glow | 0},${102 + 70 * glow | 0},${0.8 + 0.2 * glow})`;
      const halo = ctx.createRadialGradient(cx, top + h * 0.55, 0, cx, top + h * 0.55, h * 0.8);
      halo.addColorStop(0, `rgba(255,150,70,${0.22 * glow})`);
      halo.addColorStop(1, 'rgba(255,150,70,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.fillStyle = `rgba(255,${176 + 50 * glow | 0},${102 + 70 * glow | 0},${0.8 + 0.2 * glow})`;
      pts.forEach(([x, y], i) => {
        const [a, b, c] = from[i]!;
        const tx = cx + (x - 0.5) * h;
        const ty = top + y * h;
        const sx = el.width * a;
        const sy = el.height * b;
        const drift = (1 - p) * Math.sin(now / 400 + c * 9) * 14 * dpr;
        ctx.beginPath();
        ctx.arc(sx + (tx - sx) * p + drift, sy + (ty - sy) * p, (1.1 + c * 1.1 + glow * 0.9) * dpr, 0, 6.283);
        ctx.fill();
      });
      if (doneAt && now - doneAt > 250) {
        setLeaving(true);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', size);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, []);

  const end = () => {
    markIntroSeen();
    landingStore.setState({ intro: 'done' });
  };

  // The hard cap does not depend on the animation frame, the canvas, a transition event or the model: whatever
  // has happened by CAP, the intro begins to leave, and it is gone a third of a second later.
  useEffect(() => {
    const cap = setTimeout(() => setLeaving(true), CAP);
    return () => clearTimeout(cap);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const gone = setTimeout(end, 340);
    return () => clearTimeout(gone);
  }, [leaving]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && end();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      role="status"
      aria-label="Loading"
      onClick={end}
      onTransitionEnd={() => leaving && end()}
      className="fixed inset-0 z-[70] bg-void transition-opacity duration-300 ease-out"
      style={{ opacity: leaving ? 0 : 1, pointerEvents: leaving ? 'none' : 'auto' }}
    >
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
      <p className="absolute bottom-[max(2rem,env(safe-area-inset-bottom))] left-5 font-mono text-display leading-none text-ink sm:left-10" aria-hidden="true">
        <span ref={counter}>00</span>
        <span className="text-stone">%</span>
      </p>
      <p className="absolute right-5 bottom-[max(2rem,env(safe-area-inset-bottom))] font-mono text-small text-stone sm:right-10">Click or press Esc to skip</p>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { experienceStore } from '../../stores/experienceStore.ts';

const CAVE = `${import.meta.env.BASE_URL}images/hero-cave.webp`;

/**
 * The hero's backdrop, in depth: the valley seen through the cave mouth at the back, warm haze and light in the middle,
 * the rock frame in front (the same render, masked to the rock, so it lines up). Each layer moves by a different amount
 * with the pointer and a slow breathing drift; dust and leaves drift on the wind over everything.
 * Reduced motion: one still picture, no drift, no particles. Never takes a pointer event.
 */
export function HeroScene() {
  const root = useRef<HTMLDivElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !moving()) return;
    const target = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let raf = 0;
    let visible = true;
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / innerWidth) * 2 - 1;
      target.y = (e.clientY / innerHeight) * 2 - 1;
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      now.x += (target.x - now.x) * 0.05;
      now.y += (target.y - now.y) * 0.05;
      el.style.setProperty('--px', now.x.toFixed(4));
      el.style.setProperty('--py', now.y.toFixed(4));
    };
    const io = new IntersectionObserver(([en]) => void (visible = !!en?.isIntersecting));
    io.observe(el);
    addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      removeEventListener('pointermove', onMove);
    };
  }, []);

  useEffect(() => {
    const canvas = dust.current;
    if (!canvas || !moving()) return;
    const stop = drift(canvas);
    return stop;
  }, []);

  return (
    <div ref={root} className="hero-scene" aria-hidden="true">
      <div className="hero-layer hero-far">
        <img className="cave-view" src={CAVE} alt="" fetchPriority="high" />
      </div>
      <div className="hero-layer hero-haze" />
      <div className="hero-layer hero-near">
        <img src={CAVE} alt="" />
      </div>
      <div className="hero-grade" />
      <canvas ref={dust} className="hero-dust" />
    </div>
  );
}

/** Motion only where the visitor allows it and the browser can tell us when the hero is off screen. */
const moving = () => !experienceStore.getState().reducedMotion && typeof IntersectionObserver !== 'undefined' && typeof ResizeObserver !== 'undefined';

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  a: number;
  phase: number;
  leaf: boolean;
  spin: number;
  angle: number;
}

/** Soft golden dust and a few leaves on a gentle wind. A 2D canvas at device pixels, paused when off screen. */
function drift(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let w = 0;
  let h = 0;
  let motes: Mote[] = [];
  const make = (leaf: boolean, anywhere: boolean): Mote => ({
    x: anywhere ? Math.random() * w : -20,
    y: Math.random() * h,
    r: leaf ? 4 + Math.random() * 4 : 0.8 + Math.random() * 2.2,
    vx: leaf ? 22 + Math.random() * 26 : 4 + Math.random() * 10,
    vy: leaf ? 6 + Math.random() * 10 : -3 + Math.random() * 5,
    a: leaf ? 0.75 : 0.25 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    leaf,
    spin: (Math.random() - 0.5) * 2.4,
    angle: Math.random() * Math.PI,
  });
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(70, (w * h) / 22000));
    const leaves = w < 700 ? 4 : 7;
    motes = [...Array.from({ length: count }, () => make(false, true)), ...Array.from({ length: leaves }, () => make(true, true))];
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  let visible = true;
  const io = new IntersectionObserver(([en]) => void (visible = !!en?.isIntersecting));
  io.observe(canvas);

  let last = performance.now();
  let raf = 0;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (!visible || document.hidden) return;
    ctx.clearRect(0, 0, w, h);
    // The wind gusts slowly; everything leans the same way.
    const gust = 0.7 + 0.5 * Math.sin(t / 2300) + 0.2 * Math.sin(t / 830);
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i]!;
      m.x += m.vx * gust * dt;
      m.y += (m.vy + Math.sin(t / 900 + m.phase) * (m.leaf ? 14 : 5)) * dt;
      if (m.x > w + 24 || m.y > h + 24 || m.y < -24) {
        motes[i] = make(m.leaf, false);
        continue;
      }
      if (m.leaf) {
        m.angle += m.spin * dt * gust;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.angle);
        ctx.scale(1, 0.45 + 0.4 * Math.abs(Math.sin(m.angle * 1.3)));
        ctx.fillStyle = `rgba(196, 128, 52, ${m.a})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, m.r * 1.6, m.r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const tw = 0.6 + 0.4 * Math.sin(t / 700 + m.phase);
        ctx.fillStyle = `rgba(255, 226, 160, ${m.a * tw})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
  };
}

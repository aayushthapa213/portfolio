/** Fine drifting dust with depth on one small 2D canvas. Reduced motion: drawn once, still. destroy() stops the frame loop and every listener. */
export interface Dust {
  destroy(): void;
  running(): boolean;
}

interface Mote {
  x: number;
  y: number;
  z: number;
  r: number;
  a: number;
  vx: number;
  vy: number;
  ph: number;
  warm: boolean;
}

export function createDust(cv: HTMLCanvasElement, reduced: boolean): Dust {
  const cx = cv.getContext('2d');
  let raf = 0;
  let dead = false;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let P: Mote[] = [];
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  const seed = () => {
    const n = innerWidth < 720 ? 46 : 90;
    P = Array.from({ length: n }, () => {
      const z = 0.2 + Math.random() * 0.8;
      return { x: Math.random(), y: Math.random(), z, r: (0.5 + Math.random() * 1.3) * (0.4 + z), a: 0.12 + Math.random() * 0.5 * z, vy: -(0.004 + Math.random() * 0.01) * z, vx: (Math.random() - 0.5) * 0.004 * z, ph: Math.random() * 6.28, warm: Math.random() < 0.14 };
    });
  };
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth;
    H = innerHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const draw = (t: number) => {
    if (!cx) return;
    cx.clearRect(0, 0, W, H);
    px += (tx - px) * 0.05;
    py += (ty - py) * 0.05;
    for (const p of P) {
      const x = (((p.x * W + px * p.z * 22) % W) + W) % W;
      const y = (((p.y * H + py * p.z * 22) % H) + H) % H;
      cx.globalAlpha = p.a * (reduced ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + p.ph));
      cx.fillStyle = p.warm ? '#FFB27A' : '#BFE9F2';
      cx.beginPath();
      cx.arc(x, y, p.r, 0, 6.2832);
      cx.fill();
      if (!reduced) {
        p.x += p.vx / 60;
        p.y += p.vy / 60;
        if (p.y < -0.02) {
          p.y = 1.02;
          p.x = Math.random();
        }
      }
    }
  };
  const onResize = () => {
    size();
    seed();
    if (reduced) draw(0);
  };
  const onMove = (e: PointerEvent) => {
    tx = e.clientX / innerWidth - 0.5;
    ty = e.clientY / innerHeight - 0.5;
  };
  size();
  seed();
  addEventListener('resize', onResize);
  if (reduced) draw(0);
  else {
    addEventListener('pointermove', onMove, { passive: true });
    const loop = (t: number) => {
      if (dead) return;
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  return {
    running: () => raf !== 0,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      raf = 0;
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
    },
  };
}

/** A small noise tile for the film grain, as a data URL (the CSP allows data: images). */
export function grainTile(): string {
  const g = document.createElement('canvas');
  g.width = g.height = 140;
  const c = g.getContext('2d');
  if (!c) return '';
  const id = c.createImageData(140, 140);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = Math.random() * 255;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  c.putImageData(id, 0, 0);
  return g.toDataURL();
}

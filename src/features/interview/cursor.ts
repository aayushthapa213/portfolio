import { media } from './env.ts';
/**
 * The custom cursor: a dot and a lagging ring (mix-blend-mode difference) for fine pointers only. The ring is small over the
 * face (about 48 px), fills with a label over controls, pulses on a click, and gives way to the native cursor in text
 * fields. Reduced motion: a dot, no ring, no lag. Touch: nothing at all.
 */
export function createCursor(root: HTMLElement, reduced: boolean, overFace: (x: number, y: number) => boolean): () => void {
  if (!media('(pointer:fine) and (hover:hover)')) return () => {};
  const dot = root.querySelector<HTMLElement>('.iv-cur-dot')!;
  const ring = root.querySelector<HTMLElement>('.iv-cur-ring')!;
  const label = root.querySelector<HTMLElement>('.iv-cur-label')!;
  document.body.classList.add('iv-cursor-on');
  root.classList.toggle('simple', reduced);
  let x = innerWidth / 2;
  let y = innerHeight / 2;
  let rx = x;
  let ry = y;
  let seen = false;
  let kind = '';
  let raf = 0;
  const set = (k: string, text = '') => {
    if (k !== kind) {
      kind = k;
      root.dataset.kind = k;
    }
    label.textContent = text;
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX;
    y = e.clientY;
    if (!seen) {
      seen = true;
      rx = x;
      ry = y;
      root.classList.add('on');
    }
    const t = e.target instanceof Element ? e.target : document.body;
    const ctl = t.closest<HTMLElement>('[data-cursor],button,a');
    if (t.closest('input,textarea')) set('field');
    else if (ctl && ctl.closest('.iv')) set('ctl', ctl.dataset.cursor ?? '');
    else if (overFace(x, y)) set('face');
    else set('');
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    root.classList.add('down');
    if (reduced) return;
    const p = document.createElement('i');
    p.className = 'iv-pulse';
    p.style.left = `${e.clientX}px`;
    p.style.top = `${e.clientY}px`;
    document.body.appendChild(p);
    p.addEventListener('animationend', () => p.remove());
  };
  const onUp = () => root.classList.remove('down');
  const onOut = () => root.classList.remove('on');
  const onIn = () => seen && root.classList.add('on');
  const loop = () => {
    dot.style.transform = `translate(${x}px,${y}px)`;
    if (!reduced) {
      rx += (x - rx) * 0.16;
      ry += (y - ry) * 0.16;
      ring.style.transform = `translate(${rx}px,${ry}px)`;
    }
    raf = requestAnimationFrame(loop);
  };
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onDown);
  addEventListener('pointerup', onUp);
  document.documentElement.addEventListener('pointerleave', onOut);
  document.documentElement.addEventListener('pointerenter', onIn);
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerdown', onDown);
    removeEventListener('pointerup', onUp);
    document.documentElement.removeEventListener('pointerleave', onOut);
    document.documentElement.removeEventListener('pointerenter', onIn);
    document.body.classList.remove('iv-cursor-on');
    root.classList.remove('on', 'down');
  };
}

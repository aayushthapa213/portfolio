/**
 * Every first question to the GPU waits until it has finished what it is doing, and while the page is first painted that can be a
 * third of a second. So a worker asks first: it does the waiting, and its answer also means that the GPU is free for the canvases.
 */
import type { Gpu } from './gpuProbe.ts';

/** If the worker stays silent this long, carry on without it. */
const PATIENCE_MS = 3000;
let asked: Promise<Gpu | null> | null = null;

/** What the worker found out, once the GPU is free; null where it could not ask. */
export function gpuReady(): Promise<Gpu | null> {
  asked ??= new Promise((resolve) => {
    if (typeof Worker === 'undefined') return resolve(null);
    let worker: Worker;
    try {
      worker = new Worker(new URL('./gpuProbe.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return resolve(null);
    }
    const done = (gpu: Gpu | null) => {
      window.clearTimeout(timer);
      worker.terminate();
      resolve(gpu);
    };
    const timer = window.setTimeout(done, PATIENCE_MS, null);
    worker.onmessage = (e: MessageEvent<Gpu | null>) => done(e.data);
    worker.onerror = () => done(null);
  });
  return asked;
}

let line: Promise<unknown> = Promise.resolve();
/**
 * Runs `work` once the GPU is free, in a task of its own. The next in line waits for what `work` returns, so a second canvas is not
 * made while the GPU is still busy with the first one's shader: the page would stand still until it is done.
 */
export function gpuTurn(work: () => void | Promise<void>): void {
  line = line
    .then(gpuReady)
    .then(() => new Promise<void>((resolve) => window.setTimeout(resolve)))
    .then(work)
    .catch((e: unknown) => console.error(e));
}

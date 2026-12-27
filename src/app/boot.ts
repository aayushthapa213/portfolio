/** Capability detection. Decides whether the 3D journey is offered; the page always starts in 2D. */
import { allows3d, experienceStore, gpuBridge, readSavedFallback, readSavedQuality, type Quality, type Tier } from '../stores/experienceStore.ts';
import { gpuReady } from '../utils/gpu.ts';
import { askGpu, type Gpu } from '../utils/gpuProbe.ts';
import { currentRoute, HASH_EVENT } from '../utils/nav.ts';

export interface GpuSignals {
  webgl2: boolean;
  renderer: string;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  coarsePointer: boolean;
  screenWidth: number;
}

const SOFTWARE = /swiftshader|llvmpipe|microsoft basic render|software/i;
const WEAK_GPU = /intel|mali-g5|adreno \(?tm\)? ?5/i;

export const isSoftwareRenderer = (renderer: string): boolean => SOFTWARE.test(renderer);

export function tierFromSignals(s: GpuSignals): Tier {
  if (!s.webgl2 || isSoftwareRenderer(s.renderer)) return 0;
  const lowSpec =
    (s.deviceMemory !== undefined && s.deviceMemory <= 4) ||
    (s.hardwareConcurrency !== undefined && s.hardwareConcurrency <= 4) ||
    (s.coarsePointer && s.screenWidth < 768);
  return lowSpec || WEAK_GPU.test(s.renderer) ? 1 : 2;
}

export interface QualityInputs {
  tier: Tier;
  /** `?lite=1`, for this load only. */
  liteParam: boolean;
  saved: Quality | null;
}

/** `?lite=1` > saved choice > High on any hardware WebGL2 device. Settings can turn it down. */
export function decideQuality({ tier, liteParam, saved }: QualityInputs): Quality {
  if (liteParam) return 'lite';
  if (saved) return saved;
  return tier === 0 ? 'lite' : 'high';
}

function decide({ webgl2, renderer }: Gpu): void {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const tier = tierFromSignals({
    webgl2,
    renderer,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    screenWidth: screen.width,
  });
  const quality = decideQuality({
    tier,
    liteParam: new URLSearchParams(location.search).get('lite') === '1',
    saved: readSavedQuality(),
  });
  const fallback2d = readSavedFallback();
  experienceStore.setState({ tier, fallback2d, quality, canRender3d: allows3d(quality, tier, fallback2d) });
}

/**
 * Runs once before first render and keeps reduced motion live. What the GPU can do is asked in a worker while the landing shows,
 * because the answer can take a while and the landing does not need it. Any other view, or a way into the world, needs it at once.
 */
export function boot(): () => void {
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  experienceStore.setState({ reducedMotion: mq.matches });
  const onChange = (e: MediaQueryListEvent) => experienceStore.setState({ reducedMotion: e.matches });
  mq.addEventListener('change', onChange);

  const events = ['popstate', 'hashchange', HASH_EVENT];
  let known = false;
  const settle = (gpu?: Gpu | null) => {
    if (known) return;
    known = true;
    for (const e of events) window.removeEventListener(e, ask);
    decide(gpu ?? askGpu(document.createElement('canvas')));
  };
  const ask = () => settle();
  gpuBridge.settle = ask;
  // added before the views listen, so a new view already finds the answer
  for (const e of events) window.addEventListener(e, ask);
  if (currentRoute().view === 'home') void gpuReady().then(settle);
  else ask();
  return () => {
    mq.removeEventListener('change', onChange);
    for (const e of events) window.removeEventListener(e, ask);
  };
}

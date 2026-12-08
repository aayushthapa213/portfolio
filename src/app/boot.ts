/** Capability detection. Decides whether the 3D journey is offered; the page always starts in 2D. */
import { allows3d, experienceStore, readSavedFallback, readSavedMuted, readSavedQuality, type Quality, type Tier } from '../stores/experienceStore.ts';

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

/** WebGL2 probe; releases its context. */
export function probeGpu(): { webgl2: boolean; renderer: string } {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false, renderer: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, renderer };
  } catch {
    return { webgl2: false, renderer: '' };
  }
}

/** Runs once before first render and keeps reduced motion live. Returns stop(). */
export function boot(): () => void {
  const { webgl2, renderer } = probeGpu();
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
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
  experienceStore.setState({
    tier,
    fallback2d,
    quality,
    muted: readSavedMuted(),
    reducedMotion: mq.matches,
    canRender3d: allows3d(quality, tier, fallback2d),
  });
  const onChange = (e: MediaQueryListEvent) => experienceStore.setState({ reducedMotion: e.matches });
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

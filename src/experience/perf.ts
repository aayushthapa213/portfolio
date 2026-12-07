/** Timing marks for the 3D path: development, or `?perf`. Marks only, never console output. */
const enabled = import.meta.env.DEV || new URLSearchParams(location.search).has('perf');

export function mark(name: 'chunk-loaded' | 'canvas-created' | 'first-frame' | 'veil-lifted', detail?: unknown): void {
  if (enabled) performance.mark(`fa:${name}`, { detail });
}

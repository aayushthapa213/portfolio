import { askGpu } from './gpuProbe.ts';

// Some browsers have no WebGL in a worker, which says nothing about the page: only a yes counts, else the page asks for itself.
const gpu = typeof OffscreenCanvas === 'undefined' ? null : askGpu(new OffscreenCanvas(1, 1));
postMessage(gpu?.webgl2 ? gpu : null);

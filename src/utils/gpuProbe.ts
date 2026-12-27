export interface Gpu {
  webgl2: boolean;
  renderer: string;
}

/** Asks a canvas for WebGL2 and the name of the GPU, then gives the context back. The caller waits for the GPU to answer. */
export function askGpu(canvas: HTMLCanvasElement | OffscreenCanvas): Gpu {
  try {
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return { webgl2: false, renderer: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, renderer };
  } catch {
    return { webgl2: false, renderer: '' };
  }
}

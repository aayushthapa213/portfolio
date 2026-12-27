/**
 * Compiles and links a program without holding the page up: asking for the result makes the page wait until the driver is done, half a
 * second for the face on a slow computer. So it looks once a frame whether it is done. Browsers that cannot say so wait as before.
 * `done` gets null when it does not link. Returns a function that stops looking.
 */
export function linkProgram(gl: WebGLRenderingContext, vertex: string, fragment: string, done: (program: WebGLProgram | null) => void): () => void {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader); // it goes with the program
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let raf = 0;
  const look = () => {
    if (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
      raf = requestAnimationFrame(look);
      return;
    }
    done(gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null);
  };
  raf = requestAnimationFrame(look);
  return () => cancelAnimationFrame(raf);
}

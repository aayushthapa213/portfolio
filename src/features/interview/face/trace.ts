/**
 * A topic opens: dots leave his shoulder, run along the edge of the stage from its nearest corner both ways, stand there for a
 * moment as a dotted line, and go out. It shares the face's canvas and frame. A new trace starts from wherever the dots are.
 */
const COUNT = 340;
const TRAVEL_MS = 480;
const HOLD_MS = 90;
const FADE_MS = 320;
/** Space between the content and the line, CSS px. */
const OUT = 12;

const VS = `attribute vec4 aDot; attribute vec3 aInk; uniform vec2 uRes; uniform float uDpr; varying vec4 vC;
void main(){ gl_Position = vec4(aDot.xy/uRes*2.0-1.0, 0.0, 1.0)*vec4(1.0,-1.0,1.0,1.0); gl_PointSize = aDot.z*uDpr; vC = vec4(aInk, aDot.w); }`;
const FS = `precision mediump float; varying vec4 vC;
void main(){ float a = smoothstep(0.5, 0.36, length(gl_PointCoord-0.5))*vC.a; gl_FragColor = vec4(vC.rgb*a, a); }`;

type Rect = { left: number; top: number; right: number; bottom: number };
/** The point `share` (0..1) of the way from the corner nearest `from` to the opposite corner, clockwise or the other way. */
export function edgePoint(r: Rect, from: readonly [number, number], share: number, clockwise: boolean): [number, number] {
  const left = Math.abs(from[0] - r.left) <= Math.abs(from[0] - r.right);
  const top = Math.abs(from[1] - r.top) <= Math.abs(from[1] - r.bottom);
  const w = r.right - r.left;
  const h = r.bottom - r.top;
  const way = share * (w + h);
  const across = clockwise ? Math.min(way, w) : Math.max(0, way - h);
  const down = clockwise ? Math.max(0, way - w) : Math.min(way, h);
  return [left ? r.left + across : r.right - across, top ? r.top + down : r.bottom - down];
}

export function createTrace(gl: WebGLRenderingContext) {
  const pr = gl.createProgram()!;
  for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const o = gl.createShader(t)!;
    gl.shaderSource(o, src);
    gl.compileShader(o);
    gl.attachShader(pr, o);
  }
  gl.linkProgram(pr);
  // asking where they are waits for the link, so that is left until the first trace, long after it is done
  let places: { aDot: number; aInk: number; uRes: WebGLUniformLocation | null; uDpr: WebGLUniformLocation | null } | null = null;
  const buffer = gl.createBuffer();
  const out = new Float32Array(COUNT * 7);
  const begin = new Float32Array(COUNT * 2);
  let find: (() => Element | null) | null = null;
  let t0 = 0;
  let glow = 0;
  let rect: Rect | null = null;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);

  return {
    start(next: () => Element | null, now: number) {
      // dots still on the screen carry on from where they are; the others start at the shoulder
      for (let i = 0; i < COUNT; i++) {
        const seen = glow > 0.05 && find;
        begin[i * 2] = seen ? out[i * 7]! : NaN;
        begin[i * 2 + 1] = seen ? out[i * 7 + 1]! : NaN;
      }
      find = next;
      t0 = now;
      rect = null;
    },
    draw(now: number, dt: number, v: { W: number; H: number; dpr: number; from: [number, number]; light: { key: number[]; rim: number[] } }) {
      if (!find) return;
      const t = Math.max(0, now - t0);
      const b = find()?.getBoundingClientRect();
      if (b && b.width) rect = { left: b.left - OUT, top: b.top - 2, right: b.right + OUT, bottom: b.bottom + 2 };
      // closed before it was done: it goes out from where it is
      const goal = b && b.width && t < TRAVEL_MS + HOLD_MS ? 1 : 0;
      glow += (goal - glow) * (1 - Math.exp(-dt * (goal ? 24 : 4200 / FADE_MS)));
      if (!rect || (glow < 0.01 && !goal)) {
        if (t > TRAVEL_MS) find = null;
        return;
      }
      for (let i = 0; i < COUNT; i++) {
        const share = ((i >> 1) + 0.5) / (COUNT / 2);
        // the dots that go furthest leave first, so the line is drawn from the corner on and closes everywhere at the same time
        const k = Math.max(0, Math.min(1, (t - (1 - share) * TRAVEL_MS * 0.3) / (TRAVEL_MS * 0.7)));
        const e = 1 - (1 - k) ** 3;
        const reach = 0.3;
        const x0 = Number.isNaN(begin[i * 2]!) ? v.from[0] + Math.sin(i * 12.9) * 14 : begin[i * 2]!;
        const y0 = Number.isNaN(begin[i * 2 + 1]!) ? v.from[1] + Math.cos(i * 7.3) * 14 : begin[i * 2 + 1]!;
        const on = edgePoint(rect, v.from, Math.max(0, (e - reach) / (1 - reach)) * share, i % 2 === 0);
        const l = Math.min(1, e / reach);
        const s = l * l * (3 - 2 * l);
        const ink = i % 5 === 0 ? v.light.key : v.light.rim;
        out.set([x0 + (on[0] - x0) * s, y0 + (on[1] - y0) * s - Math.sin(s * Math.PI) * 18, 2.6 + 1.6 * (1 - e), glow * (k > 0 ? 1 : 0) * 0.9, ink[0]!, ink[1]!, ink[2]!], i * 7);
      }
      places ??= { aDot: gl.getAttribLocation(pr, 'aDot'), aInk: gl.getAttribLocation(pr, 'aInk'), uRes: gl.getUniformLocation(pr, 'uRes'), uDpr: gl.getUniformLocation(pr, 'uDpr') };
      const { aDot, aInk, uRes, uDpr } = places;
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
      gl.enableVertexAttribArray(aDot);
      gl.vertexAttribPointer(aDot, 4, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(aInk);
      gl.vertexAttribPointer(aInk, 3, gl.FLOAT, false, 28, 16);
      gl.uniform2f(uRes, v.W, v.H);
      gl.uniform1f(uDpr, v.dpr);
      gl.drawArrays(gl.POINTS, 0, COUNT);
    },
  };
}

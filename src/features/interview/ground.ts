/**
 * The ground behind him: a hand-painted wall that stays still while the light moves over it, towards the pointer.
 * Drawn from scratch in the browser: nothing is downloaded and nothing repeats. Words get a quieter ground under them.
 * Reduced motion: drawn once, still. Without WebGL the plain CSS ground shows.
 */
import { onFrame } from './frame.ts';
import { linkProgram } from './shader.ts';
import { signals } from './signals.ts';

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `precision highp float;
uniform sampler2D uPaint; // r: the brush relief, g: how much pigment
uniform vec2 uRes, uLamp;
uniform float uScale, uLevel;
uniform vec3 uBg, uDeep, uMid, uHi, uWarm;
uniform vec4 uQuiet[4]; // boxes around words: x, y, w, h
uniform vec4 uHead; // centre, radii

vec2 cssAt() { return vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// 0 on the words, 1 well away from them
float away(vec2 at, float soft) {
  float a = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = uQuiet[i];
    if (r.z <= 0.0) continue;
    vec2 d = max(abs(at - (r.xy + r.zw * 0.5)) - r.zw * 0.5, 0.0);
    a = min(a, smoothstep(0.0, soft, length(d)));
  }
  return a;
}
float headDist(vec2 at) { return uHead.z > 0.0 ? length((at - uHead.xy) / uHead.zw) : 9.0; }

void main() {
  vec2 at = cssAt();
  vec2 size = uRes / uScale;
  vec2 uv = at / size;
  vec2 px = 1.6 / size;
  vec4 c = texture2D(uPaint, uv);
  vec2 slope = vec2(
    texture2D(uPaint, uv + vec2(px.x, 0.0)).r - texture2D(uPaint, uv - vec2(px.x, 0.0)).r,
    texture2D(uPaint, uv + vec2(0.0, px.y)).r - texture2D(uPaint, uv - vec2(0.0, px.y)).r);
  vec2 toLamp = uLamp - at;
  float reach = max(size.x, size.y);
  float lamp = exp(-dot(toLamp, toLamp) / (reach * reach * 0.3));
  float relief = dot(slope, normalize(toLamp + vec2(0.001))) * 3.2;

  float quiet = mix(0.4, 1.0, away(at, 160.0));
  float head = mix(0.34, 1.0, smoothstep(0.7, 2.0, headDist(at)));
  vec3 col = mix(uBg, uDeep, smoothstep(0.2, 0.8, c.g));
  col = mix(col, uMid, smoothstep(0.34, 0.8, c.r) * 0.72 * quiet * head);
  col *= 0.4 + lamp * (1.0 + uLevel * 0.3);
  col += uHi * max(relief, 0.0) * (0.05 + 0.34 * lamp) * quiet * head;
  col *= 1.0 - min(max(-relief, 0.0) * 0.5, 0.35);
  // the faint warm edge, on the side away from the words
  col += uWarm * pow(1.0 - smoothstep(0.0, 0.42, uv.x), 2.0) * (0.05 + 0.1 * c.r) * mix(0.3, 1.0, quiet);
  col += (hash(gl_FragCoord.xy) - 0.5) / 120.0;
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * The wall's surface: broad dry strokes, each a bundle of bristles that skip where the paint runs out. It yields after every
 * patch and stroke, so the painting can be spread over many short tasks.
 */
function* paintWall(c: CanvasRenderingContext2D): Generator<void, void> {
  const { width: w, height: h } = c.canvas;
  let seed = 20250;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = 'rgb(112,120,0)';
  c.fillRect(0, 0, w, h);
  // uneven pigment: wide soft patches
  for (let i = 0; i < 34; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (0.1 + rnd() * 0.25) * Math.max(w, h);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = rnd() < 0.5 ? 40 : 215;
    g.addColorStop(0, `rgba(118,${tone},0,0.3)`);
    g.addColorStop(1, `rgba(118,${tone},0,0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
    yield;
  }
  c.lineCap = 'round';
  const unit = Math.min(1.5, Math.max(0.6, Math.max(w, h) / 1300));
  const count = Math.round((w * h) / 12000) + 36;
  for (let i = 0; i < count; i++) {
    const x = rnd() * w * 1.2 - w * 0.1;
    const y = rnd() * h * 1.2 - h * 0.1;
    // a painter's arm: mostly up to the right, sometimes across
    const angle = (rnd() < 0.72 ? -1.0 : 0.45) + (rnd() - 0.5) * 0.8;
    const len = (170 + rnd() * 300) * unit;
    const wide = (46 + rnd() * 92) * unit;
    const bend = (rnd() - 0.5) * len * 0.35;
    const lift = rnd() < 0.5 ? 34 : -34;
    const pig = Math.round(40 + rnd() * 175);
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    // the body of the stroke, then the bristles that make its surface
    c.setLineDash([]);
    c.lineCap = 'butt';
    c.strokeStyle = `rgba(${116 + lift},${pig},0,0.2)`;
    c.lineWidth = wide * 0.72;
    c.beginPath();
    c.moveTo(-len * 0.4, 0);
    c.quadraticCurveTo(0, bend, len * 0.38, 0);
    c.stroke();
    c.lineCap = 'round';
    for (let b = -wide / 2; b < wide / 2; b += 3) {
      const tone = Math.round(116 + lift + (rnd() - 0.5) * 70);
      const edge = 1 - Math.abs((b * 2) / wide) ** 3;
      c.strokeStyle = `rgba(${tone},${pig},0,${(0.08 + rnd() * 0.24) * edge})`;
      c.lineWidth = 1.8 + rnd() * 3.6;
      // dry at the far end: the bristle skips
      c.setLineDash([len * (0.35 + rnd() * 0.5), 3 + rnd() * 16, 8 + rnd() * 40, 4 + rnd() * 24]);
      c.beginPath();
      const start = -len / 2 + (rnd() - 0.5) * 26;
      c.moveTo(start, b);
      c.quadraticCurveTo(0, b + bend, len / 2 + (rnd() - 0.5) * 60, b + (rnd() - 0.5) * 5);
      c.stroke();
    }
    c.restore();
    yield;
  }
}

const QUIET = ['.iv-talk', '.iv-dock', '.iv-stage', '.iv-bar'];

export interface GroundHandle {
  destroy(): void;
  /** The shader is done, or will not come: the GPU is free for the next canvas. */
  linked: Promise<void>;
}

function fit(cv: HTMLCanvasElement): void {
  const w = Math.max(1, innerWidth);
  const h = Math.max(1, innerHeight);
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
}

export function createGround(cv: HTMLCanvasElement, reduced: boolean): GroundHandle {
  fit(cv); // before the context: a canvas that has one builds its buffers again, and the page waits for that
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return { destroy() {}, linked: Promise.resolve() };
  let over = () => {};
  const linked = new Promise<void>((resolve) => (over = resolve));
  let end = linkProgram(gl, VS, FS, (program) => {
    if (program) end = begin(cv, gl, program, reduced);
    over();
  });
  return {
    destroy() {
      end();
      over();
    },
    linked,
  };
}

/** Paints and lights the wall once the shader is there. Returns what stops it. */
function begin(cv: HTMLCanvasElement, g: WebGLRenderingContext, program: WebGLProgram, reduced: boolean): () => void {
  g.useProgram(program);
  const buffer = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buffer);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const at = g.getAttribLocation(program, 'p');
  g.enableVertexAttribArray(at);
  g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
  const U = (name: string) => g.getUniformLocation(program, name);
  const u = { res: U('uRes'), scale: U('uScale'), level: U('uLevel'), head: U('uHead'), quiet: U('uQuiet[0]'), lamp: U('uLamp') };
  const colours = () => {
    const css = getComputedStyle(cv);
    for (const [name, prop] of [['uBg', '--iv-bg'], ['uDeep', '--iv-glow'], ['uMid', '--iv-g-mid'], ['uHi', '--iv-g-hi'], ['uWarm', '--iv-act']] as const) {
      const hex = css.getPropertyValue(prop).trim().slice(1) || '000000';
      g.uniform3f(U(name), parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255);
    }
  };

  const texture = g.createTexture();
  let painted = '';
  let ready = false;
  let job = 0;
  const paint = () => {
    // phones change height as their bars come and go: repaint only for a real change
    const key = `${innerWidth}x${Math.round(innerHeight / 120)}`;
    if (key === painted) return;
    painted = key;
    window.clearTimeout(job);
    const wall = document.createElement('canvas');
    wall.width = innerWidth;
    wall.height = innerHeight;
    // drawn on the CPU, so each step costs its time when it runs and not all at once at the upload
    const brush = wall.getContext('2d', { willReadFrequently: true });
    if (!brush) return;
    const steps = paintWall(brush);
    // a few milliseconds at a time; an earlier wall (or the CSS ground) stays up until this one is finished
    const slice = () => {
      const until = performance.now() + 8;
      let done = false;
      while (!done && performance.now() < until) {
        done = !!steps.next().done;
        brush.getImageData(0, 0, 1, 1); // a canvas only notes a stroke until someone looks: looking now makes its time count
      }
      if (!done) {
        job = window.setTimeout(slice);
        return;
      }
      g.bindTexture(g.TEXTURE_2D, texture);
      // its pixels, not the canvas itself: handing over a canvas makes the page wait for the GPU
      const pixels = brush.getImageData(0, 0, wall.width, wall.height);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, pixels);
      for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR]] as const) g.texParameteri(g.TEXTURE_2D, k, v);
      ready = true;
      redraw();
    };
    job = window.setTimeout(slice);
  };

  const size = () => {
    fit(cv);
    g.viewport(0, 0, cv.width, cv.height);
    g.uniform2f(u.res, cv.width, cv.height);
    g.uniform1f(u.scale, 1);
    paint();
  };

  const quiet = new Float32Array(16);
  const head = new Float32Array(4);
  const measure = () => {
    quiet.fill(0);
    QUIET.forEach((selector, i) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      if (r && r.width) quiet.set([r.left, r.top, r.width, r.height], i * 4);
    });
    const r = document.querySelector('.iv-facebox')?.getBoundingClientRect();
    if (!r?.width) return;
    const phone = innerWidth < 720;
    head.set([r.left + r.width / 2, r.top + r.height * 0.45, r.width * (phone ? 0.34 : 0.42), r.height * (phone ? 0.42 : 0.5)]);
  };

  let pointer: [number, number] | null = null;
  let lampX = innerWidth * 0.2;
  let lampY = innerHeight * 0.2;
  let level = 0;
  let frames = 0;
  const draw = (now: number) => {
    if (!ready) return;
    if (frames++ % 20 === 0) measure();
    const live = signals.phase === 'listening' || signals.phase === 'speaking';
    level += ((live && !reduced ? signals.level : 0) - level) * 0.06;
    const t = reduced ? 0 : (now / 1000) % 3600;
    // the lamp wanders on its own and leans towards the pointer
    const toX = pointer ? pointer[0] : innerWidth * (0.2 + 0.2 * Math.sin(t * 0.11));
    const toY = pointer ? pointer[1] : innerHeight * (0.18 + 0.1 * Math.cos(t * 0.083));
    lampX += (toX - lampX) * (reduced ? 1 : 0.025);
    lampY += (toY - lampY) * (reduced ? 1 : 0.025);
    g.uniform2f(u.lamp, lampX, lampY);
    g.uniform1f(u.level, level);
    g.uniform4fv(u.head, head);
    g.uniform4fv(u.quiet, quiet);
    g.drawArrays(g.TRIANGLES, 0, 3);
    cv.dataset.on = '';
  };
  const redraw = () => {
    frames = 0;
    draw(performance.now());
  };
  const onResize = () => {
    size();
    redraw();
  };
  const onMove = (e: PointerEvent) => (pointer = [e.clientX, e.clientY]);
  const onOut = () => (pointer = null);
  size();
  colours();
  addEventListener('resize', onResize);
  let stop: (() => void) | null = null;
  // still under reduced motion: redraw only when the page's layout changes
  let settle = 0;
  if (reduced) settle = window.setInterval(redraw, 700);
  else {
    addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onOut);
    stop = onFrame(draw);
  }
  return () => {
    stop?.();
    window.clearInterval(settle);
    window.clearTimeout(job);
    removeEventListener('resize', onResize);
    removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onOut);
    g.deleteProgram(program);
    g.deleteBuffer(buffer);
    g.deleteTexture(texture);
  };
}

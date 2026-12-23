/**
 * The ground behind him, in one of three treatments (<html data-bg="a|b|c">, default a):
 *   a  light: large soft folds in deep greens, like silk, and one low marigold glow behind his shoulder
 *   b  hills: thin contour lines as on a hill map, fading behind words and behind him
 *   c  paint: a hand-painted wall that stays still while the light moves over it
 * Drawn from scratch in WebGL: nothing is downloaded and nothing repeats. Words get a quieter ground under them.
 * Reduced motion: drawn once, still. Without WebGL the plain CSS ground shows.
 */
import { onFrame } from './frame.ts';
import { signals } from './signals.ts';

export type Ground = 'a' | 'b' | 'c';

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

// Shared by all three: coordinates in CSS pixels from the top left, the quiet places and a little noise.
const HEAD = `precision highp float;
uniform vec2 uRes, uPtr, uMouth, uShoulder;
uniform float uScale, uTime, uLevel, uGlow; // uGlow: the marigold, held back while a topic is open
uniform vec3 uBg, uDeep, uMid, uHi, uWarm;
uniform vec4 uQuiet[4]; // boxes around words: x, y, w, h
uniform vec4 uHead; // centre, radii
uniform vec3 uRing[3]; // radius, strength, unused

vec2 cssAt() { return vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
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
`;

const LIGHT = `${HEAD}
// the cloth: long folds that lie on a slant, bent by a slower current
float cloth(vec2 q, float t) {
  vec2 r = vec2(q.x * 0.82 + q.y * 0.57, q.y * 0.82 - q.x * 0.57);
  float bend = noise(r * 0.9 + vec2(t * 0.6, -t * 0.4));
  float bend2 = noise(r * 1.7 + vec2(7.3 - t * 0.5, t * 0.3));
  vec2 s = vec2(r.x * 0.6 + bend2 * 0.7, r.y * 2.7 + bend * 2.6);
  return noise(s + vec2(t, 0.0)) * 0.75 + noise(s * 1.9 - vec2(0.0, t * 0.8)) * 0.25;
}
void main() {
  vec2 at = cssAt();
  vec2 size = uRes / uScale;
  float unit = max(size.x, size.y) * 0.4;
  vec2 q = at / unit;
  float t = uTime * 0.045;
  float h = cloth(q, t);
  // light from the upper left: a fold is bright where it turns towards it
  float slope = (h - cloth(q + vec2(0.05, 0.08), t)) * 6.6;
  float face = smoothstep(-0.15, 0.95, slope);
  float sheen = pow(max(0.0, 1.0 - abs(slope - 0.55) * 0.95), 2.0);

  float quiet = mix(0.34, 1.0, away(at, 150.0));
  float head = mix(0.5, 1.0, smoothstep(0.7, 1.9, headDist(at)));
  float voice = 1.0 + uLevel * 0.5;
  // colour is strongest around him and falls to near black at the edges
  float pool = exp(-dot((at - uHead.xy) / (uHead.zw * 3.2), (at - uHead.xy) / (uHead.zw * 3.2)));
  float reach = 0.42 + 0.58 * pool;

  vec3 col = mix(uBg, uDeep, clamp((h - 0.2) * 1.1, 0.0, 1.0) * reach + pool * 0.3);
  col = mix(col, uMid, face * face * 0.78 * reach * quiet * head * voice);
  col += uHi * sheen * 0.17 * (0.35 + 0.65 * reach) * quiet * head * voice;
  // one low warm light behind his shoulder
  vec2 g = (at - uShoulder) / vec2(uHead.z * 1.05, uHead.w * 0.82);
  float warm = exp(-dot(g, g)) * (0.5 + 0.2 * face) * (1.0 + uLevel * 0.3) * mix(0.45, 1.0, away(at, 120.0));
  col = mix(col, uWarm * vec3(0.6, 0.46, 0.34), clamp(warm * 1.25, 0.0, 0.85) * uGlow);
  col += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
  gl_FragColor = vec4(col, 1.0);
}`;

const HILLS = `#extension GL_OES_standard_derivatives : enable
${HEAD}
float land(vec2 at, vec2 size, float t) {
  vec2 q = at / (size.x < 720.0 ? 230.0 : 330.0);
  q += 0.55 * vec2(noise(q * 0.8 + 3.1), noise(q * 0.8 + 9.7));
  float h = noise(q + vec2(t, -t * 0.6)) * 0.7 + noise(q * 2.1 - vec2(t * 0.5, t)) * 0.22 + noise(q * 4.3) * 0.045;
  // the ground climbs to the lower right, so the lines crowd there
  float rise = max(0.0, (at.x / size.x - 0.3) * 0.75 + (at.y / size.y - 0.3));
  return h + rise * rise * 0.62;
}
void main() {
  vec2 at = cssAt();
  vec2 size = uRes / uScale;
  float t = uTime * 0.012;
  float h = land(at, size, t);
  float wave = 0.0;
  for (int i = 0; i < 3; i++) {
    float d = length(at - uMouth) - uRing[i].x;
    wave += uRing[i].y * exp(-d * d / 9000.0);
  }
  float v = (h + wave * 0.028) * 15.0 + sin(h * 19.0) * 0.55;
  float fw = max(fwidth(v), 0.0005);
  float d = abs(fract(v + 0.5) - 0.5) / fw / uScale;
  float line = 1.0 - smoothstep(0.35, 1.25, d);
  float index = step(mod(floor(v + 0.5), 5.0), 0.5); // every fifth line is drawn firmer, as on a map

  float quiet = mix(0.12, 1.0, away(at, 90.0));
  float head = smoothstep(0.85, 1.75, headDist(at));
  float pool = exp(-dot((at - uHead.xy) / (uHead.zw * 2.6), (at - uHead.xy) / (uHead.zw * 2.6)));
  vec3 col = mix(uBg, uDeep, pool * 0.85 + clamp(h - 0.55, 0.0, 0.5) * 0.5);
  float shade = clamp((h - land(at + vec2(9.0, 13.0), size, t)) * 6.0, -0.3, 1.0);
  col = mix(col, uMid, max(shade, 0.0) * 0.16);
  vec3 ink = mix(uMid, uHi, 0.25 + 0.5 * index + wave * 0.6);
  float firm = size.x < 720.0 ? 1.35 : 1.0;
  col = mix(col, ink, min(line * (0.46 + 0.28 * index + wave * 0.3 + uLevel * 0.1) * firm, 0.85) * quiet * head);
  vec2 g = (at - uShoulder) / vec2(uHead.z * 1.25, uHead.w * 0.95);
  col += uWarm * exp(-dot(g, g)) * 0.06;
  col += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
  gl_FragColor = vec4(col, 1.0);
}`;

const PAINT = `${HEAD}
uniform sampler2D uPaint; // r: the brush relief, g: how much pigment
uniform vec2 uLamp;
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

/** The wall's surface: broad dry strokes, each a bundle of bristles that skip where the paint runs out. */
function paintWall(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) return cv;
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
  }
  return cv;
}

const QUIET = ['.iv-talk', '.iv-dock', '.iv-stage', '.iv-bar'];

export interface GroundHandle {
  destroy(): void;
  running(): boolean;
}

export function createGround(cv: HTMLCanvasElement, reduced: boolean, kind: Ground = 'a'): GroundHandle {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  const none: GroundHandle = { destroy() {}, running: () => false };
  if (!gl) return none;
  const g = gl;
  if (kind === 'b' && !g.getExtension('OES_standard_derivatives')) return none;
  const sh = (type: number, src: string) => {
    const s = g.createShader(type)!;
    g.shaderSource(s, src);
    g.compileShader(s);
    return s;
  };
  const program = g.createProgram()!;
  const shaders = [sh(g.VERTEX_SHADER, VS), sh(g.FRAGMENT_SHADER, kind === 'b' ? HILLS : kind === 'c' ? PAINT : LIGHT)];
  for (const s of shaders) g.attachShader(program, s);
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return none;
  g.useProgram(program);
  const buffer = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buffer);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const at = g.getAttribLocation(program, 'p');
  g.enableVertexAttribArray(at);
  g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
  const U = (name: string) => g.getUniformLocation(program, name);
  const u = {
    res: U('uRes'), scale: U('uScale'), time: U('uTime'), level: U('uLevel'), glow: U('uGlow'), ptr: U('uPtr'), mouth: U('uMouth'),
    shoulder: U('uShoulder'), head: U('uHead'), quiet: U('uQuiet[0]'), ring: U('uRing[0]'), lamp: U('uLamp'),
  };
  const colours = () => {
    const css = getComputedStyle(cv);
    for (const [name, prop] of [['uBg', '--iv-bg'], ['uDeep', '--iv-glow'], ['uMid', '--iv-g-mid'], ['uHi', '--iv-g-hi'], ['uWarm', '--iv-act']] as const) {
      const hex = css.getPropertyValue(prop).trim().slice(1) || '000000';
      g.uniform3f(U(name), parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255);
    }
  };

  const texture = kind === 'c' ? g.createTexture() : null;
  let painted = '';
  const paint = () => {
    // phones change height as their bars come and go: repaint only for a real change
    const key = `${innerWidth}x${Math.round(innerHeight / 120)}`;
    if (!texture || key === painted) return;
    painted = key;
    g.bindTexture(g.TEXTURE_2D, texture);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, paintWall(innerWidth, innerHeight));
    for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR]] as const) g.texParameteri(g.TEXTURE_2D, k, v);
  };

  const size = () => {
    // soft light needs few pixels; lines and brush marks need all the CSS ones
    const scale = kind === 'a' ? 0.4 : kind === 'b' ? Math.min(devicePixelRatio || 1, 1.5) : 1;
    cv.width = Math.max(1, Math.round(innerWidth * scale));
    cv.height = Math.max(1, Math.round(innerHeight * scale));
    g.viewport(0, 0, cv.width, cv.height);
    g.uniform2f(u.res, cv.width, cv.height);
    g.uniform1f(u.scale, cv.width / Math.max(1, innerWidth));
    paint();
  };

  const quiet = new Float32Array(16);
  const head = new Float32Array(4);
  let shoulderX = 0;
  let shoulderY = 0;
  let restX = innerWidth / 2;
  let restY = innerHeight / 3;
  const measure = () => {
    quiet.fill(0);
    glowTo = document.querySelector('.iv')?.getAttribute('data-mode') === 'stage' ? 0.5 : 1;
    QUIET.forEach((selector, i) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      if (r && r.width) quiet.set([r.left, r.top, r.width, r.height], i * 4);
    });
    const r = document.querySelector('.iv-facebox')?.getBoundingClientRect();
    if (!r?.width) return;
    const phone = innerWidth < 720;
    [restX, restY] = [r.left + r.width / 2, r.top + r.height * 0.55];
    head.set([restX, r.top + r.height * 0.45, r.width * (phone ? 0.34 : 0.42), r.height * (phone ? 0.42 : 0.5)]);
    shoulderX = r.left + r.width * (phone ? 0.86 : 0.86);
    shoulderY = r.top + r.height * 0.6;
  };

  const rings: { born: number; strength: number }[] = [];
  const ringData = new Float32Array(9);
  let pointer: [number, number] | null = null;
  let lampX = innerWidth * 0.2;
  let lampY = innerHeight * 0.2;
  let level = 0;
  let glow = 1;
  let glowTo = 1;
  let lastPulse = signals.pulse;
  let lastRing = 0;
  let frames = 0;
  const draw = (now: number) => {
    if (frames++ % 20 === 0) measure();
    const live = signals.phase === 'listening' || signals.phase === 'speaking';
    level += ((live && !reduced ? signals.level : 0) - level) * 0.06;
    if (!reduced && (signals.pulse !== lastPulse || (live && signals.level > 0.12 && now - lastRing > 700))) {
      rings.push({ born: now, strength: signals.pulse !== lastPulse ? 0.55 : 0.3 + signals.level * 0.7 });
      if (rings.length > 3) rings.shift();
      lastPulse = signals.pulse;
      lastRing = now;
    }
    ringData.fill(0);
    rings.forEach((r, i) => {
      const age = (now - r.born) / 1000;
      ringData.set([30 + age * 300, r.strength * Math.max(0, 1 - age / 2.6) * Math.min(1, age * 4), 0], i * 3);
    });
    glow += (glowTo - glow) * (reduced ? 1 : 0.04);
    g.uniform1f(u.glow, glow);
    const t = reduced ? 0 : (now / 1000) % 3600;
    // the lamp wanders on its own and leans towards the pointer
    const toX = pointer ? pointer[0] : innerWidth * (0.2 + 0.2 * Math.sin(t * 0.11));
    const toY = pointer ? pointer[1] : innerHeight * (0.18 + 0.1 * Math.cos(t * 0.083));
    lampX += (toX - lampX) * (reduced ? 1 : 0.025);
    lampY += (toY - lampY) * (reduced ? 1 : 0.025);
    g.uniform2f(u.lamp, lampX, lampY);
    g.uniform2f(u.mouth, signals.faceX || restX, signals.faceY || restY);
    g.uniform2f(u.shoulder, shoulderX, shoulderY);
    g.uniform1f(u.time, t);
    g.uniform1f(u.level, level);
    g.uniform4fv(u.head, head);
    g.uniform4fv(u.quiet, quiet);
    g.uniform3fv(u.ring, ringData);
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
  redraw();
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
  return {
    running: () => stop !== null,
    destroy() {
      stop?.();
      stop = null;
      window.clearInterval(settle);
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onOut);
      g.deleteProgram(program);
      for (const s of shaders) g.deleteShader(s);
      g.deleteBuffer(buffer);
      g.deleteTexture(texture);
    },
  };
}

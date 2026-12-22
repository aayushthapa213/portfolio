/**
 * The background: a woven field of very fine dots on the geometry of Nepali Dhaka cloth (stepped diamonds, zigzags and dashed
 * weft lines), drawn from scratch in one WebGL fragment shader. It drifts like cloth, catches light near the pointer, and a
 * soft ring travels through it from his mouth with the voice. It goes quiet behind words. Threads take the palette's colours.
 * Reduced motion: drawn once, still. Without WebGL the plain ground shows.
 */
import { onFrame } from './frame.ts';
import { signals } from './signals.ts';

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float;
uniform vec2 uRes, uPtr, uMouth;
uniform float uTime, uPitch, uLight, uGain, uHush;
uniform vec3 uThread, uDeep, uWarm, uRare;
uniform vec4 uQuiet[4];
uniform vec4 uHead; // centre, radii: the weave all but stops behind him
uniform vec3 uRing[3]; // radius, strength, unused

// Which thread this knot belongs to: xyz colour, w how strongly it shows.
vec4 knot(vec2 c) {
  float row = mod(c.y, 44.0);
  // the broad band: nested stepped diamonds
  if (row < 23.0) {
    float x = mod(c.x + floor(c.y / 44.0) * 13.0, 26.0) - 13.0;
    float y = row - 11.0;
    float d = floor(abs(x) / 2.0) * 2.0 + floor(abs(y) / 2.0) * 2.0;
    if (d < 3.0) return vec4(uRare, 0.8);
    if (d < 7.0) return vec4(uDeep, 0.5);
    if (d < 9.0) return vec4(uWarm, 0.75);
    if (d < 13.0) return vec4(uThread, 0.75);
    if (d > 16.0 && d < 19.0) return vec4(uThread, 0.5);
    return vec4(uDeep, 0.3);
  }
  // the narrow bands: three zigzag threads between dashed weft lines
  float r = row - 23.0;
  if (r < 1.0 || r > 19.0) return vec4(uThread, mod(c.x, 4.0) < 2.0 ? 0.6 : 0.15);
  float z = abs(mod(c.x, 12.0) - 6.0);
  float k = floor(r - z);
  if (k == 3.0 || k == 4.0) return vec4(uThread, 0.8);
  if (k == 7.0) return vec4(uRare, 0.55);
  if (k == 10.0 || k == 11.0) return vec4(uWarm, mod(c.x, 48.0) < 24.0 ? 0.6 : 0.25);
  return vec4(uDeep, 0.3);
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  // cloth: two slow folds move the weave, and light catches their slopes
  float a = at.y * 0.0062 + uTime * 0.21;
  float b = (at.x + at.y) * 0.0041 - uTime * 0.16;
  vec2 q = at + vec2(sin(a) * 16.0 + sin(b) * 9.0, sin(b * 1.3) * 12.0 + uTime * 3.0);
  float fold = 0.86 + 0.24 * cos(b) + 0.1 * cos(a);
  vec2 cell = floor(q / uPitch);
  vec4 k = knot(cell);
  float dist = length(fract(q / uPitch) - 0.5) * uPitch;
  float dot_ = smoothstep(uPitch * 0.43, uPitch * 0.43 - 1.1, dist);

  // richer towards the edges, calm where the face is, quiet behind words
  vec2 n = (at / uRes - 0.5) * 2.0;
  float body = 0.42 + 0.38 * smoothstep(0.35, 1.25, length(n * vec2(0.9, 1.0)));
  float quiet = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = uQuiet[i];
    if (r.z <= 0.0) continue;
    vec2 d = max(abs(at - (r.xy + r.zw * 0.5)) - r.zw * 0.5, 0.0);
    quiet = min(quiet, mix(uHush, 1.0, smoothstep(0.0, 70.0, length(d))));
  }
  float head = uHead.z > 0.0 ? mix(0.1, 1.0, smoothstep(0.75, 1.55, length((at - uHead.xy) / uHead.zw))) : 1.0;
  float lamp = uLight * exp(-dot(at - uPtr, at - uPtr) / 26000.0);
  float wave = 0.0;
  for (int i = 0; i < 3; i++) {
    float d = length(at - uMouth) - uRing[i].x;
    wave += uRing[i].y * exp(-d * d / 1400.0);
  }
  float glow = (body * fold * quiet + (lamp * 0.5 + wave * 0.75) * mix(0.12, 1.0, smoothstep(uHush, 1.0, quiet))) * head;
  float alpha = dot_ * clamp(k.w * glow * mix(1.0, uGain, smoothstep(0.5, 1.0, quiet)), 0.0, 0.92);
  vec3 col = k.rgb * (1.0 + 0.35 * (lamp + wave) * smoothstep(uHush, 1.0, quiet));
  gl_FragColor = vec4(col * alpha, alpha);
}`;

const QUIET = ['.iv-talk', '.iv-dock', '.iv-stage', '.iv-bar'];

export interface Weave {
  destroy(): void;
  running(): boolean;
}

export function createWeave(cv: HTMLCanvasElement, reduced: boolean): Weave {
  const gl = cv.getContext('webgl', { antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  const none: Weave = { destroy() {}, running: () => false };
  if (!gl) return none;
  const g = gl;
  const sh = (type: number, src: string) => {
    const s = g.createShader(type)!;
    g.shaderSource(s, src);
    g.compileShader(s);
    return s;
  };
  const program = g.createProgram()!;
  g.attachShader(program, sh(g.VERTEX_SHADER, VS));
  g.attachShader(program, sh(g.FRAGMENT_SHADER, FS));
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return none;
  g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const at = g.getAttribLocation(program, 'p');
  g.enableVertexAttribArray(at);
  g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
  const U = (name: string) => g.getUniformLocation(program, name);
  const u = { res: U('uRes'), ptr: U('uPtr'), mouth: U('uMouth'), time: U('uTime'), pitch: U('uPitch'), light: U('uLight'), gain: U('uGain'), hush: U('uHush'), quiet: U('uQuiet[0]'), head: U('uHead'), ring: U('uRing[0]') };

  const threads = () => {
    const css = getComputedStyle(cv);
    for (const [name, prop] of [['uThread', '--iv-w1'], ['uDeep', '--iv-w2'], ['uWarm', '--iv-w3'], ['uRare', '--iv-w4']] as const) {
      const hex = css.getPropertyValue(prop).trim().slice(1) || '888888';
      g.uniform3f(U(name), parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255);
    }
  };
  let scale = 1;
  const size = () => {
    // the canvas is drawn at CSS size: the dots are soft and small, and a phone must not pay for three times the pixels
    scale = 1;
    cv.width = Math.max(1, Math.round(innerWidth * scale));
    cv.height = Math.max(1, Math.round(innerHeight * scale));
    g.viewport(0, 0, cv.width, cv.height);
    g.uniform2f(u.res, cv.width, cv.height);
    g.uniform1f(u.pitch, innerWidth < 720 ? 4.5 : 5);
    g.uniform1f(u.gain, innerWidth < 720 ? 1.75 : 1);
    g.uniform1f(u.hush, innerWidth < 720 ? 0.13 : 0.22); // how much is left behind words
  };
  const quiet = new Float32Array(16);
  const measure = () => {
    quiet.fill(0);
    QUIET.forEach((selector, i) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      if (r && r.width) quiet.set([r.left, r.top, r.width, r.height], i * 4);
    });
  };
  // where his head is, and a mouth for the rings before the face has reported one
  const head = new Float32Array(4);
  let restX = innerWidth / 2;
  let restY = innerHeight / 3;
  const findHead = () => {
    const r = document.querySelector('.iv-facebox')?.getBoundingClientRect();
    if (!r?.width) return;
    [restX, restY] = [r.left + r.width / 2, r.top + r.height * 0.55];
    head.set([restX, r.top + r.height * 0.45, r.width * (innerWidth < 720 ? 0.4 : 0.5), r.height * (innerWidth < 720 ? 0.5 : 0.6)]);
  };

  const rings: { born: number; strength: number }[] = [];
  const ringData = new Float32Array(9);
  let ptrX = -999;
  let ptrY = -999;
  let lampX = -999;
  let lampY = -999;
  let lit = 0;
  let litTo = 0;
  let lastPulse = signals.pulse;
  let lastRing = 0;
  let frames = 0;
  const draw = (now: number) => {
    if (frames++ % 20 === 0) {
      measure();
      findHead();
    }
    const voiced = signals.level > 0.12 && (signals.phase === 'listening' || signals.phase === 'speaking');
    if (!reduced && (signals.pulse !== lastPulse || (voiced && now - lastRing > 620))) {
      rings.push({ born: now, strength: signals.pulse !== lastPulse ? 0.6 : 0.35 + signals.level * 0.65 });
      if (rings.length > 3) rings.shift();
      lastPulse = signals.pulse;
      lastRing = now;
    }
    ringData.fill(0);
    rings.forEach((r, i) => {
      const age = (now - r.born) / 1000;
      ringData.set([30 + age * 330, r.strength * Math.max(0, 1 - age / 2.2), 0], i * 3);
    });
    lampX += (ptrX - lampX) * 0.12;
    lampY += (ptrY - lampY) * 0.12;
    lit += (litTo - lit) * 0.06;
    g.uniform2f(u.ptr, lampX, lampY);
    g.uniform1f(u.light, lit);
    g.uniform2f(u.mouth, signals.faceX || restX, signals.faceY || restY);
    g.uniform1f(u.time, reduced ? 0 : (now / 1000) % 3600);
    g.uniform4fv(u.quiet, quiet);
    g.uniform4fv(u.head, head);
    g.uniform3fv(u.ring, ringData);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };
  const redraw = () => {
    frames = 0;
    draw(performance.now());
  };
  const onResize = () => {
    size();
    redraw();
  };
  const onMove = (e: PointerEvent) => {
    if (lampX < -900) [lampX, lampY] = [e.clientX, e.clientY];
    ptrX = e.clientX;
    ptrY = e.clientY;
    litTo = 1;
  };
  const onOut = () => (litTo = 0);
  const skin = new MutationObserver(() => {
    threads();
    redraw();
  });
  skin.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] });
  size();
  threads();
  redraw();
  addEventListener('resize', onResize);
  let stop: (() => void) | null = null;
  // still under reduced motion: redraw only when the page's layout changes
  let settle = 0;
  if (reduced) settle = window.setInterval(redraw, 700);
  else {
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerup', onOut);
    document.documentElement.addEventListener('pointerleave', onOut);
    stop = onFrame(draw);
  }
  return {
    running: () => stop !== null,
    destroy() {
      stop?.();
      stop = null;
      window.clearInterval(settle);
      skin.disconnect();
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onOut);
      document.documentElement.removeEventListener('pointerleave', onOut);
    },
  };
}

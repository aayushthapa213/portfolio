/**
 * The dot face: raw WebGL (no three.js), one draw call of gl.POINTS on a full-viewport canvas that is never resized during a
 * layout glide. The face rectangle is read every frame from `box`. What he does is decided in life.ts; the vertex shader turns those
 * numbers into dots (head, eyes, lids, jaw, brows, breath, the stream around the head, light); the pointer lens is a CPU spring per dot.
 * Where WebGL is missing, the same dots are drawn once on a 2D canvas (a still image). destroy() cancels the frame loop,
 * removes every listener and releases the GL context.
 */
import type { Phase } from '../session.ts';
import type { Lips } from '../speech.ts';
import { createLife, SHELLS } from './life.ts';
import type { FacePoints } from './points.ts';
import { createTrace } from './trace.ts';
import { linkProgram } from '../shader.ts';
import { irises, seenAt } from './turn.ts';

export interface FaceOptions {
  reduced: boolean;
  /** Hold the dots scattered until assemble() is called (the intro film slot). */
  intro: boolean;
}

export interface FaceHandle {
  assemble(): void;
  /** What he is doing now; the face eases towards it from wherever it is. `to` turns the head, null follows the pointer. */
  drive(phase: Phase, level: number, to: [number, number] | null, lips?: Lips): void;
  /** Dots leave the shoulder and draw the edge of the element `find` returns; it is asked every frame, because the layout may still settle. */
  trace(find: () => Element | null): void;
  /** The mouth on the screen, in CSS pixels, with the head's turn. */
  mouth(): { x: number; y: number };
  overFace(x: number, y: number): boolean;
  /** True while a frame callback is scheduled. */
  running(): boolean;
  destroy(): void;
}

const VS = `
attribute vec2 aPos; attribute vec2 aSA; attribute vec3 aCol; attribute vec2 aMisc; attribute vec2 aOff; attribute vec2 aTurn; attribute vec3 aLit; attribute float aHeld;
uniform vec2 uTurn, uHead, uPtr; uniform vec3 uPivot, uCam; uniform vec4 uGaze; uniform vec3 uLips;
uniform vec2 uRes, uEyeL, uEyeR; uniform vec4 uRect; uniform float uCell, uDpr, uTime, uAsm, uLife, uJaw, uBrow, uBlink, uBreath, uFlow, uRipple, uPtrS, uPtrR; uniform vec2 uMouth;
uniform float uLoose[${SHELLS}]; uniform vec3 uKey, uRim, uUnder;
varying vec3 vCol; varying float vA, vSoft;
float near(vec2 q, vec2 c, vec2 r){ return smoothstep(1.0, 0.25, length((q-c)/r)); }
void main(){
  float seed = aMisc.y, part = aMisc.x;
  float iris = step(0.75, part)*step(part, 1.5), lid = step(1.5, part)*step(part, 2.5), lash = step(2.5, part), stays = step(0.25, part)*step(part, 0.75), under = stays*step(part, 0.5), tooth = step(0.65, part)*step(part, 0.73), inner = stays - under - tooth;
  vec2 q = aPos;
  float size = aSA.x*(1.0+3.0*under), alpha = aSA.y;
  // eyes: the iris slides behind the lids; in a blink the lid comes down over it and the lashes go with it
  q += mix(uGaze.xy, uGaze.zw, step(0.5*(uEyeL.x+uEyeR.x), aPos.x))*iris; q.y += aLit.z*uBlink*(lid + lash);
  alpha *= mix(1.0, smoothstep(0.02, 0.2, uBlink), lid);
  // brows go up together, the jaw takes lower lip, beard and chin down, the upper lip lifts a hair
  q.y -= uBrow*0.011*max(near(aPos, uEyeL-vec2(0.0,0.055), vec2(0.14,0.055)), near(aPos, uEyeR-vec2(0.0,0.055), vec2(0.14,0.055)))*(1.0-step(0.75, part));
  vec2 m = aPos - uMouth;
  float wide = smoothstep(0.24, 0.05, abs(m.x)), lower = step(0.0, m.y);
  // only the lips part, most in the middle; the cheeks beside them stretch smoothly. uLips: corners apart, lips round, lips pressed together
  float apart = 0.03*uJaw*max(0.0, 1.0-pow(abs(m.x)/0.078, 2.5)), raise = (0.0045*uJaw + 0.0022*uLips.x*uJaw)*max(0.0, 1.0-pow(m.x/0.09, 2.0));
  float slack = wide*smoothstep(mix(-0.002, -0.075, smoothstep(0.075, 0.14, abs(m.x))), 0.08, m.y)*smoothstep(0.215, 0.12, m.y);
  float lip = (1.0-lower)*smoothstep(-0.055, -0.02, m.y);
  q.y += (max(lower*smoothstep(0.09, 0.03, m.y)*apart, 0.0235*uJaw*slack) - lip*raise)*(1.0-stays);
  float corners = (0.13*uLips.x - 0.25*uLips.y - 0.07*uJaw)*near(aPos, uMouth, vec2(0.2,0.12));
  q.x += m.x*corners*(1.0-stays+inner);
  q.y += m.y*(0.16*uLips.y - 0.32*uLips.z - 0.1*uLips.x)*near(aPos, uMouth, vec2(0.13,0.06))*(1.0-stays);
  size *= 1.0 + (1.0-stays)*(0.38*uJaw*wide*smoothstep(-0.05, 0.0, m.y)*smoothstep(0.1, 0.06, m.y) + 0.14*uLips.y*near(aPos, uMouth, vec2(0.26,0.12)))*smoothstep(0.05, 0.09, abs(m.x)) + (1.0-stays)*0.1*uLips.y*near(aPos, uMouth, vec2(0.13,0.07)); // where the cheek stretches its dots grow
  // behind the lips: the dark fills the opening from lip to lip, the upper teeth stay with the skull and end where the lower lip begins
  float deep = clamp(m.y/0.0131, 0.0, 1.0);
  q.y = mix(q.y, uMouth.y + mix(-raise-0.002, apart+0.003, deep), inner); size *= 1.0 + inner*uJaw*1.1;
  float room = 0.03*uJaw*max(0.0, 1.0-pow(abs(m.x)/(0.078*(1.0+corners)), 2.5));
  alpha *= mix(1.0, smoothstep(0.001, 0.005, room - m.y)*smoothstep(0.001, 0.007, room)*(1.0-0.75*uLips.y), tooth);
  // The head turns in space about an axis behind the face, the neck about half as far, the shoulders a little (turn.ts has the same sums).
  float held = aHeld, yaw = uTurn.x*held, pitch = uTurn.y*held, sy = sin(yaw), cy = cos(yaw), near1 = 1.0 - aTurn.x/uCam.z;
  vec2 w1 = vec2(q.x, q.y*uRect.w/uRect.z) - uCam.xy;
  vec3 p = vec3(w1*near1 + uCam.xy, aTurn.x) - uPivot;
  float z1 = p.z*cy - p.x*sy, back = uCam.z/(uCam.z - uPivot.z - z1*cos(pitch) + p.y*sin(pitch));
  vec2 s1 = (vec2(p.x*cy + p.z*sy, p.y*cos(pitch) + z1*sin(pitch)) + uPivot.xy - uCam.xy)*back;
  vec2 f = uRect.xy + (uCam.xy + s1)*uRect.z;
  // his ears: the front photo's give way to the measured ones on the side he shows, and go behind the cheek on the other
  float shown = yaw*(aPos.x < 0.5 ? 1.0 : -1.0), sideEar = step(0.01, part)*step(part, 0.03), frontEar = step(0.03, part)*step(part, 0.05), nape = step(0.05, part)*step(part, 0.07);
  alpha *= 1.0 - smoothstep(0.03, 0.12, yaw)*step(0.1, part)*step(part, 0.2)*smoothstep(0.32, 0.22, aPos.x); // the edge of his cheek and hair is no edge once its side shows
  // nor are the loose ends of the hair there: a turn would pull them apart and leave them standing beside him
  alpha *= 1.0 - smoothstep(0.03, 0.12, abs(yaw))*step(0.07, part)*step(part, 0.09)*smoothstep(0.1, 0.2, abs(aPos.x-0.47));
  alpha *= mix(1.0, smoothstep(0.02, 0.09, shown), sideEar)*mix(1.0, (1.0-smoothstep(0.05, 0.12, shown))*(1.0-smoothstep(0.08, 0.15, -shown)), frontEar)*mix(1.0, smoothstep(0.01, 0.06, abs(uTurn.x)+abs(uTurn.y)), nape);
  // turned to the left, his cheek covers the edge light; the under-layer draws in on the side he turns to, so it never shows past him
  alpha *= mix(1.0, smoothstep(-0.11, -0.01, yaw), step(0.1, part)*step(part, 0.2));
  f.x -= under*sy*0.14*uRect.z*smoothstep(0.0, 0.16, (aPos.x-uPivot.x)*sign(yaw));
  float across = near1 - w1.x*aTurn.y/uCam.z, stretch = (across*cy + aTurn.y*sy + s1.x/uCam.z*(aTurn.y*cy - across*sy))*back; // d(place seen)/d(place in the photo)
  vec2 c = uRect.xy + uRect.zw*uHead;
  // the shirt fades out downwards and towards the sides of the picture, so no straight edge shows
  float side = smoothstep(0.0, 0.16, min(aPos.x, 1.0-aPos.x));
  float fade = smoothstep(1.0, 0.8, aPos.y)*side; alpha *= fade; size *= mix(0.5, 1.0, fade);
  // spread-out dots grow so no holes open; dots folded behind the cheek or ear fade out
  size *= clamp(stretch, 1.0, max(step(0.1, part)*step(part, 0.2), step(dot(aCol, vec3(0.333)), 0.24)) > 0.5 ? 1.25 : 1.7); alpha *= smoothstep(-0.35, 0.2, stretch);
  // breath: chest and shoulders rise and widen, the head is carried a little
  float chest = 1.0-held;
  f.y -= uBreath*uRect.w*(0.0014 + 0.0052*chest)*uLife;
  f.x += (aPos.x-0.5)*uRect.z*uBreath*0.007*chest*uLife;
  f += vec2(sin(uTime*0.8+seed*40.0), cos(uTime*0.9+seed*31.0))*uCell*0.045*uLife*(1.0-step(0.2, part));
  // light: one lamp from the upper right gives form around the average, a thin edge light on the left
  vec3 lamp = uKey/max(0.001, dot(uKey, vec3(0.333)));
  vec3 col = aCol*mix(vec3(0.6), mix(vec3(1.0), lamp, 0.4)*1.4, aLit.x);
  float edge = aLit.y*(1.0 - smoothstep(0.03, 0.12, yaw)*smoothstep(0.34, 0.24, aPos.x)); col = mix(col, uRim, edge*0.8); alpha = min(1.0, alpha + edge*0.2*step(0.01, alpha));
  float dr = distance(f, c)/uRect.w;
  float wave = sin(dr*22.0 - uTime*6.5)*uRipple;
  f += normalize(f-c+0.001)*wave*uCell*(1.2+dr*5.0);
  size *= 1.0 + wave*0.55;
  // thinking: some of the outer dots leave and go round the head; the inner face never does
  vec2 e = (aPos-uHead)/vec2(0.335, 0.375);
  float el = length(e), pick = fract(seed*13.71), neck = step(0.6, aPos.y)*step(abs(aPos.x-0.49), 0.225), chosen = step(pick, mix(0.95, 0.55, step(0.68, aPos.y))*smoothstep(0.86, 1.02, el))*(1.0-neck)*step(size, 1.5)*(1.0-step(0.2, part));
  float ring = clamp(length(m*vec2(uRect.z/uRect.w, 1.0))/0.5, 0.0, 1.0)*${(SHELLS - 1).toFixed(1)};
  float i0 = floor(ring), w = 0.0;
  for (int i = 0; i < ${SHELLS}; i++) w += uLoose[i]*max(0.0, 1.0-abs(float(i)-ring));
  w = smoothstep(0.0, 0.92, w)*chosen;
  if (w > 0.0) {
    float went = uFlow*(0.34 + 0.3*fract(seed*37.7)) + (fract(seed*17.3)-0.5)*3.4;
    float way = mod(went + 3.14159, 6.28319) - 3.14159;
    vec2 d = (f-c)/(vec2(0.335, 0.375)*uRect.zw);
    float a0 = atan(d.y, d.x), a1 = a0 + way*w, r0 = length(d);
    float r1 = 1.08 + 0.36*fract(seed*71.3)*fract(seed*71.3) + 0.045*sin(a1*3.0 + uTime*0.9 + seed*5.0);
    f = c + vec2(cos(a1), sin(a1))*mix(r0, r1, w)*vec2(0.335, 0.375)*uRect.zw;
    size *= mix(1.0, 0.7 + 0.45*fract(seed*5.3), w); alpha = mix(alpha, 0.6 + 0.4*fract(seed*9.1), w);
    alpha *= mix(1.0, smoothstep(34.0, 96.0, f.y), w); // never behind the words of the header
    col = mix(col, mix(uRim, uKey, step(0.72, fract(seed*23.9))), w*0.85);
  }
  f += aOff*(1.0-under);
  vec2 pd = f - uPtr; float pdist = length(pd) + 0.001; float fall = smoothstep(uPtrR*1.15, 0.0, pdist)*uPtrS;
  f += pd/pdist * sin(pdist*0.2 - uTime*9.0) * uCell*0.4*fall;
  size *= 1.0 + 0.5*fall*fall*(1.0-step(0.2, part));
  alpha = min(1.0, alpha*(1.0+0.35*fall));
  vec2 s0 = c + (vec2(fract(seed*91.7), fract(seed*57.3))-0.5)*uRes*1.05;
  float t = clamp(uAsm*1.4 - seed*0.4, 0.0, 1.0); t = 1.0-pow(1.0-t, 3.0);
  t = max(t, under); f = mix(s0, f, t); alpha *= mix(0.25, 1.0, t)*mix(1.0, smoothstep(0.45, 1.0, uAsm), under);
  gl_Position = vec4(f/uRes*2.0-1.0, 0.0, 1.0)*vec4(1.0,-1.0,1.0,1.0);
  gl_PointSize = max(size*uCell*uDpr*1.02, 1.5*uDpr);
  vCol = mix(min(col, vec3(1.0)), uUnder, under); vA = alpha; vSoft = under;
}`;
const FS = `precision mediump float; varying vec3 vCol; varying float vA, vSoft;
void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, mix(0.4, 0.12, vSoft), d)*vA; gl_FragColor = vec4(vCol*a, a); }`;

/**
 * Seconds since the last frame, 0 to 0.033. On a busy computer the first frame's timestamp can lie before the moment the face was
 * made; a negative step would throw every easing far past its limits and twist the head.
 */
export const frameStep = (now: number, last: number) => Math.max(0, Math.min(0.033, (now - last) / 1000));

/** A CSS colour (#rgb, #rrggbb or rgb()) as three shares of 1, or null. */
export function rgb(css: string): [number, number, number] | null {
  const v = css.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number];
  }
  const n = /^rgb/i.test(v) ? v.match(/[\d.]+/g) : null;
  return n && n.length >= 3 ? (n.slice(0, 3).map((x) => Number(x) / 255) as [number, number, number]) : null;
}

const K = 55;
const C = 6.2;
/** Checked by eye against video frames up to 14 and 6 degrees; just below that, so the hair at the side stays calm too. */
const MAX_YAW = (12 * Math.PI) / 180;
const MAX_PITCH = (5 * Math.PI) / 180;

export function createFace(canvas: HTMLCanvasElement, box: HTMLElement, pts: FacePoints, opts: FaceOptions): FaceHandle {
  const { meta, data, count: N } = pts;
  const reduce = opts.reduced;
  const state = { phase: 'idle' as Phase, level: 0, lips: undefined as Lips | undefined, look: [0, 0] as [number, number], lookT: [0, 0] as [number, number], aim: null as [number, number] | null, asm: reduce ? 1 : 0, t0: performance.now(), hold: opts.intro && !reduce };
  const life = createLife();
  const pose = life.pose;
  const ptr = { x: -9999, y: -9999, active: false, s: 0 };
  let raf = 0;
  let stopLink = () => {};
  let dead = false;
  let dpr = 1;
  let W = 0;
  let H = 0;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  };

  const turn = meta.turn;
  const spot: [number, number] = [0, 0];
  /** The shader's turn, for one point, so the pointer lens and the mouth stay with the turned head. */
  function turned(u: number, v: number, z: number, held: number, r: { left: number; top: number; width: number; height: number }): [number, number] {
    if (!turn) return [r.left + u * r.width, r.top + v * r.height];
    const tall = r.width ? r.height / r.width : 1;
    seenAt(u, v * tall, z, pose.yaw * MAX_YAW * held, pose.pitch * MAX_PITCH * held, turn, tall, spot);
    return [r.left + spot[0] * r.width, r.top + spot[1] * r.width];
  }

  const handle: FaceHandle = {
    assemble() {
      state.hold = false;
      state.asm = reduce ? 1 : 0;
      state.t0 = performance.now();
    },
    drive(phase, level, to, lips) {
      state.lips = lips;
      state.phase = phase;
      state.level = level;
      state.aim = to;
    },
    trace: (find) => void (reduce || tracer?.start(find, performance.now())),
    mouth() {
      const [x, y] = turned(meta.mouth[0] / 1000, meta.mouth[1] / 1000, turn?.mouthZ ?? 0, 1, at.width ? at : box.getBoundingClientRect());
      return { x, y };
    },
    overFace(x, y) {
      const r = box.getBoundingClientRect();
      return x > r.left + r.width * 0.12 && x < r.right - r.width * 0.12 && y > r.top && y < r.bottom;
    },
    running: () => raf !== 0,
    destroy() {
      dead = true;
      stopLink();
      cancelAnimationFrame(raf);
      raf = 0;
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onLeave);
      removeEventListener('blur', onLeave);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };

  let tracer: ReturnType<typeof createTrace> | null = null;
  /** The rectangle the head is drawn in: it glides to the box, so a change of layout never makes him jump. */
  const at = { left: 0, top: 0, width: 0, height: 0 };

  // The two light colours and the one behind his dots belong to the page's palette (--iv-key, --iv-rim, --iv-under).
  const light = { key: [1, 0.85, 0.66], rim: [0.18, 0.71, 0.65], under: [0.078, 0.051, 0.039] };
  const readLight = () => {
    const css = getComputedStyle(canvas);
    light.key = rgb(css.getPropertyValue('--iv-key')) ?? [1, 0.85, 0.66];
    light.rim = rgb(css.getPropertyValue('--iv-rim')) ?? [0.18, 0.71, 0.65];
    light.under = rgb(css.getPropertyValue('--iv-under')) ?? [0.078, 0.051, 0.039];
  };
  readLight();

  resize(); // before the context: a canvas that has one builds its buffers again, and the page waits for that
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  const onResize = () => {
    resize();
    if (!gl) drawStill();
  };
  const onMove = (e: PointerEvent) => {
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.active = true;
    const r = box.getBoundingClientRect();
    state.lookT = [Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.5))), Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height * 0.4)) / (innerHeight * 0.5)))];
  };
  const onLeave = () => {
    ptr.active = false;
    state.lookT = [0, 0];
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') onLeave();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    canvas.style.visibility = 'hidden'; // a lost context paints white: show the wall instead
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const onRestored = () => {
    if (!dead) location.reload(); // programs and buffers are gone: the simplest honest recovery for a decorative canvas
  };
  addEventListener('resize', onResize);

  function drawStill() {
    const c = canvas.getContext('2d');
    const r = box.getBoundingClientRect();
    if (!c || !r.width) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const cell = r.width * (meta.spacing / meta.cropW);
    for (let i = 0; i < N; i++) {
      const o = i * 15;
      const v = data[o + 1]!;
      const part = data[o + 7]!;
      if (part === 2) continue; // a lid, only seen in a blink
      const fade = Math.max(0, Math.min(1, (1 - v) / 0.2)) * Math.min(1, Math.min(data[o]!, 1 - data[o]!) / 0.16);
      c.globalAlpha = data[o + 3]! * fade;
      c.fillStyle = `rgb(${Math.round(data[o + 4]! * 255)},${Math.round(data[o + 5]! * 255)},${Math.round(data[o + 6]! * 255)})`;
      c.beginPath();
      c.arc(r.left + data[o]! * r.width, r.top + v * r.height, Math.max(0.6, data[o + 2]! * cell * (part > 0.3 && part < 0.5 ? 1.1 : 0.5)), 0, 6.2832);
      c.fill();
    }
  }
  if (!gl) {
    drawStill();
    return handle;
  }

  const begin = (pr: WebGLProgram) => {
    gl.useProgram(pr);
    const OFF = new Float32Array(N * 2);
    const VEL = new Float32Array(N * 2);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const ob = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ob);
    gl.bufferData(gl.ARRAY_BUFFER, OFF, gl.DYNAMIC_DRAW);
    const slots = (
      [
        ['aPos', 2, 0],
        ['aSA', 2, 2],
        ['aCol', 3, 4],
        ['aMisc', 2, 7],
        ['aTurn', 2, 9],
        ['aLit', 3, 11],
        ['aHeld', 1, 14],
      ] as const
    ).map(([n, size, off]) => [gl.getAttribLocation(pr, n), size, off * 4] as const);
    const offSlot = gl.getAttribLocation(pr, 'aOff');
    /** Points the attributes at the dots' buffers; needed every frame, because the trace draws with its own. */
    const attach = () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      for (const [l, size, off] of slots) {
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, 60, off);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, ob);
      gl.enableVertexAttribArray(offSlot);
      gl.vertexAttribPointer(offSlot, 2, gl.FLOAT, false, 0, 0);
    };
    const U: Record<string, WebGLUniformLocation | null> = {};
    ['uRes', 'uRect', 'uCell', 'uDpr', 'uTime', 'uAsm', 'uLife', 'uJaw', 'uLips', 'uBrow', 'uBlink', 'uBreath', 'uGaze', 'uFlow', 'uLoose', 'uRipple', 'uTurn', 'uPivot', 'uCam', 'uHead', 'uEyeL', 'uEyeR', 'uMouth', 'uKey', 'uRim', 'uUnder', 'uPtr', 'uPtrS', 'uPtrR'].forEach((n) => (U[n] = gl.getUniformLocation(pr, n)));
    tracer = createTrace(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onMove, { passive: true });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onLeave);
    addEventListener('blur', onLeave);
    document.documentElement.addEventListener('pointerleave', onLeave);

    const glide = (dt: number) => {
      const b = box.getBoundingClientRect();
      const k = reduce || !at.width ? 1 : 1 - Math.exp(-dt * (W < 900 ? 11 : 6)); // on a phone he must be out of the way before the stage shows
      at.left += (b.left - at.left) * k;
      at.top += (b.top - at.top) * k;
      at.width += (b.width - at.width) * k;
      at.height += (b.height - at.height) * k;
    };

    let last = performance.now();
    state.t0 = last; // he arrives from the first frame on, not from the wait for the shader
    let settled = true;
    let ripple = 0;
    const eyes = meta.eyes.map(([x, y]) => [x / 1000, y / 1000] as const);
    const cell0 = () => meta.spacing / meta.cropW;
    function frame(now: number) {
      if (dead) return;
      const dt = frameStep(now, last);
      last = now;
      glide(dt);
      const r = at;
      const bw = r.width;
      const bh = r.height;
      if (!reduce) {
        state.asm = state.hold ? 0 : Math.max(0, Math.min(1, (now - state.t0) / 1500));
        life.step(dt, { phase: state.phase, level: state.level, lips: state.lips, aim: state.aim ?? state.lookT });
      }
      ptr.s += ((ptr.active ? 1 : 0) - ptr.s) * Math.min(1, dt * 10);
      const R = Math.min(70, Math.max(50, bw * 0.095));
      if (!reduce && bw && state.asm > 0.7 && (ptr.active || !settled)) {
        const A = 2000 * Math.max(0.6, Math.min(1.2, bw / 700));
        const R2 = R * R;
        let energy = 0;
        const yaw = turn ? pose.yaw * MAX_YAW : 0;
        const pitch = turn ? pose.pitch * MAX_PITCH : 0;
        const tall = bh / bw;
        for (let i = 0; i < N; i++) {
          const ix = i * 2;
          const iy = ix + 1;
          const o = i * 15;
          const u = data[o]!;
          const v = data[o + 1]!;
          let bx = r.left + u * bw;
          let by = r.top + v * bh;
          if (turn) {
            const held = data[o + 14]!;
            seenAt(u, v * tall, data[o + 9]!, yaw * held, pitch * held, turn, tall, spot);
            bx = r.left + spot[0] * bw;
            by = r.top + spot[1] * bw;
          }
          let ax = -K * OFF[ix]! - C * VEL[ix]!;
          let ay = -K * OFF[iy]! - C * VEL[iy]!;
          if (ptr.active) {
            const dx = bx + OFF[ix]! - ptr.x;
            const dy = by + OFF[iy]! - ptr.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < R2) {
              const d = Math.sqrt(d2) + 0.5;
              const k = 1 - d / R;
              const f = (k * k * A) / d;
              ax += dx * f;
              ay += dy * f;
            }
          }
          VEL[ix] = VEL[ix]! + ax * dt;
          VEL[iy] = VEL[iy]! + ay * dt;
          OFF[ix] = OFF[ix]! + VEL[ix]! * dt;
          OFF[iy] = OFF[iy]! + VEL[iy]! * dt;
          energy += Math.abs(OFF[ix]!) + Math.abs(OFF[iy]!) + Math.abs(VEL[ix]!) * 0.05 + Math.abs(VEL[iy]!) * 0.05;
        }
        settled = !ptr.active && energy < 0.03 * N;
        if (settled) {
          OFF.fill(0);
          VEL.fill(0);
        }
        gl!.bindBuffer(gl!.ARRAY_BUFFER, ob);
        gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, OFF);
      }
      if (bw) {
        const g = gl!;
        g.viewport(0, 0, canvas.width, canvas.height);
        g.clear(g.COLOR_BUFFER_BIT);
        g.useProgram(pr);
        attach();
        g.uniform2f(U.uRes!, W, H);
        g.uniform4f(U.uRect!, r.left, r.top, bw, bh);
        g.uniform1f(U.uCell!, bw * cell0() * 1.14);
        g.uniform1f(U.uDpr!, dpr);
        g.uniform1f(U.uTime!, now / 1000);
        g.uniform1f(U.uAsm!, state.asm);
        g.uniform1f(U.uLife!, reduce ? 0 : 1);
        g.uniform1f(U.uJaw!, pose.jaw);
        g.uniform3f(U.uLips!, pose.wide, pose.round, pose.press);
        g.uniform1f(U.uBrow!, pose.brow);
        g.uniform1f(U.uBlink!, pose.blink);
        g.uniform1f(U.uBreath!, pose.breath);
        const iris = irises(pose.gazeX, pose.gazeY, eyes);
        g.uniform4f(U.uGaze!, iris[0], iris[1], iris[2], iris[3]);
        g.uniform1f(U.uFlow!, pose.flow);
        g.uniform1fv(U.uLoose!, pose.loose);
        g.uniform1f(U.uRipple!, reduce || state.phase !== 'listening' ? (ripple *= 0.9) : (ripple += (state.level * 0.07 - ripple) * 0.2));
        g.uniform3f(U.uKey!, light.key[0]!, light.key[1]!, light.key[2]!);
        g.uniform3f(U.uRim!, light.rim[0]!, light.rim[1]!, light.rim[2]!);
        g.uniform3f(U.uUnder!, light.under[0]!, light.under[1]!, light.under[2]!);
        g.uniform2f(U.uHead!, 0.474, 0.372);
        g.uniform2f(U.uEyeL!, meta.eyes[0]![0] / 1000, meta.eyes[0]![1] / 1000);
        g.uniform2f(U.uEyeR!, meta.eyes[1]![0] / 1000, meta.eyes[1]![1] / 1000);
        g.uniform2f(U.uMouth!, meta.mouth[0] / 1000, meta.mouth[1] / 1000);
        g.uniform2f(U.uTurn!, turn ? pose.yaw * MAX_YAW : 0, turn ? pose.pitch * MAX_PITCH : 0);
        const tall = bh / bw;
        g.uniform3f(U.uPivot!, turn?.centreX ?? 0.5, (turn?.pivotY ?? 0.5) * tall, turn?.pivotZ ?? 0);
        g.uniform3f(U.uCam!, 0.5, (turn?.eyeV ?? 0.5) * tall, turn?.focal ?? 1.4);
        g.uniform2f(U.uPtr!, ptr.x, ptr.y);
        g.uniform1f(U.uPtrS!, reduce ? 0 : ptr.s);
        g.uniform1f(U.uPtrR!, R);
        g.drawArrays(g.POINTS, 0, N);
        tracer?.draw(now, dt, { W, H, dpr, from: turned(0.8, 0.84, -0.3, 0.12, r), light });
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  };
  // from here on, not from the first frame: the GPU can let go while the shader still links
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  stopLink = linkProgram(gl, VS, FS, (pr) => {
    if (pr) begin(pr);
    else gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
  return handle;
}

/**
 * The dot face: raw WebGL (no three.js), one draw call of gl.POINTS on a full-viewport canvas that is never resized during a
 * layout glide. The face rectangle is read every frame from `box`. Nearly all motion is in the vertex shader (breathing,
 * look-at-pointer, mouth, listening ripples, thinking swirl, assembling from dust); the pointer lens is a CPU spring per dot.
 * Where WebGL is missing, the same dots are drawn once on a 2D canvas (a still image). destroy() cancels the frame loop,
 * removes every listener and releases the GL context.
 */
import type { FacePoints } from './points.ts';

export interface FaceOptions {
  reduced: boolean;
  /** Hold the dots scattered until assemble() is called (the intro film slot). */
  intro: boolean;
}

export interface FaceHandle {
  assemble(): void;
  swirl(ms: number): void;
  setMouth(v: number): void;
  setRipple(v: number): void;
  screenPoint(name: 'chest' | 'mouth'): { x: number; y: number };
  overFace(x: number, y: number): boolean;
  /** True while a frame callback is scheduled. */
  running(): boolean;
  destroy(): void;
}

const VS = `
attribute vec2 aPos; attribute vec2 aSA; attribute vec3 aCol; attribute vec2 aMisc; attribute vec2 aOff;
uniform vec2 uRes; uniform vec4 uRect; uniform float uCell, uDpr, uTime, uAsm, uLife, uMouth, uRipple, uSwirl, uPtrS, uPtrR; uniform vec2 uLook, uMouthP, uPtr;
varying vec3 vCol; varying float vA;
vec2 rot(vec2 v, float a){ float c=cos(a), s=sin(a); return vec2(c*v.x-s*v.y, s*v.x+c*v.y); }
void main(){
  float seed = aMisc.y, depth = aMisc.x;
  vec2 f = aPos*uRect.zw + uRect.xy;
  vec2 c = uRect.xy + uRect.zw*vec2(0.5,0.55);
  float size = aSA.x, alpha = aSA.y;
  float fade = smoothstep(1.0, 0.84, aPos.y); alpha *= fade; size *= mix(0.5, 1.0, fade);
  f += vec2(sin(uTime*0.8+seed*40.0), cos(uTime*0.9+seed*31.0))*uCell*0.2*uLife;
  f.y += sin(uTime*1.25 + aPos.y*2.5)*uRect.w*0.0035*uLife;
  f += (f-c)*sin(uTime*1.25)*0.0045*uLife;
  f += uLook*(0.35+depth)*uRect.w*0.03*uLife;
  vec2 mp = uMouthP + uLook*uRect.w*0.03*0.9*uLife;
  float md = distance(f, mp)/uRect.w;
  float w = smoothstep(0.085, 0.0, md);
  f.y += w*uMouth*(uCell*1.6 + sin(uTime*19.0+seed*6.0)*uCell*0.9) * (f.y>mp.y?1.0:0.35);
  f.x += w*uMouth*sin(uTime*14.0+seed*9.0)*uCell*0.5;
  size *= 1.0 + w*uMouth*0.9;
  float dr = distance(f, c)/uRect.w;
  float wave = sin(dr*22.0 - uTime*6.5)*uRipple;
  f += normalize(f-c+0.001)*wave*uCell*(1.2+dr*5.0);
  size *= 1.0 + wave*0.55;
  f = c + rot(f-c, uSwirl*(1.1-clamp(dr*1.4,0.0,1.0))*3.4);
  f += aOff;
  vec2 pd = f - uPtr; float pdist = length(pd) + 0.001; float fall = smoothstep(uPtrR*1.15, 0.0, pdist)*uPtrS;
  f += pd/pdist * sin(pdist*0.2 - uTime*9.0) * uCell*0.4*fall;
  size *= 1.0 + 0.7*fall*fall;
  alpha = min(1.0, alpha*(1.0+0.35*fall));
  vec2 s0 = c + (vec2(fract(seed*91.7), fract(seed*57.3))-0.5)*uRes*1.05;
  float t = clamp(uAsm*1.4 - seed*0.4, 0.0, 1.0); t = 1.0-pow(1.0-t, 3.0);
  f = mix(s0, f, t); alpha *= mix(0.25, 1.0, t);
  gl_Position = vec4(f/uRes*2.0-1.0, 0.0, 1.0)*vec4(1.0,-1.0,1.0,1.0);
  gl_PointSize = max(size*uCell*uDpr*1.02, 1.5*uDpr);
  vCol = aCol; vA = alpha;
}`;
const FS = `precision mediump float; varying vec3 vCol; varying float vA;
void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.36,d)*vA; gl_FragColor = vec4(vCol*a, a); }`;

const K = 55;
const C = 6.2;

export function createFace(canvas: HTMLCanvasElement, box: HTMLElement, pts: FacePoints, opts: FaceOptions): FaceHandle {
  const { meta, data, count: N } = pts;
  const reduce = opts.reduced;
  const state = { mouth: 0, ripple: 0, look: [0, 0] as [number, number], lookT: [0, 0] as [number, number], asm: reduce ? 1 : 0, t0: performance.now(), hold: opts.intro && !reduce, swirlStart: 0, swirlMs: 800 };
  const ptr = { x: -9999, y: -9999, active: false, s: 0 };
  let raf = 0;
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

  const handle: FaceHandle = {
    assemble() {
      state.hold = false;
      state.asm = reduce ? 1 : 0;
      state.t0 = performance.now();
    },
    swirl(ms) {
      state.swirlStart = performance.now();
      state.swirlMs = ms || 800;
    },
    setMouth: (v) => void (state.mouth = v),
    setRipple: (v) => void (state.ripple = v),
    screenPoint(name) {
      const r = box.getBoundingClientRect();
      const p = meta[name];
      return { x: r.left + (p[0] / 1000) * r.width, y: r.top + (p[1] / 1000) * r.height };
    },
    overFace(x, y) {
      const r = box.getBoundingClientRect();
      return x > r.left + r.width * 0.12 && x < r.right - r.width * 0.12 && y > r.top && y < r.bottom;
    },
    running: () => raf !== 0,
    destroy() {
      dead = true;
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

  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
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
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const onRestored = () => {
    if (!dead) location.reload(); // programs and buffers are gone: the simplest honest recovery for a decorative canvas
  };
  resize();
  addEventListener('resize', onResize);

  function drawStill() {
    const c = canvas.getContext('2d');
    const r = box.getBoundingClientRect();
    if (!c || !r.width) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const cell = r.width * (meta.spacing / meta.cropW);
    for (let i = 0; i < N; i++) {
      const o = i * 9;
      const v = data[o + 1]!;
      const fade = Math.max(0, Math.min(1, (1 - v) / 0.16));
      c.globalAlpha = data[o + 3]! * fade;
      c.fillStyle = `rgb(${Math.round(data[o + 4]! * 255)},${Math.round(data[o + 5]! * 255)},${Math.round(data[o + 6]! * 255)})`;
      c.beginPath();
      c.arc(r.left + data[o]! * r.width, r.top + v * r.height, Math.max(0.6, data[o + 2]! * cell * 0.5), 0, 6.2832);
      c.fill();
    }
  }
  if (!gl) {
    drawStill();
    return handle;
  }

  const sh = (t: number, s: string) => {
    const o = gl.createShader(t)!;
    gl.shaderSource(o, s);
    gl.compileShader(o);
    return o;
  };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return handle;
  }
  gl.useProgram(pr);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  (
    [
      ['aPos', 2, 0],
      ['aSA', 2, 2],
      ['aCol', 3, 4],
      ['aMisc', 2, 7],
    ] as const
  ).forEach(([n, s, off]) => {
    const l = gl.getAttribLocation(pr, n);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, s, gl.FLOAT, false, 36, off * 4);
  });
  const OFF = new Float32Array(N * 2);
  const VEL = new Float32Array(N * 2);
  const ob = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ob);
  gl.bufferData(gl.ARRAY_BUFFER, OFF, gl.DYNAMIC_DRAW);
  {
    const l = gl.getAttribLocation(pr, 'aOff');
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  }
  const U: Record<string, WebGLUniformLocation | null> = {};
  ['uRes', 'uRect', 'uCell', 'uDpr', 'uTime', 'uAsm', 'uLife', 'uMouth', 'uRipple', 'uSwirl', 'uLook', 'uMouthP', 'uPtr', 'uPtrS', 'uPtrR'].forEach((n) => (U[n] = gl.getUniformLocation(pr, n)));
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onMove, { passive: true });
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onLeave);
  addEventListener('blur', onLeave);
  document.documentElement.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  let last = performance.now();
  let settled = true;
  const cell0 = () => meta.spacing / meta.cropW;
  function frame(now: number) {
    if (dead) return;
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    const r = box.getBoundingClientRect();
    const bw = r.width;
    const bh = r.height;
    if (!reduce) {
      state.asm = state.hold ? 0 : Math.min(1, (now - state.t0) / 1500);
      state.look[0] += (state.lookT[0] - state.look[0]) * Math.min(1, dt * 3);
      state.look[1] += (state.lookT[1] - state.look[1]) * Math.min(1, dt * 3);
    }
    ptr.s += ((ptr.active ? 1 : 0) - ptr.s) * Math.min(1, dt * 10);
    const R = Math.min(70, Math.max(50, bw * 0.095));
    if (!reduce && bw && state.asm > 0.7 && (ptr.active || !settled)) {
      const A = 2000 * Math.max(0.6, Math.min(1.2, bw / 700));
      const R2 = R * R;
      let energy = 0;
      for (let i = 0; i < N; i++) {
        const ix = i * 2;
        const iy = ix + 1;
        const bx = r.left + data[i * 9]! * bw;
        const by = r.top + data[i * 9 + 1]! * bh;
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
    let sw = 0;
    if (state.swirlStart) {
      const k = (now - state.swirlStart) / state.swirlMs;
      if (k >= 1) state.swirlStart = 0;
      else sw = Math.sin(k * Math.PI);
    }
    if (bw) {
      const g = gl!;
      g.viewport(0, 0, canvas.width, canvas.height);
      g.clear(g.COLOR_BUFFER_BIT);
      g.uniform2f(U.uRes!, W, H);
      g.uniform4f(U.uRect!, r.left, r.top, bw, bh);
      g.uniform1f(U.uCell!, bw * cell0());
      g.uniform1f(U.uDpr!, dpr);
      g.uniform1f(U.uTime!, now / 1000);
      g.uniform1f(U.uAsm!, state.asm);
      g.uniform1f(U.uLife!, reduce ? 0 : 1);
      g.uniform1f(U.uMouth!, reduce ? 0 : state.mouth);
      g.uniform1f(U.uRipple!, reduce ? 0 : state.ripple);
      g.uniform1f(U.uSwirl!, reduce ? 0 : sw);
      g.uniform2f(U.uLook!, state.look[0], state.look[1]);
      g.uniform2f(U.uMouthP!, r.left + (meta.mouth[0] / 1000) * bw, r.top + (meta.mouth[1] / 1000) * bh);
      g.uniform2f(U.uPtr!, ptr.x, ptr.y);
      g.uniform1f(U.uPtrS!, reduce ? 0 : ptr.s);
      g.uniform1f(U.uPtrR!, R);
      g.drawArrays(g.POINTS, 0, N);
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return handle;
}

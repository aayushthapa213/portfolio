// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkProgram } from '../../src/features/interview/shader.ts';
import { createSpeaker } from '../../src/features/interview/speaker.ts';

/** The page must never stand still for the GPU or the sound service while he arrives. */
let frames: FrameRequestCallback[] = [];
const nextFrame = () => frames.splice(0).forEach((f) => f(0));
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('linking a shader', () => {
  const COMPLETION = 0x91b1;
  const fakeGl = (parallel: boolean, links = true) => {
    const state = { complete: false, lost: false, asked: [] as string[] };
    const gl = {
      VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3,
      createProgram: () => ({}), createShader: () => ({}), shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {}, linkProgram() {},
      isContextLost: () => state.lost,
      getExtension: () => (parallel ? { COMPLETION_STATUS_KHR: COMPLETION } : null),
      getProgramParameter: (_: unknown, what: number) => {
        state.asked.push(what === COMPLETION ? 'done?' : 'result');
        return what === COMPLETION ? state.complete : links;
      },
    };
    return { gl: gl as unknown as WebGLRenderingContext, state };
  };

  it('asks for the result only once the driver says it is done', () => {
    const { gl, state } = fakeGl(true);
    const done = vi.fn();
    linkProgram(gl, '', '', done);
    nextFrame();
    nextFrame();
    expect(state.asked).toEqual(['done?', 'done?']);
    expect(done).not.toHaveBeenCalled();
    state.complete = true;
    nextFrame();
    expect(state.asked.at(-1)).toBe('result');
    expect(done).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
  });

  it('gives null for a program that does not link, and does not look for ever at a lost context', () => {
    const { gl, state } = fakeGl(true, false);
    const done = vi.fn();
    linkProgram(gl, '', '', done);
    state.lost = true;
    nextFrame();
    expect(done).toHaveBeenCalledWith(null);
    expect(frames).toHaveLength(0);
  });

  it('works where the browser cannot say whether it is done, and stops when told', () => {
    const done = vi.fn();
    linkProgram(fakeGl(false).gl, '', '', done);
    nextFrame();
    expect(done).toHaveBeenCalledOnce();
    const never = vi.fn();
    linkProgram(fakeGl(true).gl, '', '', never)();
    nextFrame();
    expect(never).not.toHaveBeenCalled();
  });
});

describe('taking turns at the GPU', () => {
  it('starts the second canvas only when the first one is done, also when the first one fails', async () => {
    const { gpuTurn } = await import('../../src/utils/gpu.ts');
    const order: string[] = [];
    let linked = () => {};
    gpuTurn(() => {
      order.push('ground');
      return new Promise<void>((r) => (linked = r));
    });
    gpuTurn(() => {
      order.push('face');
      throw new Error('no canvas');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gpuTurn(() => void order.push('next'));
    await vi.waitFor(() => expect(order).toEqual(['ground']));
    await new Promise((r) => setTimeout(r, 20));
    expect(order).toEqual(['ground']);
    linked();
    await vi.waitFor(() => expect(order).toEqual(['ground', 'face', 'next']));
  });
});

describe('when the GPU lets go', () => {
  it('hides the face at once if its context is lost while the shader still links: a lost canvas paints white', async () => {
    const { createFace } = await import('../../src/features/interview/face/dotFace.ts');
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    // every call answers, and the link is never done
    const gl = new Proxy({}, { get: (_, name) => (name === 'getExtension' ? () => ({ COMPLETION_STATUS_KHR: 1, loseContext() {} }) : name === 'getProgramParameter' || name === 'isContextLost' ? () => false : () => ({})) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never);
    const canvas = document.createElement('canvas');
    const pts = { meta: { eyes: [[400, 400], [600, 400]], mouth: [500, 700], spacing: 5, cropW: 500 }, count: 1, data: new Float32Array(15), stride: 15 };
    const face = createFace(canvas, document.createElement('div'), pts as never, { reduced: false, intro: false } as never);
    nextFrame();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(canvas.style.visibility).toBe('hidden');
    face.destroy();
  });

  it('carries on without the worker where one cannot be made', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('refused'); } });
    const { gpuTurn } = await import('../../src/utils/gpu.ts');
    const work = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gpuTurn(work);
    await new Promise((r) => setTimeout(r, 30));
    expect(work).toHaveBeenCalledOnce();
  });
});

describe('getting the sound ready', () => {
  it('waits for the sound service before it builds the engine, and builds nothing after it is destroyed', async () => {
    const built = vi.fn();
    vi.stubGlobal('AudioContext', class { constructor() { built(); } close() { return Promise.resolve(); } });
    let answer = () => {};
    vi.stubGlobal('navigator', { mediaDevices: { enumerateDevices: () => new Promise<void>((r) => (answer = r)) } });
    createSpeaker().warm!();
    expect(built).not.toHaveBeenCalled();
    answer();
    await vi.waitFor(() => expect(built).toHaveBeenCalledOnce());

    const gone = createSpeaker();
    gone.warm!();
    gone.destroy();
    answer();
    await new Promise((r) => setTimeout(r));
    expect(built).toHaveBeenCalledOnce();
  });
});

describe('starting up', () => {
  const start = async (hash: string) => {
    history.replaceState(null, '', `/${hash}`);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('Worker', class { terminate() {} }); // never answers
    const asked = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { boot } = await import('../../src/app/boot.ts');
    const { gpuBridge } = await import('../../src/stores/experienceStore.ts');
    return { asked, stop: boot(), gpuBridge };
  };

  it('does not ask the GPU on the landing until a way into the world needs it', async () => {
    const { asked, stop, gpuBridge } = await start('');
    expect(asked).not.toHaveBeenCalled();
    gpuBridge.settle!();
    gpuBridge.settle!();
    expect(asked).toHaveBeenCalledOnce();
    stop();
  });

  it('asks at once when another view is opened, or the page starts on one', async () => {
    const landing = await start('');
    window.dispatchEvent(new Event('hashchange'));
    expect(landing.asked).toHaveBeenCalledOnce();
    landing.stop();
    vi.restoreAllMocks();
    vi.resetModules();
    const world = await start('#journey');
    expect(world.asked).toHaveBeenCalledOnce();
    world.stop();
    history.replaceState(null, '', '/');
  });
});

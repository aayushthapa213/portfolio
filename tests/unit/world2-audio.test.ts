// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const param = () => ({
  value: 1,
  setTargetAtTime: vi.fn(function (this: { value: number }, v: number) {
    this.value = v;
  }),
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});
const started: unknown[] = [];
const gains: { gain: ReturnType<typeof param> }[] = [];
let contexts = 0;

function node(): Record<string, unknown> {
  const n: Record<string, unknown> = {
    connect: (to: unknown) => to,
    disconnect: vi.fn(),
    start: () => started.push(n),
    stop: vi.fn(),
    getByteTimeDomainData: vi.fn(),
    fftSize: 256,
  };
  for (const key of ['gain', 'frequency', 'Q', 'threshold', 'ratio', 'delayTime', 'playbackRate', 'pan']) n[key] = param();
  return n;
}

class FakeContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 100;
  destination = node();
  constructor() {
    contexts++;
  }
  createGain() {
    const g = node();
    gains.push(g as never);
    return g;
  }
  createBiquadFilter = node;
  createWaveShaper = node;
  createDelay = node;
  createOscillator = node;
  createConvolver = node;
  createDynamicsCompressor = node;
  createAnalyser = node;
  createStereoPanner = node;
  createBufferSource = node;
  createBuffer = (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
  decodeAudioData = () => Promise.resolve({ duration: 0.01 });
  resume = () => Promise.resolve();
  suspend = () => Promise.resolve();
}

const fetchMock = vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));

async function fresh() {
  vi.resetModules();
  return import('../../src/world2/audio/index.ts');
}

beforeEach(() => {
  started.length = 0;
  gains.length = 0;
  contexts = 0;
  fetchMock.mockClear();
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('world2 audio', () => {
  it('creates, fetches and plays nothing before unlock', async () => {
    const { audio } = await fresh();
    audio.area('gate');
    audio.score('valley');
    audio.sfx('step');
    audio.sfx('ui-tick');
    await audio.narrate('c1-01');
    expect(contexts).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(started).toHaveLength(0);
  });

  it('mute takes the master bus, which every other bus feeds, to zero and starts nothing new', async () => {
    const { audio } = await fresh();
    audio.unlock();
    const master = gains[0]!;
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    const before = started.length;
    audio.area('chautara');
    audio.score('pipal');
    audio.sfx('ui-tick');
    await audio.narrate('c4-01');
    expect(started).toHaveLength(before);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('remembers mute under the header switch key', async () => {
    const { audio } = await fresh();
    audio.setMuted(true);
    expect(localStorage.getItem('fa-sound')).toBe('off');
    expect((await fresh()).audio.muted).toBe(true);
  });

  it('the chautara song waits for a gesture, then loads once the visitor is near', async () => {
    const { audio, chautaraSong } = await fresh();
    chautaraSong(1);
    expect(contexts).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    audio.unlock();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('music/resham-firiri.mp3'));
    await vi.waitFor(() => expect(started).toHaveLength(1));
  });

  it('the chautara song is not fetched far away or while muted', async () => {
    const { audio, chautaraSong } = await fresh();
    audio.unlock();
    chautaraSong(0);
    audio.setMuted(true);
    chautaraSong(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the score steps back while the song plays and returns on leaving', async () => {
    const { audio, chautaraSong, LEVELS } = await fresh();
    audio.unlock();
    const music = gains.find((g) => g.gain.value === LEVELS.music)!;
    chautaraSong(1);
    expect(music.gain.value).toBe(0);
    chautaraSong(0);
    expect(music.gain.value).toBe(LEVELS.music);
  });

  it('narrate("") stops the line that is playing', async () => {
    const { audio, isNarrating } = await fresh();
    audio.unlock();
    const line = audio.narrate('c1-01');
    await vi.waitFor(() => expect(isNarrating()).toBe(true));
    await audio.narrate('');
    await line;
    expect(isNarrating()).toBe(false);
  });

  it('a skipped line that is still loading never starts', async () => {
    const { audio, isNarrating } = await fresh();
    audio.unlock();
    const line = audio.narrate('c1-02');
    void audio.narrate('');
    await line;
    expect(isNarrating()).toBe(false);
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SoundApiModule from '../../src/features/sound/index.ts';
import type { useSound as UseSound } from '../../src/features/sound/useSound.ts';

class FakeParam {
  value = 0;
  setValueAtTime(value: number) {
    this.value = value;
  }
  exponentialRampToValueAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
  setTargetAtTime(value: number) {
    this.value = value;
  }
  cancelScheduledValues() {}
}

class FakeNode {
  connect() {}
  disconnect() {}
}

class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  buffer: FakeBuffer | null = null;
  loop = false;
  starts = 0;
  start(_when: number, _offset?: number, duration?: number) {
    this.starts += 1;
    if (duration !== undefined) setTimeout(() => this.onended?.(), duration * 1000);
  }
  stop() {
    setTimeout(() => this.onended?.(), 0);
  }
}

class FakeOscillator extends FakeSource {
  frequency = new FakeParam();
  detune = new FakeParam();
  type = 'sine';
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  frequency = new FakeParam();
  Q = new FakeParam();
  type: BiquadFilterType = 'lowpass';
}

class FakeBuffer {
  private readonly length: number;
  constructor(length: number) {
    this.length = length;
  }
  getChannelData() {
    return new Float32Array(this.length);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  readonly destination = new FakeNode();
  readonly sampleRate = 48_000;
  readonly oscillators: FakeOscillator[] = [];
  readonly sources: FakeSource[] = [];
  currentTime = 1;
  state: AudioContextState = 'suspended';

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), {
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
    });
  }
  createGain() {
    return new FakeGain();
  }
  createOscillator() {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    this.sources.push(oscillator);
    return oscillator;
  }
  createBiquadFilter() {
    return new FakeFilter();
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createBuffer(_channels: number, length: number) {
    return new FakeBuffer(length);
  }
  async resume() {
    this.state = 'running';
  }
  async suspend() {
    this.state = 'suspended';
  }
}

type SoundApi = typeof SoundApiModule;
type Hook = typeof UseSound;
let soundApi: SoundApi;
let useSound: Hook;

function Probe() {
  const sound = useSound();
  return (
    <>
      <button onClick={() => sound.cue('hero')}>Hero cue</button>
      <button onClick={() => sound.cue('hover')}>Hover cue</button>
      <button onClick={sound.stopAll}>Stop all</button>
      <button onClick={sound.resume}>Resume</button>
    </>
  );
}

async function loadSoundApi() {
  vi.resetModules();
  soundApi = await import('../../src/features/sound/index.ts');
  ({ useSound } = await import('../../src/features/sound/useSound.ts'));
}

beforeEach(async () => {
  localStorage.clear();
  FakeAudioContext.instances = [];
  Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
  await loadSoundApi();
});

afterEach(() => {
  cleanup();
  vi.doUnmock('../../src/features/sound/engine.ts');
});

function mountSound() {
  return render(
    <soundApi.SoundProvider>
      <soundApi.SoundToggle />
      <Probe />
    </soundApi.SoundProvider>,
  );
}

describe('landing sound', () => {
  it('does not import the audio engine until sound is enabled', async () => {
    let engineImports = 0;
    vi.doMock('../../src/features/sound/engine.ts', () => {
      engineImports += 1;
      return {
        createSoundEngine: () => ({
          cue: vi.fn(),
          pause: vi.fn(),
          resume: vi.fn(async () => true),
          stopAll: vi.fn(),
        }),
      };
    });
    await loadSoundApi();
    mountSound();
    expect(engineImports).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    await waitFor(() => expect(engineImports).toBe(1));
  });

  it('starts off, loads the engine only when enabled, and persists the choice', async () => {
    mountSound();
    const toggle = screen.getByRole('button', { name: 'Sound' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Sound off').textContent).toBe('Sound off');
    expect(FakeAudioContext.instances).toHaveLength(0);

    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getByText('Sound on').textContent).toBe('Sound on');
    await waitFor(() => expect(FakeAudioContext.instances[0]?.state).toBe('running'));
    expect(localStorage.getItem('fa-sound')).toBe('on');
    fireEvent.click(toggle);
    expect(localStorage.getItem('fa-sound')).toBe('off');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('does not initialize audio for cues while sound is off', () => {
    mountSound();
    fireEvent.click(screen.getByRole('button', { name: 'Hero cue' }));
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it('plays each scroll threshold cue at most once per session', async () => {
    mountSound();
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    await waitFor(() => expect(FakeAudioContext.instances[0]?.state).toBe('running'));

    fireEvent.click(screen.getByRole('button', { name: 'Hero cue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hero cue' }));
    expect(FakeAudioContext.instances[0]?.oscillators.filter((oscillator) => oscillator.starts > 0)).toHaveLength(4);
  });

  it('throttles hover cues to one per 120ms', async () => {
    mountSound();
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    await waitFor(() => expect(FakeAudioContext.instances[0]?.state).toBe('running'));
    const context = FakeAudioContext.instances[0]!;

    fireEvent.click(screen.getByRole('button', { name: 'Hover cue' }));
    expect(context.sources).toHaveLength(6);
    context.currentTime = 1.05;
    fireEvent.click(screen.getByRole('button', { name: 'Hover cue' }));
    expect(context.sources).toHaveLength(6);
    context.currentTime = 1.13;
    fireEvent.click(screen.getByRole('button', { name: 'Hover cue' }));
    expect(context.sources).toHaveLength(7);
  });

  it('fades and suspends on stopAll, then resumes the bed', async () => {
    mountSound();
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    await waitFor(() => expect(FakeAudioContext.instances[0]?.state).toBe('running'));
    const context = FakeAudioContext.instances[0]!;

    fireEvent.click(screen.getByRole('button', { name: 'Stop all' }));
    await waitFor(() => expect(context.state).toBe('suspended'));
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(context.state).toBe('running'));
    expect(context.oscillators.filter((oscillator) => oscillator.starts > 0)).toHaveLength(3);
  });

  it('exposes an unavailable disabled toggle without Web Audio support', async () => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
    await loadSoundApi();
    mountSound();
    expect((screen.getByRole('button', { name: 'Sound unavailable' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Sound unavailable').textContent).toBe('Sound unavailable');
    expect(FakeAudioContext.instances).toHaveLength(0);
  });
});

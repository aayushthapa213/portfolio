import type { CueName } from './types.ts';

const THRESHOLD_CUES = new Set<CueName>(['hero', 'projects', 'skills', 'education', 'contact']);
const playedCues = new Set<CueName>();
const QUIET_GAIN = 0.001;

export type SoundEngine = {
  cue(name: CueName): void;
  pause(): void;
  /** Lowers the whole mix while the robot speaks or the mic is open; false restores it. */
  setDucked(ducked: boolean): void;
  resume(): Promise<boolean>;
  stopAll(): void;
};

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
type Voice = AudioScheduledSourceNode;

function createAudioContext(): AudioContext {
  const audioWindow = window as AudioWindow;
  const AudioContextConstructor = window.AudioContext ?? audioWindow.webkitAudioContext;
  if (!AudioContextConstructor) throw new Error('Web Audio is not supported');
  return new AudioContextConstructor();
}

function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

export function createSoundEngine(): SoundEngine {
  const context = createAudioContext();
  const random = seededRandom(Date.now() >>> 0);
  const compressor = context.createDynamicsCompressor();
  const master = context.createGain();
  const bedGain = context.createGain();
  const duckGain = context.createGain();
  const speechGain = context.createGain();
  const voices = new Set<Voice>();
  const padFrequencies = [context.createOscillator(), context.createOscillator(), context.createOscillator()];
  const padFilter = context.createBiquadFilter();
  const padGain = context.createGain();
  const wind = context.createBufferSource();
  const windFilter = context.createBiquadFilter();
  const windGain = context.createGain();
  const waterBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const windBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  let lastHoverAt = Number.NEGATIVE_INFINITY;
  let bedStarted = false;
  let ambientMotionStarted = false;
  let stopped = false;
  let driftTimer: ReturnType<typeof setTimeout> | null = null;
  let modulationTimer: ReturnType<typeof setInterval> | null = null;
  let dropletTimer: ReturnType<typeof setTimeout> | null = null;
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;

  const fillNoise = (buffer: AudioBuffer) => {
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i += 1) channel[i] = random() * 2 - 1;
  };
  fillNoise(waterBuffer);
  fillNoise(windBuffer);

  compressor.threshold.setValueAtTime(-18, context.currentTime);
  compressor.knee.setValueAtTime(18, context.currentTime);
  compressor.ratio.setValueAtTime(3, context.currentTime);
  compressor.attack.setValueAtTime(0.01, context.currentTime);
  compressor.release.setValueAtTime(0.2, context.currentTime);
  master.gain.setValueAtTime(QUIET_GAIN, context.currentTime);
  bedGain.gain.setValueAtTime(0.62, context.currentTime);
  duckGain.gain.setValueAtTime(1, context.currentTime);
  speechGain.gain.setValueAtTime(1, context.currentTime);
  padGain.gain.setValueAtTime(0.5, context.currentTime);
  windGain.gain.setValueAtTime(0.12, context.currentTime);

  compressor.connect(context.destination);
  master.connect(compressor);
  bedGain.connect(duckGain);
  duckGain.connect(speechGain);
  speechGain.connect(master);
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(900, context.currentTime);
  padFilter.Q.setValueAtTime(0.7, context.currentTime);
  padGain.connect(bedGain);
  padFilter.connect(padGain);
  windFilter.type = 'lowpass';
  windFilter.frequency.setValueAtTime(420, context.currentTime);
  windFilter.Q.setValueAtTime(0.6, context.currentTime);
  windGain.connect(bedGain);
  windFilter.connect(windGain);
  wind.buffer = windBuffer;
  wind.loop = true;
  wind.connect(windFilter);

  const ramp = (param: AudioParam, target: number, duration: number, now: number) => {
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(QUIET_GAIN, param.value), now);
    param.exponentialRampToValueAtTime(Math.max(QUIET_GAIN, target), now + duration);
  };

  const clearAmbientTimers = () => {
    if (driftTimer !== null) clearTimeout(driftTimer);
    if (modulationTimer !== null) clearInterval(modulationTimer);
    if (dropletTimer !== null) clearTimeout(dropletTimer);
    driftTimer = null;
    modulationTimer = null;
    dropletTimer = null;
    ambientMotionStarted = false;
  };

  const startDroplets = () => {
    if (stopped) return;
    dropletTimer = setTimeout(() => {
      if (stopped || context.state !== 'running') return;
      const now = context.currentTime;
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100 + random() * 900, now);
      filter.Q.setValueAtTime(1.1, now);
      gain.gain.setValueAtTime(QUIET_GAIN, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(QUIET_GAIN, now + 0.28);
      source.buffer = waterBuffer;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(bedGain);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      source.start(now, random() * 1.6, 0.29);
      startDroplets();
    }, 2000 + random() * 4000);
  };

  const beginAmbientMotion = () => {
    if (stopped || context.state !== 'running' || ambientMotionStarted) return;
    ambientMotionStarted = true;
    const chords = [
      [110, 130.81, 164.81],
      [98, 123.47, 146.83],
      [116.54, 138.59, 174.61],
      [103.83, 130.81, 155.56],
    ];
    const drift = () => {
      if (stopped || context.state !== 'running') return;
      const now = context.currentTime;
      const chord = chords[Math.floor(random() * chords.length)]!;
      padFrequencies.forEach((oscillator, index) => {
        oscillator.frequency.setTargetAtTime(chord[index]!, now, 4.5);
      });
      driftTimer = setTimeout(drift, 20_000 + random() * 10_000);
    };
    driftTimer = setTimeout(drift, 20_000 + random() * 10_000);
    modulationTimer = setInterval(() => {
      if (stopped || context.state !== 'running') return;
      const now = context.currentTime;
      padFilter.frequency.setTargetAtTime(650 + random() * 850, now, 3.2);
      windFilter.frequency.setTargetAtTime(260 + random() * 280, now, 2.8);
      windGain.gain.setTargetAtTime(0.07 + random() * 0.1, now, 3);
    }, 3600);
    startDroplets();
  };

  const startBed = (now: number) => {
    if (!bedStarted) {
      const firstChord = [110, 130.81, 164.81];
      padFrequencies.forEach((oscillator, index) => {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(firstChord[index]!, now);
        oscillator.detune.setValueAtTime(index === 1 ? -5 : index === 2 ? 4 : 0, now);
        oscillator.connect(padFilter);
        oscillator.start(now);
      });
      wind.start(now);
      bedStarted = true;
    }
    ramp(bedGain.gain, 0.62, 2.5, now);
    ramp(master.gain, 0.12, 2.5, now);
    beginAmbientMotion();
  };

  const duck = (duration: number, now: number) => {
    duckGain.gain.cancelScheduledValues(now);
    duckGain.gain.setTargetAtTime(0.5, now, 0.02);
    duckGain.gain.setTargetAtTime(1, now + duration + 0.15, 0.05);
  };

  const trackVoice = (source: Voice, nodes: AudioNode[]) => {
    source.onended = () => {
      source.disconnect();
      nodes.forEach((node) => node.disconnect());
      voices.delete(source);
    };
    voices.add(source);
  };

  const playTone = (
    frequency: number,
    duration: number,
    volume: number,
    now: number,
    options: { startDelay?: number; type?: OscillatorType; cutoff?: number } = {},
  ): boolean => {
    if (voices.size >= 4) return false;
    const start = now + (options.startDelay ?? 0);
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(options.cutoff ?? 1600, start);
    gain.gain.setValueAtTime(QUIET_GAIN, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.02, duration / 5));
    gain.gain.exponentialRampToValueAtTime(QUIET_GAIN, start + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    trackVoice(oscillator, [filter, gain]);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
    return true;
  };

  const playNoise = (
    buffer: AudioBuffer,
    duration: number,
    volume: number,
    now: number,
    options: { cutoff?: number; filter?: BiquadFilterType; startDelay?: number } = {},
  ): boolean => {
    if (voices.size >= 4) return false;
    const start = now + (options.startDelay ?? 0);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    filter.type = options.filter ?? 'bandpass';
    filter.frequency.setValueAtTime(options.cutoff ?? 650, start);
    filter.Q.setValueAtTime(0.8, start);
    gain.gain.setValueAtTime(QUIET_GAIN, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.02, duration / 5));
    gain.gain.exponentialRampToValueAtTime(QUIET_GAIN, start + duration);
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    trackVoice(source, [filter, gain]);
    source.start(start, random() * 1.6, duration + 0.01);
    return true;
  };

  const fireCue = (name: CueName, now: number): boolean => {
    switch (name) {
      case 'enable':
        return playNoise(windBuffer, 0.18, 0.18, now, { cutoff: 360, filter: 'lowpass' });
      case 'hero':
        return playTone(440, 0.42, 0.12, now, { type: 'sine', cutoff: 1000 });
      case 'projects':
        return playNoise(waterBuffer, 0.11, 0.08, now, { cutoff: 780 });
      case 'skills':
        return (
          playTone(784, 0.08, 0.07, now, { cutoff: 2200 }) &&
          playTone(1046.5, 0.08, 0.065, now, { cutoff: 2400, startDelay: 0.08 })
        );
      case 'education':
        return playTone(293.66, 0.24, 0.08, now, { type: 'triangle', cutoff: 850 });
      case 'contact':
        return playNoise(windBuffer, 0.2, 0.07, now, { cutoff: 500, filter: 'lowpass' });
      case 'enter':
        ramp(bedGain.gain, QUIET_GAIN, 2.5, now + 0.5);
        return playTone(146.83, 0.5, 0.12, now, { type: 'sine', cutoff: 480 });
      case 'hover':
        return playNoise(waterBuffer, 0.045, 0.045, now, { cutoff: 1500 });
    }
  };

  const cue = (name: CueName) => {
    if (stopped || context.state !== 'running') return;
    const now = context.currentTime;
    if (name === 'hover') {
      if (now * 1000 - lastHoverAt < 120) return;
      lastHoverAt = now * 1000;
    }
    if ((THRESHOLD_CUES.has(name) || name === 'enable') && playedCues.has(name)) return;
    const duration =
      name === 'hero' ? 0.42 : name === 'projects' ? 0.11 : name === 'skills' ? 0.16 : name === 'education' ? 0.24 : name === 'contact' ? 0.2 : name === 'enter' ? 0.5 : name === 'enable' ? 0.18 : 0.045;
    if (fireCue(name, now)) {
      if (THRESHOLD_CUES.has(name) || name === 'enable') playedCues.add(name);
      duck(duration, now);
    }
  };

  const resume = async (): Promise<boolean> => {
    stopped = false;
    if (suspendTimer !== null) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
    if (context.state === 'suspended') await context.resume();
    if (context.state !== 'running') return false;
    const now = context.currentTime;
    startBed(now);
    return true;
  };

  const pause = () => {
    if (stopped || context.state !== 'running') return;
    clearAmbientTimers();
    const now = context.currentTime;
    ramp(master.gain, QUIET_GAIN, 0.12, now);
    voices.forEach((voice) => voice.stop(now + 0.12));
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (!stopped && document.hidden) void context.suspend();
    }, 140);
  };

  const stopAll = () => {
    stopped = true;
    clearAmbientTimers();
    if (suspendTimer !== null) clearTimeout(suspendTimer);
    const now = context.currentTime;
    ramp(master.gain, QUIET_GAIN, 0.3, now);
    voices.forEach((voice) => voice.stop(now + 0.3));
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      void context.suspend();
    }, 310);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (!stopped) void resume();
  });

  const setDucked = (ducked: boolean) => {
    const now = context.currentTime;
    speechGain.gain.cancelScheduledValues(now);
    speechGain.gain.setTargetAtTime(ducked ? 0.2 : 1, now, 0.15);
  };

  return { cue, pause, setDucked, resume, stopAll };
}

/** Plays recorded clips and AI speech through one AudioContext, and publishes the loudness for the mouth and the level bars. */
export interface Playback {
  /** Seconds, known as soon as the audio is decoded. */
  duration: number;
  /** How much of the speech is out, 0..1. Silence does not count, so words can wait through his pauses. */
  spoken?(): number;
  /** Resolves when it ends or is stopped. */
  ended: Promise<void>;
}

export interface Speaker {
  /** Builds the audio engine ahead of time, so the first tap does not pay for it. It stays silent. */
  warm?(): void;
  /** Call inside a tap or key handler: browsers only start audio from one. */
  unlock(): void;
  play(audio: ArrayBuffer): Promise<Playback | null>;
  stop(): void;
  /** 0..1 loudness right now. */
  level(): number;
  /** True while something plays, also in its silent parts. */
  sounding?(): boolean;
  destroy(): void;
}

const STEP = 0.02;
/** For every 20 ms: the share of all voiced time that has passed by then. */
export function voicedShare(samples: Float32Array, rate: number): Float32Array {
  const size = Math.max(1, Math.round(rate * STEP));
  const loud = new Float32Array(Math.max(1, Math.ceil(samples.length / size)));
  let top = 0;
  for (let i = 0; i < loud.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = i * size; j < Math.min(samples.length, (i + 1) * size); j += 4, n++) sum += samples[j]! ** 2;
    loud[i] = Math.sqrt(sum / Math.max(1, n));
    top = Math.max(top, loud[i]!);
  }
  let all = 0;
  const share = loud.map((v) => (all += v > top * 0.08 ? 1 : 0));
  return all ? share.map((v) => v / all) : share.map((_, i) => (i + 1) / share.length);
}

export function createSpeaker(): Speaker {
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let buf: Uint8Array<ArrayBuffer> | null = null;
  let stopCurrent: (() => void) | null = null;
  /** Counts stops. A play() that was decoding when one happened must not start. */
  let stops = 0;
  let gone = false;
  const ensure = () => {
    if (typeof AudioContext === 'undefined') return null;
    ctx ??= new AudioContext();
    return ctx;
  };
  return {
    warm() {
      // The browser starts its sound service with the first question about sound. A new AudioContext makes the page wait for that;
      // the list of devices does not. It asks no permission, and the list itself is not used.
      const started = navigator.mediaDevices?.enumerateDevices?.() ?? Promise.resolve();
      void started.catch(() => {}).then(() => {
        if (!gone) ensure();
      });
    },
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') void c.resume();
    },
    async play(audio) {
      const c = ensure();
      if (!c) return null;
      this.stop();
      const mine = stops; // taken after our own stop(), or every sound would cancel itself
      let decoded: AudioBuffer;
      try {
        decoded = await c.decodeAudioData(audio.slice(0));
      } catch {
        return null;
      }
      if (mine !== stops) return null;
      const source = c.createBufferSource();
      source.buffer = decoded;
      analyser = c.createAnalyser();
      analyser.fftSize = 512;
      buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      source.connect(analyser);
      analyser.connect(c.destination);
      const ended = new Promise<void>((resolve) => {
        source.onended = () => resolve();
        stopCurrent = () => {
          source.onended = null;
          try {
            source.stop();
          } catch {
            /* already stopped */
          }
          resolve();
        };
      });
      void ended.then(() => {
        source.disconnect();
        analyser = null;
      });
      const share = voicedShare(decoded.getChannelData(0), decoded.sampleRate);
      source.start();
      const t0 = c.currentTime;
      let over = false;
      void ended.then(() => (over = true));
      const spoken = () => (over ? 1 : (share[Math.min(share.length - 1, Math.floor((c.currentTime - t0) / STEP))] ?? 1));
      return { duration: decoded.duration, ended, spoken };
    },
    stop() {
      stops++;
      const s = stopCurrent;
      stopCurrent = null;
      s?.();
    },
    sounding: () => analyser !== null,
    level() {
      if (!analyser || !buf) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / buf.length) * 4);
    },
    destroy() {
      gone = true;
      this.stop();
      void ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
